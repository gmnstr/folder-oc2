// Offline suite runner: selects arms/tasks, rotates arm order per task, runs
// replay or scripted adapters, writes raw records, metrics.json and report.md.
// Safety: dry-run plan performs no writes; writing requires an explicit outDir
// and planOnly=false. Writes only under outDir (caller-chosen).

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, relative, resolve } from "node:path"
import {
  cleanEnvLayout,
  discoverArms,
  effectiveConstantsForTask,
  interleavingOrder,
  PINNED_BASELINE_CONSTANTS,
  type BinaryOverrides,
} from "./arms"
import { loadSuiteConfig, taskById, type SuiteConfig, type TaskDef } from "./manifest"
import { buildMetricsDoc, computeRunMetrics, renderReport, type MetricsContext } from "./metrics"
import { defaultCaseForTask, simulateReplay, type ReplayCaseId } from "./replay"
import { runScriptedArm } from "./scripted"
import { canonicalJson, sha256Hex, TOKENIZER_ID } from "./tokenizer"
import { assertInsideScratchRoot, DEFAULT_SCRATCH_ROOT, validateScratchRoot } from "./scratch"
import { ARMS, type Arm, type MetricsDoc, type Mode, type RawRun, type RunMetrics } from "./types"

export interface RunnerOptions {
  suiteDir: string
  workspaceDir: string
  mode: Mode
  arms?: Arm[] | null
  tasks?: string[] | null
  seed?: string
  outDir?: string | null
  scratchRoot?: string
  planOnly?: boolean
  overrides?: BinaryOverrides
  pricesPath?: string | null
  extraCases?: boolean
  timeoutMs?: number
  summaryMs?: number
  stepMs?: number
}

export interface SuitePlan {
  plan: "dry-run" | "execute"
  mode: Mode
  suite_dir: string
  workspace_dir: string
  manifest_source: string
  manifest_path: string | null
  arms: Arm[]
  tasks: string[]
  interleaving: Array<{ task: string; order: Arm[] }>
  readiness: Record<Arm, { ready: boolean; reason: string | null }>
  discovery: ReturnType<typeof discoverArms>
  clean_env_layout_keys: string[]
  scratch_root: string
  out_dir: string | null
  replay_cases: Record<string, ReplayCaseId>
  config_errors: string[]
  config_warnings: string[]
}

function relPath(base: string, p: string | null): string | null {
  if (!p) return null
  const r = relative(base, p)
  return r.startsWith("..") ? p : r
}

export function selectArms(config: SuiteConfig, requested: Arm[] | null | undefined): Arm[] {
  const selected = requested && requested.length > 0 ? requested : config.selection.arms
  const ordered = ARMS.filter((arm) => selected.includes(arm))
  for (const arm of selected) if (!ordered.includes(arm)) ordered.push(arm)
  return ordered
}

export function selectTasks(config: SuiteConfig, requested: string[] | null | undefined): string[] {
  const selected = requested && requested.length > 0 ? requested : config.selection.tasks
  return selected.filter((task, index) => selected.indexOf(task) === index)
}

export function buildPlan(options: RunnerOptions, config: SuiteConfig, found: ReturnType<typeof discoverArms>, arms: Arm[], tasks: string[], mode: Mode): SuitePlan {
  const readiness = {} as SuitePlan["readiness"]
  for (const arm of arms) {
    if (mode === "replay") readiness[arm] = { ready: true, reason: null }
    else if (arm === "control") readiness[arm] = found.opencode ? { ready: true, reason: null } : { ready: false, reason: "opencode binary not found (set --opencode or ANGLE_OPENCODE_BIN)" }
    else if (arm === "folder") {
      const missing: string[] = []
      if (!found.opencode) missing.push("opencode binary")
      if (!found.folder_daemon) missing.push("folder-oc2d daemon (--folder-daemon)")
      if (!found.folder_plugin) missing.push("folder plugin (--folder-plugin)")
      readiness[arm] = missing.length ? { ready: false, reason: `missing ${missing.join(", ")}` } : { ready: true, reason: null }
    } else {
      const missing: string[] = []
      if (!found.opencode) missing.push("opencode binary")
      if (!found.bili_plugin) missing.push("bili plugin (--bili-plugin)")
      readiness[arm] = missing.length ? { ready: false, reason: `missing ${missing.join(", ")}` } : { ready: true, reason: null }
    }
  }
  const replayCases: Record<string, ReplayCaseId> = {}
  for (const task of tasks) replayCases[task] = defaultCaseForTask(task)
  return {
    plan: options.planOnly || !options.outDir ? "dry-run" : "execute",
    mode,
    suite_dir: config.suiteDir,
    workspace_dir: config.workspaceDir,
    manifest_source: config.manifest_source,
    manifest_path: relPath(config.suiteDir, config.manifest_path),
    arms,
    tasks,
    interleaving: interleavingOrder(tasks, arms),
    readiness,
    discovery: found,
    clean_env_layout_keys: Object.keys(cleanEnvLayout("<run-dir>")),
    scratch_root: validateScratchRoot(options.scratchRoot ?? DEFAULT_SCRATCH_ROOT),
    out_dir: options.outDir ? resolve(options.outDir) : null,
    replay_cases: replayCases,
    config_errors: [...config.errors],
    config_warnings: [...config.warnings],
  }
}

function metricsContext(config: SuiteConfig, task: TaskDef, rawDir: string): MetricsContext {
  return {
    task,
    sheet: config.scoring[task.id],
    needles: config.needles,
    prices: config.prices,
    pricesName: config.prices_name,
    rawDir,
  }
}

function writeRawRun(outDir: string, relDir: string, raw: RawRun): void {
  const dir = resolve(outDir, relDir)
  mkdirSync(dir, { recursive: true })
  writeFileSync(resolve(dir, "raw.json"), JSON.stringify(raw, null, 2) + "\n")
  writeFileSync(resolve(dir, "requests.jsonl"), raw.requests.map((r) => JSON.stringify(r)).join("\n") + (raw.requests.length ? "\n" : ""))
  writeFileSync(resolve(dir, "folds.jsonl"), raw.folds.map((r) => JSON.stringify(r)).join("\n") + (raw.folds.length ? "\n" : ""))
  writeFileSync(resolve(dir, "tool-calls.jsonl"), raw.toolCalls.map((r) => JSON.stringify(r)).join("\n") + (raw.toolCalls.length ? "\n" : ""))
  writeFileSync(resolve(dir, "manager-events.jsonl"), raw.managerEvents.map((r) => JSON.stringify(r)).join("\n") + (raw.managerEvents.length ? "\n" : ""))
}

export function defaultSeed(): string {
  return "angle-suite-v1"
}

interface ExtraCaseSummary {
  case: ReplayCaseId
  task: string
  notice_rows?: number | null
  notice_walls?: string[]
  arms: Array<{ arm: Arm; metrics_hash_input: string; status: string; source: string; context_peak_tokens: unknown; fold_delivered: unknown; hard_stops: unknown }>
}

function loadFactClasses(suiteDir: string): Record<string, unknown> | null {
  const path = resolve(suiteDir, "scenarios/fact-classes.json")
  if (!existsSync(path)) return null
  try {
    return JSON.parse(readFileSync(path, "utf8")) as Record<string, unknown>
  } catch {
    return null
  }
}

export interface RunResult {
  plan: SuitePlan
  wrote: boolean
  metrics: MetricsDoc | null
  outDir: string | null
  rawRuns: RawRun[]
}

export async function runSuite(options: RunnerOptions): Promise<RunResult> {
  const mode: Mode = options.mode
  // Validate the allowed scratch root and guard --out before any plan or write.
  const scratchRoot = validateScratchRoot(options.scratchRoot ?? DEFAULT_SCRATCH_ROOT)
  const outDirPath = options.outDir ? assertInsideScratchRoot(scratchRoot, options.outDir, "--out") : null
  const config = loadSuiteConfig({
    suiteDir: options.suiteDir,
    workspaceDir: options.workspaceDir,
    tasksFilter: options.tasks ?? null,
    armsFilter: options.arms ?? null,
  })
  if (options.pricesPath) {
    // Custom prices are explicit and deterministic; name is recorded.
    const raw = JSON.parse(readFileSync(options.pricesPath, "utf8")) as Record<string, any>
    const per = raw?.per_million ?? raw ?? {}
    for (const key of ["input_uncached", "input_cached", "output", "summariser_input", "summariser_output"]) {
      if (typeof per[key] === "number" && Number.isFinite(per[key]) && per[key] >= 0) config.prices[key] = per[key]
    }
    config.prices_name = typeof raw?.name === "string" ? raw.name : resolve(options.pricesPath)
  }
  const found = discoverArms(config, options.overrides ?? {})
  const arms = selectArms(config, options.arms)
  const tasks = selectTasks(config, options.tasks)
  const planOnly = options.planOnly === true || !outDirPath
  const plan = buildPlan({ ...options, outDir: outDirPath, scratchRoot, planOnly }, config, found, arms, tasks, mode)
  const seed = options.seed ?? defaultSeed()

  if (planOnly || !outDirPath) {
    return { plan, wrote: false, metrics: null, outDir: outDirPath, rawRuns: [] }
  }
  if (config.errors.length > 0) {
    const fatal = config.errors.filter((e) => e.includes("parse error") || e.includes("unknown task id"))
    if (fatal.length > 0) throw new Error(`suite configuration errors: ${fatal.join("; ")}`)
  }
  // Fail-closed: resolve every selected task's window-proportional baseline and
  // model limits before any run or artifact is written.
  const effectiveByTask: Record<string, ReturnType<typeof effectiveConstantsForTask>> = {}
  for (const taskId of tasks) {
    const task = taskById(config, taskId)
    try {
      effectiveByTask[taskId] = effectiveConstantsForTask(
        { id: task.id, window_tokens: task.window_tokens },
        config.model,
      )
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      throw new Error(`baseline constants fail-closed: ${msg}`)
    }
  }

  const outDir = outDirPath
  mkdirSync(outDir, { recursive: true })
  writeFileSync(resolve(outDir, "plan.json"), JSON.stringify(plan, null, 2) + "\n")

  const runs: RunMetrics[] = []
  const rawRuns: RawRun[] = []
  const runOrder: Array<{ task: string; arm: Arm; run_dir: string }> = []
  for (const { task: taskId, order } of plan.interleaving) {
    const task = taskById(config, taskId)
    for (const arm of order) {
      const relDir = `raw/${taskId}/${arm}`
      let raw: RawRun
      if (mode === "scripted") {
        raw = await runScriptedArm({
          arm,
          task,
          config,
          mode: "scripted",
          seed,
          runDir: resolve(outDir, "workspaces", taskId, arm),
          scratchRoot,
          found,
          timeoutMs: options.timeoutMs,
          summaryMs: options.summaryMs,
          stepMs: options.stepMs,
        })
      } else {
        raw = simulateReplay({
          task,
          arm,
          seed,
          config,
          caseId: defaultCaseForTask(taskId),
          facts: task.facts.length > 0 ? task.facts : config.needles.facts,
          probes: config.needles.unanswerable,
        })
      }
      rawRuns.push(raw)
      writeRawRun(outDir, relDir, raw)
      const ctx = metricsContext(config, task, relDir)
      runs.push(computeRunMetrics(raw, ctx))
      runOrder.push({ task: taskId, arm, run_dir: relDir })
    }
  }

  const meta: Record<string, unknown> = {
    mode,
    seed,
    tokenizer: TOKENIZER_ID,
    tokenizer_proxy: true,
    manifest_source: config.manifest_source,
    manifest_path: relPath(config.suiteDir, config.manifest_path),
    prices_name: config.prices_name,
    prices_per_million: config.prices,
    baseline_constants: PINNED_BASELINE_CONSTANTS,
    effective_constants_by_task: effectiveByTask,
    opencode_version: config.opencode_version,
    model: config.model,
    pins: Object.fromEntries(ARMS.map((arm) => [arm, config.arms[arm].pin])),
    interleaving: plan.interleaving,
    run_order: runOrder,
    replay_cases: plan.replay_cases,
    sources: {
      replay_metrics: "offline-proxy",
      scripted_metrics: "measured for binary observations; offline-proxy for tokens/cost/quality/needle",
      unavailable: "explicit status/reason, never faked",
    },
    warnings: config.warnings,
  }
  const doc = buildMetricsDoc({ config, runs, meta, arms, tasks })
  writeFileSync(resolve(outDir, "metrics.json"), JSON.stringify(doc, null, 2) + "\n")
  writeFileSync(resolve(outDir, "report.md"), renderReport(doc) + "\n")

  // Extra deterministic case matrix (Angle 5 window behavior, Angle 8 fact classes).
  if (options.extraCases !== false) {
    const cases: ExtraCaseSummary[] = []
    const windowTasks = tasks.filter((t) => t === "long-coding" || t === "long-synthesis" || t === "needle")
    const noticeTask = windowTasks.includes("long-synthesis") ? "long-synthesis" : null
    for (const taskId of windowTasks.length ? windowTasks : tasks) {
      const task = taskById(config, taskId)
      const caseIds: ReplayCaseId[] = ["window-200k", "window-1m"]
      if (taskId === noticeTask) caseIds.push("notice-interleaved")
      for (const caseId of caseIds) {
        const armsSummary: ExtraCaseSummary["arms"] = []
        let noticeRows: number | null = null
        let noticeWalls: string[] = []
        for (const arm of arms) {
          const raw = simulateReplay({ task, arm, seed, config, caseId, facts: task.facts.length > 0 ? task.facts : config.needles.facts, probes: config.needles.unanswerable })
          const relDir = `cases/${caseId}/${taskId}/${arm}`
          writeRawRun(outDir, relDir, raw)
          const m = computeRunMetrics(raw, metricsContext(config, task, relDir))
          const noticeEvent = raw.managerEvents.find((e) => e.kind === "notice")
          const notice = noticeEvent?.detail?.rows
          if (Array.isArray(notice)) noticeRows = notice.length
          const wallEvents = raw.managerEvents.filter((e) => e.kind === "notice_wall")
          if (wallEvents.length > 0) {
            noticeWalls = wallEvents
              .map((e) => (e.detail && typeof e.detail.wall === "string" ? e.detail.wall : null))
              .filter((w): w is string => w !== null)
          }
          armsSummary.push({
            arm,
            metrics_hash_input: sha256Hex(canonicalJson(m)),
            status: m.status,
            source: m.source,
            context_peak_tokens: m.angles["context-growth"].details.peak_tokens ?? m.angles["context-growth"].value,
            fold_delivered: m.angles["fold-reliability"].details.delivered ?? null,
            hard_stops: m.angles["fold-reliability"].details.hard_stops ?? null,
          })
        }
        const entry: ExtraCaseSummary = { case: caseId, task: taskId, arms: armsSummary }
        if (caseId === "notice-interleaved") {
          entry.notice_rows = noticeRows
          entry.notice_walls = noticeWalls
        }
        cases.push(entry)
      }
    }
    writeFileSync(resolve(outDir, "cases.json"), JSON.stringify({ schema_version: "angle-suite.cases.v1", seed, cases }, null, 2) + "\n")
    const factClasses = loadFactClasses(config.suiteDir)
    if (factClasses) {
      writeFileSync(resolve(outDir, "fact-classes.json"), JSON.stringify({ schema_version: "angle-suite.fact-classes.v1", definition: factClasses }, null, 2) + "\n")
    }
  }
  return { plan, wrote: true, metrics: doc, outDir, rawRuns }
}
