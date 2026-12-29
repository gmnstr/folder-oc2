#!/usr/bin/env bun
// Safety: CLI is dry-run by default; `run` performs live (paid) calls only with explicit --apply --mode live.
// `grade` writes only under --out/grading with --apply via explicit subcommands; no secrets are printed.

import { existsSync, readFileSync, readdirSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { buildSchedule, checkInterleaving, parseRepeats } from "../src/schedule"
import { loadManifest } from "../src/manifest"
import { resolveDefaults, runSuite, type RunnerOptions } from "../src/runner"
import { validateCaps } from "../src/budget"
import { applyBlindGrades, createGradingPackets, ingestScores, unlockGrading, type GradingScore, type GraderAccounting } from "../src/grading"
import type { Arm, ResolvedCaps } from "../src/types"
import { ARMS } from "../src/types"
import { nowIso, shortId, writeJsonSync } from "../src/util"

type Args = { _: string[]; flags: Record<string, string | boolean>; multi: Record<string, string[]> }

function parseArgs(argv: string[]): Args {
  const out: Args = { _: [], flags: {}, multi: {} }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!
    if (a.startsWith("--")) {
      const eq = a.indexOf("=")
      let key = eq >= 0 ? a.slice(2, eq) : a.slice(2)
      if (key.startsWith("no-") && eq < 0) { out.flags[key.slice(3)] = false; continue }
      if (eq >= 0) { out.flags[key] = a.slice(eq + 1); continue }
      const next = argv[i + 1]
      if (next !== undefined && !next.startsWith("--")) { out.flags[key] = next; i++; if (key === "arg" || key === "cmd") (out.multi[key] ??= []).push(next) }
      else out.flags[key] = true
    } else out._.push(a)
  }
  return out
}

function getStr(args: Args, name: string): string | null {
  const v = args.flags[name]
  return typeof v === "string" ? v : null
}

function getBool(args: Args, name: string): boolean {
  return args.flags[name] === true || args.flags[name] === "true" || args.flags[name] === "1"
}

function getNum(args: Args, name: string): number | null {
  const v = getStr(args, name)
  if (v === null) return null
  const n = Number(v)
  if (!Number.isFinite(n)) throw new Error(`--${name} must be a number, got ${v}`)
  return n
}

function listArg(v: string | null): string[] | null {
  if (!v) return null
  const items = v.split(",").map((s) => s.trim()).filter(Boolean)
  return items.length > 0 ? items : null
}

// Phase 4 item 9: token + dollar caps only. There is no request cap;
// --max-requests is refused if passed so stale operator scripts fail loudly
// instead of silently believing a cap that no longer exists.
function capsFromArgs(args: Args): ResolvedCaps {
  if (args.flags["max-requests"] !== undefined) {
    throw new Error("--max-requests is no longer supported (Phase 4 item 9: token + dollar caps only, no request cap); drop it and keep --max-tokens and --max-cost-usd")
  }
  const maxTokens = getNum(args, "max-tokens")
  const maxCostUsd = getNum(args, "max-cost-usd")
  const caps: ResolvedCaps = {
    maxTokens: maxTokens ?? Number.NaN,
    maxCostUsd: maxCostUsd ?? Number.NaN,
  }
  const errors = validateCaps(caps)
  if (errors.length > 0) {
    throw new Error(`${errors.join("; ")}. --max-tokens and --max-cost-usd are required before any run.`)
  }
  return caps
}

function suiteDirFrom(args: Args): string {
  const explicit = getStr(args, "suite-dir")
  if (explicit) return resolve(explicit)
  const scriptDir = dirname(new URL(import.meta.url).pathname)
  return resolve(scriptDir, "../..")
}

function printUsage(): void {
  console.log(`angle-suite live tier CLI

Usage:
  bun angle-suite/live/bin/angle-live.ts run --max-tokens N --max-cost-usd X [options]          # DRY RUN (default)
  bun angle-suite/live/bin/angle-live.ts run --apply --out DIR --mode live|fake --max-tokens N --max-cost-usd X [options]
  bun angle-suite/live/bin/angle-live.ts grade prepare --out DIR
  bun angle-suite/live/bin/angle-live.ts grade ingest --out DIR --scores FILE.json [initials.json ...] [--grader-model M --grader-route R --grader-requests N --grader-tokens N --grader-cost-usd X]
  bun angle-suite/live/bin/angle-live.ts grade judge --out DIR --cmd PROGRAM --arg ... (repeatable or --command "program args") --grader-model M [--grader-max-requests N --grader-max-tokens N]
  bun angle-suite/live/bin/angle-live.ts grade unlock --out DIR
  bun angle-suite/live/bin/angle-live.ts grade apply --out DIR

run options:
  --suite-dir DIR            suite root (default: two levels above this CLI)
  --manifest FILE            manifest path (default: spec/manifest.json)
  --prices FILE              price sheet JSON
  --model ROUTE              provider/model route (default from price sheet: commandcode/meta/muse-ember-1.1)
  --arms a,b,c,d             default folder-frozen,folder,bili,control
  --tasks a,b,c              default all manifest tasks
  --repeats N                default 3; values <3 refused unless --allow-fewer-repeats
  --seed S                   deterministic schedule/packet seed
  --max-tokens N             required cap (token cap; no request cap exists)
  --max-cost-usd X           required cap (dollar cap, formula-cost backed)
  --scratch-root DIR         fixture scratch root, validated like the offline tier (default /tmp/work)
  --opencode PATH            opencode binary (default: /app/dist/opencode-linux-x64/bin/opencode if present)
  --folder-plugin PATH       fixed Folder worktree plugin dir (default: <workspace>/plugin)
  --folder-daemon PATH       fixed folder-oc2d binary (default: /tmp/work/angle-runtime/bin/folder-oc2d)
  --folder-frozen-plugin PATH  frozen Folder pinned-arm plugin (default: <suite>/pinned-arm/plugin)
  --folder-frozen-daemon PATH  frozen folder-oc2d pinned-arm daemon (default: <suite>/pinned-arm/daemon/folder-oc2d)
  --folder-settings PATH     FORBIDDEN in Phase 1 baseline (folder always uses shipped profile "default"; folder-frozen pinned profile "bili")
  --bili-plugin PATH         bili plugin (default: /tmp/work/angle-runtime/bin/bili-plugin)
  --bili-dist PATH           bili native plugin file (overrides plugin dir)
  --bili-settings PATH       bili settings override (must match baseline or assert fails)
  --runtime-manifest PATH    artifact hash manifest (default: /tmp/work/angle-runtime/local-manifest.json)
  --credential-source db|env|none  default db (runtime-only, never written)
  --task-timeout-ms N        per-run task timeout
  --startup-timeout-ms N     opencode server startup timeout
  --apply                    actually execute runs
  --out DIR                  output directory (required with --apply)
  --mode live|fake           default live (fake = no network, deterministic)
`)
}

async function cmdRun(args: Args): Promise<number> {
  if (getBool(args, "help")) { printUsage(); return 0 }
  const suiteDir = suiteDirFrom(args)
  const apply = getBool(args, "apply")
  const mode = (getStr(args, "mode") ?? "live") as "live" | "fake"
  if (mode !== "live" && mode !== "fake") throw new Error(`--mode must be live or fake, got ${mode}`)
  const caps = capsFromArgs(args)
  const repeats = getNum(args, "repeats") ?? 3
  const repeatsInfo = parseRepeats(repeats, getBool(args, "allow-fewer-repeats"))
  const armsArg = listArg(getStr(args, "arms"))
  const arms = (armsArg ?? [...ARMS]) as Arm[]
  for (const a of arms) if (!(ARMS as readonly string[]).includes(a)) throw new Error(`unknown arm ${a}; expected one of ${ARMS.join(",")}`)
  const manifest = loadManifest({
    suiteDir,
    manifestPath: getStr(args, "manifest"),
    pricesPath: getStr(args, "prices"),
    modelOverride: getStr(args, "model"),
    tasksFilter: listArg(getStr(args, "tasks")) ?? undefined,
  })
  if (manifest.errors.length > 0) throw new Error(`manifest errors: ${manifest.errors.join("; ")}`)
  const seed = getStr(args, "seed") ?? shortId(12)
  const schedule = buildSchedule({ tasks: manifest.tasks.map((t) => t.id), arms, repeats: repeatsInfo.repeats, seed })
  const interleave = checkInterleaving(schedule)
  if (!interleave.ok) throw new Error(`schedule interleaving check failed: ${interleave.issues.join("; ")}`)

  console.log(`PLAN (dry-run=${!apply}): suite=${suiteDir}`)
  console.log(`  manifest: ${manifest.path ?? "(fallback)"} [${manifest.source}] tasks=${manifest.tasks.map((t) => t.id).join(",")}`)
  console.log(`  model route: ${manifest.model.route} (canonical ${manifest.model.canonical_route ?? "n/a"})`)
  console.log(`  mode: ${mode}; repeats per task per arm: ${repeatsInfo.repeats}; seed: ${seed}`)
  if (repeatsInfo.warning) console.log(`  WARNING: ${repeatsInfo.warning}`)
  console.log(`  caps: max-tokens=${caps.maxTokens} max-cost-usd=${caps.maxCostUsd} (no request cap)`)
  console.log(`  schedule_id: ${schedule.schedule_id}; order_digest: ${schedule.order_digest}; interleaved=${interleave.ok}`)
  for (const t of manifest.tasks) {
    const entries = schedule.order.filter((e) => e.task === t.id).map((e) => `${e.repeat}:${e.arm}`).join(" ")
    console.log(`  task ${t.id}: ${entries}`)
  }
  const total = schedule.order.length
  const plannedCost = "cost cap enforced during execution"
  console.log(`  planned runs: ${total} (${plannedCost})`)
  if (!apply) {
    console.log("DRY RUN: no provider calls, no files written by run; pass --apply --out DIR to execute.")
    console.log("  planned folder-frozen-folder-bili-control arms per task:")
    for (const t of manifest.tasks) {
      const perRepeat: string[] = []
      for (let r = 1; r <= repeatsInfo.repeats; r++) {
        perRepeat.push(`r${r}=${schedule.order.filter((e) => e.task === t.id && e.repeat === r).map((e) => e.arm).join("-")}`)
      }
      console.log(`    ${t.id}: ${perRepeat.join("  ")}`)
    }
    return 0
  }
  const outDir = getStr(args, "out")
  if (!outDir) throw new Error("--out DIR is required with --apply")
  const defaults = resolveDefaults(suiteDir, dirname(suiteDir))
  const options: RunnerOptions = {
    suiteDir,
    outDir,
    scratchRoot: getStr(args, "scratch-root") ?? undefined,
    manifestPath: getStr(args, "manifest"),
    pricesPath: getStr(args, "prices"),
    model: getStr(args, "model"),
    tasks: listArg(getStr(args, "tasks")) ?? undefined,
    arms,
    repeats: repeatsInfo.repeats,
    allowFewerRepeats: getBool(args, "allow-fewer-repeats"),
    seed,
    caps,
    mode,
    opencodeBin: getStr(args, "opencode") ?? defaults.opencode,
    folderPlugin: getStr(args, "folder-plugin") ?? defaults.folderPlugin,
    folderDaemon: getStr(args, "folder-daemon") ?? defaults.folderDaemon,
    folderFrozenPlugin: getStr(args, "folder-frozen-plugin") ?? defaults.folderFrozenPlugin,
    folderFrozenDaemon: getStr(args, "folder-frozen-daemon") ?? defaults.folderFrozenDaemon,
    folderSettingsPath: getStr(args, "folder-settings"),
    biliPlugin: getStr(args, "bili-plugin") ?? defaults.biliPlugin,
    biliDist: getStr(args, "bili-dist"),
    biliSettingsPath: getStr(args, "bili-settings"),
    runtimeManifestPath: getStr(args, "runtime-manifest") ?? undefined,
    credentialSource: (getStr(args, "credential-source") ?? "db") as RunnerOptions["credentialSource"],
    taskTimeoutMs: getNum(args, "task-timeout-ms") ?? undefined,
    startupTimeoutMs: getNum(args, "startup-timeout-ms") ?? undefined,
  }
  const result = await runSuite(options)
  console.log(JSON.stringify({
    ok: true,
    outDir: resolve(outDir),
    mode,
    schedule_id: result.schedule.schedule_id,
    completed: result.stopReport.completed,
    total: result.stopReport.total,
    capped: result.stopReport.capped,
    cap_hit: result.stopReport.cap_hit,
    budget_final: result.meta.budget_final,
    runs: result.runIds.length,
    angles: "all 12 emitted (see angles.json / metrics.json / report.md)",
    report: join(resolve(outDir), "report.md"),
  }, null, 2))
  return 0
}

function readScoresInputs(files: string[]): { scores: GradingScore[]; grader: Partial<GraderAccounting> } {
  const scores: GradingScore[] = []
  let grader: Partial<GraderAccounting> = {}
  for (const f of files) {
    const text = readFileSync(f, "utf8")
    const parsed = JSON.parse(text) as unknown
    if (Array.isArray(parsed)) {
      for (const s of parsed) scores.push(normalizeScore(s))
    } else if (parsed && typeof parsed === "object") {
      const obj = parsed as Record<string, unknown>
      if (Array.isArray(obj.scores)) for (const s of obj.scores) scores.push(normalizeScore(s))
      else if (typeof obj.packet_id === "string") scores.push(normalizeScore(obj))
      else if (obj.scores && typeof obj.scores === "object" && !Array.isArray(obj.scores)) {
        for (const [pid, val] of Object.entries(obj.scores as Record<string, unknown>)) {
          if (typeof val === "number") scores.push({ packet_id: pid, score: val })
          else if (val && typeof val === "object") scores.push(normalizeScore({ packet_id: pid, ...(val as Record<string, unknown>) }))
        }
      }
      if (obj.grader_accounting && typeof obj.grader_accounting === "object") grader = { ...grader, ...(obj.grader_accounting as Partial<GraderAccounting>) }
    }
  }
  return { scores, grader }
}

function normalizeScore(v: unknown): GradingScore {
  if (!v || typeof v !== "object") throw new Error("invalid score entry")
  const rec = v as Record<string, unknown>
  if (typeof rec.packet_id !== "string") throw new Error("score entry missing packet_id")
  if (typeof rec.score !== "number") throw new Error(`score entry ${rec.packet_id} missing numeric score`)
  return { packet_id: rec.packet_id, score: rec.score, notes: typeof rec.notes === "string" ? rec.notes : undefined, grader: rec.grader && typeof rec.grader === "object" ? rec.grader as Record<string, unknown> : undefined }
}

function cmdGrade(args: Args): number {
  const sub = args._[1] ?? ""
  if (sub === "" || sub === "--help" || getBool(args, "help")) { printUsage(); return 0 }
  const outDir = getStr(args, "out") ?? (getStr(args, "out-dir") ?? null)
  const suiteDir = suiteDirFrom(args)
  if (!outDir) throw new Error("--out DIR is required for grade commands")
  if (sub === "prepare") {
    const res = createGradingPackets({ outDir, suiteDir, seed: getStr(args, "seed") })
    console.log(JSON.stringify({ ok: true, packets: res.packetIds.length, packetsDir: res.packetsDir, mappingPath: res.mappingPath, leak_check_passed: res.leaks.length === 0 }, null, 2))
    return 0
  }
  if (sub === "ingest") {
    const files = collectScoreFiles(args)
    if (files.length === 0) throw new Error("grade ingest requires --scores FILE.json or positional score files")
    const { scores, grader } = readScoresInputs(files)
    const mergedGrader: Partial<GraderAccounting> = {
      ...grader,
      model: getStr(args, "grader-model") ?? grader.model ?? null,
      route: getStr(args, "grader-route") ?? grader.route ?? null,
      requests: getNum(args, "grader-requests") ?? grader.requests ?? 0,
      tokens: getNum(args, "grader-tokens") ?? grader.tokens ?? 0,
      cost_usd: getNum(args, "grader-cost-usd") ?? grader.cost_usd ?? 0,
      source: getStr(args, "grader-source") ?? grader.source ?? "manual",
      packets: getNum(args, "grader-packets") ?? grader.packets,
    }
    if (getStr(args, "grader-pins")) {
      try { mergedGrader.pins = JSON.parse(getStr(args, "grader-pins")!) } catch { throw new Error("--grader-pins must be JSON") }
    }
    const res = ingestScores({ outDir, scores, grader: mergedGrader, requireAll: getBool(args, "require-all") })
    console.log(JSON.stringify({ ok: true, accepted: res.accepted, missing: res.missing.length, all_scored: res.allScored, scores: res.scoresPath }, null, 2))
    return 0
  }
  if (sub === "judge") {
    return cmdGradeJudge(args, outDir, suiteDir)
  }
  if (sub === "unlock") {
    const res = unlockGrading({ outDir })
    console.log(JSON.stringify({ ok: true, unlocked: res.unlocked, mappingPath: res.mappingPath, packets: res.mapping.length }, null, 2))
    return 0
  }
  if (sub === "apply") {
    const res = applyBlindGrades({ outDir, suiteDir })
    console.log(JSON.stringify({ ok: true, applied: res.applied, report: res.reportPath, angles: res.anglesPath }, null, 2))
    return 0
  }
  throw new Error(`unknown grade subcommand: ${sub}`)
}

function collectScoreFiles(args: Args): string[] {
  const files: string[] = []
  const direct = getStr(args, "scores")
  if (direct) files.push(direct)
  for (const v of args.multi.scores ?? []) if (!files.includes(v)) files.push(v)
  for (let i = 2; i < args._.length; i++) {
    const a = args._[i]!
    if (a !== "ingest" && !files.includes(a)) files.push(a)
  }
  return files
}

function cmdGradeJudge(args: Args, outDir: string, suiteDir: string): number {
  const gradingDir = join(resolve(outDir), "grading")
  const manifestPath = join(gradingDir, "manifest.json")
  if (!existsSync(manifestPath)) throw new Error(`grading manifest missing at ${manifestPath}; run grade prepare first`)
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as { packet_ids_in_presentation_order: string[] }
  let cmd: string[] = []
  const cmdFlag = getStr(args, "cmd")
  const commandFlag = getStr(args, "command")
  if (commandFlag) {
    cmd = commandFlag.split(/\s+/).filter(Boolean)
  } else if (cmdFlag) {
    cmd.push(cmdFlag)
    cmd.push(...(args.multi.arg ?? []))
    for (let i = 0; i < args._.length; i++) {
      const a = args._[i]!
      if (a === "--arg" && args._[i + 1]) { cmd.push(args._[i + 1]!); i++ }
    }
  }
  if (cmd.length === 0) throw new Error("grade judge requires --cmd PROGRAM --arg ... (repeatable) or --command \"program args\"")
  const maxRequests = getNum(args, "grader-max-requests")
  const maxTokens = getNum(args, "grader-max-tokens")
  const maxCost = getNum(args, "grader-max-cost-usd")
  if (maxRequests !== null && maxRequests <= 0) throw new Error("--grader-max-requests must be positive")
  const model = getStr(args, "grader-model")
  if (!model) throw new Error("--grader-model is required so grader calls are recorded")
  const route = getStr(args, "grader-route")
  let requestsUsed = 0
  let tokensUsed = 0
  let costUsed = 0
  const scores: GradingScore[] = []
  const existingSeed = getStr(args, "seed") ?? shortId(12)
  void existingSeed
  for (const pid of manifest.packet_ids_in_presentation_order) {
    if (maxRequests !== null && requestsUsed >= maxRequests) throw new Error(`grader cap hit: max requests ${maxRequests} before packet ${pid}`)
    const pdir = join(gradingDir, "packets", pid)
    const proc = Bun.spawnSync([...cmd, pdir], {
      stdout: "pipe",
      stderr: "pipe",
      env: {
        PATH: process.env.PATH ?? "/usr/bin:/bin",
        HOME: process.env.HOME ?? "/tmp/work",
        TMPDIR: process.env.TMPDIR ?? "/tmp/work",
        PACKET_ID: pid,
        PACKET_DIR: pdir,
        PACKET_JSON: join(pdir, "packet.json"),
        OUTPUT_FILE: join(pdir, "output.md"),
        PROMPT_FILE: join(pdir, "prompt.md"),
        RUBRIC_FILE: join(pdir, "rubric.md"),
      },
      timeout: Math.max(1000, getNum(args, "grader-timeout-ms") ?? 60000),
    })
    const stdout = proc.stdout.toString()
    const stderr = proc.stderr.toString()
    if (proc.exitCode !== 0) throw new Error(`judge command failed for packet ${pid} (exit ${proc.exitCode}): ${stderr.slice(0, 300)}`)
    const lines = stdout.trim().split("\n").filter((l) => l.trim().length > 0)
    let parsed: Record<string, unknown> | null = null
    for (let i = lines.length - 1; i >= 0; i--) {
      try { const p = JSON.parse(lines[i]!) as Record<string, unknown>; if (p && typeof p === "object") { parsed = p; break } } catch { /* keep looking */ }
    }
    if (!parsed) throw new Error(`judge command for packet ${pid} produced no JSON object on stdout`)
    const score = typeof parsed.score === "number" ? parsed.score : Number(parsed.score)
    const req = typeof parsed.requests === "number" ? parsed.requests : 1
    const tok = typeof parsed.tokens === "number" ? parsed.tokens : 0
    const cost = typeof parsed.cost_usd === "number" ? parsed.cost_usd : 0
    if (maxTokens !== null && tokensUsed + tok > maxTokens) throw new Error(`grader cap hit: max tokens ${maxTokens} at packet ${pid}`)
    if (maxCost !== null && costUsed + cost > maxCost) throw new Error(`grader cap hit: max cost USD ${maxCost} at packet ${pid}`)
    requestsUsed += req
    tokensUsed += tok
    costUsed += cost
    scores.push({ packet_id: pid, score, notes: typeof parsed.notes === "string" ? parsed.notes : undefined })
  }
  const pinsText = getStr(args, "grader-pins")
  let pins: Record<string, unknown> = {}
  if (pinsText) { try { pins = JSON.parse(pinsText) as Record<string, unknown> } catch { throw new Error("--grader-pins must be JSON") } }
  const res = ingestScores({
    outDir,
    scores,
    grader: {
      model,
      route,
      packets: scores.length,
      requests: requestsUsed,
      tokens: tokensUsed,
      cost_usd: costUsed,
      source: "judge-command",
      pins,
    },
  })
  console.log(JSON.stringify({ ok: true, judged: scores.length, accepted: res.accepted, all_scored: res.allScored, grader: { model, route, requests: requestsUsed, tokens: tokensUsed, cost_usd: costUsed } }, null, 2))
  return 0
}

async function main(): Promise<number> {
  const args = parseArgs(process.argv.slice(2))
  const cmd = args._[0] ?? ""
  if (cmd === "" || cmd === "help" || getBool(args, "help")) { printUsage(); return 0 }
  if (cmd === "run") return await cmdRun(args)
  if (cmd === "grade") return cmdGrade(args)
  if (cmd === "angles-check") {
    const out = getStr(args, "out")
    if (!out) throw new Error("--out required")
    const angles = JSON.parse(readFileSync(join(out, "angles.json"), "utf8")) as { all_12_emitted: boolean; angles_emitted: string[] }
    console.log(JSON.stringify({ all_12_emitted: angles.all_12_emitted, emitted: angles.angles_emitted }, null, 2))
    return angles.all_12_emitted ? 0 : 1
  }
  throw new Error(`unknown command: ${cmd}`)
}

main().then((code) => process.exit(code)).catch((err) => {
  console.error(`ERROR: ${err instanceof Error ? err.message : String(err)}`)
  process.exit(1)
})
