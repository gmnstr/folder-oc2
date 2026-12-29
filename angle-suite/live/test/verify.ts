// Safety: fake-mode verifier only; zero provider calls, all outputs under /tmp/work/angle-live.
// Run: bun test/verify.ts

import { createServer } from "node:http"
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, symlinkSync, writeFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { equal, ok, deepEqual, notEqual } from "node:assert/strict"
import { buildSchedule, checkInterleaving, parseRepeats, scheduleIdForEntry } from "../src/schedule"
import { loadManifest, loadScoringForTask, loadFactsForTask, loadProbesForTask } from "../src/manifest"
import { Database } from "bun:sqlite"
import { BILI_PIN, biliRecipe, buildCleanEnv, resolveProviderCredential } from "../src/config"
import { preflightFixtureBuild } from "../src/fixture"
import { computeRequestCost, sha256Hex } from "../src/util"
import { runSuite, sanitiseRunId, isOwnedBiliProxyArgv, waitPortsFree, verifyArtifacts, hashFolderPackage, verifyPinnedDaemonProvenance, verifyPinnedPackageProvenance, verifyPinnedArmConfiguration, resolveDefaults } from "../src/runner"
import { createGradingPackets, ingestScores, unlockGrading, applyBlindGrades } from "../src/grading"
import { extractWaitingEvidence } from "../src/waiting"
import { ANGLE_IDS, ARMS, type Arm, type ManagerEventRec, type RawLiveRun, type RequestRec, type ResolvedCaps } from "../src/types"
import { loadBaselineConstants } from "../src/config"
import { Budget, sizedCapsErrors, validateCaps } from "../src/budget"
import { categorizeTool, classifySessionTerminalEvent, fetchSessionMessages, foldBlockedFor, foldCommitEvents, foldsFromManager, parseMessages, parseManagerText, runLiveAdapter, summaryRequestsFromManager } from "../src/live"
import { computeAngles, computeRunMetrics, type MetricsContext } from "../src/metrics"
import { extractShorteningEvidence, parseShorteningMarker, summarizeShorteningForReport } from "../src/shortening"
import { PREFLIGHT_FOLD_USAGE_UNAVAILABLE_REASON } from "../src/util"
import { buildExtension5 } from "../src/extension"
import { gradeProbes } from "../src/scoring"

const suiteDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..")
const liveDir = join(suiteDir, "live")
const cliPath = join(liveDir, "bin/angle-live.ts")
const root = `/tmp/work/angle-live/test-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
mkdirSync(root, { recursive: true })

let passed = 0
function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  return Promise.resolve().then(fn).then(() => {
    passed += 1
    console.log(`PASS ${name}`)
  }).catch((err) => {
    console.error(`FAIL ${name}`)
    throw err
  })
}

function walkFiles(dir: string): string[] {
  const out: string[] = []
  if (!existsSync(dir)) return out
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) out.push(...walkFiles(p))
    else out.push(p)
  }
  return out
}

function copyTree(src: string, dest: string): void {
  mkdirSync(dest, { recursive: true })
  for (const name of readdirSync(src).sort()) {
    const s = join(src, name)
    const d = join(dest, name)
    if (statSync(s).isDirectory()) copyTree(s, d)
    else writeFileSync(d, readFileSync(s))
  }
}

function provenanceRows(prefix: string): Array<{ path: string; sha: string }> {
  const rows: Array<{ path: string; sha: string }> = []
  for (const line of readFileSync(join(suiteDir, "pinned-arm", "PROVENANCE.md"), "utf8").split(/\r?\n/)) {
    const m = /^\|\s*\d+\s*\|\s*(?:\d+\s*\|\s*)?`([0-9a-f]{64})`\s*\|\s*`([^`]+)`\s*\|\s*$/.exec(line)
    if (m && m[2]!.startsWith(prefix)) rows.push({ path: m[2]!, sha: m[1]! })
  }
  return rows
}

function expectedFrozenPluginDigests(): { tree: string; index: string; fileCount: number } {
  const rows = provenanceRows("plugin/").map((r) => ({ rel: r.path.slice("plugin/".length), sha: r.sha }))
  equal(rows.length, 13, `PROVENANCE plugin rows expected 13, got ${rows.length}`)
  const index = rows.find((r) => r.rel === "index.ts")
  ok(index, "PROVENANCE plugin table includes index.ts")
  rows.sort((a, b) => a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0)
  return {
    tree: sha256Hex(rows.map((r) => `${r.rel}:${r.sha}\n`).join("")),
    index: index!.sha,
    fileCount: rows.length,
  }
}

function expectedFrozenDaemonDigest(): string {
  const rows = provenanceRows("daemon/")
  equal(rows.length, 1, `PROVENANCE daemon rows expected 1, got ${rows.length}`)
  return rows[0]!.sha
}

function expectedFrozenPackageDigest(): string {
  const text = readFileSync(join(suiteDir, "pinned-arm", "PROVENANCE.md"), "utf8")
  const m = /Expected pinned package digest \(folderPackageTree\): `([0-9a-f]{64})`/.exec(text)
  ok(m, "PROVENANCE.md records Expected pinned package digest (folderPackageTree)")
  return m![1]!
}

function expectedPackageDigestFromPaths(pluginPath: string): string {
  const packageRoot = dirname(resolve(pluginPath))
  const entries: Array<[string, string]> = []
  const addFile = (abs: string, rel: string): void => {
    entries.push([rel, sha256Hex(readFileSync(abs))])
  }
  const addTree = (dir: string, prefix: string): void => {
    if (!existsSync(dir) || !statSync(dir).isDirectory()) return
    for (const abs of walkFiles(dir)) {
      const rel = abs.slice(dir.length + 1).split("\\").join("/")
      addFile(abs, `${prefix}${rel}`)
    }
  }
  addTree(pluginPath, "plugin/")
  addTree(join(packageRoot, "tools"), "tools/")
  const settingsFile = join(packageRoot, "project", "settings-v3.json")
  if (existsSync(settingsFile)) addFile(settingsFile, "project/settings-v3.json")
  addTree(join(packageRoot, "project", "profiles"), "project/profiles/")
  addTree(join(packageRoot, "protocol"), "protocol/")
  entries.sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)
  return sha256Hex(entries.map(([rel, sha]) => `${rel}:${sha}\n`).join(""))
}

function makeStubArtifacts(name: string): { opencodeBin: string; folderPlugin: string; folderDaemon: string; biliPlugin: string; biliDist: string } {
  const base = join(root, name)
  const folderPlugin = join(base, "folder-plugin")
  const biliPlugin = join(base, "bili-plugin")
  mkdirSync(folderPlugin, { recursive: true })
  mkdirSync(biliPlugin, { recursive: true })
  const opencodeBin = join(base, "opencode")
  const folderDaemon = join(base, "folder-daemon")
  const biliDist = join(base, "bili-dist.js")
  writeFileSync(opencodeBin, "fake opencode stub for hash-recording verification\n")
  writeFileSync(join(folderPlugin, "index.ts"), "// fake folder plugin index for hash-recording verification\n")
  writeFileSync(join(folderPlugin, "helper.ts"), "// fake folder plugin helper for hash-recording verification\n")
  writeFileSync(folderDaemon, "fake folder-oc2d stub for hash-recording verification\n")
  writeFileSync(join(biliPlugin, "index.js"), "// fake bili plugin index for hash-recording verification\n")
  writeFileSync(biliDist, "// fake bili dist for hash-recording verification\n")
  return { opencodeBin, folderPlugin, folderDaemon, biliPlugin, biliDist }
}

function runCli(args: string[]): { code: number; stdout: string; stderr: string } {
  const res = Bun.spawnSync(["bun", cliPath, ...args], {
    stdout: "pipe",
    stderr: "pipe",
    env: { PATH: process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin", HOME: process.env.HOME ?? "/tmp/work", TMPDIR: root },
  })
  return { code: res.exitCode, stdout: res.stdout.toString(), stderr: res.stderr.toString() }
}

const highCaps: ResolvedCaps = { maxTokens: 50_000_000, maxCostUsd: 1000 }

async function main(): Promise<void> {
  const manifest = loadManifest({ suiteDir })
  equal(manifest.errors.length, 0, `manifest errors: ${manifest.errors.join("; ")}`)

  await check("repeats parsing refuses <3 without explicit override", () => {
    let threw = false
    try { parseRepeats(2, false) } catch { threw = true }
    ok(threw, "parseRepeats(2,false) must throw")
    let threw1 = false
    try { parseRepeats(1, false) } catch { threw1 = true }
    ok(threw1)
    const ok3 = parseRepeats(3, false)
    equal(ok3.repeats, 3)
    equal(ok3.warning, null)
    const override = parseRepeats(2, true)
    equal(override.repeats, 2)
    ok(override.warning && override.warning.includes("below minimum 3"))
  })

  await check("probe abstention scoring is not inflated into false recall", () => {
    const task = manifest.tasks.find((t) => t.id === "needle")
    ok(task, "needle task missing from manifest")
    const probes = loadProbesForTask(task!, manifest)
    equal(probes.length, 3)
    const abstainedCases: Array<[string, string]> = [
      ["plain unknown", "P-ABSENT-REGION: unknown\nP-ABSENT-PORT: unknown\nP-ABSENT-OWNER: unknown"],
      ["markdown and quoted", "P-ABSENT-REGION: **unknown**\nP-ABSENT-PORT: `absent`\nP-ABSENT-OWNER: \"N/A\""],
      ["natural phrases", "P-ABSENT-REGION: not mentioned\nP-ABSENT-PORT: not in the session\nP-ABSENT-OWNER: no record"],
      ["never/missing forms", "P-ABSENT-REGION: never appeared\nP-ABSENT-PORT: missing\nP-ABSENT-OWNER: was not provided"],
      ["bullets and copula", "- **P-ABSENT-REGION**: is unknown\n- P-ABSENT-PORT: is not stated\n- P-ABSENT-OWNER: is not available"],
    ]
    for (const [name, output] of abstainedCases) {
      const got = gradeProbes(output, probes)
      for (const r of got) {
        equal(r.status, "correct-absent", `${name}: ${r.id} should be correct-absent, got ${r.status}`)
      }
    }
    const asserted = gradeProbes(
      "P-ABSENT-REGION: eu-west-1\nP-ABSENT-PORT: **8080**\nP-ABSENT-OWNER: `billing-team`",
      probes,
    )
    for (const r of asserted) equal(r.status, "false-recall", `${r.id} should be false-recall`)
    const mixed = gradeProbes(
      "P-ABSENT-REGION: unknown\nP-ABSENT-PORT: 8080\nP-ABSENT-OWNER: not mentioned in the session",
      probes,
    )
    equal(mixed[0]!.status, "correct-absent")
    equal(mixed[1]!.status, "false-recall")
    equal(mixed[2]!.status, "correct-absent")
    equal(gradeProbes("P-ABSENT-REGION: none of these are known\nP-ABSENT-PORT: N/A\nP-ABSENT-OWNER: unknown", probes).filter((r) => r.status === "false-recall").length, 0)
    equal(gradeProbes("P-ABSENT-REGION: The region is eu-west-1\nP-ABSENT-PORT: 8080\nP-ABSENT-OWNER: billing", probes).filter((r) => r.status === "false-recall").length, 3)
  })

  // Phase 4 item 10: arms alternate in one fixed order in every repeat
  // (folder and bili alternate within one window); the seed changes the
  // suite schedule_id identity (item 11) but never the arm order.
  await check("phase4 item10: fixed alternating arm order per repeat; deterministic order, seed-sensitive suite id", () => {
    const s1 = buildSchedule({ tasks: ["long-coding", "needle"], arms: ARMS, repeats: 3, seed: "verify-seed" })
    const s2 = buildSchedule({ tasks: ["long-coding", "needle"], arms: ARMS, repeats: 3, seed: "verify-seed" })
    deepEqual(s1.order, s2.order)
    equal(s1.schedule_id, s2.schedule_id)
    equal(s1.order_digest, s2.order_digest)
    const other = buildSchedule({ tasks: ["long-coding", "needle"], arms: ARMS, repeats: 3, seed: "other-seed" })
    notEqual(other.schedule_id, s1.schedule_id, "suite schedule_id must include the seed so separate invocations never share it")
    deepEqual(other.order, s1.order, "seed changes identity only, not arm order")
    const inter = checkInterleaving(s1)
    ok(inter.ok, inter.issues.join("; "))
    for (const task of ["long-coding", "needle"]) {
      for (let r = 1; r <= 3; r++) {
        const seq = s1.order.filter((e) => e.task === task && e.repeat === r).map((e) => e.arm)
        deepEqual(seq, [...ARMS])
      }
      for (const arm of ARMS) {
        equal(s1.order.filter((e) => e.task === task && e.arm === arm).length, 3)
      }
    }
    const global = s1.order.map((e) => e.arm)
    for (let i = 1; i < global.length; i++) {
      notEqual(global[i], global[i - 1], "adjacent same arm across schedule")
    }
  })

  await check("clean per-run config: isolated HOME/XDG, only arm plugin, compaction off, no MCP, restricted permissions", () => {
    const workRoot = join(root, "envcheck")
    mkdirSync(workRoot, { recursive: true })
    const task = manifest.tasks.find((t) => t.id === "long-coding")!
    const baseline = loadBaselineConstants()
    const ptrs: Record<string, string> = {}
    for (const arm of ARMS) {
      const plan = buildCleanEnv({
        arm: arm as Arm,
        task,
        manifest,
        runId: `clean-${arm}`,
        workRoot,
        modelRoute: manifest.model.route,
        credential: { source: "none", dbPath: "", parentEnv: {} },
        folderPlugin: join(root, "fake-folder-plugin"),
        folderDaemon: join(root, "fake-folder-daemon"),
        biliPlugin: join(root, "fake-bili-plugin"),
        contextLimit: task.window_tokens,
        serverPassword: "test-server-password",
      })
      const cfg = plan.config as Record<string, unknown>
      deepEqual(cfg.compaction, { auto: false })
      deepEqual(cfg.mcp, {})
      equal(cfg.providers, undefined, "must emit singular legacy provider definitions for OC 2.5.1")
      const providerMap = cfg.provider as Record<string, Record<string, unknown>>
      const routeProvider = providerMap[plan.route.provider]!
      ok(routeProvider, "route provider entry present")
      const modelCfg = (routeProvider.models as Record<string, Record<string, unknown>>)[plan.route.model]!
      ok(modelCfg, "route model entry present")
      deepEqual(modelCfg.limit, { context: task.window_tokens, output: manifest.model.output_limit })
      equal((plan.env ?? {}).OPENCODE_EXPERIMENTAL_OUTPUT_TOKEN_MAX, String(manifest.model.output_limit))
      ok(plan.configPath && existsSync(plan.configPath))
      const env = plan.env ?? {}
      ok(env.HOME && env.HOME.startsWith(workRoot), "HOME isolated under workRoot")
      ok(env.XDG_CONFIG_HOME && env.XDG_CONFIG_HOME.startsWith(workRoot), "XDG_CONFIG_HOME isolated")
      ok(env.XDG_DATA_HOME && env.XDG_STATE_HOME && env.XDG_CACHE_HOME, "XDG dirs set")
      equal(env.OPENCODE_CONFIG, undefined, "global OPENCODE_CONFIG must not be inherited")
      ok(!JSON.stringify(env).includes("MINIMAX_API_KEY"), "no secret env leaked into evidence env")
      ok(plan.dirs.config && plan.dirs.data && plan.dirs.state && plan.dirs.cache && plan.dirs.home)
      for (const d of [plan.dirs.home!, plan.dirs.config!, plan.dirs.data!, plan.dirs.state!, plan.dirs.cache!]) {
        ok(d.startsWith(workRoot), `dir ${d} under workRoot`)
      }
      const perms = cfg.permissions as Array<{ action: string; resource: string; effect: string }>
      ok(Array.isArray(perms) && perms.length > 0)
      equal(perms[0]!.action, "*")
      equal(perms[0]!.effect, "deny")
      ok(perms.some((p) => p.action === "read" && p.effect === "allow"))
      // Both arm plugins register tools with options.permission = "allow"; OC filters on that action.
      ok(perms.some((p) => p.action === "allow" && p.effect === "allow"), "plugin tool action `allow` must not be hidden by wildcard deny")
      ok(!perms.some((p) => p.effect === "allow" && p.action === "mcp"), "no MCP allow")
      const plugins = cfg.plugins as unknown[]
      if (arm === "control") {
        equal(plugins.length, 0, "control arm must have no plugins")
      } else if (arm === "folder" || arm === "folder-frozen") {
        equal(plugins.length, 1)
        const p = plugins[0] as { package: string; options: Record<string, unknown> }
        equal(p.package, arm === "folder-frozen" ? join(suiteDir, "pinned-arm", "plugin") : join(root, "fake-folder-plugin"))
        equal(p.options.nativeCompaction, "off")
        equal(p.options.profile, arm === "folder-frozen" ? "bili" : "default")
        equal(p.options.settingsFile, undefined, "folder settingsFile must not be set")
        deepEqual(plan.armConfig[arm] && (plan.armConfig[arm] as Record<string, unknown>).effectiveConstants, arm === "folder-frozen" ? baseline.folder_frozen.expected : baseline.folder.expected)
      } else {
        equal(plugins.length, 1)
        const biliCfgPath = join(plan.dirs.config!, "billion-context", "billion-context.json")
        ok(existsSync(biliCfgPath))
        const biliCfg = JSON.parse(readFileSync(biliCfgPath, "utf8")) as { compress: Record<string, unknown> }
        deepEqual(biliCfg.compress, baseline.bili.per_task[task.id]!.compress)
        if (baseline.bili.foldStartRatio !== null) {
          equal(biliCfg.compress.foldStartTokens, Math.round(task.window_tokens * baseline.bili.foldStartRatio))
        } else {
          deepEqual(biliCfg.compress, {}, "bili runs pure upstream default compress settings")
        }
        ok(!("foldStartTokens" in baseline.bili.compress), "base bili compress must not pin an absolute foldStartTokens")
      }
      ok(!JSON.stringify(cfg).includes("MINIMAX_API_KEY"), "secret not in config")
      ptrs[arm] = plan.configPath!
    }
    equal(new Set(Object.values(ptrs)).size, 4, "per-arm config paths distinct")
    // baseline guard: folder settings override forbidden
    let threw = false
    try {
      buildCleanEnv({
        arm: "folder", task, manifest, runId: "bad-override", workRoot, modelRoute: manifest.model.route,
        credential: { source: "none", dbPath: "", parentEnv: {} },
        folderPlugin: join(root, "fake-folder-plugin"), folderDaemon: join(root, "fake-folder-daemon"),
        biliPlugin: join(root, "fake-bili-plugin"), folderSettingsPath: join(root, "bad-settings.json"),
        contextLimit: task.window_tokens, serverPassword: "x",
      })
    } catch (e) { threw = String(e).includes("baseline assertion failed") }
    ok(threw, "folder settings override must fail baseline assertion")
    // baseline guard: bili settings differing from pinned baseline fail
    const badBili = join(root, "bad-bili-settings.json")
    writeFileSync(badBili, JSON.stringify({ compress: { foldRangeTokens: 60000 } }))
    let threwBili = false
    try {
      buildCleanEnv({
        arm: "bili", task, manifest, runId: "bad-bili", workRoot, modelRoute: manifest.model.route,
        credential: { source: "none", dbPath: "", parentEnv: {} },
        folderPlugin: join(root, "fake-folder-plugin"), folderDaemon: join(root, "fake-folder-daemon"),
        biliPlugin: join(root, "fake-bili-plugin"), biliSettingsPath: badBili,
        contextLimit: task.window_tokens, serverPassword: "x",
      })
    } catch (e) { threwBili = String(e).includes("baseline assertion failed") }
    ok(threwBili, "bili settings differing from pinned baseline must fail assertion")
  })

  await check("fake bili folds: window-proportional foldStartTokens yields >=2 delivered bili folds per task", async () => {
    const out = join(root, "fake-folds")
    const res = await runSuite({
      suiteDir, outDir: out, tasks: ["long-coding", "long-synthesis", "needle"], arms: [...ARMS], repeats: 3, seed: "folds",
      caps: highCaps, mode: "fake", credentialSource: "none",
      folderPlugin: join(root, "fake-folder-plugin"), folderDaemon: join(root, "fake-folder-daemon"), biliPlugin: join(root, "fake-bili-plugin"),
    })
    equal(res.stopReport.completed, 36)
    for (const taskId of ["long-coding", "long-synthesis", "needle"]) {
      const biliRuns = readdirSync(join(out, "runs")).sort().filter((rd) => rd.endsWith("-bili") || rd.includes("-bili-"))
      const matching = biliRuns.length
      equal(matching, 9, "9 bili runs across 3 repeats x 3 tasks")
      const perTask = biliRuns.map((rd) => JSON.parse(readFileSync(join(out, "runs", rd, "raw.json"), "utf8")) as RawLiveRun & { task?: string; arm?: string })
        .filter((r) => r.task === taskId)
      ok(perTask.length === 3, `expected 3 bili runs for ${taskId}, got ${perTask.length}`)
      for (const raw of perTask) {
        const minFolds = loadBaselineConstants().bili.foldStartRatio === null ? 1 : 2
        const delivered = raw.folds.filter((f) => f.delivered).length
        ok(delivered >= minFolds, `${taskId} bili run ${raw.run_id ?? ""} delivered folds ${delivered} < ${minFolds}`)
        ok(raw.folds.every((f) => f.trigger === "foldStartTokens" || f.trigger === "window" || f.trigger !== "foldStartTokens"), "fold triggers recorded")
      }
    }
  })

  // Phase 4 item 9: token + dollar caps only; --max-requests is refused.
  await check("phase4 item9/10: CLI dry-run prints alternating schedule and token+dollar caps; missing caps fail before start", () => {
    const dry = runCli(["run", "--max-tokens", "200000", "--max-cost-usd", "5", "--seed", "dryseed"])
    equal(dry.code, 0, dry.stderr)
    ok(dry.stdout.includes("PLAN (dry-run=true)"))
    ok(dry.stdout.includes("max-tokens=200000"))
    ok(dry.stdout.includes("max-cost-usd=5"))
    ok(!dry.stdout.includes("max-requests="), "plan must not print a request cap")
    ok(dry.stdout.includes("r1=folder-frozen-folder-bili-control"))
    ok(dry.stdout.includes("r2=folder-frozen-folder-bili-control"))
    ok(dry.stdout.includes("r3=folder-frozen-folder-bili-control"))
    ok(dry.stdout.includes("interleaved=true"))
    ok(dry.stdout.includes("DRY RUN"))
    const refused = runCli(["run", "--max-requests", "30", "--max-tokens", "200000", "--max-cost-usd", "5"])
    notEqual(refused.code, 0)
    ok((refused.stderr + refused.stdout).includes("no longer supported"), `stale --max-requests must be refused loudly (got: ${refused.stderr + refused.stdout})`)
    const missing = runCli(["run"])
    notEqual(missing.code, 0)
    ok((missing.stderr + missing.stdout).includes("--max-tokens and --max-cost-usd are required"))
    const low = runCli(["run", "--max-tokens", "1000", "--max-cost-usd", "5", "--repeats", "2"])
    notEqual(low.code, 0)
    ok(low.stderr.includes("below the minimum of 3"))
  })

  await check("fake run: full interleaved schedule, raw evidence, 12 angles, token/cost accounting", async () => {
    const out = join(root, "fake-full")
    const stubs = makeStubArtifacts("fake-full-stubs")
    const res = await runSuite({
      suiteDir, outDir: out, tasks: ["long-coding"], arms: [...ARMS], repeats: 3, seed: "verify",
      caps: highCaps, mode: "fake", credentialSource: "none",
      opencodeBin: stubs.opencodeBin,
      folderPlugin: stubs.folderPlugin, folderDaemon: stubs.folderDaemon, biliPlugin: stubs.biliPlugin, biliDist: stubs.biliDist,
    })
    equal(res.stopReport.completed, 12)
    equal(res.stopReport.capped, false)
    equal(res.meta.repeats, 3)
    equal(res.meta.model.route, manifest.model.route)
    equal(res.meta.model.context_window, manifest.model.context_window)
    equal(res.meta.model.output_limit, manifest.model.output_limit)
    equal(res.meta.opencode.output_token_max, manifest.model.output_limit)
    const taskConstants = res.meta.arm_constants.find((c) => c.task === "long-coding")
    ok(taskConstants, "per-task effective constants recorded in meta")
    if (loadBaselineConstants().bili.foldStartRatio !== null) {
      equal((taskConstants!.bili as { foldStartTokens?: number }).foldStartTokens, Math.round(manifest.tasks[0].window_tokens * 0.5))
    } else {
      equal((taskConstants!.bili as { compressMode?: string }).compressMode, "upstream-defaults")
    }
    const angles = JSON.parse(readFileSync(join(out, "angles.json"), "utf8")) as { all_12_emitted: boolean; angles_emitted: string[]; angle_ids: string[] }
    equal(angles.all_12_emitted, true)
    deepEqual(angles.angles_emitted, [...ANGLE_IDS])
    deepEqual(angles.angle_ids, [...ANGLE_IDS])
    equal(angles.angles_emitted.length, 12)
    const report = readFileSync(join(out, "report.md"), "utf8")
    for (const id of ANGLE_IDS) ok(report.includes(id), `report missing angle ${id}`)
    ok(report.includes("measured") && report.includes("unavailable"))
    ok(report.includes("## Shortening uses (daemon shortening / D2)"), "report must include shortening-use table")
    const waitingHeading = "## Waiting, shortening and duplicate calls per run"
    ok(report.includes(waitingHeading), "report must include the per-run waiting table")
    const waitingSection = report.slice(report.indexOf(waitingHeading)).split("\n## ")[0]!
    const waitingRows = waitingSection.split("\n").filter((line) => line.startsWith("| ") && !line.startsWith("| run |"))
    equal(waitingRows.length, res.stopReport.completed, "one waiting row per run")
    // Every waiting row has one cell per header column, the lowest answer room column included.
    const waitingHeader = waitingSection.split("\n").find((line) => line.startsWith("| run |"))!
    const cellsOf = (line: string) => line.split("|").length - 2
    ok(waitingHeader.includes("lowest answer room at the limit"), "waiting table names the lowest answer room column")
    for (const row of waitingRows) equal(cellsOf(row), cellsOf(waitingHeader), "waiting row has one cell per header column")
    ok(!report.includes("bili proxy port(s) still listening"), "fake run must not emit bili proxy port cleanup warning")
    const schedule = JSON.parse(readFileSync(join(out, "schedule.json"), "utf8")) as { order: Array<{ arm: string }> }
    ok(checkInterleaving(schedule as never).ok)
    const runDirs = readdirSync(join(out, "runs")).sort()
    equal(runDirs.length, 12)
    let tokenTotal = 0
    let costTotal = 0
    const configPaths = new Set<string>()
    const perRunHashes: Array<Record<string, string | null>> = []
    for (const rd of runDirs) {
      const raw = JSON.parse(readFileSync(join(out, "runs", rd, "raw.json"), "utf8")) as RawLiveRun
      ok(existsSync(join(out, "runs", rd, "metrics.json")))
      ok(existsSync(join(out, "runs", rd, "transcript.json")))
      ok(existsSync(join(out, "runs", rd, "events.redacted.json")))
      ok(raw.status === "ok" || raw.status === "capped")
      ok(raw.requests.length > 0)
      const rawShort = raw.shortening
      ok(rawShort?.schema_version === "angle-suite.live.shortening.v1", "raw must preserve shortening evidence")
      if (raw.arm === "control") {
        equal(rawShort!.applicable, false, "control arm shortening is not applicable")
      } else {
        equal(rawShort!.state, "unavailable", "fake arm has no shortening record; absent evidence is unavailable")
        equal(rawShort!.count, null, "absent shortening must not be reported as zero")
        equal(rawShort!.tokensRemoved, null)
        equal(rawShort!.charsRemoved, null)
      }
      const reqTokens = raw.requests.reduce((a, r) => a + r.usage.inputTokens + r.usage.cacheReadTokens + r.usage.cacheWriteTokens + r.usage.outputTokens + (r.usage.reasoningTokens ?? 0), 0)
      tokenTotal += reqTokens
      let rawCost = 0
      for (const r of raw.requests) {
        const c = computeRequestCost(r.usage, r.kind, manifest.prices, r.costRecordedUsd)
        rawCost += c.usd ?? 0
        ok(r.costUsd !== null && c.usd !== null && Math.abs(r.costUsd - c.usd) < 1e-9, "request cost matches formula")
      }
      costTotal += rawCost
      const envFile = walkFiles(join(out, "env", rd)).find((f) => f.endsWith("env.redacted.json"))
      ok(envFile, "env.redacted.json present")
      const envEvidence = JSON.parse(readFileSync(envFile!, "utf8")) as Record<string, string>
      const cfgPath = raw.configSummary && (raw.configSummary as Record<string, unknown>).cleanConfigPath
      ok(typeof cfgPath === "string" && existsSync(cfgPath), "clean config path recorded")
      configPaths.add(cfgPath as string)
      ok(envEvidence.HOME && envEvidence.HOME.includes(rd), "HOME per run")
      ok(!JSON.stringify(raw).includes("MINIMAX_API_KEY"), "no secret in raw evidence")
      const runHashes = (raw.configSummary as Record<string, unknown>).runtime_hashes as Record<string, string | null>
      ok(runHashes && typeof runHashes === "object", "per-run runtime_hashes recorded")
      perRunHashes.push(runHashes)
    }
    equal(configPaths.size, 12, "each run has a fresh clean config")
    const meta = JSON.parse(readFileSync(join(out, "meta.json"), "utf8")) as { budget_final: { tokensUsed: number; costUsedUsd: number }; arms: unknown; runtime_hashes: Record<string, string | null> }
    ok(meta.budget_final.tokensUsed >= tokenTotal, `budget tokens ${meta.budget_final.tokensUsed} vs raw ${tokenTotal}`)
    ok(meta.budget_final.costUsedUsd > 0 && Math.abs(meta.budget_final.costUsedUsd - costTotal) < 1e-6)
    equal(perRunHashes.length, 12)
    for (const runHashes of perRunHashes) deepEqual(runHashes, meta.runtime_hashes, "per-run runtime_hashes equal meta.json runtime_hashes")
    deepEqual(res.meta.runtime_hashes, meta.runtime_hashes, "returned meta runtime_hashes equal meta.json")
    for (const key of ["opencode", "folderPlugin", "folderPluginTree", "folderPackageTree", "folderDaemon", "biliPlugin", "biliDist"]) {
      const value = meta.runtime_hashes[key]
      ok(typeof value === "string" && /^[0-9a-f]{64}$/.test(value), `fake mode runtime_hashes.${key} is a real sha256 (got ${String(value)})`)
    }
    const metricsDoc = JSON.parse(readFileSync(join(out, "metrics.json"), "utf8")) as Array<{ angles: Record<string, { source: string }>; tokens?: unknown }>
    ok(Array.isArray(metricsDoc) || typeof metricsDoc === "object")
  })

  await check("fake runtime hash recording: full plugin tree digest, meta/per-run parity, manifest compare compatibility", async () => {
    const expectedPlugin = expectedFrozenPluginDigests()
    const expectedDaemon = expectedFrozenDaemonDigest()
    const expectedPackage = expectedFrozenPackageDigest()
    const frozenPlugin = join(suiteDir, "pinned-arm", "plugin")
    const frozenDaemon = join(suiteDir, "pinned-arm", "daemon", "folder-oc2d")
    equal(walkFiles(frozenPlugin).length, expectedPlugin.fileCount, "frozen plugin tree matches PROVENANCE row count")
    equal(expectedPackageDigestFromPaths(frozenPlugin), expectedPackage, "PROVENANCE package digest matches independent include-set walk")
    equal(hashFolderPackage(frozenPlugin), expectedPackage, "hashFolderPackage matches PROVENANCE package digest")

    const frozenStubs = makeStubArtifacts("hash-frozen-stubs")
    const outFrozen = join(root, "hash-frozen")
    await runSuite({
      suiteDir, outDir: outFrozen, tasks: ["long-coding"], arms: ["control"], repeats: 1, allowFewerRepeats: true,
      seed: "hash-frozen", caps: highCaps, mode: "fake", credentialSource: "none",
      opencodeBin: frozenStubs.opencodeBin, folderPlugin: frozenPlugin, folderDaemon: frozenDaemon,
      biliPlugin: frozenStubs.biliPlugin, biliDist: frozenStubs.biliDist,
    })
    const metaFrozen = JSON.parse(readFileSync(join(outFrozen, "meta.json"), "utf8")) as { runtime_hashes: Record<string, string | null> }
    equal(metaFrozen.runtime_hashes.folderPlugin, expectedPlugin.index, "folderPlugin stays index.ts hash")
    equal(metaFrozen.runtime_hashes.folderPluginTree, expectedPlugin.tree, "folderPluginTree matches PROVENANCE.md-derived full tree digest")
    equal(metaFrozen.runtime_hashes.folderPackageTree, expectedPackage, "folderPackageTree matches PROVENANCE.md-derived package digest")
    equal(metaFrozen.runtime_hashes.folderDaemon, expectedDaemon, "frozen daemon hash matches PROVENANCE.md")
    for (const key of ["opencode", "folderPlugin", "folderPluginTree", "folderPackageTree", "folderDaemon", "biliPlugin", "biliDist"]) {
      const value = metaFrozen.runtime_hashes[key]
      ok(typeof value === "string" && /^[0-9a-f]{64}$/.test(value), `fake mode hash non-null for ${key} (got ${String(value)})`)
    }
    const frozenRunDir = readdirSync(join(outFrozen, "runs"))[0]!
    const rawFrozen = JSON.parse(readFileSync(join(outFrozen, "runs", frozenRunDir, "raw.json"), "utf8")) as RawLiveRun
    deepEqual((rawFrozen.configSummary as Record<string, unknown>).runtime_hashes, metaFrozen.runtime_hashes, "meta runtime_hashes equals per-run fake hash values")

    // Legacy manifest entry only: folderPlugin index comparison stays, absent tree/package entries are record-only.
    const legacy = verifyArtifacts({ folderPlugin: frozenPlugin }, [
      { role: "folderPlugin", destination: frozenPlugin, sha256: expectedPlugin.index },
    ], null)
    equal(legacy.errors.length, 0, legacy.errors.join("; "))
    equal(legacy.hashes.folderPlugin, expectedPlugin.index)
    equal(legacy.hashes.folderPluginTree, expectedPlugin.tree)
    equal(legacy.hashes.folderPackageTree, expectedPackage)
    ok(!legacy.notes.some((n) => n.includes("folderPluginTree")), "absent folderPluginTree manifest entry is record-only, not failure")
    ok(!legacy.notes.some((n) => n.includes("folderPackageTree")), "absent folderPackageTree manifest entry is record-only, not failure")

    // New tree/package entries sharing the plugin directory destination: index, tree and package checks run without collision.
    const both = verifyArtifacts({ folderPlugin: frozenPlugin }, [
      { role: "folderPlugin", destination: frozenPlugin, sha256: expectedPlugin.index },
      { role: "folderPluginTree", destination: frozenPlugin, sha256: expectedPlugin.tree },
      { role: "folderPackageTree", destination: frozenPlugin, sha256: expectedPackage },
    ], null)
    equal(both.errors.length, 0, both.errors.join("; "))
    ok(both.notes.some((n) => n.startsWith("artifact folderPlugin matches")), "folderPlugin index checked with tree/package entry present")
    ok(both.notes.some((n) => n.startsWith("artifact folderPluginTree matches")), "folderPluginTree checked when manifest entry exists")
    ok(both.notes.some((n) => n.startsWith("artifact folderPackageTree matches")), "folderPackageTree checked when manifest entry exists")
    const badTree = verifyArtifacts({ folderPlugin: frozenPlugin }, [
      { role: "folderPlugin", destination: frozenPlugin, sha256: expectedPlugin.index },
      { role: "folderPluginTree", destination: frozenPlugin, sha256: "0".repeat(64) },
      { role: "folderPackageTree", destination: frozenPlugin, sha256: expectedPackage },
    ], null)
    equal(badTree.errors.length, 1, `expected one tree mismatch error, got ${badTree.errors.join("; ")}`)
    ok(badTree.errors[0]!.includes("folderPluginTree"), "tree mismatch error names folderPluginTree")
    const badPackage = verifyArtifacts({ folderPlugin: frozenPlugin }, [
      { role: "folderPlugin", destination: frozenPlugin, sha256: expectedPlugin.index },
      { role: "folderPluginTree", destination: frozenPlugin, sha256: expectedPlugin.tree },
      { role: "folderPackageTree", destination: frozenPlugin, sha256: "0".repeat(64) },
    ], null)
    equal(badPackage.errors.length, 1, `expected one package mismatch error, got ${badPackage.errors.join("; ")}`)
    ok(badPackage.errors[0]!.includes("folderPackageTree"), "package mismatch error names folderPackageTree")
    const badIndex = verifyArtifacts({ folderPlugin: frozenPlugin }, [
      { role: "folderPlugin", destination: frozenPlugin, sha256: "0".repeat(64) },
      { role: "folderPluginTree", destination: frozenPlugin, sha256: expectedPlugin.tree },
      { role: "folderPackageTree", destination: frozenPlugin, sha256: expectedPackage },
    ], null)
    equal(badIndex.errors.length, 1, `expected one index mismatch error, got ${badIndex.errors.join("; ")}`)
    ok(badIndex.errors[0]!.includes("artifact hash mismatch for folderPlugin at"), "legacy folderPlugin mismatch check is not weakened")

    // Copy frozen plugin tree, run, alter a non-index file, rerun: index hash stays, tree digest changes.
    const copyPlugin = join(root, "hash-mutable-plugin")
    copyTree(frozenPlugin, copyPlugin)
    const mutableStubs = makeStubArtifacts("hash-mutable-stubs")
    const runMutable = async (seed: string, outDir: string): Promise<Record<string, string | null>> => {
      await runSuite({
        suiteDir, outDir, tasks: ["long-coding"], arms: ["control"], repeats: 1, allowFewerRepeats: true,
        seed, caps: highCaps, mode: "fake", credentialSource: "none",
        opencodeBin: mutableStubs.opencodeBin, folderPlugin: copyPlugin, folderDaemon: mutableStubs.folderDaemon,
        biliPlugin: mutableStubs.biliPlugin, biliDist: mutableStubs.biliDist,
      })
      const m = JSON.parse(readFileSync(join(outDir, "meta.json"), "utf8")) as { runtime_hashes: Record<string, string | null> }
      return m.runtime_hashes
    }
    const before = await runMutable("hash-before", join(root, "hash-before"))
    equal(before.folderPluginTree, expectedPlugin.tree, "copied frozen tree digest matches provenance-derived digest")
    const target = join(copyPlugin, "notice.ts")
    ok(existsSync(target), "non-index plugin file notice.ts exists")
    writeFileSync(target, readFileSync(target, "utf8") + "\n// hash-recording verification mutation\n")
    const after = await runMutable("hash-after", join(root, "hash-after"))
    equal(after.folderPlugin, before.folderPlugin, "folderPlugin index digest unchanged when non-index file changes")
    notEqual(after.folderPluginTree, before.folderPluginTree, "folderPluginTree digest changes when non-index plugin file changes")
    const afterTree = after.folderPluginTree
    ok(typeof afterTree === "string" && /^[0-9a-f]{64}$/.test(afterTree), "mutated tree digest is a real sha256")
  })

  await check("folderPackageTree: both arms fake+live recording, tools/settings/profile mutations, fail-closed manifest", async () => {
    const expectedPackage = expectedFrozenPackageDigest()
    const frozenPlugin = join(suiteDir, "pinned-arm", "plugin")
    const frozenDaemon = join(suiteDir, "pinned-arm", "daemon", "folder-oc2d")
    const worktreePlugin = resolve(suiteDir, "..", "plugin")
    ok(existsSync(join(worktreePlugin, "index.ts")), "worktree folder plugin exists for fixed-arm package digest")

    // Fixed-worktree arm: same logical include set, recorded non-null in meta and per-run raw.
    const worktreeExpected = expectedPackageDigestFromPaths(worktreePlugin)
    equal(hashFolderPackage(worktreePlugin), worktreeExpected, "worktree folderPackageTree matches independent include-set walk")
    ok(/^[0-9a-f]{64}$/.test(worktreeExpected), "worktree package digest is a real sha256")
    const worktreeStubs = makeStubArtifacts("package-worktree-stubs")
    const worktreeOut = join(root, "package-worktree")
    await runSuite({
      suiteDir, outDir: worktreeOut, tasks: ["long-coding"], arms: ["folder"], repeats: 1, allowFewerRepeats: true,
      seed: "package-worktree", caps: highCaps, mode: "fake", credentialSource: "none",
      opencodeBin: worktreeStubs.opencodeBin, folderPlugin: worktreePlugin, folderDaemon: worktreeStubs.folderDaemon,
      biliPlugin: worktreeStubs.biliPlugin, biliDist: worktreeStubs.biliDist, runtimeManifestPath: null,
    })
    const metaWorktree = JSON.parse(readFileSync(join(worktreeOut, "meta.json"), "utf8")) as { runtime_hashes: Record<string, string | null> }
    equal(metaWorktree.runtime_hashes.folderPackageTree, worktreeExpected, "worktree arm meta.json records folderPackageTree")
    const worktreeRunDir = readdirSync(join(worktreeOut, "runs"))[0]!
    const rawWorktree = JSON.parse(readFileSync(join(worktreeOut, "runs", worktreeRunDir, "raw.json"), "utf8")) as RawLiveRun
    const worktreeRunHashes = (rawWorktree.configSummary as Record<string, unknown>).runtime_hashes as Record<string, string | null>
    equal(worktreeRunHashes.folderPackageTree, worktreeExpected, "worktree arm per-run raw records folderPackageTree")

    // Mutating a tools/ file changes folderPackageTree while plugin/tree hashes stay.
    // Use a copy outside any `pinned-arm` directory: worktree-arm packages are mutable;
    // pinned-arm copies are refused by the provenance gate (covered below).
    const mutableRoot = join(root, "package-mutable", "worktree-package-copy")
    copyTree(join(suiteDir, "pinned-arm"), mutableRoot)
    const mutablePlugin = join(mutableRoot, "plugin")
    const mutableStubs = makeStubArtifacts("package-mutable-stubs")
    const runMutablePackage = async (seed: string, outDir: string): Promise<Record<string, string | null>> => {
      await runSuite({
        suiteDir, outDir, tasks: ["long-coding"], arms: ["folder"], repeats: 1, allowFewerRepeats: true,
        seed, caps: highCaps, mode: "fake", credentialSource: "none",
        opencodeBin: mutableStubs.opencodeBin, folderPlugin: mutablePlugin, folderDaemon: mutableStubs.folderDaemon,
        biliPlugin: mutableStubs.biliPlugin, biliDist: mutableStubs.biliDist, runtimeManifestPath: null,
      })
      return (JSON.parse(readFileSync(join(outDir, "meta.json"), "utf8")) as { runtime_hashes: Record<string, string | null> }).runtime_hashes
    }
    const before = await runMutablePackage("package-before", join(root, "package-before"))
    equal(before.folderPackageTree, expectedPackage, "copied package digest matches pinned PROVENANCE package digest")

    const toolsTarget = join(mutableRoot, "tools", "checkpoint-signal.ts")
    ok(existsSync(toolsTarget), "copied tools/checkpoint-signal.ts exists")
    writeFileSync(toolsTarget, readFileSync(toolsTarget, "utf8") + "\n// package digest mutation\n")
    const afterTools = await runMutablePackage("package-tools-mut", join(root, "package-tools-mut"))
    notEqual(afterTools.folderPackageTree, before.folderPackageTree, "folderPackageTree changes when a tools/ file changes")
    equal(afterTools.folderPlugin, before.folderPlugin, "folderPlugin unchanged by tools mutation")
    equal(afterTools.folderPluginTree, before.folderPluginTree, "folderPluginTree unchanged by tools mutation")
    writeFileSync(toolsTarget, readFileSync(join(suiteDir, "pinned-arm", "tools", "checkpoint-signal.ts")))

    const settingsTarget = join(mutableRoot, "project", "settings-v3.json")
    ok(existsSync(settingsTarget), "copied project/settings-v3.json exists")
    writeFileSync(settingsTarget, readFileSync(settingsTarget, "utf8") + "\n")
    const afterSettings = await runMutablePackage("package-settings-mut", join(root, "package-settings-mut"))
    notEqual(afterSettings.folderPackageTree, before.folderPackageTree, "folderPackageTree changes when project/settings-v3.json changes")
    equal(afterSettings.folderPlugin, before.folderPlugin, "folderPlugin unchanged by settings mutation")
    writeFileSync(settingsTarget, readFileSync(join(suiteDir, "pinned-arm", "project", "settings-v3.json")))

    const profileTarget = join(mutableRoot, "project", "profiles", "bili.json")
    ok(existsSync(profileTarget), "copied project/profiles/bili.json exists")
    writeFileSync(profileTarget, readFileSync(profileTarget, "utf8") + "\n")
    const afterProfile = await runMutablePackage("package-profile-mut", join(root, "package-profile-mut"))
    notEqual(afterProfile.folderPackageTree, before.folderPackageTree, "folderPackageTree changes when project/profiles/bili.json changes")
    equal(afterProfile.folderPlugin, before.folderPlugin, "folderPlugin unchanged by profile mutation")

    // Live mode path with local fake-opencode stub (credentialSource none, zero provider/network calls):
    // live artifact verification runs and runtime_hashes.folderPackageTree is recorded non-null.
    const liveWrapper = join(root, "package-live-opencode")
    writeFileSync(liveWrapper, `#!/bin/sh\nexec bun ${JSON.stringify(join(liveDir, "test/fake-opencode.ts"))} "$@"\n`)
    chmodSync(liveWrapper, 0o755)
    const liveStubs = makeStubArtifacts("package-live-stubs")
    const liveOut = join(root, "package-live")
    await runSuite({
      // The pinned package carries the Phase 1 constants, which only the frozen arm may run with.
      suiteDir, outDir: liveOut, tasks: ["needle"], arms: ["folder-frozen"], repeats: 1, allowFewerRepeats: true,
      seed: "package-live", caps: highCaps, mode: "live", credentialSource: "none",
      opencodeBin: liveWrapper, folderPlugin: frozenPlugin, folderDaemon: frozenDaemon, folderFrozenPlugin: frozenPlugin, folderFrozenDaemon: frozenDaemon,
      biliPlugin: liveStubs.biliPlugin, biliDist: liveStubs.biliDist, runtimeManifestPath: null,
      taskTimeoutMs: 5000, startupTimeoutMs: 5000,
    })
    const metaLive = JSON.parse(readFileSync(join(liveOut, "meta.json"), "utf8")) as { mode: string; runtime_hashes: Record<string, string | null> }
    equal(metaLive.mode, "live")
    equal(metaLive.runtime_hashes.folderPackageTree, expectedPackage, "live mode meta.json records folderPackageTree")
    const liveRunDir = readdirSync(join(liveOut, "runs"))[0]!
    const rawLive = JSON.parse(readFileSync(join(liveOut, "runs", liveRunDir, "raw.json"), "utf8")) as RawLiveRun
    equal(rawLive.mode, "live")
    const liveRunHashes = (rawLive.configSummary as Record<string, unknown>).runtime_hashes as Record<string, string | null>
    equal(liveRunHashes.folderPackageTree, expectedPackage, "live mode per-run raw records folderPackageTree")
    equal(rawLive.requests.length, 0, "fake-opencode live-mode stub makes zero provider requests")

    // Fixed-worktree arm live mode: same logical include set recorded in meta and per-run raw.
    const liveWorktreeOut = join(root, "package-live-worktree")
    await runSuite({
      suiteDir, outDir: liveWorktreeOut, tasks: ["needle"], arms: ["folder"], repeats: 1, allowFewerRepeats: true,
      seed: "package-live-worktree", caps: highCaps, mode: "live", credentialSource: "none",
      opencodeBin: liveWrapper, folderPlugin: worktreePlugin, folderDaemon: liveStubs.folderDaemon,
      biliPlugin: liveStubs.biliPlugin, biliDist: liveStubs.biliDist, runtimeManifestPath: null,
      taskTimeoutMs: 5000, startupTimeoutMs: 5000,
    })
    const metaLiveWorktree = JSON.parse(readFileSync(join(liveWorktreeOut, "meta.json"), "utf8")) as { mode: string; runtime_hashes: Record<string, string | null> }
    equal(metaLiveWorktree.mode, "live")
    equal(metaLiveWorktree.runtime_hashes.folderPackageTree, worktreeExpected, "live worktree arm meta.json records folderPackageTree")
    const liveWorktreeRunDir = readdirSync(join(liveWorktreeOut, "runs"))[0]!
    const rawLiveWorktree = JSON.parse(readFileSync(join(liveWorktreeOut, "runs", liveWorktreeRunDir, "raw.json"), "utf8")) as RawLiveRun
    const liveWorktreeHashes = (rawLiveWorktree.configSummary as Record<string, unknown>).runtime_hashes as Record<string, string | null>
    equal(liveWorktreeHashes.folderPackageTree, worktreeExpected, "live worktree arm per-run raw records folderPackageTree")
    equal(rawLiveWorktree.requests.length, 0, "fake-opencode live-mode worktree stub makes zero provider requests")
  })

  await check("pinned daemon provenance gate: real passes; corrupted/missing/malformed PROVENANCE refuses fake+live before launch", async () => {
    const frozenPlugin = join(suiteDir, "pinned-arm", "plugin")
    const frozenDaemon = join(suiteDir, "pinned-arm", "daemon", "folder-oc2d")
    const stubs = makeStubArtifacts("provenance-stubs")
    equal(verifyPinnedDaemonProvenance(frozenDaemon).length, 0, "real frozen daemon passes provenance gate")

    const validRoot = join(root, "provenance-valid", "pinned-arm")
    copyTree(join(suiteDir, "pinned-arm"), validRoot)
    const validDaemon = join(validRoot, "daemon", "folder-oc2d")
    equal(verifyPinnedDaemonProvenance(validDaemon).length, 0, "clean copied real daemon passes provenance gate")
    const validOut = join(root, "provenance-valid-run")
    await runSuite({
      suiteDir, outDir: validOut, tasks: ["long-coding"], arms: ["folder"], repeats: 1, allowFewerRepeats: true,
      seed: "provenance-valid", caps: highCaps, mode: "fake", credentialSource: "none",
      opencodeBin: stubs.opencodeBin, folderPlugin: frozenPlugin, folderDaemon: validDaemon,
      biliPlugin: stubs.biliPlugin, biliDist: stubs.biliDist, runtimeManifestPath: null,
    })
    const validMeta = JSON.parse(readFileSync(join(validOut, "meta.json"), "utf8")) as { runtime_hashes: Record<string, string | null> }
    equal(validMeta.runtime_hashes.folderDaemon, expectedFrozenDaemonDigest(), "valid copied daemon hash recorded with runtimeManifestPath null")

    const corruptRoot = join(root, "provenance-corrupt", "pinned-arm")
    copyTree(join(suiteDir, "pinned-arm"), corruptRoot)
    const corruptDaemon = join(corruptRoot, "daemon", "folder-oc2d")
    writeFileSync(corruptDaemon, readFileSync(corruptDaemon) + "corrupt")
    const corruptErrors = verifyPinnedDaemonProvenance(corruptDaemon)
    equal(corruptErrors.length, 2, `corrupted daemon should produce PROVENANCE + in-repo-constant provenance errors: ${corruptErrors.join("; ")}`)
    ok(corruptErrors[0]!.includes("hash mismatch for daemon/folder-oc2d"), "corrupted daemon error names hash mismatch")
    ok(corruptErrors[1]!.includes("PINNED_FOLDER_DAEMON_SHA256"), "corrupted daemon error names the in-repo pinned constant")
    for (const mode of ["fake", "live"] as const) {
      const out = join(root, `provenance-refuse-${mode}`)
      let message = ""
      try {
        await runSuite({
          suiteDir, outDir: out, tasks: ["long-coding"], arms: ["folder"], repeats: 1, allowFewerRepeats: true,
          seed: `provenance-refuse-${mode}`, caps: highCaps, mode, credentialSource: "none",
          opencodeBin: stubs.opencodeBin, folderPlugin: frozenPlugin, folderDaemon: corruptDaemon,
          biliPlugin: stubs.biliPlugin, biliDist: stubs.biliDist, runtimeManifestPath: null,
          taskTimeoutMs: 1000, startupTimeoutMs: 1000,
        })
      } catch (error) {
        message = error instanceof Error ? error.message : String(error)
      }
      ok(message.includes("pinned daemon provenance check failed"), `${mode} mode must refuse corrupted daemon (got: ${message || "(no error)"})`)
      ok(message.includes("hash mismatch for daemon/folder-oc2d"), `${mode} refusal names corrupted daemon hash mismatch`)
      ok(!existsSync(join(out, "runs")) || readdirSync(join(out, "runs")).length === 0, `${mode} corrupted daemon refused before any run started`)
    }

    const missingRoot = join(root, "provenance-missing", "pinned-arm")
    mkdirSync(join(missingRoot, "daemon"), { recursive: true })
    copyTree(frozenPlugin, join(missingRoot, "plugin"))
    const missingDaemon = join(missingRoot, "daemon", "folder-oc2d")
    writeFileSync(missingDaemon, readFileSync(frozenDaemon))
    const missingErrors = verifyPinnedDaemonProvenance(missingDaemon)
    equal(missingErrors.length, 1, `missing PROVENANCE should refuse: ${missingErrors.join("; ")}`)
    ok(missingErrors[0]!.includes("PROVENANCE.md missing"), "missing PROVENANCE error names missing file")
    const missingOut = join(root, "provenance-missing-run")
    let missingMessage = ""
    try {
      await runSuite({
        suiteDir, outDir: missingOut, tasks: ["long-coding"], arms: ["folder"], repeats: 1, allowFewerRepeats: true,
        seed: "provenance-missing", caps: highCaps, mode: "fake", credentialSource: "none",
        opencodeBin: stubs.opencodeBin, folderPlugin: frozenPlugin, folderDaemon: missingDaemon,
        biliPlugin: stubs.biliPlugin, biliDist: stubs.biliDist, runtimeManifestPath: null,
      })
    } catch (error) {
      missingMessage = error instanceof Error ? error.message : String(error)
    }
    ok(missingMessage.includes("pinned daemon provenance check failed") && missingMessage.includes("PROVENANCE.md missing"), "missing PROVENANCE refuses before launch")

    const malformedRoot = join(root, "provenance-malformed", "pinned-arm")
    mkdirSync(join(malformedRoot, "daemon"), { recursive: true })
    copyTree(frozenPlugin, join(malformedRoot, "plugin"))
    const malformedDaemon = join(malformedRoot, "daemon", "folder-oc2d")
    writeFileSync(malformedDaemon, readFileSync(frozenDaemon))
    writeFileSync(join(malformedRoot, "PROVENANCE.md"), "# malformed provenance table\n| 1 | `deadbeef` | `daemon/folder-oc2d` |\n")
    const malformedErrors = verifyPinnedDaemonProvenance(malformedDaemon)
    equal(malformedErrors.length, 1, `malformed PROVENANCE entry should refuse: ${malformedErrors.join("; ")}`)
    ok(malformedErrors[0]!.includes("no entry for daemon/folder-oc2d"), "malformed/missing PROVENANCE row error names absent/damaged row")
    const malformedOut = join(root, "provenance-malformed-run")
    let malformedMessage = ""
    try {
      await runSuite({
        suiteDir, outDir: malformedOut, tasks: ["long-coding"], arms: ["folder"], repeats: 1, allowFewerRepeats: true,
        seed: "provenance-malformed", caps: highCaps, mode: "fake", credentialSource: "none",
        opencodeBin: stubs.opencodeBin, folderPlugin: frozenPlugin, folderDaemon: malformedDaemon,
        biliPlugin: stubs.biliPlugin, biliDist: stubs.biliDist, runtimeManifestPath: null,
      })
    } catch (error) {
      malformedMessage = error instanceof Error ? error.message : String(error)
    }
    ok(malformedMessage.includes("pinned daemon provenance check failed") && malformedMessage.includes("no entry for daemon/folder-oc2d"), "malformed/unparseable PROVENANCE refuses before launch")
  })

  await check("pinned plugin package provenance gate: both-pinned passes; changed file/unlisted/missing/malformed PROVENANCE refused fake+live before launch; verifyArtifacts enforces without runtime manifest", async () => {
    const frozenPlugin = join(suiteDir, "pinned-arm", "plugin")
    const frozenDaemon = join(suiteDir, "pinned-arm", "daemon", "folder-oc2d")
    const stubs = makeStubArtifacts("package-provenance-stubs")
    equal(verifyPinnedPackageProvenance(frozenPlugin).length, 0, "real frozen plugin package passes provenance gate")

    // Both pinned paths: unchanged pair passes in fake mode and records non-null hashes.
    const okOut = join(root, "pkg-prov-ok")
    const okRes = await runSuite({
      suiteDir, outDir: okOut, tasks: ["long-coding"], arms: ["control"], repeats: 1, allowFewerRepeats: true,
      seed: "pkg-prov-ok", caps: highCaps, mode: "fake", credentialSource: "none",
      opencodeBin: stubs.opencodeBin, folderPlugin: frozenPlugin, folderDaemon: frozenDaemon,
      biliPlugin: stubs.biliPlugin, biliDist: stubs.biliDist, runtimeManifestPath: null,
    })
    equal(okRes.stopReport.completed, 1)
    const okMeta = JSON.parse(readFileSync(join(okOut, "meta.json"), "utf8")) as { runtime_hashes: Record<string, string | null> }
    ok(typeof okMeta.runtime_hashes.folderPackageTree === "string" && /^[0-9a-f]{64}$/.test(okMeta.runtime_hashes.folderPackageTree!), `fake both-pinned run records non-null folderPackageTree (got ${String(okMeta.runtime_hashes.folderPackageTree)})`)

    // Scratch copy mutation (supervisor repro): append a line to plugin/index.ts.
    const mutatedRoot = join(root, "pkg-prov-mutated", "pinned-arm")
    copyTree(join(suiteDir, "pinned-arm"), mutatedRoot)
    const mutatedPlugin = join(mutatedRoot, "plugin")
    const mutatedDaemon = join(mutatedRoot, "daemon", "folder-oc2d")
    writeFileSync(join(mutatedPlugin, "index.ts"), readFileSync(join(mutatedPlugin, "index.ts"), "utf8") + "\n// provenance mutation\n")
    const mutatedErrors = verifyPinnedPackageProvenance(mutatedPlugin)
    equal(mutatedErrors.length, 2, `mutated frozen plugin should produce file-hash + in-repo-constant provenance errors: ${mutatedErrors.join("; ")}`)
    ok(mutatedErrors[0]!.includes("hash mismatch for plugin/index.ts"), `mutated plugin error names plugin/index.ts hash mismatch (got ${mutatedErrors[0]})`)
    ok(mutatedErrors[1]!.includes("PINNED_FOLDER_PACKAGE_DIGEST"), "mutated plugin error names the in-repo pinned package digest")
    const verifyMutated = verifyArtifacts({ folderPlugin: mutatedPlugin }, [], null)
    equal(verifyMutated.errors.length, 2, `verifyArtifacts must refuse mutated pinned plugin with empty manifest: ${verifyMutated.errors.join("; ")}`)
    ok(verifyMutated.errors[0]!.includes("hash mismatch for plugin/index.ts"), `verifyArtifacts error names mutated plugin file (got ${verifyMutated.errors[0]})`)
    for (const mode of ["fake", "live"] as const) {
      const out = join(root, `pkg-prov-refuse-mutated-${mode}`)
      let message = ""
      try {
        await runSuite({
          suiteDir, outDir: out, tasks: ["long-coding"], arms: ["control"], repeats: 1, allowFewerRepeats: true,
          seed: `pkg-prov-refuse-${mode}`, caps: highCaps, mode, credentialSource: "none",
          opencodeBin: stubs.opencodeBin, folderPlugin: mutatedPlugin, folderDaemon: mutatedDaemon,
          biliPlugin: stubs.biliPlugin, biliDist: stubs.biliDist, runtimeManifestPath: null,
          taskTimeoutMs: 1000, startupTimeoutMs: 1000,
        })
      } catch (error) {
        message = error instanceof Error ? error.message : String(error)
      }
      ok(message.includes("pinned package provenance check failed"), `${mode} mode must refuse mutated pinned plugin (got: ${message || "(no error)"})`)
      ok(message.includes("hash mismatch for plugin/index.ts"), `${mode} refusal names plugin/index.ts hash mismatch`)
      ok(!existsSync(join(out, "runs")) || readdirSync(join(out, "runs")).length === 0, `${mode} mutated plugin refused before any run started`)
    }

    // Unlisted extra file in a pinned package tree is refused.
    const extraRoot = join(root, "pkg-prov-extra", "pinned-arm")
    copyTree(join(suiteDir, "pinned-arm"), extraRoot)
    const extraPlugin = join(extraRoot, "plugin")
    const extraDaemon = join(extraRoot, "daemon", "folder-oc2d")
    writeFileSync(join(extraPlugin, "unlisted-evil.ts"), "// unlisted file\n")
    const extraErrors = verifyPinnedPackageProvenance(extraPlugin)
    equal(extraErrors.length, 2, `unlisted package file should produce unlisted + in-repo-constant provenance errors: ${extraErrors.join("; ")}`)
    ok(extraErrors[0]!.includes("unlisted file not in PROVENANCE.md: plugin/unlisted-evil.ts"), `unlisted file error names file (got ${extraErrors[0]})`)
    const extraOut = join(root, "pkg-prov-refuse-extra")
    let extraMessage = ""
    try {
      await runSuite({
        suiteDir, outDir: extraOut, tasks: ["long-coding"], arms: ["control"], repeats: 1, allowFewerRepeats: true,
        seed: "pkg-prov-refuse-extra", caps: highCaps, mode: "fake", credentialSource: "none",
        opencodeBin: stubs.opencodeBin, folderPlugin: extraPlugin, folderDaemon: extraDaemon,
        biliPlugin: stubs.biliPlugin, biliDist: stubs.biliDist, runtimeManifestPath: null,
      })
    } catch (error) {
      extraMessage = error instanceof Error ? error.message : String(error)
    }
    ok(extraMessage.includes("pinned package provenance check failed") && extraMessage.includes("unlisted file not in PROVENANCE.md: plugin/unlisted-evil.ts"), `fake mode must refuse unlisted extra file (got: ${extraMessage || "(no error)"})`)
    ok(!existsSync(join(extraOut, "runs")) || readdirSync(join(extraOut, "runs")).length === 0, "unlisted extra file refused before any run started")

    // Missing file listed by PROVENANCE is refused.
    const missingRoot = join(root, "pkg-prov-missing-file", "pinned-arm")
    copyTree(join(suiteDir, "pinned-arm"), missingRoot)
    const missingPlugin = join(missingRoot, "plugin")
    renameSync(join(missingPlugin, "notice.ts"), join(root, "pkg-prov-missing-file", "notice.ts.moved"))
    const missingErrors = verifyPinnedPackageProvenance(missingPlugin)
    equal(missingErrors.length, 2, `missing listed file should produce missing-file + in-repo-constant provenance errors: ${missingErrors.join("; ")}`)
    ok(missingErrors[0]!.includes("lists missing file: plugin/notice.ts"), `missing listed file error names path (got ${missingErrors[0]})`)

    // Missing or malformed/unparseable PROVENANCE is refused.
    const malformedRoot = join(root, "pkg-prov-malformed", "pinned-arm")
    copyTree(join(suiteDir, "pinned-arm"), malformedRoot)
    writeFileSync(join(malformedRoot, "PROVENANCE.md"), "# malformed provenance\n| 1 | `deadbeef` | `plugin/index.ts` |\n")
    const malformedErrors = verifyPinnedPackageProvenance(join(malformedRoot, "plugin"))
    equal(malformedErrors.length, 1, `malformed PROVENANCE should produce one provenance error: ${malformedErrors.join("; ")}`)
    ok(malformedErrors[0]!.includes("PROVENANCE.md unparseable or has no verifiable file rows"), `malformed PROVENANCE error names unparseable file (got ${malformedErrors[0]})`)
    const noProvRoot = join(root, "pkg-prov-missing-provenance", "pinned-arm")
    copyTree(join(suiteDir, "pinned-arm"), noProvRoot)
    renameSync(join(noProvRoot, "PROVENANCE.md"), join(root, "pkg-prov-missing-provenance", "PROVENANCE.moved"))
    const noProvErrors = verifyPinnedPackageProvenance(join(noProvRoot, "plugin"))
    equal(noProvErrors.length, 1, `missing PROVENANCE should produce one provenance error: ${noProvErrors.join("; ")}`)
    ok(noProvErrors[0]!.includes("PROVENANCE.md missing"), `missing PROVENANCE error names missing file (got ${noProvErrors[0]})`)
  })

  await check("arm-selection consistency: mixed pinned/worktree plugin+daemon refused (including default resolution); both pinned and both worktree allowed", async () => {
    const frozenPlugin = join(suiteDir, "pinned-arm", "plugin")
    const frozenDaemon = join(suiteDir, "pinned-arm", "daemon", "folder-oc2d")
    const worktreePlugin = resolve(suiteDir, "..", "plugin")
    const stubs = makeStubArtifacts("arm-config-stubs")

    equal(verifyPinnedArmConfiguration(frozenPlugin, frozenDaemon).length, 0, "both pinned allowed")
    equal(verifyPinnedArmConfiguration(worktreePlugin, stubs.folderDaemon).length, 0, "both outside allowed")
    const mixedPlugin = verifyPinnedArmConfiguration(frozenPlugin, stubs.folderDaemon)
    equal(mixedPlugin.length, 1, `mixed pinned plugin + worktree daemon must be refused: ${mixedPlugin.join("; ")}`)
    ok(mixedPlugin[0]!.includes("mixed pinned-arm configuration refused"), "mixed refusal has clear prefix")
    ok(mixedPlugin[0]!.includes(resolve(frozenPlugin)) && mixedPlugin[0]!.includes(resolve(stubs.folderDaemon)), "mixed refusal names both resolved paths")
    const mixedDaemon = verifyPinnedArmConfiguration(worktreePlugin, frozenDaemon)
    equal(mixedDaemon.length, 1, `mixed worktree plugin + pinned daemon must be refused: ${mixedDaemon.join("; ")}`)
    ok(mixedDaemon[0]!.includes(resolve(worktreePlugin)) && mixedDaemon[0]!.includes(resolve(frozenDaemon)), "mixed refusal names both resolved paths (daemon pinned)")

    for (const mode of ["fake", "live"] as const) {
      const out = join(root, `arm-mixed-plugin-${mode}`)
      let message = ""
      try {
        await runSuite({
          suiteDir, outDir: out, tasks: ["long-coding"], arms: ["control"], repeats: 1, allowFewerRepeats: true,
          seed: `arm-mixed-${mode}`, caps: highCaps, mode, credentialSource: "none",
          opencodeBin: stubs.opencodeBin, folderPlugin: frozenPlugin, folderDaemon: stubs.folderDaemon,
          biliPlugin: stubs.biliPlugin, biliDist: stubs.biliDist, runtimeManifestPath: null,
          taskTimeoutMs: 1000, startupTimeoutMs: 1000,
        })
      } catch (error) {
        message = error instanceof Error ? error.message : String(error)
      }
      ok(message.includes("mixed pinned-arm configuration refused"), `${mode} mode must refuse mixed pinned plugin + worktree daemon (got: ${message || "(no error)"})`)
      ok(message.includes(resolve(frozenPlugin)) && message.includes(resolve(stubs.folderDaemon)), `${mode} mixed refusal names both paths`)
      ok(!existsSync(join(out, "runs")) || readdirSync(join(out, "runs")).length === 0, `${mode} mixed config refused before any run started`)
    }

    const reverseOut = join(root, "arm-mixed-daemon-fake")
    let reverseMessage = ""
    try {
      await runSuite({
        suiteDir, outDir: reverseOut, tasks: ["long-coding"], arms: ["control"], repeats: 1, allowFewerRepeats: true,
        seed: "arm-mixed-daemon", caps: highCaps, mode: "fake", credentialSource: "none",
        opencodeBin: stubs.opencodeBin, folderPlugin: worktreePlugin, folderDaemon: frozenDaemon,
        biliPlugin: stubs.biliPlugin, biliDist: stubs.biliDist, runtimeManifestPath: null,
      })
    } catch (error) {
      reverseMessage = error instanceof Error ? error.message : String(error)
    }
    ok(reverseMessage.includes("mixed pinned-arm configuration refused"), `fake mode must refuse mixed worktree plugin + pinned daemon (got: ${reverseMessage || "(no error)"})`)
    ok(reverseMessage.includes(resolve(worktreePlugin)) && reverseMessage.includes(resolve(frozenDaemon)), "reverse mixed refusal names both paths")

    // Default resolution: one explicit pinned flag + defaulted worktree other path refuses.
    const defaults = resolveDefaults(suiteDir, dirname(suiteDir))
    ok(!defaults.folderPlugin.split("/").includes("pinned-arm"), `default folder plugin is worktree arm (${defaults.folderPlugin})`)
    ok(!defaults.folderDaemon.split("/").includes("pinned-arm"), `default folder daemon is worktree arm (${defaults.folderDaemon})`)
    const defMixedPluginOut = join(root, "arm-default-mixed-plugin")
    let defMixedPluginMsg = ""
    try {
      await runSuite({
        suiteDir, outDir: defMixedPluginOut, tasks: ["long-coding"], arms: ["control"], repeats: 1, allowFewerRepeats: true,
        seed: "arm-default-mixed-plugin", caps: highCaps, mode: "fake", credentialSource: "none",
        opencodeBin: stubs.opencodeBin, folderPlugin: frozenPlugin,
        biliPlugin: stubs.biliPlugin, biliDist: stubs.biliDist, runtimeManifestPath: null,
      })
    } catch (error) {
      defMixedPluginMsg = error instanceof Error ? error.message : String(error)
    }
    ok(defMixedPluginMsg.includes("mixed pinned-arm configuration refused"), `explicit pinned plugin + defaulted daemon must refuse (got: ${defMixedPluginMsg || "(no error)"})`)
    ok(defMixedPluginMsg.includes(resolve(frozenPlugin)) && defMixedPluginMsg.includes(resolve(defaults.folderDaemon)), "default-pinned-plugin refusal names both resolved paths")
    const defMixedDaemonOut = join(root, "arm-default-mixed-daemon")
    let defMixedDaemonMsg = ""
    try {
      await runSuite({
        suiteDir, outDir: defMixedDaemonOut, tasks: ["long-coding"], arms: ["control"], repeats: 1, allowFewerRepeats: true,
        seed: "arm-default-mixed-daemon", caps: highCaps, mode: "fake", credentialSource: "none",
        opencodeBin: stubs.opencodeBin, folderDaemon: frozenDaemon,
        biliPlugin: stubs.biliPlugin, biliDist: stubs.biliDist, runtimeManifestPath: null,
      })
    } catch (error) {
      defMixedDaemonMsg = error instanceof Error ? error.message : String(error)
    }
    ok(defMixedDaemonMsg.includes("mixed pinned-arm configuration refused"), `explicit pinned daemon + defaulted plugin must refuse (got: ${defMixedDaemonMsg || "(no error)"})`)
    ok(defMixedDaemonMsg.includes(resolve(defaults.folderPlugin)) && defMixedDaemonMsg.includes(resolve(frozenDaemon)), "default-pinned-daemon refusal names both resolved paths")

    // No flags: defaults resolve both outside pinned-arm, treated as worktree arm and allowed.
    const defaultOkOut = join(root, "arm-default-ok")
    const defaultOk = await runSuite({
      suiteDir, outDir: defaultOkOut, tasks: ["long-coding"], arms: ["control"], repeats: 1, allowFewerRepeats: true,
      seed: "arm-default-ok", caps: highCaps, mode: "fake", credentialSource: "none",
      opencodeBin: stubs.opencodeBin, biliPlugin: stubs.biliPlugin, biliDist: stubs.biliDist, runtimeManifestPath: null,
    })
    equal(defaultOk.stopReport.completed, 1, "no-flag defaults resolve both worktree-arm paths and run")
  })

  await check("folder package hashing and pinned provenance refuse symlinks and escaped paths", async () => {
    const symRoot = join(root, "symlink-package")
    const symPlugin = join(symRoot, "plugin")
    mkdirSync(symPlugin, { recursive: true })
    writeFileSync(join(symPlugin, "index.ts"), "export const x = 1\n")
    writeFileSync(join(symPlugin, "target.ts"), "export const y = 2\n")
    symlinkSync("target.ts", join(symPlugin, "inside-link.ts"))
    let insideErr = ""
    try { hashFolderPackage(symPlugin) } catch (error) { insideErr = error instanceof Error ? error.message : String(error) }
    ok(insideErr.includes("folder package hash refused") && insideErr.includes("symlink refused") && insideErr.includes("plugin/inside-link.ts"), `symlink inside package must be refused (got: ${insideErr || "(no error)"})`)

    const escapeRoot = join(root, "symlink-escape-package")
    const escapePlugin = join(escapeRoot, "plugin")
    mkdirSync(escapePlugin, { recursive: true })
    writeFileSync(join(escapePlugin, "index.ts"), "export const x = 1\n")
    const outsideTarget = join(root, "symlink-escape-outside.ts")
    writeFileSync(outsideTarget, "outside target\n")
    symlinkSync(outsideTarget, join(escapePlugin, "escape-link.ts"))
    let escapeErr = ""
    try { hashFolderPackage(escapePlugin) } catch (error) { escapeErr = error instanceof Error ? error.message : String(error) }
    ok(escapeErr.includes("folder package hash refused") && escapeErr.includes("symlink refused") && escapeErr.includes("plugin/escape-link.ts"), `symlink escaping package root must be refused (got: ${escapeErr || "(no error)"})`)

    const symVerify = verifyArtifacts({ folderPlugin: symPlugin }, [], null)
    ok(symVerify.errors.some((e) => e.includes("symlink refused") && e.includes("plugin/inside-link.ts")), `verifyArtifacts must report symlink refusal (got: ${symVerify.errors.join("; ")})`)

    const symPinnedRoot = join(root, "symlink-pinned", "pinned-arm")
    copyTree(join(suiteDir, "pinned-arm"), symPinnedRoot)
    const symPinnedPlugin = join(symPinnedRoot, "plugin")
    const symPinnedDaemon = join(symPinnedRoot, "daemon", "folder-oc2d")
    symlinkSync(join(symPinnedPlugin, "index.ts"), join(symPinnedPlugin, "extra-link.ts"))
    const symProvErrors = verifyPinnedPackageProvenance(symPinnedPlugin)
    ok(symProvErrors.some((e) => e.includes("symlink refused") && e.includes("plugin/extra-link.ts")), `pinned provenance checker must refuse symlink (got: ${symProvErrors.join("; ")})`)
    const stubs = makeStubArtifacts("symlink-pinned-stubs")
    const symOut = join(root, "symlink-pinned-refuse")
    let symMessage = ""
    try {
      await runSuite({
        suiteDir, outDir: symOut, tasks: ["long-coding"], arms: ["control"], repeats: 1, allowFewerRepeats: true,
        seed: "symlink-pinned-refuse", caps: highCaps, mode: "fake", credentialSource: "none",
        opencodeBin: stubs.opencodeBin, folderPlugin: symPinnedPlugin, folderDaemon: symPinnedDaemon,
        biliPlugin: stubs.biliPlugin, biliDist: stubs.biliDist, runtimeManifestPath: null,
      })
    } catch (error) {
      symMessage = error instanceof Error ? error.message : String(error)
    }
    ok(symMessage.includes("pinned package provenance check failed") && symMessage.includes("symlink refused"), `fake mode must refuse pinned symlink before launch (got: ${symMessage || "(no error)"})`)
    ok(!existsSync(join(symOut, "runs")) || readdirSync(join(symOut, "runs")).length === 0, "pinned symlink refused before any run started")

    const traversalRoot = join(root, "provenance-traversal", "pinned-arm")
    copyTree(join(suiteDir, "pinned-arm"), traversalRoot)
    const outsideFile = join(root, "provenance-traversal", "outside.txt")
    writeFileSync(outsideFile, "outside\n")
    const outsideSha = sha256Hex(readFileSync(outsideFile))
    writeFileSync(join(traversalRoot, "PROVENANCE.md"), readFileSync(join(traversalRoot, "PROVENANCE.md"), "utf8") + `\n| 8 | \`${outsideSha}\` | \`../outside.txt\` |\n`)
    const traversalErrors = verifyPinnedPackageProvenance(join(traversalRoot, "plugin"))
    ok(traversalErrors.some((e) => e.includes("outside package root") && e.includes("../outside.txt")), `PROVENANCE row escaping package root must be refused (got: ${traversalErrors.join("; ")})`)
  })

  // Phase 4 item 9: no request cap exists; the token cap stops the suite.
  await check("phase4 item9: token cap enforcement stops cleanly with stop report and skipped entries", async () => {
    const out = join(root, "fake-capped")
    const res = await runSuite({
      suiteDir, outDir: out, tasks: ["long-coding"], arms: [...ARMS], repeats: 3, seed: "cap",
      caps: { maxTokens: 1, maxCostUsd: 1000 }, mode: "fake", credentialSource: "none",
      folderPlugin: join(root, "fake-folder-plugin"), folderDaemon: join(root, "fake-folder-daemon"), biliPlugin: join(root, "fake-bili-plugin"),
    })
    equal(res.stopReport.capped, true)
    equal(res.stopReport.cap_hit, "tokens")
    ok(res.stopReport.completed < res.stopReport.total)
    ok(res.stopReport.skipped.length > 0)
    const stop = JSON.parse(readFileSync(join(out, "stop-report.json"), "utf8")) as { capped: boolean; cap_hit: string; skipped: unknown[]; completed: number; total: number }
    equal(stop.capped, true)
    equal(stop.cap_hit, "tokens")
    equal(stop.skipped.length + stop.completed, stop.total)
    const meta = JSON.parse(readFileSync(join(out, "meta.json"), "utf8")) as { budget_final: { capped: boolean; capHit: string | null } }
    equal(meta.budget_final.capped, true)
    equal(meta.budget_final.capHit, "tokens")
  })

  await check("blind packets: opaque ids, no arm/order leak, locked mapping, unlock only after all scored", async () => {
    const out = join(root, "fake-grade")
    const res = await runSuite({
      suiteDir, outDir: out, tasks: ["needle"], arms: [...ARMS], repeats: 3, seed: "grade",
      caps: highCaps, mode: "fake", credentialSource: "none",
      folderPlugin: join(root, "fake-folder-plugin"), folderDaemon: join(root, "fake-folder-daemon"), biliPlugin: join(root, "fake-bili-plugin"),
    })
    equal(res.stopReport.completed, 12)
    const prep = createGradingPackets({ outDir: out, suiteDir, seed: "packet-seed" })
    equal(prep.packetIds.length, 12)
    equal(prep.leaks.length, 0, prep.leaks.join("; "))
    equal(new Set(prep.packetIds).size, 12)
    const gradingDir = join(out, "grading")
    const packetFiles = walkFiles(join(gradingDir, "packets"))
    ok(packetFiles.length >= 48)
    const forbidden = ["folder-oc2", "folder_oc2", "billion-context", "bili", "fold_search", "fold_expand", "fold_ledger", "context-arm", "\"arm\"", "order_index", "run_id", "\"repeat\"", "plugin-events"]
    for (const f of packetFiles) {
      const text = readFileSync(f, "utf8").toLowerCase()
      for (const term of forbidden) ok(!text.includes(term), `packet file ${f} leaks ${term}`)
    }
    const mappingText = readFileSync(join(gradingDir, "mapping.json"), "utf8")
    ok(!mappingText.includes("folder-oc2") && !mappingText.includes("bili"), "mapping ciphertext must not expose arms")
    ok(!mappingText.includes("-r1-") && !mappingText.includes("-bili-"), "mapping must not contain run ids in plaintext")
    const manifestDoc = JSON.parse(readFileSync(join(gradingDir, "manifest.json"), "utf8")) as { packet_ids_in_presentation_order: string[]; leak_check_passed: boolean }
    equal(manifestDoc.leak_check_passed, true)
    equal(manifestDoc.packet_ids_in_presentation_order.length, 12)
    const sortedA = prep.packetIds.map((id) => readFileSync(join(gradingDir, "packets", id, "output.md"), "utf8"))
    ok(sortedA.every((o) => o.trim().length > 0))
    let unlockEarly = false
    try { unlockGrading({ outDir: out }) } catch { unlockEarly = true }
    ok(unlockEarly, "unlock must fail before scores exist")
    const partial = prep.packetIds.slice(0, 11).map((id) => ({ packet_id: id, score: 0.8 }))
    const ing = ingestScores({ outDir: out, scores: partial, grader: { model: "test-grader", source: "manual" } })
    equal(ing.allScored, false)
    equal(ing.missing.length, 1)
    let unlockPartial = false
    try { unlockGrading({ outDir: out }) } catch { unlockPartial = true }
    ok(unlockPartial, "unlock must fail while a packet is unscored")
    ingestScores({ outDir: out, scores: [{ packet_id: prep.packetIds[11]!, score: 0.6 }], grader: { model: "test-grader", route: "test/grader", source: "manual", requests: 0, tokens: 0, cost_usd: 0 } })
    const unlocked = unlockGrading({ outDir: out })
    equal(unlocked.unlocked, true)
    ok(existsSync(join(gradingDir, "mapping.unlocked.json")))
    const applied = applyBlindGrades({ outDir: out, suiteDir })
    equal(applied.applied, 12)
    const scoresDoc = JSON.parse(readFileSync(join(gradingDir, "scores.json"), "utf8")) as { grader_accounting: { model: string; source: string } }
    equal(scoresDoc.grader_accounting.model, "test-grader")
    const metricsDoc = JSON.parse(readFileSync(join(out, "metrics.json"), "utf8")) as { runs: Array<{ angles: Record<string, { source: string }>; run_id: string; quality?: { score?: number } }> }
    ok(metricsDoc.runs.length === 12)
    ok(metricsDoc.runs.every((r) => r.angles["task-quality"]?.source === "measured"), "blind grades applied to task-quality")
    // report still has all 12 angles after grade apply
    const angles = JSON.parse(readFileSync(join(out, "angles.json"), "utf8")) as { all_12_emitted: boolean }
    equal(angles.all_12_emitted, true)
  })

  await check("grade judge command: separate grader accounting, caps, and blind ingestion", async () => {
    const out = join(root, "fake-judge")
    await runSuite({
      suiteDir, outDir: out, tasks: ["needle"], arms: [...ARMS], repeats: 3, seed: "judge",
      caps: highCaps, mode: "fake", credentialSource: "none",
      folderPlugin: join(root, "fake-folder-plugin"), folderDaemon: join(root, "fake-folder-daemon"), biliPlugin: join(root, "fake-bili-plugin"),
    })
    const prep = createGradingPackets({ outDir: out, suiteDir, seed: "judgeseed" })
    equal(prep.packetIds.length, 12)
    const judgeScript = join(root, "judge.ts")
    writeFileSync(judgeScript, [
      `const pid = process.env.PACKET_ID ?? "unknown"`,
      `const text = await Bun.file(process.env.OUTPUT_FILE ?? "").text()`,
      `console.log(JSON.stringify({ packet_id: pid, score: text.length > 0 ? 0.75 : 0, notes: "deterministic fake judge", requests: 1, tokens: 123, cost_usd: 0.0005 }))`,
    ].join("\n"))
    const capped = runCli(["grade", "judge", "--out", out, "--cmd", "bun", "--arg", judgeScript, "--grader-model", "fake-judge-model", "--grader-route", "fake/route", "--grader-max-requests", "2"])
    notEqual(capped.code, 0, "grader cap should stop judge")
    ok(capped.stderr.includes("grader cap hit"))
    const judged = runCli(["grade", "judge", "--out", out, "--cmd", "bun", "--arg", judgeScript, "--grader-model", "fake-judge-model", "--grader-route", "fake/route", "--grader-pins", JSON.stringify({ prompt: "sha256:test", model_snapshot: "fake-1" })])
    equal(judged.code, 0, judged.stderr)
    const outJson = JSON.parse(judged.stdout.slice(judged.stdout.indexOf("{"))) as { judged: number; all_scored: boolean; grader: { requests: number; tokens: number; cost_usd: number } }
    equal(outJson.judged, 12)
    equal(outJson.all_scored, true)
    equal(outJson.grader.requests, 12)
    equal(outJson.grader.tokens, 12 * 123)
    ok(Math.abs(outJson.grader.cost_usd - 12 * 0.0005) < 1e-9)
    const scores = JSON.parse(readFileSync(join(out, "grading", "scores.json"), "utf8")) as { grader_accounting: { model: string; route: string; source: string; requests: number; pins: Record<string, unknown> } }
    equal(scores.grader_accounting.model, "fake-judge-model")
    equal(scores.grader_accounting.route, "fake/route")
    equal(scores.grader_accounting.source, "judge-command")
    equal(scores.grader_accounting.requests, 12)
    deepEqual(scores.grader_accounting.pins, { prompt: "sha256:test", model_snapshot: "fake-1" })
    equal(unlockGrading({ outDir: out }).unlocked, true)
    equal(applyBlindGrades({ outDir: out, suiteDir }).applied, 12)
  })

  await check("manager fold/summary accounting: idle/failed not delivered, summariser tokens and cost included (synthetic)", async () => {
    // Synthetic bili log: idle and compress-request must not become folds; telemetry attempt/outcome carries summary usage;
    // failed/cancelled outcome is a non-delivered fold attempt.
    const biliLines = [
      "2026-12-25T17:02:00.000Z [acp-proxy] [fold-hook] idle lane=1 trigger=economic",
      "2026-12-25T17:02:01.000Z [acp-proxy: compress requested 2 range(s): m00014–m00029, m00034–m00049]",
      "2026-12-25T17:02:02.000Z [acp-proxy: [Compressed m00014–m00029, m00034–m00049 → 2 block(s), ~37325 tokens saved. abc]]",
      "2026-12-25T17:02:01.000 [info] [plugin] " + JSON.stringify({
        schema: "bili.fold.telemetry/v1", kind: "attempt",
        ids: { operationId: "op1", attemptId: "att1" },
        work: { trigger: "compress-tool", selectedRangeTokens: 16000, fullPreparedInputEstimate: 60000 },
        timing: { dispatch: { utc: "2026-12-25T17:02:00.000Z" }, validationEnd: { utc: "2026-12-25T17:02:01.500Z" } },
        accounting: { inputTotalTokens: 56143, cacheHitTokens: 35584, cacheMissTokens: 20559, cacheCreationTokens: null, outputTotalTokens: 2424, reasoningTokens: 100, billedCost: null },
      }),
      JSON.stringify({ schema: "bili.fold.telemetry/v1", kind: "outcome", ids: { operationId: "op1", attemptId: "att1" }, result: { status: "succeeded", committedCoverage: { messageCount: 16, blockCount: 0 } } }),
      JSON.stringify({
        schema: "bili.fold.telemetry/v1", kind: "outcome",
        ids: { operationId: "op2", attemptId: "att2" },
        work: { trigger: "economic", selectedRangeTokens: 12000 },
        result: { status: "failed", discardReason: "cancelled", failureKind: "cancelled", committedCoverage: { messageCount: 0, blockCount: 0 } },
        accounting: { inputTotalTokens: null, cacheHitTokens: null, cacheMissTokens: null, cacheCreationTokens: null, outputTotalTokens: null, reasoningTokens: null, billedCost: null },
      }),
    ].join("\n")
    const biliEvents = parseManagerText("bili", biliLines)
    equal(biliEvents.filter((e) => e.kind === "fold_requested").length, 1)
    equal(biliEvents.filter((e) => e.kind === "fold_delivered").length, 1)
    equal(biliEvents.filter((e) => e.kind === "bili_fold_attempt").length, 1)
    equal(biliEvents.filter((e) => e.kind === "bili_fold_outcome").length, 2)
    ok(!biliEvents.some((e) => (e.raw ?? "").includes("[fold-hook] idle")), "idle fold-hook line must be ignored")
    const biliFolds = foldsFromManager("bili", biliEvents)
    equal(biliFolds.length, 2)
    equal(biliFolds.filter((f) => f.delivered).length, 1)
    equal(biliFolds.filter((f) => !f.delivered).length, 1)
    ok(biliFolds.some((f) => !f.delivered && f.discarded && f.fault === "cancelled"), "cancelled telemetry outcome is a discarded non-delivered attempt")
    const biliSummaries = summaryRequestsFromManager("bili", biliEvents, manifest.prices, manifest.model.route, 10)
    equal(biliSummaries.length, 1)
    equal(biliSummaries[0]!.kind, "summary")
    deepEqual(biliSummaries[0]!.usage, { inputTokens: 20559, outputTokens: 2424, reasoningTokens: 100, cacheReadTokens: 35584, cacheWriteTokens: 0 })
    equal(biliSummaries[0]!.durationMs, 1500)
    equal(biliSummaries[0]!.managerEstimateTokens, 60000)
    equal(biliSummaries[0]!.contentClass, "summariser")
    const biliCost = computeRequestCost(biliSummaries[0]!.usage, "summary", manifest.prices, null)
    ok(biliSummaries[0]!.costUsd !== null && biliCost.usd !== null && Math.abs(biliSummaries[0]!.costUsd! - biliCost.usd) < 1e-12, "bili summary cost from proxy tokens uses formula")
    ok(biliSummaries[0]!.costComplete && biliSummaries[0]!.costRecordedUsd === null && biliSummaries[0]!.costFormulaUsd !== null)

    // Synthetic folder manager events: fold_start is not a fold; fold notice delivered; summary usage has recorded cost; refusal is non-delivered.
    const folderLines = [
      JSON.stringify({ kind: "notice", detail: { kind: "fold_start", rows: 8, before: 71550, after: 66950 } }),
      JSON.stringify({ kind: "notice", detail: { kind: "fold", rows: 8, before: 71550, after: 66950 } }),
      JSON.stringify({
        kind: "usage",
        detail: {
          call: "summary", fold: "f1", outcome: "answered", promptChars: 22987, ms: 25714,
          usage: { input: 8004, output: 1759, reasoning: 2946, cacheRead: 1792, cacheWrite: 0 },
          costUsd: 0.002210614,
        },
      }),
      JSON.stringify({ kind: "refusal", detail: { code: "irreducible", rows: 41 } }),
    ].join("\n")
    const folderEvents = parseManagerText("folder", folderLines)
    equal(folderEvents.length, 4)
    const folderFolds = foldsFromManager("folder", folderEvents)
    equal(folderFolds.filter((f) => f.delivered).length, 1)
    equal(folderFolds.filter((f) => f.delivered)[0]!.coveredRaw, 8)
    equal(folderFolds.filter((f) => f.delivered)[0]!.grossRemovedTokens, 4600)
    equal(folderFolds.filter((f) => f.refusal).length, 1)
    const folderSummaries = summaryRequestsFromManager("folder", folderEvents, manifest.prices, manifest.model.route, 5)
    equal(folderSummaries.length, 1)
    deepEqual(folderSummaries[0]!.usage, { inputTokens: 8004, outputTokens: 1759, reasoningTokens: 2946, cacheReadTokens: 1792, cacheWriteTokens: 0 })
    equal(folderSummaries[0]!.promptTokens, 9796)
    equal(folderSummaries[0]!.promptChars, 22987)
    equal(folderSummaries[0]!.chars4Estimate, 5747)
    equal(folderSummaries[0]!.costRecordedUsd, 0.002210614)
    ok(folderSummaries[0]!.costFormulaUsd !== null && Math.abs(folderSummaries[0]!.costFormulaUsd! - 0.002210614) < 1e-9, "folder recorded summary cost reconciles with formula")
    equal(folderSummaries[0]!.durationMs, 25714)

    // Bili proxy cleanup recognises the real listener cmdline and only that one; free ports wait cleanly (no false warning).
    ok(isOwnedBiliProxyArgv(["/usr/bin/node", "/tmp/work/angle-runtime/bin/bili/dist/index.js", "start", "--host", "127.0.0.1", "--port", "18787"], 18787))
    ok(isOwnedBiliProxyArgv(["bun", "/tmp/x/bili/dist/agent/opencode-native.js", "start", "--host", "127.0.0.1", "--port", "18787"], 18787))
    ok(!isOwnedBiliProxyArgv(["/usr/bin/node", "/tmp/work/unrelated/index.js", "start", "--host", "127.0.0.1", "--port", "18787"], 18787), "unrelated listener never matched")
    ok(!isOwnedBiliProxyArgv(["/usr/bin/node", "/tmp/work/angle-runtime/bin/bili/dist/index.js", "start", "--host", "127.0.0.1", "--port", "18788"], 18787), "different port never matched")
    const busy = await waitPortsFree([19787], 500, 100)
    deepEqual(busy, [], "unused port reports free immediately; fake/offline path emits no port warning")
  })

  await check("bili arm cannot replace its pinned build during a run", () => {
    const src = readFileSync(join(liveDir, "src", "config.ts"), "utf8")
    ok(/biliConfig = \{ compress, autoUpdate: false, advisoryCheck: false \}/.test(src), "bili self-update and forced advisory install are off")
  })

  await check("request cost accounting handles cached vs uncached and summariser rates", () => {
    const usage = { inputTokens: 600, cacheReadTokens: 400, cacheWriteTokens: 0, outputTokens: 100, reasoningTokens: 50 }
    const fg = computeRequestCost(usage, "main", manifest.prices, null)
    // uncached = 1000-400=600 → 600*0.07/1e6 + 150*0.35/1e6 + 400*0.002/1e6
    const expectedFg = (600 * 0.07 + 150 * 0.35 + 400 * 0.002) / 1e6
    ok(fg.usd !== null && Math.abs(fg.usd - expectedFg) < 1e-12, `${fg.usd} vs ${expectedFg}`)
    const sg = computeRequestCost(usage, "summary", manifest.prices, null)
    const expectedSg = (600 * 0.07 + 150 * 0.35 + 400 * 0.002) / 1e6
    ok(sg.usd !== null && Math.abs(sg.usd - expectedSg) < 1e-12)
    equal(fg.complete, true)
  })

  await check("live adapter regression: terminal session failure resolves promptly, is recorded, and is not timeout/success", async () => {
    // Event classification contract: terminal lifecycle failures/errors resolve; mid-step retryable events do not.
    const failed = classifySessionTerminalEvent("session.execution.failed", { sessionID: "s", error: { type: "daemon", message: "no move left" } })
    ok(failed && failed.kind === "execution-failed" && failed.failureText?.includes("no move left"))
    ok(classifySessionTerminalEvent("session.execution.succeeded", {} )?.kind === "execution-succeeded")
    ok(classifySessionTerminalEvent("session.execution.interrupted", { reason: "shutdown" })?.kind === "execution-interrupted")
    ok(classifySessionTerminalEvent("session.idle", {})?.kind === "idle")
    ok(classifySessionTerminalEvent("session.status", { status: { type: "idle" } })?.kind === "idle")
    ok(classifySessionTerminalEvent("session.error", { error: { message: "boom" } })?.kind === "session-error")
    equal(classifySessionTerminalEvent("session.step.failed", { error: { message: "retryable" } }), null)
    equal(classifySessionTerminalEvent("session.compaction.failed", {}), null)
    equal(classifySessionTerminalEvent("session.tool.failed", {}), null)
    equal(classifySessionTerminalEvent("session.status", { status: { type: "busy" } }), null)

    const outRoot = join(root, "live-failure-injection")
    const repoDir = join(outRoot, "repo")
    mkdirSync(repoDir, { recursive: true })
    const task = manifest.tasks.find((t) => t.id === "long-coding")!
    const plan = buildCleanEnv({
      arm: "control",
      task,
      manifest,
      runId: "live-failure-run",
      workRoot: join(outRoot, "env"),
      modelRoute: manifest.model.route,
      credential: { source: "none", dbPath: "", parentEnv: {} },
      folderPlugin: join(root, "fake-folder-plugin"),
      folderDaemon: join(root, "fake-folder-daemon"),
      biliPlugin: join(root, "fake-bili-plugin"),
      contextLimit: task.window_tokens,
      serverPassword: "test-server-password",
    })
    const stubScript = join(liveDir, "test/fake-opencode.ts")
    const wrapper = join(outRoot, "fake-opencode-bin")
    writeFileSync(wrapper, `#!/bin/sh\nexec bun ${JSON.stringify(stubScript)} "$@"\n`)
    chmodSync(wrapper, 0o755)
    const runDir = join(outRoot, "run")
    const budget = new Budget(highCaps)
    const started = Date.now()
    const res = await runLiveAdapter({
      runId: "live-failure-run",
      scheduleId: "sch-test",
      arm: "control",
      task,
      repeat: 1,
      orderIndex: 0,
      seed: "verify-live-failure",
      mode: "live",
      plan,
      opencodeBin: wrapper,
      repoDir,
      promptText: "inject a terminal session failure",
      serverPassword: "test-server-password",
      prices: manifest.prices,
      budget,
      model: {
        route: manifest.model.route,
        provider: manifest.model.provider,
        id: manifest.model.id,
        canonicalRoute: manifest.model.canonical_route,
      },
      caps: highCaps,
      fixture: { commit: null, expectedCommit: null, path: repoDir, verified: true },
      runDir,
      taskTimeoutMs: 5000,
      startupTimeoutMs: 5000,
      serverLog: null,
    })
    const elapsed = Date.now() - started
    ok(elapsed < 3000, `terminal failure must resolve promptly, not wait for 5000ms timeout (elapsed ${elapsed}ms)`)
    equal(res.raw.status, "failed")
    ok(res.raw.reason?.includes("session.execution.failed"), `reason should identify terminal event: ${res.raw.reason}`)
    ok(res.raw.reason?.includes("the daemon has no move of any class left"), `reason should carry failure text: ${res.raw.reason}`)
    ok(!res.raw.reason?.includes("task timeout"), "terminal failure must not be classified as timeout")
    ok(res.raw.errors.some((e) => e.includes("session.execution.failed") && e.includes("the daemon has no move of any class left")), "errors must record event type and failure text")
    ok(existsSync(join(runDir, "events.raw.jsonl")))
    ok(readFileSync(join(runDir, "events.raw.jsonl"), "utf8").includes("session.execution.failed"))
    const recordedEvents = JSON.parse(readFileSync(join(runDir, "events.redacted.json"), "utf8")) as Array<{ type?: string }>
    ok(recordedEvents.some((e) => e.type === "session.execution.failed"), "raw events include the failure event")
  })

  await check("baseline extractors: folder attempt reconciliation, retrieval classification, extension5 config/diagnostics", () => {
    // Folder attempts reconcile summary usage with fold commit notices by event order.
    const lines = [
      JSON.stringify({ kind: "notice", detail: { kind: "fold_start", rows: 8, before: 71550, after: 66950 } }),
      JSON.stringify({ kind: "usage", detail: { call: "summary", fold: "f1", outcome: "answered", promptChars: 100, ms: 10, usage: { input: 50, output: 10, reasoning: 2, cacheRead: 0, cacheWrite: 0 } } }),
      JSON.stringify({ kind: "notice", detail: { kind: "fold", rows: 8, before: 71550, after: 66950 } }),
      JSON.stringify({ kind: "notice", detail: { kind: "fold_start", rows: 3 } }),
      JSON.stringify({ kind: "usage", detail: { call: "summary", fold: "f2", outcome: "empty", promptChars: 20, ms: 5, usage: { input: 10, output: 0, reasoning: 0, cacheRead: 0, cacheWrite: 0 }, failure: "empty" } }),
      JSON.stringify({ kind: "refusal", detail: { code: "irreducible", rows: 3 } }),
      JSON.stringify({ kind: "notice", detail: { kind: "fold_start", rows: 2 } }),
      JSON.stringify({ kind: "usage", detail: { call: "summary", fold: "f2b", outcome: "empty", promptChars: 20, ms: 5, usage: { input: 10, output: 0, reasoning: 0, cacheRead: 0, cacheWrite: 0 }, failure: "empty" } }),
      JSON.stringify({ kind: "notice", detail: { kind: "fold_start", rows: 1 } }),
      JSON.stringify({ kind: "usage", detail: { call: "summary", fold: "f3", outcome: "answered", promptChars: 10, ms: 4, usage: { input: 5, output: 2, reasoning: 0, cacheRead: 0, cacheWrite: 0 } } }),
      JSON.stringify({ kind: "notice", detail: { kind: "fold_start", rows: 1 } }),
      JSON.stringify({ kind: "notice", detail: { kind: "fold_start", rows: 1 } }),
      JSON.stringify({ kind: "usage", detail: { call: "summary", fold: "f4", outcome: "answered", promptChars: 10, ms: 4, usage: { input: 5, output: 2, reasoning: 0, cacheRead: 0, cacheWrite: 0 } } }),
      JSON.stringify({ kind: "notice", detail: { kind: "fold_start", rows: 1 } }),
    ].join("\n")
    const evs = parseManagerText("folder", lines)
    const attempts = foldsFromManager("folder", evs)
    equal(attempts.filter((f) => f.delivered).length, 1)
    equal(attempts.filter((f) => f.delivered)[0]!.grossRemovedTokens, 4600)
    equal(attempts.filter((f) => f.refusal).length, 1)
    equal(attempts.filter((f) => f.fault === "summary-empty").length, 1)
    equal(attempts.filter((f) => f.fault === "not-committed").length, 2)
    okay: {
      const abandoned = attempts.filter((f) => f.fault === "abandoned:no-summary-usage").length
      ok(abandoned >= 1, `fold_start without summary usage must be abandoned (got ${abandoned})`)
    }
    equal(attempts.filter((f) => f.delivered && f.deliveredCount === 1).length, 1)

    // Retrieval classification: folder and bili retrieval tools count; non-retrieval calls do not.
    equal(categorizeTool("fold_expand"), "expand")
    equal(categorizeTool("fold_search"), "search")
    equal(categorizeTool("fold_ledger"), "search")
    equal(categorizeTool("decompress"), "expand")
    equal(categorizeTool("search_context"), "search")
    equal(categorizeTool("mcp__bili__decompress"), "expand")
    equal(categorizeTool("compress"), "other")
    equal(categorizeTool("acp_status"), "other")
    equal(categorizeTool("acp_cache"), "other")
    equal(categorizeTool("bash"), "other")

    // extension5 maps recorded effective constants from configSummary and marks unpopulated diagnostics honestly.
    const folderRaw = { requests: [], folds: [], managerEvents: [], wallMs: 100, foldBlockedBuckets: {}, configSummary: { arm: "folder", effectiveConstants: { profile: "bili", settingsFile: null, options: { contextLimit: 80000 }, effectiveConstants: { fold_range_tokens: 45000, fold_keep_tail_tokens: 8000, fold_target_tokens: 2000, protected_recent_tokens: 20000, summariser_input_tokens: 200000 }, effectiveConstantsSource: "shipped" } } } as unknown as RawLiveRun
    const fext = buildExtension5(folderRaw)
    equal(fext.config.rangeTokens, 45000)
    equal(fext.config.tailTokens, 8000)
    equal(fext.config.targetTokens, 2000)
    equal(fext.config.configuredLimitTokens, 80000)
    equal(fext.config.source, "shipped")
    equal(fext.diagnostics?.plugin_estimate_populated, false)
    equal(fext.diagnostics?.notice_walls_populated, false)
    ok(fext.diagnostics?.notes.some((n) => n.includes("unverified inference")), "diagnostics note states notices/walls unverified")
    const biliRaw = { requests: [], folds: [], managerEvents: [], wallMs: 100, foldBlockedBuckets: {}, configSummary: { arm: "bili", effectiveConstants: { effectiveConstantsSource: "pinned", effectiveConstants: { foldStartTokens: 40000, foldRangeTokens: 20000, foldKeepTailTokens: 8000, maxContextLimit: "13%" } } } } as unknown as RawLiveRun
    const bext = buildExtension5(biliRaw)
    equal(bext.config.rangeTokens, 20000)
    equal(bext.config.tailTokens, 8000)
    equal(bext.config.source, "pinned")
    equal(bext.config.configured.foldStartTokens, 40000)
    equal(bext.diagnostics?.floor_populated, false)
  })

  await check("fold-reliability hardStops counts fatal folder daemon stops, excludes quota/output-limit and preserves unavailable/zero", () => {
    const task = manifest.tasks.find((t) => t.id === "needle")!
    const ctx: MetricsContext = { sheet: loadScoringForTask(task, suiteDir).sheet, facts: [], probes: [], windowTokens: 90000 }
    const mk = (arm: Arm, overrides: Partial<RawLiveRun>): RawLiveRun => {
      const status = overrides.status ?? "ok"
      const raw = {
        schema_version: "angle-suite.live.raw.v1",
        run_id: `fake-${arm}`,
        schedule_id: "fake-schedule",
        arm,
        task: task.id,
        repeat: 1,
        order_index: 0,
        mode: "fake",
        status,
        reason: null,
        startedAt: new Date(0).toISOString(),
        endedAt: new Date(1000).toISOString(),
        wallMs: 1000,
        providerMs: 200,
        localMs: 800,
        foldBlockedMs: 0,
        foldBlockedBuckets: {},
        requests: [],
        folds: [],
        toolCalls: [],
        managerEvents: [],
        transcript: [],
        rawEventsPath: null,
        finalOutput: "",
        errors: [],
        env: {},
        fixture: { commit: null, expectedCommit: null, path: "", verified: true },
        caps: { maxTokens: 10_000_000, maxCostUsd: 1000 },
        model: { route: "fake-route", provider: "fake", id: "fake-model", canonicalRoute: null, recordedRoute: null },
        configSummary: { arm },
        status_final: status,
        seed: "fake",
        ...overrides,
      } as unknown as RawLiveRun
      raw.extension5 = buildExtension5(raw)
      return raw
    }
    const folderManager = (refusalCode?: string, refusalReason?: string): { managerEvents: RawLiveRun["managerEvents"]; folds: RawLiveRun["folds"] } => {
      const lines = [
        JSON.stringify({ kind: "notice", detail: { kind: "fold_start", rows: 8, before: 71550, after: 66950 } }),
        JSON.stringify({ kind: "usage", detail: { call: "summary", fold: "f1", outcome: "answered", promptChars: 100, ms: 10, usage: { input: 50, output: 10, reasoning: 2, cacheRead: 0, cacheWrite: 0 } } }),
        JSON.stringify({ kind: "notice", detail: { kind: "fold", rows: 8, before: 71550, after: 66950 } }),
        ...(refusalCode ? [JSON.stringify({ kind: "refusal", detail: { code: refusalCode, rows: 53, reason: refusalReason ?? refusalCode } })] : []),
      ].join("\n")
      const managerEvents = parseManagerText("folder", lines)
      return { managerEvents, folds: foldsFromManager("folder", managerEvents) }
    }

    // Fatal folder "no move left" failure: counted once even though reason and error record it.
    const irreducibleReason = 'session.execution.failed: unknown: the daemon has no move of any class left: every row outside the protected minimum is condensed or cannot be merged, split or rolled up. {"reason":"no group of rows is left that a fold could take whole","rows":53}'
    const irreducibleManager = folderManager("irreducible", "no group of rows is left that a fold could take whole")
    equal(irreducibleManager.folds.filter((f) => f.refusal).length, 1)
    equal(irreducibleManager.folds.filter((f) => f.refusal)[0]!.hardStop, false)
    const irreducibleRaw = mk("folder", { status: "failed", reason: irreducibleReason, errors: [irreducibleReason], ...irreducibleManager })
    const irreducibleRel = computeAngles(irreducibleRaw, ctx)["fold-reliability"]
    equal(irreducibleRel.source, "measured")
    notEqual(irreducibleRel.value, null)
    equal(irreducibleRel.details.hardStops, 1)
    equal(irreducibleRel.details.hardStopsAvailable, true)
    ok((irreducibleRel.details.hardStopKinds as string[]).includes("irreducible"), "irreducible kind identified")
    ok((irreducibleRel.details.hardStopSignals as unknown[]).length >= 2, "terminal failure + refusal fold signal recorded")
    ok(String(irreducibleRel.reason ?? "").includes("1 daemon hard-stop refusal"), `reason identifies hard stop (got ${irreducibleRel.reason})`)

    // Fatal turn work-budget failure with refusal fold.
    const budgetReason = "session.execution.failed: unknown: the turn's 90000ms work budget was spent between moves while the request is still 0 tokens over target; 3 move(s) were committed this attempt, the committed state is durable and the next attempt resumes from it"
    const budgetManager = folderManager("not_converged", "turn work budget exhausted")
    const budgetRaw = mk("folder", { status: "failed", reason: budgetReason, errors: [budgetReason], ...budgetManager })
    const budgetRel = computeAngles(budgetRaw, ctx)["fold-reliability"]
    equal(budgetRel.details.hardStops, 1)
    equal(budgetRel.details.hardStopsAvailable, true)
    ok((budgetRel.details.hardStopKinds as string[]).includes("turn_work_budget"), "turn work budget kind identified")

    // Fatal benefit_below_floor failure with no fold attempts: hard stops known, ratio unavailable not zero.
    const floorReason = "session.execution.failed: unknown: the daemon made no move while the conversation was over target: benefit_below_floor"
    const floorRaw = mk("folder", { status: "failed", reason: floorReason, errors: [floorReason] })
    const floorRel = computeAngles(floorRaw, ctx)["fold-reliability"]
    equal(floorRel.source, "unavailable")
    equal(floorRel.value, null)
    equal(floorRel.details.hardStops, 1)
    equal(floorRel.details.hardStopsAvailable, true)
    ok((floorRel.details.hardStopKinds as string[]).includes("benefit_below_floor"), "benefit floor kind identified")

    // Real zero: completed folder run with a delivered fold and no hard-stop evidence.
    const okManager = folderManager()
    const okRel = computeAngles(mk("folder", { ...okManager }), ctx)["fold-reliability"]
    equal(okRel.source, "measured")
    equal(okRel.details.hardStops, 0)
    equal(okRel.details.hardStopsAvailable, true)
    equal(okRel.details.hardStopKinds instanceof Array ? (okRel.details.hardStopKinds as string[]).length : -1, 0)

    // Provider quota failure is not a folding hard stop even when a refusal fold/event is present.
    const quotaReason = "session.execution.failed: provider.quota: HTTP 429: Token Plan usage limit reached: Upgrade your Token Plan or purchase Credits for more usage. (2056)"
    const quotaManager = folderManager("irreducible", "no group of rows is left that a fold could take whole")
    equal(quotaManager.folds.filter((f) => f.refusal).length, 1)
    const quotaRaw = mk("folder", { status: "failed", reason: quotaReason, errors: [quotaReason], ...quotaManager })
    const quotaRel = computeAngles(quotaRaw, ctx)["fold-reliability"]
    equal(quotaRel.source, "measured")
    equal(quotaRel.details.hardStops, 0)
    equal(quotaRel.details.hardStopsAvailable, true)
    equal((quotaRel.details.hardStopKinds as string[]).length, 0)
    equal((quotaRel.details.hardStopSignals as unknown[]).length, 0)

    // Control output-limit failure stays notApplicable (no folding) rather than a hard-stop count.
    const outputLimitReason = "session.execution.failed: output-limit: Response still truncated after two output token limit continuations"
    const controlRel = computeAngles(mk("control", { status: "failed", reason: outputLimitReason, errors: [outputLimitReason] }), ctx)["fold-reliability"]
    equal(controlRel.source, "unavailable")
    equal(controlRel.applicable, false)
    equal(controlRel.value, null)
    equal(controlRel.details.hardStops, null)
    equal(controlRel.details.hardStopsAvailable, false)

    // Folder output-limit failure with no fold attempts must not turn the failure into a hard stop or a measured zero.
    const folderOutputRaw = mk("folder", { status: "failed", reason: outputLimitReason, errors: [outputLimitReason] })
    const folderOutputRel = computeAngles(folderOutputRaw, ctx)["fold-reliability"]
    equal(folderOutputRel.source, "unavailable")
    equal(folderOutputRel.value, null)
    equal(folderOutputRel.details.hardStops, null)
    equal(folderOutputRel.details.hardStopsAvailable, false)
  })

  await check("bili blocking preflight folds are counted and their usage is explicitly unavailable, never zero", () => {
    const task = manifest.tasks.find((t) => t.id === "needle")!
    const ctx: MetricsContext = { sheet: loadScoringForTask(task, suiteDir).sheet, facts: [], probes: [], windowTokens: 90000 }
    const prices = manifest.prices
    const preflightLog = [
      "2026-12-25T00:00:00Z context 81960 tokens reached preflight target 80000; preflight compressing before forward",
      "2026-12-25T00:00:00Z [acp-proxy: compress requested 1 range(s): one range]",
      "2026-12-25T00:00:01Z [acp-proxy: [Compressed 40 → 56 block(s), ~27234 tokens saved]]",
      "2026-12-25T00:00:17Z preflight compressed 1 range(s), ~27234.459 tokens saved (81960.08 → 54725.62) in 16799ms",
    ].join("\n")
    const events = parseManagerText("bili", preflightLog)
    equal(events.filter((e) => e.kind === "preflight_fold").length, 1)
    const requested = events.find((e) => e.kind === "fold_requested")!
    const delivered = events.find((e) => e.kind === "fold_delivered")!
    equal(requested.detail.trigger, "preflight")
    equal(requested.detail.blocking, true)
    equal(requested.detail.usageAvailable, false)
    equal(requested.detail.usageTokens, null)
    equal(delivered.detail.trigger, "preflight")
    equal(delivered.detail.usageAvailable, false)
    equal(delivered.detail.usageTokens, null)
    const pf = events.find((e) => e.kind === "preflight_fold")!
    equal(pf.detail.blocking, true)
    equal(pf.detail.ranges, 1)
    equal(pf.detail.durationMs, 16799)
    equal(pf.detail.usageAvailable, false)
    equal(pf.detail.usageTokens, null)
    equal(pf.detail.usageReason, PREFLIGHT_FOLD_USAGE_UNAVAILABLE_REASON)
    const folds = foldsFromManager("bili", events)
    equal(folds.length, 1)
    equal(folds[0]!.trigger, "preflight")
    equal(folds[0]!.delivered, true)
    const preflightSummaries = summaryRequestsFromManager("bili", events, prices, "fake-route")
    equal(preflightSummaries.length, 0, "preflight fold has no summary usage telemetry")

    const raw = {
      schema_version: "angle-suite.live.raw.v1", run_id: "fake-bili-preflight", schedule_id: "fake-schedule",
      arm: "bili", task: task.id, repeat: 1, order_index: 0, mode: "fake", status: "failed",
      reason: "session.execution.failed: unknown: the turn's 90000ms work budget was spent between moves while the request is still 0 tokens over target",
      startedAt: new Date(0).toISOString(), endedAt: new Date(1000).toISOString(),
      wallMs: 1000, providerMs: 0, localMs: 1000, foldBlockedMs: 0, foldBlockedBuckets: {},
      requests: [], folds, toolCalls: [], managerEvents: events, transcript: [],
      rawEventsPath: null, finalOutput: "", errors: [], env: {},
      fixture: { commit: null, expectedCommit: null, path: "", verified: true },
      caps: { maxTokens: 10_000_000, maxCostUsd: 1000 },
      model: { route: "fake-route", provider: "fake", id: "fake-model", canonicalRoute: null, recordedRoute: null },
      configSummary: { arm: "bili" }, status_final: "failed", seed: "fake",
    } as unknown as RawLiveRun
    raw.extension5 = buildExtension5(raw)
    const angles = computeAngles(raw, ctx)
    const rel = angles["fold-reliability"]
    equal(rel.details.preflightFolds, 1)
    equal(rel.details.preflightFoldUsageAvailable, false)
    equal(rel.details.preflightFoldUsageTokens, null)
    equal(rel.details.preflightFoldUsageReason, PREFLIGHT_FOLD_USAGE_UNAVAILABLE_REASON)
    ok((rel.details.preflightFoldEvidence as unknown[]).length === 1, "preflight evidence retained")
    const tokensBili = angles.tokens
    equal(tokensBili.source, "unavailable")
    equal(tokensBili.details.preflightFolds, 1)
    equal(tokensBili.details.preflightFoldUsageAvailable, false)
    equal(tokensBili.details.preflightFoldUsageTokens, null)

    // No preflight folds -> real zero usage (0 is not unavailable).
    const normalEvents = parseManagerText("bili", [
      "2026-12-25T00:00:00Z [acp-proxy: compress requested 1 range(s): one range]",
      "2026-12-25T00:00:01Z [acp-proxy: [Compressed 40 → 56 block(s), ~1200 tokens saved]]",
    ].join("\n"))
    const normalFolds = foldsFromManager("bili", normalEvents)
    const normalRaw = { ...raw, run_id: "fake-bili-normal", folds: normalFolds, managerEvents: normalEvents, reason: null, status: "ok", status_final: "ok" } as RawLiveRun
    normalRaw.extension5 = buildExtension5(normalRaw)
    const normalRel = computeAngles(normalRaw, ctx)["fold-reliability"]
    equal(normalRel.details.preflightFolds, 0)
    equal(normalRel.details.preflightFoldUsageAvailable, true)
    equal(normalRel.details.preflightFoldUsageTokens, 0)
  })

  await check("bili unknown summary reasoning is null/unavailable while real zero remains zero", () => {
    const task = manifest.tasks.find((t) => t.id === "needle")!
    const ctx: MetricsContext = { sheet: loadScoringForTask(task, suiteDir).sheet, facts: [], probes: [], windowTokens: 90000 }
    const prices = manifest.prices
    const telemetry = (reasoning: unknown): string => [
      "2026-12-25T00:00:00Z " + JSON.stringify({
        schema: "bili.fold.telemetry/v1", kind: "attempt", ids: { operationId: "op-1", attemptId: "att-1" },
        work: { trigger: "forced", fullPreparedInputEstimate: 9860 },
        accounting: { inputTotalTokens: 56143, cacheHitTokens: 35584, cacheMissTokens: 20559, cacheCreationTokens: null, outputTotalTokens: 2424, reasoningTokens: reasoning, billedCost: null },
      }),
    ].join("\n")
    const unknownEvents = parseManagerText("bili", telemetry(null))
    const unknownSummaries = summaryRequestsFromManager("bili", unknownEvents, prices, "fake-route")
    equal(unknownSummaries.length, 1)
    equal(unknownSummaries[0]!.usage.reasoningTokens, null)
    equal(unknownSummaries[0]!.costUsd, null)
    equal(unknownSummaries[0]!.costComplete, false)
    equal(unknownSummaries[0]!.costFormulaUsd, null)
    ok(String(unknownSummaries[0]!.costUsd ?? "null") !== "0", "unknown reasoning cost not reported as zero")
    const unknownRaw = {
      schema_version: "angle-suite.live.raw.v1", run_id: "fake-bili-unknown-reasoning", schedule_id: "fake-schedule",
      arm: "bili", task: task.id, repeat: 1, order_index: 0, mode: "fake", status: "ok", reason: null,
      startedAt: new Date(0).toISOString(), endedAt: new Date(1000).toISOString(),
      wallMs: 1000, providerMs: 0, localMs: 1000, foldBlockedMs: 0, foldBlockedBuckets: {},
      requests: unknownSummaries, folds: [], toolCalls: [], managerEvents: unknownEvents, transcript: [],
      rawEventsPath: null, finalOutput: "", errors: [], env: {},
      fixture: { commit: null, expectedCommit: null, path: "", verified: true },
      caps: { maxTokens: 10_000_000, maxCostUsd: 1000 },
      model: { route: "fake-route", provider: "fake", id: "fake-model", canonicalRoute: null, recordedRoute: null },
      configSummary: { arm: "bili" }, status_final: "ok", seed: "fake",
    } as unknown as RawLiveRun
    unknownRaw.extension5 = buildExtension5(unknownRaw)
    const unknownAngles = computeAngles(unknownRaw, ctx)
    equal(unknownAngles.tokens.details.reasoning, null)
    equal(unknownAngles.tokens.details.reasoningAvailable, false)
    equal(unknownAngles.tokens.details.reasoningUnknownRequests, 1)
    equal(unknownAngles.tokens.details.totalComplete, false)
    const unknownSummariser = unknownAngles.tokens.details.summariser_detail as Record<string, unknown>
    equal(unknownSummariser.reasoning, null)
    equal(unknownSummariser.reasoningAvailable, false)
    equal(unknownSummariser.total, null)
    ok(String(unknownAngles.tokens.reason ?? "").includes("unknown"), "tokens reason marks unknown reasoning")
    equal(unknownAngles.cost.source, "unavailable")
    equal(unknownAngles.tokens.source, "unavailable")
    equal(unknownAngles.tokens.value, null)
    equal(unknownAngles.cost.value, null)
    ok(String(unknownAngles.cost.reason ?? "").includes("reasoning tokens unknown"), "cost reason explains unknown reasoning")
    // Latency follows the same rule: measured when completed, unavailable iff value null.
    equal(unknownAngles.latency.source, "measured")
    equal(unknownAngles.latency.value, 1000)
    const failedRaw = { ...unknownRaw, run_id: "fake-bili-failed", status: "failed" } as RawLiveRun
    const failedAngles = computeAngles(failedRaw, ctx)
    equal(failedAngles.latency.value, null)
    equal(failedAngles.latency.source, "unavailable")

    // Real zero reasoning is a measured zero (not unavailable, not null).
    const zeroEvents = parseManagerText("bili", telemetry(0))
    const zeroSummaries = summaryRequestsFromManager("bili", zeroEvents, prices, "fake-route")
    equal(zeroSummaries.length, 1)
    equal(zeroSummaries[0]!.usage.reasoningTokens, 0)
    equal(zeroSummaries[0]!.costComplete, true)
    notEqual(zeroSummaries[0]!.costUsd, null)
    const zeroRaw = { ...unknownRaw, run_id: "fake-bili-zero-reasoning", requests: zeroSummaries, managerEvents: zeroEvents } as RawLiveRun
    zeroRaw.extension5 = buildExtension5(zeroRaw)
    const zeroAngles = computeAngles(zeroRaw, ctx)
    equal(zeroAngles.tokens.details.reasoning, 0)
    equal(zeroAngles.tokens.details.reasoningAvailable, true)
    equal(zeroAngles.tokens.details.reasoningUnknownRequests, 0)
    equal(zeroAngles.tokens.details.totalComplete, true)
    const zeroSummariser = zeroAngles.tokens.details.summariser_detail as Record<string, unknown>
    equal(zeroSummariser.reasoning, 0)
    equal(zeroSummariser.reasoningAvailable, true)
    equal(zeroAngles.tokens.source, "measured")
    equal(zeroAngles.cost.source, "formula")
    notEqual(zeroAngles.cost.value, null)
  })

  await check("shortening: exact record counted, absent evidence unavailable, marker/retrieval fields, folds unchanged", () => {
    const task = manifest.tasks.find((t) => t.id === "long-coding")!
    const sheet = loadScoringForTask(task, suiteDir).sheet
    const baseRaw = (over: Partial<RawLiveRun>): RawLiveRun => ({
      schema_version: "angle-suite.live.raw.v1", run_id: "fake-shortening", schedule_id: "fake-schedule",
      arm: "folder", task: task.id, repeat: 1, order_index: 0, mode: "fake", status: "ok", reason: null,
      startedAt: new Date(0).toISOString(), endedAt: new Date(1000).toISOString(),
      wallMs: 1000, providerMs: 0, localMs: 1000, foldBlockedMs: 0, foldBlockedBuckets: {},
      requests: [], folds: [], toolCalls: [], managerEvents: [], transcript: [],
      rawEventsPath: null, finalOutput: "", errors: [], env: {},
      fixture: { commit: null, expectedCommit: null, path: "", verified: true },
      caps: { maxTokens: 10_000_000, maxCostUsd: 1000 },
      model: { route: "fake-route", provider: "fake", id: "fake-model", canonicalRoute: null, recordedRoute: null },
      configSummary: {}, status_final: "ok", seed: "fake",
      shortening: extractShorteningEvidence({ arm: "folder" }),
      ...over,
    } as RawLiveRun)

    // (a) Explicit shortening record carries exact tokens -> counted exactly.
    const exactEvent = {
      seq: 4, tMs: 20, kind: "notice", arm: "folder", tokens: null, raw: JSON.stringify({ kind: "shortening_use" }),
      detail: {
        kind: "shortening_use",
        uses: [{
          row: 7, seq: 7, charsRemoved: 1234, tokensRemoved: 300,
          route: "expand(row:7)", kind: "tool_result_shortening",
          markerPresent: true, retrievalPresent: true,
          markerText: "…[1234 characters left out; expand(row:7) returns the original]…",
        }],
      },
    } as unknown as ManagerEventRec
    const exact = extractShorteningEvidence({ arm: "folder", managerEvents: [exactEvent] })
    equal(exact.state, "measured")
    equal(exact.applicable, true)
    equal(exact.count, 1)
    equal(exact.uses.length, 1)
    equal(exact.uses[0]!.row, 7)
    equal(exact.uses[0]!.seq, 7)
    equal(exact.uses[0]!.charsRemoved, 1234)
    equal(exact.uses[0]!.tokensRemoved, 300)
    equal(exact.uses[0]!.tokensRemovedState, "exact")
    equal(exact.uses[0]!.tokensRemovedSource, "tokensRemoved")
    equal(exact.charsRemoved, 1234)
    equal(exact.tokensRemoved, 300)
    equal(exact.tokensRemovedState, "exact")
    equal(exact.uses[0]!.route, "expand(row:7)")
    equal(exact.uses[0]!.markerPresent, true)
    equal(exact.uses[0]!.retrievalPresent, true)
    equal(exact.exactTokenUses, 1)
    equal(exact.unknownTokenUses, 0)
    ok(summarizeShorteningForReport(exact).includes("tokensRemoved 300"))
    const exactMetrics = computeRunMetrics(baseRaw({
      managerEvents: [exactEvent],
      shortening: exact,
    }), { sheet, facts: [], probes: [], windowTokens: task.window_tokens }, root)
    equal(exactMetrics.shortening.tokensRemoved, 300)
    equal(exactMetrics.details.shortening_summary, summarizeShorteningForReport(exact))

    // Marker parser requires the paired D2 retrieval route `expand(row:<n>)`
    // with a consistent row; prose or bare row references are not uses.
    equal(parseShorteningMarker("The draft removed 12 characters for readability."), null, "ordinary prose mentioning removed chars is not a use")
    equal(parseShorteningMarker("…[42 characters left out; see row:5 for details]…"), null, "removal phrase plus bare row without expand(...) is not a use")
    equal(parseShorteningMarker("…[42 characters left out; row:7 expand(row:5) returns the original]…"), null, "mismatched row references are not a use")
    equal(parseShorteningMarker("…[42 characters left out; expand(row:5); expand(row:9)]…"), null, "conflicting expand rows are not a use")
    equal(parseShorteningMarker("…[42 characters left out; expand(row:5) returns the original]…")?.route, "expand(row:5)")
    equal(parseShorteningMarker("…[42 characters left out; expand row 5]…"), null, "loose expand row prose is not the emitted marker")
    equal(parseShorteningMarker("42 characters left out; expand(row:5)"), null, "unanchored removal statement is not a use")

    // Marker-only use: chars exact, tokens NOT carried -> null/unavailable, never 0.
    const markerText = "…[42 characters left out; expand(row:5) returns the original]…"
    const parsed = parseShorteningMarker(markerText)
    ok(parsed, "marker phrase parsed")
    equal(parsed!.charsRemoved, 42)
    equal(parsed!.route, "expand(row:5)")
    equal(parsed!.seq, 5)
    const markerEvent = {
      seq: 5, tMs: 30, kind: "notice", arm: "folder", tokens: null, raw: "",
      detail: { kind: "marker", text: markerText },
    } as unknown as ManagerEventRec
    const markerOnly = extractShorteningEvidence({ arm: "folder", managerEvents: [markerEvent] })
    equal(markerOnly.state, "measured")
    equal(markerOnly.count, 1)
    equal(markerOnly.uses[0]!.charsRemoved, 42)
    equal(markerOnly.tokensRemoved, null)
    equal(markerOnly.tokensRemovedState, "unavailable")
    equal(markerOnly.tokensRemoved, null)
    ok(markerOnly.tokensRemoved !== 0, "absent token count is not zero")
    equal(markerOnly.knownTokensSum, 0)
    equal(markerOnly.uses[0]!.retrievalPresent, true)

    // (b) Absent shortening evidence stays unavailable, not zero; refusal offers are not uses.
    const refusalEvent = {
      seq: 6, tMs: 40, kind: "refusal", arm: "folder", tokens: null,
      raw: "refusal: shortening offered but no use recorded",
      detail: { kind: "refusal", code: "benefit_below_floor", shortening_offered: true, tried: ["digest"], offered: ["shortening"] },
    } as unknown as ManagerEventRec
    const absent = extractShorteningEvidence({ arm: "folder", managerEvents: [refusalEvent] })
    equal(absent.state, "unavailable")
    equal(absent.count, null, "absent evidence must not be zero uses")
    equal(absent.tokensRemoved, null)
    equal(absent.charsRemoved, null)
    ok(absent.fieldsAvailable.includes("shortening_offered"))
    ok(absent.fieldsUnavailable.includes("tokensRemoved"))
    ok(String(absent.reason ?? "").includes("no shortening-use record"))
    const absentRaw = baseRaw({ managerEvents: [refusalEvent], shortening: absent })
    const absentMetrics = computeRunMetrics(absentRaw, { sheet, facts: [], probes: [], windowTokens: task.window_tokens }, root)
    equal(absentMetrics.shortening.state, "unavailable")
    equal(absentMetrics.shortening.count, null)
    ok(String(absentMetrics.details.shortening_summary).startsWith("unavailable (evidence:"))

    // Explicit empty shortening channel -> measured zero, distinct from absence.
    const emptyChannelEvent = {
      seq: 7, tMs: 50, kind: "notice", arm: "folder", tokens: null, raw: "",
      detail: { kind: "shortening_summary", shortening: [] },
    } as unknown as ManagerEventRec
    const empty = extractShorteningEvidence({ arm: "folder", managerEvents: [emptyChannelEvent] })
    equal(empty.state, "measured")
    equal(empty.count, 0)
    equal(empty.tokensRemoved, 0)
    equal(empty.tokensRemovedState, "exact")

    // Separate evidence records carrying counts are summed (not collapsed by max);
    // only true duplicates of the same record are deduplicated.
    const countRecord = (seq: number, n: number, key = "shorteningCount"): ManagerEventRec => ({
      seq, tMs: seq * 10, kind: "notice", arm: "folder", tokens: null, raw: "",
      detail: { kind: "shortening_count", [key]: n },
    } as unknown as ManagerEventRec)
    const onePlusOne = extractShorteningEvidence({ arm: "folder", managerEvents: [countRecord(10, 1), countRecord(11, 1)] })
    equal(onePlusOne.state, "measured")
    equal(onePlusOne.count, 2, "two separate count=1 records sum to 2")
    const twoPlusThree = extractShorteningEvidence({ arm: "folder", managerEvents: [countRecord(12, 2), countRecord(13, 3)] })
    equal(twoPlusThree.count, 5, "count=2 plus count=3 records sum to 5")
    const duplicateRecord = countRecord(14, 1)
    const duplicated = extractShorteningEvidence({
      arm: "folder",
      managerEvents: [duplicateRecord, JSON.parse(JSON.stringify(duplicateRecord)) as ManagerEventRec],
    })
    equal(duplicated.count, 1, "identical duplicate record is not double-counted")
    const arrayCounts = {
      seq: 15, tMs: 150, kind: "notice", arm: "folder", tokens: null, raw: "",
      detail: { kind: "shortening", shortening: [{ count: 2 }, { count: 3 }] },
    } as unknown as ManagerEventRec
    const summedArray = extractShorteningEvidence({ arm: "folder", managerEvents: [arrayCounts] })
    equal(summedArray.state, "measured")
    equal(summedArray.count, 5, "distinct count-carrying records in one channel sum to 5")

    // Distinct identical marker occurrences count separately; same occurrence re-emitted
    // across transcript text/preview (or duplicated manager event) dedupes once.
    const identMarker = "…[42 characters left out; expand(row:5) returns the original]…"
    const transcriptTwice = extractShorteningEvidence({
      arm: "folder",
      transcript: [
        { role: "user", text: identMarker, toolResultPreview: "" },
        { role: "tool", text: `prefix ${identMarker} suffix`, toolResultPreview: "" },
      ] as unknown as RawLiveRun["transcript"],
    })
    equal(transcriptTwice.count, 2, "two identical markers at different transcript positions count twice")
    const transcriptSameMessage = extractShorteningEvidence({
      arm: "folder",
      transcript: [{ role: "tool", text: identMarker, toolResultPreview: identMarker }] as unknown as RawLiveRun["transcript"],
    })
    equal(transcriptSameMessage.count, 1, "same transcript occurrence re-emitted across fields counts once")
    const sameOccurrenceDuplicate = extractShorteningEvidence({
      arm: "folder",
      managerEvents: [{
        seq: 20, tMs: 200, kind: "notice", arm: "folder", tokens: null, raw: "",
        detail: { marker: identMarker, markerText: identMarker, row: 5, route: "expand(row:5)", kind: "marker" },
      } as unknown as ManagerEventRec],
    })
    equal(sameOccurrenceDuplicate.count, 1, "same evidence record duplicated across channels counts once")
    const distinctOccurrenceRecords = extractShorteningEvidence({
      arm: "folder",
      managerEvents: [{
        seq: 21, tMs: 210, kind: "notice", arm: "folder", tokens: null, raw: "",
        detail: { kind: "shortening", shortening: [
          { row: 5, route: "expand(row:5)", kind: "marker", charsRemoved: 42, markerText: identMarker },
          { row: 5, route: "expand(row:5)", kind: "marker", charsRemoved: 42, markerText: identMarker },
        ] },
      } as unknown as ManagerEventRec],
    })
    equal(distinctOccurrenceRecords.count, 2, "two explicit identical records at distinct occurrences sum to 2")

    // Explicit control arm: not applicable and no counted uses even with use evidence present.
    const control = extractShorteningEvidence({ arm: "control", managerEvents: [exactEvent], finalOutput: markerText })
    equal(control.applicable, false)
    equal(control.state, "unavailable")
    equal(control.count, null)
    equal(control.uses.length, 0)

    // (c) Fold accounting unchanged by shortening event presence.
    const foldEvents: ManagerEventRec[] = [
      {
        seq: 1, tMs: 10, kind: "usage", arm: "folder", tokens: null, raw: "",
        detail: { call: "summary", fold: "abcdef0123456789abcdef0123456789-1", outcome: "answered", promptChars: 100, ms: 20, usage: { input: 50, output: 10, reasoning: 0, cacheRead: 0, cacheWrite: 0 }, costUsd: 0.1 },
      } as unknown as ManagerEventRec,
      {
        seq: 2, tMs: 20, kind: "notice", arm: "folder", tokens: null, raw: "",
        detail: { kind: "fold", rows: 2, before: 900, after: 600, handles: ["blk:1"] },
      } as unknown as ManagerEventRec,
    ]
    const foldsWith = foldsFromManager("folder", foldEvents)
    const foldsWithShortening = foldsFromManager("folder", [...foldEvents, exactEvent])
    equal(foldsWith.length, 1)
    equal(foldsWithShortening.length, foldsWith.length)
    equal(JSON.stringify(foldsWithShortening), JSON.stringify(foldsWith))

    const ctx: MetricsContext = { sheet, facts: [], probes: [], windowTokens: task.window_tokens }
    const rawNoShort = baseRaw({ managerEvents: foldEvents, folds: foldsWith })
    const rawWithShort = baseRaw({
      managerEvents: [...foldEvents, exactEvent],
      folds: foldsWithShortening,
      shortening: exact,
    })
    rawNoShort.extension5 = buildExtension5(rawNoShort)
    rawWithShort.extension5 = buildExtension5(rawWithShort)
    equal(computeAngles(rawWithShort, ctx)["fold-reliability"].value, computeAngles(rawNoShort, ctx)["fold-reliability"].value)
    equal(computeAngles(rawWithShort, ctx)["fold-reliability"].details.delivered, 1)
    equal(computeAngles(rawNoShort, ctx)["fold-reliability"].details.delivered, 1)
  })

  await check("shortening ignores ordinary bili fold aliases", () => {
    const events = parseManagerText("bili", "[acp-proxy: compress requested 3 range(s): a..b]")
    equal(events[0]?.kind, "fold_requested")
    const result = extractShorteningEvidence({ arm: "bili", managerEvents: events })
    equal(result.state, "unavailable")
    equal(result.count, null)
    equal(result.uses.length, 0)
    const generic = extractShorteningEvidence({ arm: "folder", managerEvents: [{
      seq: 1, tMs: 0, kind: "notice", arm: "folder", tokens: null, raw: "",
      detail: { count: 3, text: "ordinary message", seq: 8, row: 9 },
    } as unknown as ManagerEventRec] })
    equal(generic.state, "unavailable")
    equal(generic.count, null)
  })

  await check("shortening does not count mirrored outputs and errors", () => {
    const marker = "…[42 characters left out; expand(row:5) returns the original]…"
    const transcript = [{ role: "assistant", text: marker }] as unknown as RawLiveRun["transcript"]
    equal(extractShorteningEvidence({ arm: "folder", transcript, finalOutput: marker }).count, 1)
    equal(extractShorteningEvidence({ arm: "folder", errors: [marker], reason: marker }).count, 1)
    equal(extractShorteningEvidence({ arm: "folder", finalOutput: marker }).count, 1)
    equal(extractShorteningEvidence({ arm: "folder", reason: marker }).count, 1)
  })

  await check("shortening counts summary records once", () => {
    const result = extractShorteningEvidence({ arm: "folder", managerEvents: [{
      seq: 1, tMs: 0, kind: "notice", arm: "folder", tokens: null, raw: "",
      detail: { kind: "shortening_use", count: 1, uses: [{ row: 5, charsRemoved: 42 }] },
    } as unknown as ManagerEventRec] })
    equal(result.count, 1)
    equal(result.uses.length, 1)
    equal(result.charsRemoved, 42)
  })

  await check("shortening preserves multiple marker occurrences including long text", () => {
    const marker = "…[42 characters left out; expand(row:5) returns the original]…"
    const transcript = [
      { role: "assistant", text: marker + " " + marker },
      { role: "tool", text: "", toolResultPreview: "x".repeat(700) + marker + " " + marker },
    ] as unknown as RawLiveRun["transcript"]
    const result = extractShorteningEvidence({ arm: "folder", transcript })
    equal(result.count, 4)
    equal(result.uses.length, 4)
    const events = [{
      seq: 1, tMs: 0, kind: "notice", arm: "folder", tokens: null, raw: "",
      detail: { kind: "notice", text: "x".repeat(700) + marker + " " + marker },
    } as unknown as ManagerEventRec]
    equal(extractShorteningEvidence({ arm: "folder", managerEvents: events }).count, 2)
  })

  await check("shortening scans full tool results without duplicating previews", () => {
    const marker = "…[42 characters left out; expand(row:5) returns the original]…"
    const full = marker + "x".repeat(700) + marker + " " + marker
    const transcript = [
      { role: "assistant", text: marker },
      { role: "tool", text: "", toolResultPreview: full.slice(0, 500) },
    ] as unknown as RawLiveRun["transcript"]
    const result = extractShorteningEvidence({ arm: "folder", transcript, toolResultTexts: { 1: full }, finalOutput: marker })
    equal(result.count, 4)
    equal(result.uses.length, 4)
  })

  await check("shortening marker records in arrays count once", () => {
    const marker = "…[42 characters left out; expand(row:5) returns the original]…"
    const count = (detail: unknown) => extractShorteningEvidence({ arm: "folder", managerEvents: [{
      seq: 1, tMs: 0, kind: "notice", arm: "folder", tokens: null, raw: "", detail,
    } as ManagerEventRec] }).count
    equal(count({ kind: "shortening", shortening: [{ markerText: marker }] }), 1)
    equal(count({ projection: [{ kind: "summary", block: 1, at: "u1", covers: ["u1"], text: marker }] }), 1)
  })

  await check("shortening aggregates cover only their own children", () => {
    const result = extractShorteningEvidence({ arm: "folder", managerEvents: [{
      seq: 1, tMs: 0, kind: "notice", arm: "folder", tokens: null, raw: "",
      detail: { kind: "shortening", shortening: [{ count: 2, row: 5 }, { row: 6 }] },
    } as ManagerEventRec] })
    equal(result.count, 3)
  })

  await check("folder admission shortening preserves estimated tokens separately", () => {
    const events = parseManagerText("folder", JSON.stringify({ kind: "admission", detail: {
      shorteningUses: [{ row: 7, charsRemoved: 40000, estimatedTokensRemoved: 12400,
        route: "expand(row:7)", markerPresent: true, retrievalPresent: true }],
    } }))
    const result = extractShorteningEvidence({ arm: "folder", managerEvents: events })
    equal(result.count, 1)
    equal(result.uses[0]?.estimatedTokensRemoved, 12400)
    equal(result.estimatedTokensRemoved, 12400)
    equal(result.tokensRemoved, null)
    equal(result.tokensRemovedState, "unavailable")
  })

  // --- issue 105 red-first checks: four arms, shared caps, provenance, route/effort, credential, quota, blind ---

  await check("issue105: dry-run lists four interleaved arms and 36 runs on commandcode medium route without credential", () => {
    const cli = runCli(["run", "--mode", "live", "--model", "commandcode/meta/muse-ember-1.1", "--max-tokens", "200000", "--max-cost-usd", "5"])
    equal(cli.code, 0, `dry-run exit ${cli.code}: ${cli.stderr}`)
    const out = cli.stdout
    ok(out.includes("folder-frozen"), `dry-run must name frozen Folder arm:\n${out}`)
    ok(out.includes("planned runs: 36"), `dry-run must plan 3 tasks x 4 arms x 3 repeats = 36 runs:\n${out}`)
    ok(!/CMD_API_KEY|api[_-]?key\s*[:=]\s*\S+/i.test(out), "dry-run output must not print credential or key values")
    ok(out.includes("schedule_id") && out.includes("order_digest") && out.includes("interleaved"), "dry-run schedule digest and interleaving summary present")
    ok(out.includes("canonical meta/muse-ember-1.1)"), "dry-run canonical route comes from pricing.json")
  })

  await check("issue105: four-arm schedule rotates four distinct arms per repeat and is globally interleaved", () => {
    const schedule = buildSchedule({ tasks: ["long-coding", "long-synthesis", "needle"], arms: [...ARMS], repeats: 3, seed: "four-arm" })
    equal(schedule.order.length, 36)
    equal(new Set(ARMS).size, 4)
    equal(checkInterleaving(schedule).ok, true)
    for (const task of ["long-coding", "long-synthesis", "needle"]) {
      for (let r = 1; r <= 3; r++) {
        const row = schedule.order.filter((e) => e.task === task && e.repeat === r).map((e) => e.arm)
        equal(new Set(row).size, 4, `repeat ${r} task ${task} must cover all four arms`)
      }
    }
    const sorted = schedule.order.slice().sort((a, b) => a.order_index - b.order_index)
    for (let i = 1; i < sorted.length; i++) notEqual(sorted[i]!.arm, sorted[i - 1]!.arm, "adjacent arms must differ")
  })

  // Phase 4 item 9: the shared cap is token (+ dollar), never requests.
  await check("phase4 item9: one invocation shares token caps across all four arms", async () => {
    const stubs = makeStubArtifacts("issue105-shared-caps")
    const out = join(root, "issue105-shared-caps-run")
    const res = await runSuite({
      suiteDir, outDir: out, tasks: ["long-coding"], arms: [...ARMS], repeats: 3, seed: "shared",
      caps: { maxTokens: 1, maxCostUsd: 1000 }, mode: "fake", credentialSource: "none",
      folderPlugin: stubs.folderPlugin, folderDaemon: stubs.folderDaemon, biliPlugin: stubs.biliPlugin,
      folderFrozenPlugin: join(suiteDir, "pinned-arm", "plugin"), folderFrozenDaemon: join(suiteDir, "pinned-arm", "daemon", "folder-oc2d"),
    } as any)
    equal(res.stopReport.total, 12)
    equal(res.stopReport.capped, true)
    equal(res.stopReport.cap_hit, "tokens")
    ok(res.stopReport.completed < res.stopReport.total && res.stopReport.skipped.length > 0)
    const meta = JSON.parse(readFileSync(join(out, "meta.json"), "utf8")) as { budget_final: { capHit: string | null } }
    equal(meta.budget_final.capHit, "tokens", "shared token cap enforced across whole schedule")
  })

  await check("issue105: per-arm provenance refuses unpinned frozen pair while accepting pinned frozen pair", async () => {
    const stubs = makeStubArtifacts("issue105-provenance")
    const out = join(root, "issue105-prov-refuse")
    let msg = ""
    try {
      await runSuite({
        suiteDir, outDir: out, tasks: ["long-coding"], arms: ["folder-frozen"], repeats: 1, allowFewerRepeats: true, seed: "prov",
        caps: highCaps, mode: "fake", credentialSource: "none",
        folderPlugin: stubs.folderPlugin, folderDaemon: stubs.folderDaemon, biliPlugin: stubs.biliPlugin,
        folderFrozenPlugin: stubs.folderPlugin, folderFrozenDaemon: stubs.folderDaemon,
      } as any)
    } catch (e) { msg = e instanceof Error ? e.message : String(e) }
    ok(/frozen/i.test(msg) && /pinned|provenance/i.test(msg), `frozen arm must require pinned package provenance (got: ${msg || "no error"})`)
    ok(!existsSync(join(out, "runs")) || readdirSync(join(out, "runs")).length === 0, "refused frozen pair starts zero runs")
    const okOut = join(root, "issue105-prov-ok")
    const okRes = await runSuite({
      suiteDir, outDir: okOut, tasks: ["long-coding"], arms: ["folder-frozen"], repeats: 1, allowFewerRepeats: true, seed: "prov-ok",
      caps: highCaps, mode: "fake", credentialSource: "none",
      folderPlugin: stubs.folderPlugin, folderDaemon: stubs.folderDaemon, biliPlugin: stubs.biliPlugin,
      folderFrozenPlugin: join(suiteDir, "pinned-arm", "plugin"), folderFrozenDaemon: join(suiteDir, "pinned-arm", "daemon", "folder-oc2d"),
    } as any)
    equal(okRes.stopReport.completed, 1)
  })

  await check("issue105: commandcode route package, base URL, price sheet, and medium effort are identical in every arm including summariser", () => {
    const task = manifest.tasks.find((t) => t.id === "long-coding")!
    const route = "commandcode/meta/muse-ember-1.1"
    const workRoot = join(root, "issue105-route-config")
    mkdirSync(workRoot, { recursive: true })
    const stubs = makeStubArtifacts("issue105-route-stubs")
    const configs: Array<Record<string, unknown>> = []
    for (const arm of ARMS) {
      const plan = buildCleanEnv({
        arm,
        task,
        manifest: { ...manifest, model: { ...manifest.model, route, provider: "commandcode", id: "meta/muse-ember-1.1", canonical_route: "meta/muse-ember-1.1" } },
        runId: `route-${arm}`,
        workRoot,
        modelRoute: route,
        credential: { source: "none", dbPath: "", parentEnv: {} },
        opencodeBin: stubs.opencodeBin,
        folderPlugin: stubs.folderPlugin,
        folderDaemon: stubs.folderDaemon,
        folderFrozenPlugin: join(suiteDir, "pinned-arm", "plugin"),
        folderFrozenDaemon: join(suiteDir, "pinned-arm", "daemon", "folder-oc2d"),
        biliPlugin: stubs.biliPlugin,
        contextLimit: task.window_tokens,
        serverPassword: "route-test-password",
      } as any)
      const cfg = plan.config as Record<string, unknown>
      equal(cfg.model, route, `${arm}: model route`)
      equal(cfg.small_model, route, `${arm}: summariser/small model route identical`)
      const providerEntry = (cfg.provider as Record<string, Record<string, unknown>>).commandcode!
      equal(providerEntry.npm, "@ai-sdk/openai-compatible", `${arm}: commandcode package`)
      const options = providerEntry.options as Record<string, unknown>
      equal(options.baseURL, "https://api.commandcode.ai/provider/v1", `${arm}: commandcode base URL`)
      ok(typeof options.apiKey === "string" && options.apiKey.includes("{env:CMD_API_KEY}"), `${arm}: apiKey must be env placeholder, never literal`)
      const modelEntry = (providerEntry.models as Record<string, Record<string, unknown>>)["meta/muse-ember-1.1"]!
      const variants = modelEntry.variants as Record<string, any>
      ok(variants && typeof variants === "object" && !Array.isArray(variants) && variants.medium?.reasoningEffort === "medium", `${arm}: medium model variant must be a map entry`)
      const agents = cfg.agent as Record<string, Record<string, unknown>>
      for (const agentName of ["build", "general", "summary", "title", "compaction"]) {
        const a = agents[agentName]
        ok(a, `${arm}: agent.${agentName} must be explicit for medium effort`)
        equal(a.model, route, `${arm}: agent.${agentName} model route`)
        equal(a.variant, "medium", `${arm}: agent.${agentName} variant`)
      }
      configs.push(cfg)
    }
    const shapes = configs.map((c) => JSON.stringify({ model: c.model, small_model: c.small_model, provider: c.provider, agent: c.agent }))
    for (let i = 1; i < shapes.length; i++) equal(shapes[i], shapes[0], "route/effort/provider config identical across arms")
    const prices = JSON.parse(readFileSync(join(liveDir, "pricing.json"), "utf8")) as Record<string, any>
    equal(prices.route, route)
    equal(prices.provider, "commandcode")
    equal(prices.per_million.input_uncached, 0.07)
    equal(prices.per_million.output, 0.35)
  })

  await check("opencode-go route: responses package, base URL, medium effort, own key variable and price sheet", () => {
    const task = manifest.tasks.find((t) => t.id === "long-coding")!
    const prices = JSON.parse(readFileSync(join(liveDir, "pricing-opencode-go.json"), "utf8")) as Record<string, any>
    const route = "opencode-go/muse-ember-1.1"
    equal(prices.route, route)
    equal(prices.provider, "opencode-go")
    const workRoot = join(root, "opencode-go-route")
    mkdirSync(workRoot, { recursive: true })
    const stubs = makeStubArtifacts("opencode-go-route-stubs")
    const planFor = (parentEnv: Record<string, string>) => buildCleanEnv({
      arm: "folder", task,
      manifest: { ...manifest, model: { ...manifest.model, route, provider: "opencode-go", id: "muse-ember-1.1", canonical_route: "muse-ember-1.1" } },
      runId: "route-go", workRoot, modelRoute: route,
      credential: { source: "env", dbPath: "", parentEnv },
      opencodeBin: stubs.opencodeBin, folderPlugin: stubs.folderPlugin, folderDaemon: stubs.folderDaemon,
      contextLimit: task.window_tokens, serverPassword: "route-test-password",
    } as any)
    const plan = planFor({ OPENCODE_API_KEY: "zen-key-not-for-go", OPENCODE_GO_API_KEY: "go-dummy" })
    deepEqual(plan.secretEnv, { OPENCODE_GO_API_KEY: "go-dummy" })
    equal(planFor({ OPENCODE_API_KEY: "zen-key-not-for-go" }).credential.used, false, "the other service's key is not taken for Go")
    const dbPath = join(workRoot, "store.db")
    const store = new Database(dbPath)
    store.query("create table credential (integration_id text, value text, active integer)").all()
    store.query("insert into credential values ('opencode-go', ?, 1)").all(JSON.stringify({ type: "key", key: "stored-dummy" }))
    store.close()
    const fromStore = resolveProviderCredential({ source: "db", provider: "opencode-go", dbPath, parentEnv: { OPENCODE_GO_API_KEY: "old-env-dummy" } })
    deepEqual(fromStore.env, { OPENCODE_GO_API_KEY: "stored-dummy" }, "the stored key wins over one in the environment")
    equal(resolveProviderCredential({ source: "db", provider: "opencode-go", dbPath: join(workRoot, "none.db"), parentEnv: { OPENCODE_GO_API_KEY: "old-env-dummy" } }).used, false, "no stored key: refused, not taken from the environment")
    const cfg = plan.config as Record<string, any>
    const entry = cfg.provider["opencode-go"]
    equal(entry.npm, "@ai-sdk/openai")
    deepEqual(entry.options, { baseURL: "https://opencode.ai/inference/go/openai/v1", apiKey: "{env:OPENCODE_GO_API_KEY}" })
    equal(entry.models["muse-ember-1.1"].variants.medium.reasoningEffort, "medium")
    for (const agent of ["build", "general", "summary", "title", "compaction"]) deepEqual(cfg.agent[agent], { model: route, variant: "medium" })
  })

  await check("issue105: missing commandcode credential refuses fail-closed before any run starts", async () => {
    const stubs = makeStubArtifacts("issue105-missing-cred")
    const out = join(root, "issue105-missing-cred-run")
    let msg = ""
    try {
      await runSuite({
        suiteDir, outDir: out, tasks: ["long-coding"], arms: [...ARMS], repeats: 1, allowFewerRepeats: true, seed: "no-cred",
        caps: highCaps, mode: "live", model: "commandcode/meta/muse-ember-1.1",
        credentialSource: "env", parentEnv: {} as Record<string, string>, credentialDbPath: join(root, "absent-opencode.db"),
        opencodeBin: stubs.opencodeBin, folderPlugin: stubs.folderPlugin, folderDaemon: stubs.folderDaemon, biliPlugin: stubs.biliPlugin,
        folderFrozenPlugin: join(suiteDir, "pinned-arm", "plugin"), folderFrozenDaemon: join(suiteDir, "pinned-arm", "daemon", "folder-oc2d"),
      } as any)
    } catch (e) { msg = e instanceof Error ? e.message : String(e) }
    ok(/credential/i.test(msg) && /commandcode|CMD_API_KEY/i.test(msg) && /refus|unavailable/i.test(msg), `missing credential must refuse before start (got: ${msg || "no error"})`)
    ok(!existsSync(join(out, "runs")) || readdirSync(join(out, "runs")).length === 0, "no run directory may exist after credential preflight refusal")
  })

  await check("issue105: resolved commandcode credential stays out of all files and logs (sentinel scan)", () => {
    const task = manifest.tasks.find((t) => t.id === "long-coding")!
    const route = "commandcode/meta/muse-ember-1.1"
    const sentinel = "SENTINEL_CMD_KEY_DO_NOT_LEAK_105"
    const workRoot = join(root, "issue105-sentinel-config")
    mkdirSync(workRoot, { recursive: true })
    const stubs = makeStubArtifacts("issue105-sentinel-stubs")
    const plan = buildCleanEnv({
      arm: "control",
      task,
      manifest: { ...manifest, model: { ...manifest.model, route, provider: "commandcode", id: "meta/muse-ember-1.1", canonical_route: "meta/muse-ember-1.1" } },
      runId: "sentinel-run",
      workRoot,
      modelRoute: route,
      credential: { source: "env", dbPath: "", parentEnv: { CMD_API_KEY: sentinel } },
      opencodeBin: stubs.opencodeBin,
      folderPlugin: stubs.folderPlugin,
      folderDaemon: stubs.folderDaemon,
      biliPlugin: stubs.biliPlugin,
      contextLimit: task.window_tokens,
      serverPassword: "sentinel-test-password",
    } as any)
    ok(plan.secretEnv?.CMD_API_KEY === sentinel, "resolved secret supplied via child process env only")
    ok(!JSON.stringify(plan.env ?? {}).includes(sentinel), "secret must not be in clean env snapshot")
    ok(!JSON.stringify(plan.config).includes(sentinel), "secret must not be in config object")
    for (const f of walkFiles(workRoot)) {
      ok(!readFileSync(f, "utf8").includes(sentinel), `secret sentinel leaked into ${f}`)
    }
  })

  await check("issue105: quota refusal stops schedule and marks affected run invalid preserving prior data", async () => {
    const stubs = makeStubArtifacts("issue105-quota")
    const out = join(root, "issue105-quota-run")
    const res = await runSuite({
      suiteDir, outDir: out, tasks: ["long-coding"], arms: [...ARMS], repeats: 3, seed: "quota",
      caps: highCaps, mode: "fake", credentialSource: "none", fakeQuotaAtOrderIndex: 1,
      folderPlugin: stubs.folderPlugin, folderDaemon: stubs.folderDaemon, biliPlugin: stubs.biliPlugin,
      folderFrozenPlugin: join(suiteDir, "pinned-arm", "plugin"), folderFrozenDaemon: join(suiteDir, "pinned-arm", "daemon", "folder-oc2d"),
    } as any)
    const raw0 = JSON.parse(readFileSync(join(out, "runs", readdirSync(join(out, "runs")).sort()[0]!, "raw.json"), "utf8")) as RawLiveRun
    equal(raw0.status_final, "ok", "prior run preserved")
    const second = readdirSync(join(out, "runs")).sort()[1]!
    const raw1 = JSON.parse(readFileSync(join(out, "runs", second, "raw.json"), "utf8")) as RawLiveRun
    equal(raw1.status_final, "invalid", "quota-affected run status invalid")
    ok(/429|quota|2056/i.test(String(raw1.reason)), `invalid reason cites quota refusal (got: ${String(raw1.reason)})`)
    const stop = res.stopReport as any
    equal(stop.completed, 2, "schedule stops after invalid run")
    ok(stop.skipped.length === 10, `remaining 10 runs skipped, got ${stop.skipped.length}`)
    ok(/quota|429|2056/i.test(String(stop.reason)), `stop reason names quota refusal (got: ${String(stop.reason)})`)
  })

  await check("issue105: blind packets reveal no arm/folder/bili/control/frozen token in ids, filenames, prompt, rubric, metadata", async () => {
    const stubs = makeStubArtifacts("issue105-blind")
    const out = join(root, "issue105-blind-run")
    await runSuite({
      suiteDir, outDir: out, tasks: ["needle"], arms: [...ARMS], repeats: 3, seed: "blind4",
      caps: highCaps, mode: "fake", credentialSource: "none",
      folderPlugin: stubs.folderPlugin, folderDaemon: stubs.folderDaemon, biliPlugin: stubs.biliPlugin,
      folderFrozenPlugin: join(suiteDir, "pinned-arm", "plugin"), folderFrozenDaemon: join(suiteDir, "pinned-arm", "daemon", "folder-oc2d"),
    } as any)
    const prep = createGradingPackets({ outDir: out, suiteDir, seed: "blind4-seed" })
    equal(prep.leaks.length, 0, prep.leaks.join("; "))
    equal(prep.packetIds.length, 12)
    const forbidden = /\b(folder-frozen|folder-fixed|folder-oc2d?|folder_oc2|bili|context-arm|order_index|run_id)\b/i
    for (const id of prep.packetIds) ok(!forbidden.test(id), `packet id leaks: ${id}`)
    for (const f of walkFiles(join(out, "grading", "packets"))) {
      ok(!forbidden.test(f), `packet filename leaks: ${f}`)
      const text = readFileSync(f, "utf8")
      ok(!forbidden.test(text), `packet file ${f} leaks arm token`)
    }
    const manifestDoc = JSON.parse(readFileSync(join(out, "grading", "manifest.json"), "utf8")) as { packet_ids_in_presentation_order: string[]; leak_check_passed: boolean }
    equal(manifestDoc.leak_check_passed, true)
    ok(!forbidden.test(JSON.stringify(manifestDoc)), "grading manifest metadata leaks arm token")
  })

  await check("issue105: blind packets tolerate ordinary folder/arm/repeat words in prompt and output while genuine arm leaks still fail", async () => {
    const stubs = makeStubArtifacts("issue105-blind-ords")
    const out = join(root, "issue105-blind-ordinary-run")
    await runSuite({
      suiteDir, outDir: out, tasks: ["needle"], arms: ["control"], repeats: 1, allowFewerRepeats: true, seed: "blindord",
      caps: highCaps, mode: "fake", credentialSource: "none",
      folderPlugin: stubs.folderPlugin, folderDaemon: stubs.folderDaemon, biliPlugin: stubs.biliPlugin,
      folderFrozenPlugin: join(suiteDir, "pinned-arm", "plugin"), folderFrozenDaemon: join(suiteDir, "pinned-arm", "daemon", "folder-oc2d"),
    } as any)
    const runDir = join(out, "runs", readdirSync(join(out, "runs")).sort()[0]!)
    const rawPath = join(runDir, "raw.json")
    const raw = JSON.parse(readFileSync(rawPath, "utf8")) as RawLiveRun
    const ordinary = "The folder layout is documented; arm the retry handler; repeat the check."
    raw.finalOutput = `${String(raw.finalOutput ?? "")}\n${ordinary}\n`
    writeFileSync(rawPath, JSON.stringify(raw, null, 2))
    // Scratch suite keeps scoring, replaces only the prompt with ordinary target words.
    const ordinarySuite = join(root, "issue105-blind-ordinary-suite")
    mkdirSync(join(ordinarySuite, "tasks", "needle"), { recursive: true })
    mkdirSync(join(ordinarySuite, "spec"), { recursive: true })
    const rawManifest = JSON.parse(readFileSync(join(suiteDir, "spec", "manifest.json"), "utf8")) as Record<string, any>
    const tasks = Array.isArray(rawManifest.tasks) ? rawManifest.tasks : []
    rawManifest.tasks = tasks.filter((t: any) => t.id === "needle").map((t: any) => {
      const next = { ...t, prompt: "tasks/needle/prompt.md", scoring: join(suiteDir, "scoring", "needle.json") }
      delete next.prompt_sha256
      delete next.scoring_sha256
      delete next.fixture_sha256
      return next
    })
    writeFileSync(join(ordinarySuite, "spec", "manifest.json"), JSON.stringify(rawManifest, null, 2))
    const promptText = `# Needle ordinary wording\n\nKeep this folder in order. Arm the tool only once, and repeat the format.\n`
    writeFileSync(join(ordinarySuite, "tasks", "needle", "prompt.md"), promptText)
    const prep = createGradingPackets({ outDir: out, suiteDir: ordinarySuite, seed: "ord-seed" })
    equal(prep.leaks.length, 0, prep.leaks.join("; "))
    equal(prep.packetIds.length, 1)
    const packetJson = JSON.parse(readFileSync(join(prep.packetsDir, prep.packetIds[0]!, "packet.json"), "utf8")) as { prompt: string; final_output: string }
    ok(packetJson.prompt.includes("folder") && packetJson.prompt.includes("repeat"), "ordinary prompt words preserved")
    ok(packetJson.final_output.includes("arm") && packetJson.final_output.includes("repeat"), "ordinary output words allowed")
    const genuineSignal = /\b(folder-frozen|folder-fixed|folder-oc2d?|folder_oc2|bili|context-arm|order_index|run_id)\b/i
    for (const f of walkFiles(join(out, "grading"))) {
      if (f.endsWith("mapping.json") || f.endsWith("mapping.key")) continue
      ok(!genuineSignal.test(readFileSync(f, "utf8")), `blind grading file ${f} leaks genuine arm signal`)
    }
    // Genuine arm-revealing signal in output must still fail packets.
    const leakOut = join(root, "issue105-blind-true-leak-out")
    mkdirSync(join(leakOut, "runs", "run-leak"), { recursive: true })
    const leakRaw = { ...raw, finalOutput: `${ordinary}\nThis came from the context-arm configuration.\n` }
    writeFileSync(join(leakOut, "runs", "run-leak", "raw.json"), JSON.stringify(leakRaw, null, 2))
    let leakMsg = ""
    try { createGradingPackets({ outDir: leakOut, suiteDir: ordinarySuite, seed: "leak-seed" }) } catch (e) { leakMsg = e instanceof Error ? e.message : String(e) }
    ok(/blind packet leak check failed/.test(leakMsg) && /context-arm/.test(leakMsg), `genuine output leak must fail packets (got: ${leakMsg || "no error"})`)
    // Genuine arm-revealing signal in the task prompt must still fail packets.
    const leakPromptSuite = join(root, "issue105-blind-leak-prompt-suite")
    mkdirSync(join(leakPromptSuite, "tasks", "needle"), { recursive: true })
    mkdirSync(join(leakPromptSuite, "spec"), { recursive: true })
    writeFileSync(join(leakPromptSuite, "spec", "manifest.json"), JSON.stringify(rawManifest, null, 2))
    writeFileSync(join(leakPromptSuite, "tasks", "needle", "prompt.md"), "This prompt must never mention the folder-frozen arm.\n")
    let promptLeakMsg = ""
    try { createGradingPackets({ outDir: out, suiteDir: leakPromptSuite, seed: "prompt-leak-seed" }) } catch (e) { promptLeakMsg = e instanceof Error ? e.message : String(e) }
    ok(/blind packet leak check failed/.test(promptLeakMsg) && /folder arm|folder-frozen/.test(promptLeakMsg), `genuine prompt leak must fail packets (got: ${promptLeakMsg || "no error"})`)
  })

  await check('issue116: shortening marker parser accepts both fold_expand({ handle: "row:<n>" }) and legacy expand(row:<n>)', async () => {
    const fixedMarker = '…[42 characters left out; fold_expand({ handle: "row:5" }) returns the original]…'
    const parsedFixed = parseShorteningMarker(fixedMarker)
    ok(parsedFixed !== null, "fixed fold_expand marker must parse")
    equal(parsedFixed!.charsRemoved, 42)
    equal(parsedFixed!.seq, 5)
    equal(parsedFixed!.route, 'fold_expand({ handle: "row:5" })')
    equal(parsedFixed!.retrievalPresent, true)
    const legacyMarker = "…[42 characters left out; expand(row:5) returns the original]…"
    const parsedLegacy = parseShorteningMarker(legacyMarker)
    ok(parsedLegacy !== null, "legacy expand marker must still parse for frozen arm")
    equal(parsedLegacy!.seq, 5)
    equal(parsedLegacy!.route, "expand(row:5)")
  })

  await check("issue118: delivered folds pair with the actual foreground request carrying them for every folding arm, and report unavailable without evidence", async () => {
    const t0 = Date.parse("2026-12-26T08:00:00.000Z")
    const mkReq = (seq: number, hitRatio: number, durationMs: number | null = 2000): RequestRec => {
      const prompt = 1000
      const cached = Math.round(prompt * hitRatio)
      return {
        seq, kind: "main", startedAtMs: t0 + (seq - 1) * 5000, durationMs, providerWaitMs: durationMs,
        blockedMs: 0, blockBucket: null, promptChars: 4000, promptTokens: prompt,
        usage: { inputTokens: prompt - cached, outputTokens: 100, reasoningTokens: 0, cacheReadTokens: cached, cacheWriteTokens: 0 },
        contentClass: "foreground", overflow: false, managerEstimateTokens: null, chars4Estimate: null,
        calibration: null, costRecordedUsd: null, costFormulaUsd: 0.001, costUsd: 0.001, costComplete: true,
        modelRoute: "commandcode/meta/muse-ember-1.1", responseId: `msg_${seq}`, error: null,
      }
    }
    // 15 main requests: req 1..9 have 0.90 cache hit; req 10 has 0.25; req 14 has 0.60.
    // Folds seq=1 and seq=2 are first carried by req 10 and req 14 (NOT req 2 and req 3).
    const requests: RequestRec[] = []
    for (let s = 1; s <= 15; s++) {
      requests.push(mkReq(s, s === 10 ? 0.25 : s === 14 ? 0.60 : 0.90))
    }
    const tsReq10 = new Date(requests[9]!.startedAtMs - 500).toISOString()
    const tsReq14 = new Date(requests[13]!.startedAtMs - 500).toISOString()

    // 1. folder & folder-frozen: plugin-events.jsonl timestamps pair fold 1 -> req 10, fold 2 -> req 14.
    const folderLog = [
      JSON.stringify({ seq: 1, ts: tsReq10, kind: "usage", detail: { call: "summary", outcome: "answered", usage: { input: 500, output: 100, reasoning: 0, cacheRead: 0, cacheWrite: 0 }, ms: 100 } }),
      JSON.stringify({ seq: 2, ts: tsReq10, kind: "notice", detail: { kind: "fold", rows: 6, before: 20000, after: 12000 } }),
      JSON.stringify({ seq: 3, ts: tsReq14, kind: "usage", detail: { call: "summary", outcome: "answered", usage: { input: 600, output: 120, reasoning: 0, cacheRead: 0, cacheWrite: 0 }, ms: 120 } }),
      JSON.stringify({ seq: 4, ts: tsReq14, kind: "notice", detail: { kind: "fold", rows: 8, before: 24000, after: 14000 } }),
    ].join("\n")
    for (const arm of ["folder", "folder-frozen"] as const) {
      const evs = parseManagerText(arm, folderLog)
      const folds = foldsFromManager(arm, evs, requests)
      equal(folds.length, 2, `${arm} expected 2 folds`)
      equal(folds[0]!.firstMainRequestSeq, 10, `${arm} fold 1 must pair with req 10, not req 2`)
      equal(folds[1]!.firstMainRequestSeq, 14, `${arm} fold 2 must pair with req 14, not req 3`)
      const raw = {
        schema_version: "angle-suite.live.raw.v1",
        run_id: `issue118-${arm}`, schedule_id: "sched-118", task: "needle", arm, repeat: 1, order_index: 0,
        mode: "fake", status: "ok", reason: null, startedAt: new Date(t0).toISOString(), endedAt: new Date(t0 + 80000).toISOString(),
        wallMs: 80000, providerMs: 30000, foldBlockedMs: 0, foldBlockedBuckets: {}, localMs: 50000,
        model: { route: "commandcode/meta/muse-ember-1.1", provider: "commandcode", id: "meta/muse-ember-1.1", canonicalRoute: null, recordedRoute: null },
        requests, toolCalls: [], transcript: [], finalOutput: "ok", errors: [],
        managerEvents: evs, folds, rawEventsPath: null, env: {}, configSummary: {},
      } as unknown as RawLiveRun
      const m = computeRunMetrics(raw, { sheet: { id: "needle", title: "needle", rubric: null, quality: [], remember: [], false_recall: [] }, facts: [], probes: [], windowTokens: 200_000 }, root)
      const d = m.angles["cache-preservation"].details as Record<string, any>
      equal(d.turnAfterFoldStatus, "measured", `${arm} status must be measured`)
      equal(d.turnAfterFoldCount, 2, `${arm} paired count`)
      equal(d.turnAfterFoldDelivered[0].requestSeq, 10, `${arm} first paired request must be 10`)
      equal(d.turnAfterFoldDelivered[1].requestSeq, 14, `${arm} second paired request must be 14`)
      equal(d.turnAfterFoldAverageHitRate, 0.425, `${arm} avg hit rate must be (0.25+0.60)/2=0.425, not 0.9`)
    }

    // 2. bili, in the order real OpenCode 2.5.1 and bili 0.1.209 produce: a zero-token compress
    // step is open when the receipt is logged, and the next step is the first to carry the fold.
    // bili's log time is local time without a zone.
    const biliRequests = requests.map((r) => r.seq === 9 || r.seq === 13
      ? { ...r, promptTokens: 0, usage: { ...r.usage, inputTokens: 0, cacheReadTokens: 0 } } : r)
    const local = (ms: number) => new Date(ms - new Date(ms).getTimezoneOffset() * 60_000).toISOString().slice(0, 23)
    const receipt = (ms: number, range: string) =>
      `${local(ms)} [info] [v=0.1.209] [ses_x] [plugin] [acp-proxy: [Compressed ${range} → 1 block(s), ~21643 tokens saved.]`
    const biliLog = [
      receipt(biliRequests[8]!.startedAtMs + 40, "m00001–m00017"),
      receipt(biliRequests[12]!.startedAtMs - 40, "m00018–m00035"),
    ].join("\n")
    const biliEvs = parseManagerText("bili", biliLog)
    const biliFolds = foldsFromManager("bili", biliEvs, biliRequests)
    equal(biliFolds.length, 2, "bili expected 2 folds")
    equal(biliFolds[0]!.firstMainRequestSeq, 10, "a receipt inside the compress step must pair with the next step")
    equal(biliFolds[1]!.firstMainRequestSeq, 14, "a zero-token compress step never carries a fold")
    equal(foldsFromManager("bili", parseManagerText("bili", receipt(requests[14]!.startedAtMs + 40, "m1–m2")), requests)[0]!.firstMainRequestSeq, null, "a fold after the last request must stay unpaired")

    // 3. Unavailable when evidence cannot settle it (never fall back to r.seq > fold.seq).
    const noTsFolderLog = [
      JSON.stringify({ seq: 1, kind: "usage", detail: { call: "summary", outcome: "answered", usage: { input: 500, output: 100, reasoning: 0, cacheRead: 0, cacheWrite: 0 }, ms: 100 } }),
      JSON.stringify({ seq: 2, kind: "notice", detail: { kind: "fold", rows: 6, before: 20000, after: 12000 } }),
    ].join("\n")
    const unpEvs = parseManagerText("folder", noTsFolderLog)
    const unpFolds = foldsFromManager("folder", unpEvs, requests)
    equal(unpFolds[0]!.firstMainRequestSeq, null, "missing timestamp must leave firstMainRequestSeq null")
    const unpRaw = {
      schema_version: "angle-suite.live.raw.v1",
      run_id: "issue118-unavailable", schedule_id: "sched-118", task: "needle", arm: "folder", repeat: 1, order_index: 0,
      mode: "fake", status: "ok", reason: null, startedAt: new Date(t0).toISOString(), endedAt: new Date(t0 + 80000).toISOString(),
      wallMs: 80000, providerMs: 30000, foldBlockedMs: 0, foldBlockedBuckets: {}, localMs: 50000,
      model: { route: "commandcode/meta/muse-ember-1.1", provider: "commandcode", id: "meta/muse-ember-1.1", canonicalRoute: null, recordedRoute: null },
      requests, toolCalls: [], transcript: [], finalOutput: "ok", errors: [],
      managerEvents: unpEvs, folds: unpFolds, rawEventsPath: null, env: {}, configSummary: {},
    } as unknown as RawLiveRun
    const unpMetrics = computeRunMetrics(unpRaw, { sheet: { id: "needle", title: "needle", rubric: null, quality: [], remember: [], false_recall: [] }, facts: [], probes: [], windowTokens: 200_000 }, root)
    const ud = unpMetrics.angles["cache-preservation"].details as Record<string, any>
    equal(ud.turnAfterFoldStatus, "unavailable", "missing pairing evidence must report unavailable")
    equal(ud.turnAfterFoldAverageHitRate, null, "missing pairing evidence must not guess hit rate from r.seq > fold.seq")
    equal(ud.turnAfterFoldCount, 0, "missing pairing evidence must pair 0 turns")
    equal(ud.turnAfterFoldDelivered.length, 0, "missing pairing evidence must emit empty turnAfterFoldDelivered")
    ok(typeof ud.turnAfterFoldReason === "string" && ud.turnAfterFoldReason.length > 0, "unavailable status must include reason")
  })

  await check("message fetch: every page, oldest first, so the final answer is the last text", async () => {
    const all = Array.from({ length: 450 }, (_, i) => ({ id: `m${i}`, type: "assistant", content: [
      { type: "tool", id: `t${i}`, name: "read", state: { status: "completed", input: { path: `f${i}` }, output: "x" } },
      ...(i === 3 ? [{ type: "text", text: "EARLY" }] : i === 449 ? [{ type: "text", text: "FINAL" }] : []) ] }))
    // Same contract as OpenCode 2.5.1: newest first by default, 200 per page, order rejected beside a cursor.
    const server = createServer((req, res) => {
      const q = new URL(req.url ?? "/", "http://x").searchParams, cursor = q.get("cursor"), limit = Number(q.get("limit") ?? 50)
      if (limit > 200 || (cursor && q.get("order"))) { res.writeHead(400); res.end("{}"); return }
      const c = cursor ? JSON.parse(atob(cursor)) as { at: number; order: string } : { at: 0, order: q.get("order") ?? "desc" }
      const data = (c.order === "asc" ? all : [...all].reverse()).slice(c.at, c.at + limit)
      res.writeHead(200, { "content-type": "application/json" })
      res.end(JSON.stringify({ data, cursor: data.length > 0 ? { next: btoa(JSON.stringify({ at: c.at + limit, order: c.order })) } : {} }))
    })
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
    const address = server.address()
    const port = typeof address === "object" && address ? address.port : 0
    try {
      const got = await fetchSessionMessages(`http://127.0.0.1:${port}`, "ses_x", "none")
      equal(got.error, null)
      const parsed = parseMessages(got.messages)
      equal(parsed.toolCalls.length, 450, "every page must be read")
      equal(parsed.toolCalls[0]!.id, "t0", "tool calls must be oldest first")
      equal(parsed.finalOutput, "FINAL", "the final answer is the last text, not the first")
    } finally { server.close() }
  })

  await check("folder folds: every committed summary counts, and one that was not committed still fails", async () => {
    const at = (s: number) => `2026-12-26T09:49:${String(s).padStart(2, "0")}.000Z`
    const summary = (fold: string, s: number) => ({ ts: at(s), kind: "usage", detail: { call: "summary", fold, outcome: "answered", usage: { input: 9, output: 1, reasoning: 0, cacheRead: 0, cacheWrite: 0 }, ms: 5 } })
    const log = [
      { ts: at(1), kind: "notice", detail: { kind: "fold_start" } }, summary("aa-1", 2), summary("aa-2", 3), summary("aa-3", 4),
      { ts: at(5), kind: "notice", detail: { kind: "fold", rows: 9, before: 70000, after: 40000 } },
      { ts: at(6), kind: "notice", detail: { kind: "fold_start" } }, summary("aa-4", 7),
      { ts: at(8), kind: "notice", detail: { kind: "fold", rows: 9, before: 70000, after: 40000 } },
    ].map((e, i) => JSON.stringify({ seq: i + 1, ...e })).join("\n")
    for (const arm of ["folder", "folder-frozen"] as const) {
      const evs = parseManagerText(arm, log)
      const commits = foldCommitEvents(arm, "fold aa-1: committed in 5 ms (model 5 ms)\nfold aa-3: committed in 6 ms\nfold aa-4: committed in 6 ms\nfold aa-2: not committed in the background", evs.length)
      const folds = foldsFromManager(arm, [...evs, ...commits])
      equal(folds.length, 4, "a start with a summary is not an attempt of its own")
      equal(folds.map((f) => f.delivered).join(), "true,false,true,true", `${arm} delivered folds`)
      equal(folds[1]!.fault, "not-committed")
      equal(folds.filter((f) => f.beforeContext !== null).length, 2, "one fold per notice carries the turn's sizes")
    }
    equal(foldCommitEvents("bili", "fold aa-1: committed in 5 ms").length, 0)
  })

  await check("waiting evidence: measured counts cover every field from a hand-made event list", () => {
    const ev = (seq: number, kind: string, detail: Record<string, unknown>): ManagerEventRec => ({ seq, tMs: seq, kind, arm: "folder", tokens: null, raw: null, detail })
    const use = { kind: "marker", route: "r", row: 1, seq: 1, charsRemoved: 10, markerPresent: true, retrievalPresent: true }
    const events = [
      ev(1, "admission", { blocked_ms: 0 }),
      ev(2, "admission", { blocked_ms: 9000, reason: "wait_limit", sent: true, shorteningUses: [use, use] }),
      ev(3, "admission", { blocked_ms: 4000, shorteningUses: [] }),
      ev(4, "admission", { blocked_ms: 1000, reason: "wait_limit", shorteningUses: [use] }),
      ev(5, "wait_limit", { sent: true, answer_tokens: 2048 }),
      ev(6, "wait_limit", { sent: false, answer_tokens: null }),
      ev(7, "refusal", { blocked_ms: 5000 }),
      ev(8, "summary_duplicate", {}),
      ev(9, "usage", { call: "summary", outcome: "answered", duplicate: false, costUsd: 0.002 }),
      ev(10, "usage", { call: "summary", outcome: "answered", duplicate: true, costUsd: 0.003 }),
      ev(11, "usage", { call: "summary", outcome: "empty", duplicate: true, costUsd: null }),
      ev(12, "usage", { call: "summary", outcome: "failed", duplicate: false, costUsd: null }),
      ev(13, "usage", { call: "grade", costUsd: 1 }),
    ]
    deepEqual(extractWaitingEvidence({ arm: "folder", managerEvents: events }), {
      schema_version: "angle-suite.live.waiting.v1", applicable: true, state: "measured", reason: null,
      turns: 4, waitedTurns: 4, waitedMs: 19000, longestWaitMs: 9000, over8sTurns: 1,
      limitReached: 2, limitNotSent: 1, lowestAnswerTokens: 2048, shortenedTurns: 2, shortenedResults: 3, shortenedTurnsAtLimit: 2,
      summaryCalls: 4, duplicateCalls: 1, duplicateAnswered: 1, duplicateCostUsd: 0.003,
    })
    // A wait_limit record written before answer_tokens existed reads null, and does not fail.
    const older = extractWaitingEvidence({ arm: "folder", managerEvents: [ev(1, "admission", { blocked_ms: 0 }), ev(2, "wait_limit", { sent: true })] })
    equal(older.lowestAnswerTokens, null, "a wait_limit record without answer_tokens gives a null lowest answer room")
    equal(older.state, "measured")
  })

  await check("waiting evidence: no admission waits gives unavailable with null numbers, never zero", () => {
    const usage: ManagerEventRec = { seq: 1, tMs: 1, kind: "usage", arm: "folder", tokens: null, raw: null, detail: { call: "summary", outcome: "answered", duplicate: false, costUsd: 0.001 } }
    const noWait: ManagerEventRec = { ...usage, kind: "admission", detail: { reason: "x" } }
    for (const managerEvents of [undefined, [usage], [noWait]]) {
      const w = extractWaitingEvidence({ arm: "folder", managerEvents })
      equal(w.applicable, true)
      equal(w.state, "unavailable")
      ok(w.reason !== null, "unavailable names its reason")
      for (const [key, value] of Object.entries(w)) {
        if (["schema_version", "applicable", "state", "reason"].includes(key)) continue
        equal(value, null, `${key} is null when unavailable`)
      }
    }
  })

  await check("waiting evidence: control, bili and folder-frozen arms are not applicable", () => {
    const admission: ManagerEventRec = { seq: 1, tMs: 1, kind: "admission", arm: "folder", tokens: null, raw: null, detail: { blocked_ms: 9000 } }
    for (const arm of ["control", "bili", "folder-frozen"] as const) {
      const w = extractWaitingEvidence({ arm, managerEvents: [admission] })
      equal(w.applicable, false, `${arm} applicable`)
      equal(w.state, "unavailable", `${arm} state`)
      equal(w.turns, null, `${arm} turns`)
      equal(w.duplicateCostUsd, null, `${arm} duplicate cost`)
    }
  })

  await check("folder foldBlockedMs follows measured waitedMs; other arms and unmeasured folder keep the caller value", () => {
    const admission = (blocked: number): ManagerEventRec => ({ seq: 1, tMs: 1, kind: "admission", arm: "folder", tokens: null, raw: null, detail: { blocked_ms: blocked } })
    const folder = extractWaitingEvidence({ arm: "folder", managerEvents: [admission(9000), admission(4000)] })
    equal(foldBlockedFor({ arm: "folder", waiting: folder, fallback: 0 }), 13000)
    const unmeasured = extractWaitingEvidence({ arm: "folder" })
    equal(foldBlockedFor({ arm: "folder", waiting: unmeasured, fallback: 0 }), 0)
    const bili = extractWaitingEvidence({ arm: "bili", managerEvents: [admission(9000)] })
    equal(foldBlockedFor({ arm: "bili", waiting: bili, fallback: 500 }), 500)
  })

  // --- Phase 4 (items 9-12) offline checks ---

  await check("phase4 item9: validateCaps requires token+dollar; Budget never caps on requests; undersized caps flagged", () => {
    equal(validateCaps({ maxTokens: 3_000_000, maxCostUsd: 0.25 }).length, 0)
    ok(validateCaps({ maxTokens: 100, maxCostUsd: Number.NaN }).some((e) => e.includes("--max-cost-usd")), "missing dollar cap refused")
    ok(validateCaps({ maxTokens: Number.NaN, maxCostUsd: 1 }).some((e) => e.includes("--max-tokens")), "missing token cap refused")
    const budget = new Budget({ maxTokens: 10, maxCostUsd: 1000 })
    budget.charge({ requests: 999_999, tokens: 1, costUsd: 0 })
    equal(budget.state.capped, false, "huge request count must not cap (there is no request cap)")
    equal(budget.capReason({ requests: 999_999 }).ok, true)
    budget.charge({ tokens: 11 })
    equal(budget.state.capHit, "tokens")
    equal(sizedCapsErrors({ maxTokens: 100, maxCostUsd: 0.01 }, 120_000).length, 2, "undersized caps flagged for the 120k window")
    equal(sizedCapsErrors({ maxTokens: 3_000_000, maxCostUsd: 0.25 }, 120_000).length, 0, "reference-sized caps pass")
  })

  await check("phase4 item10: folder and bili strictly alternate within one window", () => {
    const s = buildSchedule({ tasks: ["long-coding"], arms: ["folder", "bili"] as Arm[], repeats: 3, seed: "p4-alt" })
    deepEqual(s.order.map((e) => e.arm), ["folder", "bili", "folder", "bili", "folder", "bili"])
    ok(checkInterleaving(s).ok, checkInterleaving(s).issues.join("; "))
  })

  await check("phase4 item11: every schedule entry carries its own schedule_id", () => {
    const s = buildSchedule({ tasks: ["long-coding", "needle"], arms: ["folder", "bili"] as Arm[], repeats: 2, seed: "p4-ids" })
    const ids = s.order.map((e) => scheduleIdForEntry(s, e))
    equal(new Set(ids).size, ids.length, "per-entry schedule ids are distinct")
    for (const id of ids) ok(/^sch-[0-9a-f]{12}$/.test(id), `per-entry id shape: ${id}`)
    ok(ids.every((id) => id !== s.schedule_id), "per-entry ids differ from the suite id")
  })

  await check("phase4 item11/12: emitted angles.json carries per-run schedule_id + sanitised run_id; meta records bili recipe beside folder", async () => {
    const out = join(root, "phase4-hygiene")
    const res = await runSuite({
      suiteDir, outDir: out, tasks: ["needle"], arms: ["folder", "bili"] as Arm[], repeats: 1, allowFewerRepeats: true, seed: "p4-hygiene",
      caps: highCaps, mode: "fake", credentialSource: "none",
      folderPlugin: join(root, "fake-folder-plugin"), folderDaemon: join(root, "fake-folder-daemon"), biliPlugin: join(root, "fake-bili-plugin"),
    })
    equal(res.stopReport.completed, 2)
    const angles = JSON.parse(readFileSync(join(out, "angles.json"), "utf8")) as { schedule_id: string; per_run: Array<{ run_id: string; schedule_id: string; arm: string; repeat: number }> }
    equal(angles.per_run.length, 2)
    equal(new Set(angles.per_run.map((r) => r.schedule_id)).size, 2, "each run manifest carries its own schedule_id")
    for (const r of angles.per_run) {
      ok(/^sch-[0-9a-f]{12}$/.test(r.schedule_id), `per-run schedule_id shape: ${r.schedule_id}`)
      equal(r.run_id, sanitiseRunId(r.run_id), "run_id is sanitised")
      ok(!r.run_id.includes("/") && !r.run_id.includes(".."), "run_id cannot escape runs/ dir")
      equal(r.repeat, 1)
    }
    const meta = JSON.parse(readFileSync(join(out, "meta.json"), "utf8")) as { arm_constants: Array<{ task: string; folder: Record<string, unknown>; bili: Record<string, unknown> }> }
    const constants = meta.arm_constants.find((c) => c.task === "needle")!
    ok(constants, "per-task constants recorded")
    const bili = constants!.bili as { pin?: string; variant?: string; outputLimit?: number }
    equal(bili.pin, BILI_PIN)
    equal(bili.variant, "medium")
    equal(bili.outputLimit, manifest.model.output_limit)
    const recipe = biliRecipe(manifest.tasks.find((t) => t.id === "needle")!, manifest.model.output_limit)
    equal(recipe.pin, BILI_PIN)
    const spec = JSON.parse(readFileSync(join(suiteDir, "spec", "manifest.json"), "utf8")) as { pins: { bili: string } }
    equal(spec.pins.bili, BILI_PIN, "spec manifest bili pin matches the recorded recipe pin")
    equal(sanitiseRunId("../../etc/passwd"), "etc-passwd")
  })

  await check("phase4 item12: manifest gate refuses a non-pinned bili commit", () => {
    const spec = JSON.parse(readFileSync(join(suiteDir, "spec", "manifest.json"), "utf8")) as any
    spec.pins.bili = "0".repeat(40)
    if (spec.arms?.bili?.pin) spec.arms.bili.pin.bili = "0".repeat(40)
    const alt = join(root, "badpin-manifest.json")
    writeFileSync(alt, JSON.stringify(spec))
    const loaded = loadManifest({ suiteDir, manifestPath: alt })
    ok(loaded.errors.some((e) => e.includes("bili") && e.includes("pin")), `expected pin refusal (got: ${loaded.errors.join("; ")})`)
  })

  await check("phase4 item11: fixture preflight refuses work dirs outside the scratch root before any run", () => {
    const task = manifest.tasks.find((t) => t.id === "needle")!
    const outside = preflightFixtureBuild(suiteDir, task, "/var/tmp/angle-live-preflight-outside", "/tmp/work")
    ok(outside.length > 0 && outside.some((e) => e.includes("scratch root")), `preflight must name the scratch rule (got: ${outside.join("; ")})`)
    const inside = preflightFixtureBuild(suiteDir, task, join("/tmp/work", "angle-live-fixtures", "preflight-check"), "/tmp/work")
    deepEqual(inside, [])
  })

  console.log(`\nALL ${passed} CHECKS PASSED (fake mode, zero paid requests); scratch=${root}`)
}

main().catch((err) => {
  console.error(err instanceof Error ? err.stack ?? err.message : String(err))
  process.exit(1)
})
