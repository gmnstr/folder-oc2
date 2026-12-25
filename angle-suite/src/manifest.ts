// Manifest and scenario loading. Prefers angle-suite/spec/manifest.json and the
// task/fixture/scoring files created by the suite contract; falls back to
// suite-owned scenarios/ definitions when those files are absent.
// Safety: read-only filesystem access; no writes, no network, no secrets.

import { existsSync, readFileSync, statSync } from "node:fs"
import { dirname, isAbsolute, resolve } from "node:path"
import { sha256Hex } from "./tokenizer"
import type { Arm } from "./types"

export interface FactDef {
  id: string
  token: string
  answer: string
  partial: string[]
  wrong: string[]
}

export interface TaskDef {
  id: string
  title: string
  prompts: number
  steps_per_prompt: number
  tokens_per_step: number
  window_tokens: number
  keep_tail_tokens: number
  retrieval: boolean
  facts: FactDef[]
  duplicate_fetch_every: number
  prompt_path: string | null
  prompt_text: string | null
  scoring_path: string | null
  fixture_path: string | null
  needles_path: string | null
  expected_commit: string | null
}

export interface QualityItem {
  id: string
  weight: number
  patterns: string[]
  forbidden: string[]
}

export interface ProbeDef {
  id: string
  token: string
  probe: string
  assert_patterns: string[]
}

export interface ScoringSheet {
  quality: QualityItem[]
  remember: Array<{ id: string; patterns: string[] }>
  false_recall: Array<{ id: string; patterns: string[] }>
}

export interface SuiteConfig {
  suiteDir: string
  workspaceDir: string
  manifest_path: string | null
  manifest_source: "manifest" | "fallback"
  manifest_raw: Record<string, unknown> | null
  errors: string[]
  warnings: string[]
  arms: Record<Arm, { pin: Record<string, string>; plugin_path: string | null; daemon_path: string | null }>
  opencode_version: string
  opencode_bin: string
  model: { provider: string; id: string; context_window: number; output_limit: number }
  tasks: TaskDef[]
  scoring: Record<string, ScoringSheet>
  needles: { facts: FactDef[]; unanswerable: ProbeDef[] }
  fixture_expected_commit: string | null
  fixture_expected_commits: Record<string, string>
  prices: Record<string, number>
  prices_name: string
  selection: { arms: Arm[]; tasks: string[] }
}

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8")) as unknown
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null
}

function asStringArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === "string")
  if (typeof value === "string") return [value]
  return []
}

function resolveCandidate(suiteDir: string, workspaceDir: string, rawPath: string | null): string | null {
  if (!rawPath) return null
  if (isAbsolute(rawPath)) return rawPath
  const fromSuite = resolve(suiteDir, rawPath)
  if (existsSync(fromSuite)) return fromSuite
  const fromWorkspace = resolve(workspaceDir, rawPath)
  if (existsSync(fromWorkspace)) return fromWorkspace
  return fromSuite
}

function verifySha(path: string, expected: string | null): string | null {
  if (!expected) return null
  if (!existsSync(path)) return `missing file for sha256 check: ${path}`
  const actual = sha256Hex(readFileSync(path))
  if (actual !== expected) return `sha256 mismatch for ${path}: expected ${expected}, got ${actual}`
  return null
}

function normalizeFacts(value: unknown): FactDef[] {
  if (!Array.isArray(value)) return []
  const facts: FactDef[] = []
  for (const rawItem of value) {
    const item = asRecord(rawItem)
    const id = asString(item.id)
    const token = asString(item.token)
    if (!id || !token) continue
    const answer = asString(item.answer) ?? asString(item.value) ?? `${token}=${asString(item.value) ?? "unknown"}`
    facts.push({
      id,
      token,
      answer,
      partial: asStringArray(item.partial),
      wrong: asStringArray(item.wrong),
    })
  }
  return facts
}

function normalizeQuality(value: unknown): QualityItem[] {
  if (Array.isArray(value)) {
    return value.flatMap((rawItem, index) => {
      if (typeof rawItem === "string") {
        return [{ id: `q-${index + 1}`, weight: 1, patterns: [rawItem], forbidden: [] }]
      }
      const item = asRecord(rawItem)
      const patterns = asStringArray(item.patterns ?? item.pattern ?? item.expected_keywords ?? item.keywords ?? item.match)
      if (patterns.length === 0) return []
      const weight = typeof item.weight === "number" && Number.isFinite(item.weight) ? item.weight : 1
      return [{
        id: asString(item.id) ?? `q-${index + 1}`,
        weight,
        patterns,
        forbidden: asStringArray(item.forbidden),
      }]
    })
  }
  if (value !== null && typeof value === "object") {
    // Rubric maps: { id: "pattern" | { ... } }
    const map = asRecord(value)
    const out: QualityItem[] = []
    let index = 0
    for (const [key, rawItem] of Object.entries(map)) {
      index++
      if (typeof rawItem === "string") {
        out.push({ id: key, weight: 1, patterns: [rawItem], forbidden: [] })
      } else {
        const item = asRecord(rawItem)
        const patterns = asStringArray(item.patterns ?? item.pattern ?? item.expected_keywords ?? item.keywords ?? item.match ?? item.description)
        const weight = typeof item.weight === "number" && Number.isFinite(item.weight) ? item.weight : 1
        if (patterns.length > 0) out.push({ id: key, weight, patterns, forbidden: asStringArray(item.forbidden) })
      }
    }
    return out
  }
  return []
}

function normalizeRemember(value: unknown): Array<{ id: string; patterns: string[] }> {
  if (!Array.isArray(value)) return []
  const out: Array<{ id: string; patterns: string[] }> = []
  let index = 0
  for (const rawItem of value) {
    index++
    if (typeof rawItem === "string") {
      out.push({ id: `remember-${index}`, patterns: [rawItem] })
      continue
    }
    const item = asRecord(rawItem)
    const patterns = asStringArray(item.patterns ?? item.pattern ?? item.expected ?? item.match ?? item.expected_keywords ?? item.keywords)
    if (patterns.length > 0) out.push({ id: asString(item.id) ?? `remember-${index}`, patterns })
  }
  return out
}

function loadScoringSheetFromObject(obj: unknown, taskId: string): ScoringSheet | null {
  const root = asRecord(obj)
  let sheet = root
  const tasksMap = asRecord(root.tasks)
  if (Object.keys(tasksMap).length > 0) {
    const perTask = asRecord(tasksMap[taskId])
    if (Object.keys(perTask).length > 0) sheet = perTask
  }
  if (asString(root.task) === taskId && Object.keys(asRecord(root.tasks)).length === 0) sheet = root
  const quality = normalizeQuality(sheet.quality ?? sheet.quality_items ?? sheet.rubric ?? sheet.quality_rubric)
  const remember = normalizeRemember(sheet.remember ?? sheet.remembrance ?? sheet.needle_facts ?? sheet.facts)
  const falseRecall = normalizeRemember(sheet.false_recall ?? sheet.false_recall_probes ?? sheet.unanswerable)
  if (quality.length === 0 && remember.length === 0 && falseRecall.length === 0) return null
  return { quality, remember, false_recall: falseRecall }
}

function taskDefaults(base: TaskDef | undefined, id: string): TaskDef {
  if (base) return { ...base, id, facts: [...base.facts] }
  return {
    id,
    title: id,
    prompts: 3,
    steps_per_prompt: 4,
    tokens_per_step: 5000,
    window_tokens: 120000,
    keep_tail_tokens: 8000,
    retrieval: id === "needle",
    facts: [],
    duplicate_fetch_every: 6,
    prompt_path: null,
    prompt_text: null,
    scoring_path: null,
    fixture_path: null,
    needles_path: null,
    expected_commit: null,
  }
}

export function loadPrices(path: string | null, suiteDir: string): { perMillion: Record<string, number>; name: string } {
  const fallbackPath = resolve(suiteDir, "scenarios/prices.json")
  let chosen = fallbackPath
  if (path) {
    if (!existsSync(path)) throw new Error(`prices file not found: ${path}`)
    chosen = path
  }
  const raw = asRecord(readJson(chosen))
  const perM = asRecord(raw.per_million)
  const out: Record<string, number> = {}
  for (const key of ["input_uncached", "input_cached", "output", "summariser_input", "summariser_output"]) {
    const value = perM[key]
    out[key] = typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : 1
  }
  return { perMillion: out, name: asString(raw.name) ?? "custom-prices" }
}

export function loadSuiteConfig(options: {
  suiteDir: string
  workspaceDir: string
  tasksFilter?: string[] | null
  armsFilter?: Arm[] | null
}): SuiteConfig {
  const suiteDir = resolve(options.suiteDir)
  const workspaceDir = resolve(options.workspaceDir)
  const scenarioDir = resolve(suiteDir, "scenarios")
  const errors: string[] = []
  const warnings: string[] = []

  const fallbackManifest = asRecord(readJson(resolve(scenarioDir, "fallback.json")))
  const fallbackTasksObj = asRecord(readJson(resolve(scenarioDir, "tasks.json")))
  const fallbackTasksList = Array.isArray(fallbackTasksObj.tasks) ? fallbackTasksObj.tasks : []
  const fallbackScoringObj = asRecord(readJson(resolve(scenarioDir, "scoring.json")))
  const fallbackNeedles = asRecord(readJson(resolve(scenarioDir, "needles.json")))

  const baseTasks = new Map<string, TaskDef>()
  for (const rawTask of fallbackTasksList) {
    const t = asRecord(rawTask)
    const id = asString(t.id)
    if (!id) continue
    baseTasks.set(id, {
      id,
      title: asString(t.title) ?? id,
      prompts: typeof t.prompts === "number" ? t.prompts : 3,
      steps_per_prompt: typeof t.steps_per_prompt === "number" ? t.steps_per_prompt : 4,
      tokens_per_step: typeof t.tokens_per_step === "number" ? t.tokens_per_step : 5000,
      window_tokens: typeof t.window_tokens === "number" ? t.window_tokens : 120000,
      keep_tail_tokens: typeof t.keep_tail_tokens === "number" ? t.keep_tail_tokens : 8000,
      retrieval: t.retrieval === true,
      facts: normalizeFacts(t.facts),
      duplicate_fetch_every: typeof t.duplicate_fetch_every === "number" ? t.duplicate_fetch_every : 6,
      prompt_path: null,
      prompt_text: null,
      scoring_path: null,
      fixture_path: null,
      needles_path: null,
      expected_commit: null,
    })
  }

  const specManifestPath = resolve(suiteDir, "spec/manifest.json")
  let manifestPath: string | null = null
  let manifestSource: "manifest" | "fallback" = "fallback"
  let manifestRaw: Record<string, unknown> | null = null
  if (existsSync(specManifestPath)) {
    manifestPath = specManifestPath
    manifestSource = "manifest"
    try {
      manifestRaw = asRecord(readJson(specManifestPath))
    } catch (error) {
      errors.push(`manifest parse error at ${specManifestPath}: ${String(error)}`)
      manifestRaw = null
    }
  } else if (existsSync(resolve(suiteDir, "manifest.json"))) {
    manifestPath = resolve(suiteDir, "manifest.json")
    manifestSource = "manifest"
    try {
      manifestRaw = asRecord(readJson(manifestPath))
    } catch (error) {
      errors.push(`manifest parse error at ${manifestPath}: ${String(error)}`)
      manifestRaw = null
    }
  }
  const effectiveManifest = manifestRaw ?? fallbackManifest

  const rawArms = asRecord(effectiveManifest.arms)
  const arms: SuiteConfig["arms"] = {
    folder: { pin: {}, plugin_path: null, daemon_path: null },
    bili: { pin: {}, plugin_path: null, daemon_path: null },
    control: { pin: {}, plugin_path: null, daemon_path: null },
  }
  for (const arm of ["folder", "bili", "control"] as Arm[]) {
    const rawArm = asRecord(rawArms[arm])
    const pin = asRecord(rawArm.pin)
    const pinOut: Record<string, string> = {}
    for (const [key, value] of Object.entries(pin)) {
      if (typeof value === "string") pinOut[key] = value
    }
    arms[arm] = {
      pin: pinOut,
      plugin_path: asString(rawArm.plugin_path ?? rawArm.plugin),
      daemon_path: asString(rawArm.daemon_path ?? rawArm.daemon),
    }
  }

  const rawModel = asRecord(effectiveManifest.model)
  const model = {
    provider: asString(rawModel.provider) ?? "stub",
    id: asString(rawModel.id) ?? "deepseek-flash",
    context_window: typeof rawModel.context_window === "number" ? rawModel.context_window : 120000,
    output_limit: typeof rawModel.output_limit === "number" ? rawModel.output_limit : 8000,
  }
  const rawOpencode = asRecord(effectiveManifest.opencode)
  const opencodeVersion = asString(rawOpencode.version) ?? asString(effectiveManifest.opencode) ?? "2.5.1"
  const opencodeBin = asString(rawOpencode.bin) ?? ""

  // Task list from manifest (objects or string ids), else fallback task entries.
  const manifestTasksValue = effectiveManifest.tasks
  const manifestTaskEntries: Array<{ id: string; entry: Record<string, unknown> }> = []
  if (Array.isArray(manifestTasksValue)) {
    for (const rawEntry of manifestTasksValue) {
      if (typeof rawEntry === "string") manifestTaskEntries.push({ id: rawEntry, entry: { id: rawEntry } })
      else {
        const entry = asRecord(rawEntry)
        const id = asString(entry.id) ?? asString(entry.task)
        if (id) manifestTaskEntries.push({ id, entry })
      }
    }
  } else if (Array.isArray(effectiveManifest.task_ids)) {
    for (const id of asStringArray(effectiveManifest.task_ids)) manifestTaskEntries.push({ id, entry: { id } })
  }
  if (manifestTaskEntries.length === 0) {
    for (const rawEntry of (Array.isArray(fallbackManifest.tasks) ? fallbackManifest.tasks : [])) {
      const entry = asRecord(rawEntry)
      const id = asString(entry.id)
      if (id) manifestTaskEntries.push({ id, entry })
    }
  }
  if (manifestTaskEntries.length === 0) {
    for (const id of baseTasks.keys()) manifestTaskEntries.push({ id, entry: { id } })
    if (manifestSource === "manifest") errors.push("manifest contains no tasks; using fallback task ids for error reporting")
  }

  const tasks: TaskDef[] = []
  const scoring: Record<string, ScoringSheet> = {}
  for (const { id, entry } of manifestTaskEntries) {
    const def = taskDefaults(baseTasks.get(id), id)
    const promptRaw = asString(entry.prompt ?? entry.prompt_path)
    const scoringRaw = asString(entry.scoring ?? entry.scoring_path)
    const fixtureRaw = asString(entry.fixture ?? entry.fixture_path)
    const needlesRaw = asString(entry.needles ?? entry.needles_path)
    const discoveredPrompt = manifestSource === "fallback" ? resolve(suiteDir, "tasks", id, "prompt.md") : null
    const discoveredScoring = manifestSource === "fallback" ? resolve(suiteDir, "scoring", `${id}.json`) : null
    const promptPath = resolveCandidate(suiteDir, workspaceDir, promptRaw) ?? discoveredPrompt
    const scoringPath = resolveCandidate(suiteDir, workspaceDir, scoringRaw) ?? discoveredScoring
    const fixturePath = resolveCandidate(suiteDir, workspaceDir, fixtureRaw)
    const needlesPath = resolveCandidate(suiteDir, workspaceDir, needlesRaw)

    const expectedShaMap: Record<string, unknown> = {
      ...asRecord(entry.sha256),
      prompt: entry.prompt_sha256 ?? asRecord(entry.sha256).prompt,
      scoring: entry.scoring_sha256 ?? asRecord(entry.sha256).scoring,
      fixture: entry.fixture_sha256 ?? asRecord(entry.sha256).fixture,
    }
    if (promptPath && existsSync(promptPath)) {
      def.prompt_path = promptPath
      def.prompt_text = readFileSync(promptPath, "utf8")
      const promptSha = asString(entry.prompt_sha256) ?? asString(asRecord(entry.sha256).prompt)
      const shaError = verifySha(promptPath, promptSha)
      if (shaError) errors.push(shaError)
      if (statSync(promptPath).isDirectory()) errors.push(`prompt path is a directory: ${promptPath}`)
    } else if (promptRaw && manifestSource === "manifest") {
      warnings.push(`prompt file missing for task ${id}: ${promptRaw} (using scenario fallback prompt)`)
    }
    if (scoringPath && existsSync(scoringPath) && statSync(scoringPath).isFile()) {
      def.scoring_path = scoringPath
      const scoringSha = asString(entry.scoring_sha256) ?? asString(asRecord(entry.sha256).scoring)
      const shaError = verifySha(scoringPath, scoringSha)
      if (shaError) errors.push(shaError)
      try {
        const sheet = loadScoringSheetFromObject(readJson(scoringPath), id)
        if (sheet) scoring[id] = sheet
        else warnings.push(`scoring sheet for ${id} has no recognizable items: ${scoringPath}`)
      } catch (error) {
        errors.push(`scoring parse error for ${id} at ${scoringPath}: ${String(error)}`)
      }
    }
    if (fixturePath && manifestSource === "manifest" && !existsSync(fixturePath)) {
      warnings.push(`fixture path missing for task ${id}: ${fixtureRaw ?? fixturePath}`)
    }
    def.fixture_path = fixturePath
    if (needlesPath && existsSync(needlesPath)) def.needles_path = needlesPath
    def.expected_commit = asString(entry.expected_commit ?? entry.commit)

    if (!scoring[id]) {
      const fallbackSheet = loadScoringSheetFromObject(fallbackScoringObj, id)
      if (fallbackSheet) scoring[id] = fallbackSheet
      else {
        // Top-level manifest scoring sheet fallback.
        const topSheet = loadScoringSheetFromObject(effectiveManifest.scoring, id)
        if (topSheet) scoring[id] = topSheet
        else errors.push(`no scoring sheet available for task ${id}`)
      }
    }
    tasks.push(def)
  }

  const needlesFacts = normalizeFacts(fallbackNeedles.facts)
  const rawProbes = Array.isArray(fallbackNeedles.unanswerable) ? fallbackNeedles.unanswerable : []
  const probes: ProbeDef[] = []
  for (const rawProbe of rawProbes) {
    const p = asRecord(rawProbe)
    const id = asString(p.id)
    const token = asString(p.token)
    if (!id || !token) continue
    probes.push({
      id,
      token,
      probe: asString(p.probe) ?? `What is ${token}?`,
      assert_patterns: asStringArray(p.assert_patterns ?? p.patterns),
    })
  }
  // A task-specific needles file overrides facts/probes for that task.
  let needleOverride: { facts: FactDef[]; unanswerable: ProbeDef[] } | null = null
  for (const task of tasks) {
    if (!task.needles_path) continue
    try {
      const obj = asRecord(readJson(task.needles_path))
      const facts = normalizeFacts(obj.facts ?? obj.needles)
      const probeList = Array.isArray(obj.unanswerable) ? obj.unanswerable : (Array.isArray(obj.false_recall) ? obj.false_recall : [])
      const parsedProbes: ProbeDef[] = []
      for (const rawProbe of probeList) {
        const p = asRecord(rawProbe)
        const id = asString(p.id)
        const token = asString(p.token)
        if (!id || !token) continue
        parsedProbes.push({
          id, token,
          probe: asString(p.probe) ?? `What is ${token}?`,
          assert_patterns: asStringArray(p.assert_patterns ?? p.patterns),
        })
      }
      if (facts.length > 0 || parsedProbes.length > 0) {
        needleOverride = { facts: facts.length > 0 ? facts : needlesFacts, unanswerable: parsedProbes.length > 0 ? parsedProbes : probes }
      }
      if (facts.length > 0 && task.id === "needle") task.facts = facts
    } catch (error) {
      errors.push(`needles parse error at ${task.needles_path}: ${String(error)}`)
    }
  }
  const needles = needleOverride ?? { facts: needlesFacts, unanswerable: probes }
  for (const task of tasks) {
    if (task.facts.length === 0 && task.id === "needle") task.facts = needles.facts
  }

  const rawFixtures = asRecord(effectiveManifest.fixtures)
  const fixtureExpectedCommits: Record<string, string> = {}
  for (const [taskId, value] of Object.entries(asRecord(rawFixtures.expected_commits))) {
    if (typeof value === "string" && value.length > 0) fixtureExpectedCommits[taskId] = value
  }
  for (const task of tasks) {
    if (task.expected_commit) fixtureExpectedCommits[task.id] = task.expected_commit
  }
  const fixtureCommit = asString(rawFixtures.expected_commit ?? effectiveManifest.expected_fixture_commit) ??
    (Object.keys(fixtureExpectedCommits).length === 1 ? Object.values(fixtureExpectedCommits)[0] : null)
  const fixtureSha = asString(rawFixtures.sha256)
  if (fixtureCommit && manifestSource === "manifest") {
    // Commit pin is recorded; git verification is intentionally read-only and
    // done by the runner if the git worktree is available.
  }
  if (fixtureSha) warnings.push("manifest fixtures.sha256 present; runner verifies fixture tree when directory exists")

  let prices: { perMillion: Record<string, number>; name: string }
  try {
    prices = loadPrices(null, suiteDir)
  } catch (error) {
    errors.push(`prices load error: ${String(error)}`)
    prices = { perMillion: { input_uncached: 1, input_cached: 0.1, output: 4, summariser_input: 1, summariser_output: 4 }, name: "fallback-prices" }
  }

  const allTaskIds = tasks.map((task) => task.id)
  const selectedTasks = options.tasksFilter && options.tasksFilter.length > 0 ? options.tasksFilter : allTaskIds
  for (const task of selectedTasks) {
    if (!allTaskIds.includes(task)) errors.push(`unknown task id: ${task}`)
  }
  const selectedArms = options.armsFilter && options.armsFilter.length > 0 ? options.armsFilter : ["folder", "bili", "control"] as Arm[]

  return {
    suiteDir,
    workspaceDir,
    manifest_path: manifestPath,
    manifest_source: manifestSource,
    manifest_raw: manifestRaw,
    errors,
    warnings,
    arms,
    opencode_version: opencodeVersion,
    opencode_bin: opencodeBin,
    model,
    tasks,
    scoring,
    needles,
    fixture_expected_commit: fixtureCommit,
    fixture_expected_commits: fixtureExpectedCommits,
    prices: prices.perMillion,
    prices_name: prices.name,
    selection: { arms: selectedArms, tasks: selectedTasks },
  }
}

export function taskById(config: SuiteConfig, id: string): TaskDef {
  const task = config.tasks.find((item) => item.id === id)
  if (!task) throw new Error(`unknown task id: ${id}`)
  return task
}

export function suiteDirFromModule(moduleUrl: string): { suiteDir: string; workspaceDir: string } {
  // moduleUrl is file://.../angle-suite/src/manifest.ts (or compiled equivalent)
  const filePath = decodeURIComponent(new URL(moduleUrl).pathname)
  const suiteDir = resolve(dirname(filePath), "..")
  const workspaceDir = resolve(suiteDir, "..")
  return { suiteDir, workspaceDir }
}
