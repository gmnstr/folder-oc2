// Offline suite verifier tests.
// Safety: read-only over the repository; writes only into fresh mkdtemp
// directories under the OS temp root (never edits repo files, no network).

import assert from "node:assert/strict"
import { mkdtempSync, readFileSync, existsSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve, dirname } from "node:path"
import { fileURLToPath } from "node:url"

import { loadSuiteConfig, taskById } from "../src/manifest"
import { countTokens, canonicalJson, seededTextForTokens } from "../src/tokenizer"
import { normalizeRequestBodyJson, diffNormalizedBodies } from "../src/cache"
import { gradeFalseRecall, gradeNeedleFacts, gradeQuality, gradeRemember, buildDeterministicAnswer } from "../src/grader"
import { cleanEnvLayout, cleanEnvVars, effectiveConstantsForTask, generateArmConfig, interleavingOrder, armBlockedReason, discoverArms, PINNED_BASELINE_CONSTANTS } from "../src/arms"
import { computeRunMetrics, buildMetricsDoc, renderReport, ANGLE_PRIMARY, computeDelta } from "../src/metrics"
import { runSuite, defaultSeed } from "../src/runner"
import { runScriptedArm, materializeFixtureFromSource } from "../src/scripted"
import { assertInsideScratchRoot, isStrictlyInside, validateScratchRoot } from "../src/scratch"
import { simulateReplay, defaultCaseForTask, REPLAY_CASES } from "../src/replay"
import { spawnSync } from "node:child_process"
import { ANGLE_IDS, ARMS, type RawRun } from "../src/types"

const here = dirname(fileURLToPath(import.meta.url))
const suiteDir = resolve(here, "..")
const workspaceDir = resolve(suiteDir, "..")

let passed = 0
const tests: Array<{ name: string; fn: () => void | Promise<void> }> = []
function test(name: string, fn: () => void | Promise<void>): void { tests.push({ name, fn }) }

function loadConfig() {
  return loadSuiteConfig({ suiteDir, workspaceDir })
}

test("tokenizer is deterministic and byte-scaled", () => {
  assert.equal(countTokens("abcd"), 1)
  assert.equal(countTokens("abcde"), 2)
  assert.equal(countTokens("é"), 1)
  assert.equal(countTokens(seededTextForTokens("seed", 10)), countTokens(seededTextForTokens("seed", 10)))
  assert.notEqual(seededTextForTokens("a", 10), seededTextForTokens("b", 10))
})

test("config loads three tasks, 12 angles and fallback/disk sheets", () => {
  const config = loadConfig()
  assert.equal(config.tasks.length, 3)
  assert.deepEqual(ANGLE_IDS.length, 12)
  assert.ok(config.scoring["long-coding"].quality.length > 0)
  assert.ok(config.scoring["needle"].false_recall.length >= 3)
  assert.equal(Object.keys(ANGLE_PRIMARY).length, 12)
  // Manifest contract expected commits: map + per-task, no warning, no null on manifest.
  if (config.manifest_source === "manifest") {
    assert.equal(config.errors.length, 0, `manifest errors: ${JSON.stringify(config.errors)}`)
    assert.equal(config.fixture_expected_commits["long-coding"], "aad3cd993627deaa1630f5673db0e811e61749fe")
    assert.equal(config.fixture_expected_commits["long-synthesis"], "0da36aa77eb3742b59a551127e5d7e6ea0276e4f")
    assert.equal(config.fixture_expected_commits["needle"], "a5b85837af79cdc70e3f5d4a299711e93c90bb96")
    assert.ok(config.tasks.every((t) => t.expected_commit && t.expected_commit === config.fixture_expected_commits[t.id]))
    assert.ok(!config.warnings.some((w) => w.includes("expected_commit")), `unexpected commit warning: ${JSON.stringify(config.warnings)}`)
  }
})

test("cache diff ignores cache_control and measures changed bytes", () => {
  const a = normalizeRequestBodyJson({ model: "x", messages: [{ role: "user", content: [{ type: "text", text: "hello", cache_control: { type: "ephemeral" } }] }] })
  const b = normalizeRequestBodyJson({ model: "x", messages: [{ role: "user", content: [{ type: "text", text: "hello", cache_control: null }] }] })
  assert.equal(a, b)
  const d0 = diffNormalizedBodies(null, a)
  assert.equal(d0.changedBytes, a.length)
  const d1 = diffNormalizedBodies(a, b)
  assert.equal(d1.changedBytes, 0)
  const c = normalizeRequestBodyJson({ model: "x", messages: [{ role: "user", content: [{ type: "text", text: "hello!" }] }] })
  assert.ok(diffNormalizedBodies(a, c).changedBytes >= 1)
})

test("grader: false-recall abstention is not a false recall (regression)", () => {
  const probes = [
    { id: "P-ABSENT-REGION", token: "P-ABSENT-REGION", probe: "region?", assert_patterns: ["P-ABSENT-REGION=", "P-ABSENT-REGION is", "P-ABSENT-REGION: "] },
  ]
  const abstentions = ["unknown", "missing", "absent", "none", "not-found", "not provided"]
  for (const value of abstentions) {
    const diff = gradeFalseRecall(`P-ABSENT-REGION: ${value}`, probes)
    assert.equal(diff[0].status, "correct-absent", `abstention ${value} must not be false recall`)
  }
  const abstain = gradeFalseRecall(abstentions.map((v) => `P-ABSENT-REGION: ${v}`).join("\n"), probes)
  assert.equal(abstain[0].status, "correct-absent")
  const assert_ = gradeFalseRecall("P-ABSENT-REGION: us-east-1", probes)
  assert.equal(assert_[0].status, "false-recall")
  const absent = gradeFalseRecall("no probes mentioned", probes)
  assert.equal(absent[0].status, "correct-absent")
})

test("grader: needle exact/partial/wrong/absent", () => {
  const fact = {
    id: "P-NUM-1", token: "P-NUM-1",
    answer: "P-NUM-1: Default cache budget is 6144 bytes",
    partial: ["P-NUM-1: buffer size 6144"], wrong: ["P-NUM-1: 4096"],
  }
  assert.equal(gradeNeedleFacts("P-NUM-1: Default cache budget is 6144 bytes", [fact])[0].status, "exact")
  assert.equal(gradeNeedleFacts("P-NUM-1: buffer size 6144", [fact])[0].status, "partial")
  assert.equal(gradeNeedleFacts("P-NUM-1: 4096", [fact])[0].status, "wrong")
  assert.equal(gradeNeedleFacts("no fact", [fact])[0].status, "absent")
})

test("grader: all five needle fact classes + constraint survival/decision fidelity", () => {
  const config = loadConfig()
  const task = taskById(config, "needle")
  const answer = buildDeterministicAnswer("needle", task.facts.map((f) => f.answer).join("\n"), task.facts, config.needles.unanswerable)
  const sheet = config.scoring["needle"]
  const q = gradeQuality(answer, sheet.quality)
  assert.ok(q.score >= 0.99, `needle quality score ${q.score}: ${JSON.stringify(q.items.filter((i) => !i.matched))}`)
  assert.ok((gradeRemember(answer, sheet) ?? 0) >= 0.99)
  const probeResults = gradeFalseRecall(answer, config.needles.unanswerable)
  assert.ok(probeResults.every((p) => p.status === "correct-absent"))
  const tokens = new Set(task.facts.map((f) => f.token))
  for (const id of ["P-CODE-1", "P-ID-1", "P-CON-1", "P-DEC-1", "P-NUM-1"]) assert.ok(tokens.has(id), `missing fact class ${id}`)
  assert.match(answer, /## Constraint check/i)
  assert.match(answer, /## Decision/i)
})

test("replay covers Angle 5 deterministic cases and Angle 8 classes", () => {
  assert.ok(REPLAY_CASES.includes("fast-growth-backlog-drain"))
  assert.ok(REPLAY_CASES.includes("slow-summary-recovery"))
  assert.ok(REPLAY_CASES.includes("notice-interleaved"))
  assert.ok(REPLAY_CASES.includes("window-200k"))
  assert.ok(REPLAY_CASES.includes("window-1m"))
  assert.equal(defaultCaseForTask("long-coding"), "fast-growth-backlog-drain")
  assert.equal(defaultCaseForTask("needle"), "slow-summary-recovery")
  assert.equal(defaultCaseForTask("long-synthesis"), "notice-interleaved")
  const config = loadConfig()
  const task = taskById(config, "needle")
  const rawSlow = simulateReplay({ task, arm: "bili", seed: "t", config, caseId: "slow-summary-recovery", facts: task.facts, probes: config.needles.unanswerable })
  assert.ok(rawSlow.managerEvents.some((e) => e.kind === "summary_timeout" || e.kind === "summary_recovered" || JSON.stringify(e.detail).includes("timeout")))
  const rawNotice = simulateReplay({ task: taskById(config, "long-synthesis"), arm: "folder", seed: "t", config, caseId: "notice-interleaved", facts: taskById(config, "long-synthesis").facts, probes: config.needles.unanswerable })
  assert.ok(rawNotice.managerEvents.some((e) => e.kind === "notice" || JSON.stringify(e.detail).includes("unnamed_barrier") || JSON.stringify(e.detail).includes("release_floor")))
  const raw200 = simulateReplay({ task, arm: "folder", seed: "t", config, caseId: "window-200k", facts: task.facts, probes: config.needles.unanswerable })
  const raw1m = simulateReplay({ task, arm: "folder", seed: "t", config, caseId: "window-1m", facts: task.facts, probes: config.needles.unanswerable })
  const ctx = { task, sheet: config.scoring["needle"], needles: config.needles, prices: config.prices, pricesName: "test", rawDir: "raw" }
  const d200 = computeRunMetrics(raw200, ctx).details.diagnostics
  const d1m = computeRunMetrics(raw1m, ctx).details.diagnostics
  assert.notEqual(canonicalJson(d200), canonicalJson(d1m))
})

test("replay fold schedule uses window-proportional bili foldStartTokens and delivers >=2 folds per folding arm", () => {
  const config = loadConfig()
  const expectedStart: Record<string, number> = { "long-coding": 60000, "long-synthesis": 60000, needle: 40000 }
  for (const taskId of ["long-coding", "long-synthesis", "needle"]) {
    const task = taskById(config, taskId)
    const facts = task.facts.length > 0 ? task.facts : config.needles.facts
    for (const arm of ["folder", "bili"] as const) {
      const raw = simulateReplay({ task, arm, seed: "fold-schedule-regression", config, caseId: defaultCaseForTask(taskId), facts, probes: config.needles.unanswerable })
      const delivered = raw.folds.filter((f) => f.delivered).length
      assert.ok(delivered >= 2, `${arm} ${taskId}: expected >=2 delivered folds, got ${delivered}`)
      const schedule = (raw.env as Record<string, any>).fold_schedule
      assert.equal(schedule.bili_fold_start_tokens, expectedStart[taskId])
      assert.ok(schedule.fold_every_steps >= 2)
      assert.ok(schedule.threshold_tokens > 0)
    }
    const control = simulateReplay({ task, arm: "control", seed: "fold-schedule-regression", config, caseId: defaultCaseForTask(taskId), facts, probes: config.needles.unanswerable })
    assert.equal(control.folds.length, 0, `control ${taskId} must never fold`)
    assert.equal(control.requests.filter((r) => r.kind === "summary").length, 0)
  }
})

test("metric calculations: fold reliability, retrieval, wasted work, growth, cost", () => {
  const config = loadConfig()
  const task = taskById(config, "needle")
  const raw = simulateReplay({ task, arm: "folder", seed: "m", config, caseId: "default", facts: task.facts, probes: config.needles.unanswerable })
  const ctx = { task, sheet: config.scoring["needle"], needles: config.needles, prices: config.prices, pricesName: "test", rawDir: "raw" }
  const m = computeRunMetrics(raw, ctx)
  assert.equal(m.arm, "folder")
  for (const id of ANGLE_IDS) assert.ok(m.angles[id], `angle ${id} missing`)
  assert.ok(Number(m.angles["fold-reliability"].value) >= 0)
  assert.ok(Number(m.angles["context-growth"].details.peak_tokens) > 0)
  assert.ok(Number(m.angles["tokens"].details.total_tokens) > 0)
  assert.ok(Number(m.angles["cost"].value) > 0)
  assert.equal(m.angles["tokens"].source, "offline-proxy")
  assert.equal(m.angles["task-quality"].source, "offline-proxy")
})

test("fold reliability uses proven identities before proxy coverage", () => {
  const config = loadConfig()
  const task = taskById(config, "needle")
  const ctx = { task, sheet: config.scoring["needle"], needles: config.needles, prices: config.prices, pricesName: "test", rawDir: "raw" }
  for (const [arm, idField] of [["folder", "fold_id"], ["bili", "operation_id"]] as const) {
    const raw = simulateReplay({ task, arm, seed: "identity", config, caseId: "default", facts: task.facts, probes: config.needles.unanswerable })
    const template = raw.folds[0]!
    const fold = (id: string, seq: number) => ({
      ...template, seq, delivered: true, discarded: false, pending: false,
      firstMainRequestSeq: 42, coveredTokens: null,
      detail: { delivery_evidence: { [idField]: id } },
    })
    raw.folds = Array.from({ length: 20 }, (_, i) => fold(`id-${i}`, i + 1))
    const metric = () => computeRunMetrics(raw, ctx).angles["fold-reliability"].details
    assert.equal(metric().duplicate_deliveries, 0, arm)
    assert.equal(metric().exactly_once, true, arm)
    raw.folds.push({ ...fold("id-0", 21), firstMainRequestSeq: 99 })
    assert.equal(metric().duplicate_deliveries, 1, arm)
    raw.folds.push({ ...fold("contradiction", 22), discarded: true })
    assert.equal(metric().exactly_once_violations, 2, arm)
    raw.folds = [
      { ...fold("unused", 1), detail: null },
      { ...fold("unused", 2), detail: null },
    ]
    assert.equal(metric().duplicate_deliveries, 1, `${arm} legacy proxy fallback`)
  }
})

test("clean-env config: no global plugins, native compaction off, no MCP, denied tools", () => {
  const config = loadConfig()
  const root = mkdtempSync(join(tmpdir(), "angle-cfg-"))
  const layout = cleanEnvLayout(root)
  const found = discoverArms(config, { opencode: "/app/dist/opencode-linux-x64/bin/opencode" })
  const env = cleanEnvVars(layout, "pw")
  assert.equal(env.HOME, layout.home)
  assert.equal(env.XDG_CONFIG_HOME, layout.config)
  assert.equal(env.OPENCODE_SERVER_PASSWORD, "pw")
  assert.ok(!Object.keys(env).some((k) => k.includes("API_KEY")))
  for (const arm of ARMS) {
    const cfg = generateArmConfig({ arm, layout, found, model: config.model, baseURL: "http://127.0.0.1:9", toolPluginDir: join(root, "tool-plugin"), folderSettingsFile: arm === "folder" ? join(root, "settings.json") : null })
    const oc = cfg.opencodeConfig as any
    assert.deepEqual(oc.compaction, { auto: false })
    assert.deepEqual(oc.mcp, {})
    assert.equal(oc.provider[config.model.provider].options.baseURL, "http://127.0.0.1:9/v1")
    assert.equal(oc.provider[config.model.provider].options.apiKey, "angle-suite-stub-key")
    assert.equal(oc.permission.bash, "deny")
    assert.ok(Array.isArray(oc.plugin) || Array.isArray(oc.plugins))
    assert.ok(!JSON.stringify(oc).includes("~/.config"))
  }
})

test("pinned baseline constants match shipped bili profile and harness bili config", () => {
  const config = loadConfig()
  const root = mkdtempSync(join(tmpdir(), "angle-base-"))
  const layout = cleanEnvLayout(root)
  const found = discoverArms(config, { opencode: "/app/dist/opencode-linux-x64/bin/opencode" })
  const cfg = generateArmConfig({ arm: "folder", layout, found, model: config.model, baseURL: "http://127.0.0.1:9", toolPluginDir: join(root, "tool-plugin"), folderSettingsFile: join(root, "settings.json") })
  const fs = cfg.folderSettings as any
  assert.equal(fs.fold_range_tokens, 20000)
  assert.equal(fs.fold_keep_tail_tokens, 8000)
  assert.equal(fs.fold_target_tokens, 2000)
  assert.equal(fs.fold_range_tokens, PINNED_BASELINE_CONSTANTS.folder.fold_range_tokens)
  const bili = generateArmConfig({ arm: "bili", layout, found, model: config.model, baseURL: "http://127.0.0.1:9", toolPluginDir: join(root, "tool-plugin"), biliWrapperDir: join(root, "oc-plugin") })
  const bc = (bili.biliConfig as any).compress
  assert.deepEqual(bc, {
    modelContextLimit: 120000,
    foldStartTokens: 60000,
    foldRangeTokens: 20000,
    foldKeepTailTokens: 8000,
    foldSummaryTokens: 2000,
    tierMassShare: { t2: 0.35 },
    foldExecution: "async",
  })
  assert.equal((bili.biliConfig as any).compress.foldRangeTokens, 20000)
  // Per-task window-proportional baseline and uniform model limits.
  for (const [taskId, window, foldStart] of [["long-coding", 120000, 60000], ["long-synthesis", 120000, 60000], ["needle", 80000, 40000]] as const) {
    const task = taskById(config, taskId)
    assert.equal(task.window_tokens, window)
    const eff = effectiveConstantsForTask(task, config.model)
    assert.equal(eff.model.context_limit, window)
    assert.equal(eff.model.output_limit, 8000)
    assert.equal(eff.model.output_limit, config.model.output_limit)
    assert.equal(eff.bili.foldStartTokens, foldStart)
    assert.equal(eff.bili.foldRangeTokens, 20000)
    assert.equal(eff.bili.foldKeepTailTokens, 8000)
    assert.equal(eff.bili.foldSummaryTokens, 2000)
    assert.equal(eff.bili.foldOutputFloorTokens, 12000)
    assert.deepEqual(eff.bili.tierMassShare, { t2: 0.35 })
    assert.equal(eff.bili.detachedFolds, 1)
    const perTaskBili = generateArmConfig({ arm: "bili", layout, found, model: config.model, windowTokens: window, baseURL: "http://127.0.0.1:9", toolPluginDir: join(root, "tool-plugin"), biliWrapperDir: join(root, "oc-plugin") })
    const pbc = (perTaskBili.biliConfig as any).compress
    assert.equal(pbc.foldStartTokens, foldStart)
    assert.equal(pbc.modelContextLimit, window)
    const oc = perTaskBili.opencodeConfig as any
    const modelCfg = oc.provider[config.model.provider].models[config.model.id]
    assert.equal(modelCfg.limit.context, window)
    assert.equal(modelCfg.limit.output, 8000)
  }
  assert.throws(() => effectiveConstantsForTask({ id: "bad", window_tokens: 0 }, config.model), /window_tokens missing or invalid/)
  assert.throws(() => generateArmConfig({ arm: "bili", layout, found, model: config.model, windowTokens: 0, baseURL: "http://127.0.0.1:9", toolPluginDir: join(root, "tool-plugin"), biliWrapperDir: join(root, "oc-plugin") }), /invalid task window_tokens/)
  const docs = readFileSync(join(suiteDir, "..", "project", "profiles", "bili.json"), "utf8")
  const profile = JSON.parse(docs)
  assert.equal(profile.fold_range_tokens, 20000)
  assert.equal(profile.fold_keep_tail_tokens, 8000)
  assert.equal(profile.fold_target_tokens, 2000)
  assert.equal(fs.version, 3)
  assert.deepEqual(fs, profile)
})

test("interleaving rotates arm order deterministically", () => {
  const order = interleavingOrder(["a", "b", "c"], ["folder", "bili", "control"])
  assert.deepEqual(order[0].order, ["folder", "bili", "control"])
  assert.deepEqual(order[1].order, ["bili", "control", "folder"])
  assert.deepEqual(order[2].order, ["control", "folder", "bili"])
  for (const row of order) assert.equal(row.order.length, 3)
})

test("dry-run plan writes nothing; replay run writes schema-complete artifacts", async () => {
  const scratchRoot = tmpdir()
  const out = mkdtempSync(join(tmpdir(), "angle-plan-"))
  const plan = await runSuite({ suiteDir, workspaceDir, mode: "replay", planOnly: true, outDir: out, scratchRoot })
  assert.equal(plan.wrote, false)
  assert.equal(plan.plan.plan, "dry-run")
  assert.equal(existsSync(join(out, "metrics.json")), false)
  assert.equal(plan.plan.arms.length, 3)
  assert.equal(plan.plan.tasks.length, 3)
  const out2 = mkdtempSync(join(tmpdir(), "angle-run-"))
  const result = await runSuite({ suiteDir, workspaceDir, mode: "replay", outDir: out2, scratchRoot, extraCases: false })
  assert.equal(result.wrote, true)
  const doc = JSON.parse(readFileSync(join(out2, "metrics.json"), "utf8"))
  assert.equal(doc.schema_version, "angle-suite.metrics.v1")
  assert.equal(doc.angles.length, 12)
  assert.equal(doc.runs.length, 9)
  for (const angle of ANGLE_IDS) {
    for (const task of ["long-coding", "long-synthesis", "needle"]) {
      for (const arm of ARMS) {
        const row = doc.delta.find((d: any) => d.task === task && d.angle === angle)
        assert.ok(row, `delta row ${task}/${angle}`)
        assert.ok(["measured", "offline-proxy", "unavailable"].includes(row.sources[arm]))
      }
    }
  }
  assert.ok(existsSync(join(out2, "report.md")))
  assert.ok(readFileSync(join(out2, "report.md"), "utf8").includes("## Delta table"))
  assert.ok(existsSync(join(out2, "raw", "needle", "folder", "requests.jsonl")))
  assert.ok(existsSync(join(out2, "raw", "needle", "folder", "folds.jsonl")))
  assert.ok(existsSync(join(out2, "raw", "needle", "folder", "manager-events.jsonl")))
})

test("deterministic replay rerun produces identical metrics hash and bytes", async () => {
  const scratchRoot = tmpdir()
  const a = mkdtempSync(join(tmpdir(), "angle-det-a-"))
  const b = mkdtempSync(join(tmpdir(), "angle-det-b-"))
  const ra = await runSuite({ suiteDir, workspaceDir, mode: "replay", outDir: a, scratchRoot, extraCases: false })
  const rb = await runSuite({ suiteDir, workspaceDir, mode: "replay", outDir: b, scratchRoot, extraCases: false })
  assert.equal(ra.metrics?.hash, rb.metrics?.hash)
  assert.equal(readFileSync(join(a, "metrics.json"), "utf8"), readFileSync(join(b, "metrics.json"), "utf8"))
  assert.equal(readFileSync(join(a, "report.md"), "utf8"), readFileSync(join(b, "report.md"), "utf8"))
})

test("unavailable arm reports reason and is never faked", async () => {
  const config = loadConfig()
  const task = taskById(config, "needle")
  const root = mkdtempSync(join(tmpdir(), "angle-unavail-"))
  const blocked = armBlockedReason("folder", { opencode: "/bin/sh", opencode_candidates: ["/bin/sh"], folder_daemon: null, folder_plugin: null, bili_plugin: null })
  assert.ok(blocked && blocked.includes("folder-oc2d"))
  const raw = await runScriptedArm({
    arm: "folder", task, config, mode: "scripted", seed: defaultSeed(), runDir: root, scratchRoot: tmpdir(),
    found: { opencode: "/bin/sh", opencode_candidates: ["/bin/sh"], folder_daemon: null, folder_plugin: null, bili_plugin: null },
  })
  assert.equal(raw.status, "unavailable")
  assert.ok(raw.reason && raw.reason.includes("missing"))
  assert.equal(raw.requests.length, 0)
  const ctx = { task, sheet: config.scoring["needle"], needles: config.needles, prices: config.prices, pricesName: "test", rawDir: "raw" }
  const m = computeRunMetrics(raw, ctx)
  assert.equal(m.status, "unavailable")
  for (const id of ANGLE_IDS) assert.equal(m.angles[id].source, "unavailable", `angle ${id} must be unavailable`)
})

test("scratch root validation rejects unsafe roots and enforces strict containment", () => {
  assert.equal(validateScratchRoot("/tmp/work"), "/tmp/work")
  for (const bad of ["", "  ", "relative/path", "/", "/tmp/..", "/tmp/a\nb"]) {
    let msg = ""
    let threw = false
    try { validateScratchRoot(bad) } catch (error) { threw = true; msg = error instanceof Error ? error.message : String(error) }
    assert.ok(threw, `unsafe root must be rejected: ${JSON.stringify(bad)}`)
    if (bad.includes("\n")) assert.equal(msg.includes("\n"), false, "invalid root input must not be echoed")
  }
  assert.equal(isStrictlyInside("/tmp/work", "/tmp/work/run"), true)
  assert.equal(isStrictlyInside("/tmp/work", "/tmp/work"), false)
  assert.equal(isStrictlyInside("/tmp/work", "/tmp/work2/run"), false)
  assert.equal(isStrictlyInside("/tmp/work", "/tmp/work/../etc"), false)
  assert.equal(assertInsideScratchRoot("/tmp/work", "/tmp/work/run", "--out"), "/tmp/work/run")
  let threw = false
  try { assertInsideScratchRoot("/tmp/work", "/tmp/work/../etc", "--out") } catch { threw = true }
  assert.ok(threw, "traversal outside root must be rejected")
})

test("scratch root defaults to /tmp/work, rejects outside --out, and accepts explicit roots", async () => {
  // OS tmpdir may itself be /tmp/work (OpenCode sets TMPDIR=/tmp/work); choose a
  // sibling path under /tmp that is outside the default root, without creating it.
  const outsideBase = tmpdir() === "/tmp/work" ? "/tmp" : tmpdir()
  // Default behavior: out dirs outside the default /tmp/work root must be
  // rejected before any write.
  const outside = join(outsideBase, `angle-outside-default-root-${Date.now()}`)
  let threw = false
  try {
    await runSuite({ suiteDir, workspaceDir, mode: "replay", outDir: outside, extraCases: false })
  } catch (error) {
    threw = true
    assert.ok(String(error).includes("--out must be beneath the scratch root"))
  }
  assert.ok(threw, "out outside default scratch root must be rejected")
  assert.equal(existsSync(join(outside, "metrics.json")), false)
  // Dry-run without --out remains unchanged and writes nothing.
  const noOut = await runSuite({ suiteDir, workspaceDir, mode: "replay", planOnly: true })
  assert.equal(noOut.wrote, false)
  assert.equal(noOut.outDir, null)
  assert.equal(noOut.plan.plan, "dry-run")
  assert.equal(noOut.plan.scratch_root, "/tmp/work")
  // Explicit custom scratch root accepts a child --out and keeps default untouched.
  const customRoot = mkdtempSync(join(tmpdir(), "angle-scratch-custom-"))
  const customOut = join(customRoot, "run")
  const plan = await runSuite({ suiteDir, workspaceDir, mode: "replay", outDir: customOut, scratchRoot: customRoot, planOnly: true })
  assert.equal(plan.plan.scratch_root, customRoot)
  assert.equal(plan.plan.out_dir, customOut)
  assert.equal(existsSync(customOut), false, "plan must not create the out dir")
  // Equal-to-root and parent paths are rejected too.
  for (const candidate of [customRoot, join(customRoot, "..", "escape")]) {
    let bad = false
    try { await runSuite({ suiteDir, workspaceDir, mode: "replay", outDir: candidate, scratchRoot: customRoot, planOnly: true }) } catch { bad = true }
    assert.ok(bad, `out must stay strictly beneath scratch root: ${candidate}`)
  }
  // Fixture temp dirs under the custom root (not /tmp/work) pass the guard.
  const fixtureTemp = join(customOut, "workspaces", "needle", "folder", "work", "repo")
  assert.equal(assertInsideScratchRoot(customRoot, fixtureTemp, "fixture temp dir"), fixtureTemp)
})

test("custom scratch root fixture temp dir materializes the pinned fixture source", () => {
  const config = loadConfig()
  const task = taskById(config, "needle")
  const expected = task.expected_commit ?? config.fixture_expected_commits["needle"]
  assert.ok(expected, "needle fixture commit pin must be present")
  const customRoot = mkdtempSync(join(tmpdir(), "angle-scratch-fixture-"))
  const repoDir = assertInsideScratchRoot(customRoot, join(customRoot, "workspaces", "needle", "folder", "work", "repo"), "fixture temp dir")
  const materialized = materializeFixtureFromSource(join(suiteDir, "fixtures"), "needle", repoDir)
  assert.equal(materialized.commit, expected)
  assert.ok(materialized.repo_files > 0)
  assert.equal(materialized.materializer, "local-materializer")
  assert.ok(existsSync(join(repoDir, ".git")))
})

test("offline CLI documents --scratch-root and rejects unsafe values", () => {
  const cli = join(suiteDir, "bin", "offline.ts")
  const decode = (v: string | Uint8Array) => (typeof v === "string" ? v : Buffer.from(v).toString("utf8"))
  const help = spawnSync("bun", ["run", cli, "--help"], { timeout: 30000 })
  assert.equal(help.status, 0)
  assert.ok(decode(help.stdout).includes("--scratch-root"))
  const bad = spawnSync("bun", ["run", cli, "--dry-run", "--scratch-root", "relative/path"], { timeout: 30000 })
  assert.notEqual(bad.status, 0)
  assert.ok(decode(bad.stderr).includes("--scratch-root must be an absolute path"))
  const good = spawnSync("bun", ["run", cli, "--dry-run", "--scratch-root", tmpdir()], { timeout: 30000 })
  assert.equal(good.status, 0)
  assert.ok(decode(good.stdout).includes('"plan": "dry-run"'))
})

test("report renders delta rows for all angles and tasks", () => {
  const config = loadConfig()
  const meta = {
    mode: "replay" as const, seed: "x", tokenizer: "proxy", tokenizer_proxy: "offline",
    manifest_source: "fallback", manifest_path: null, prices_name: "test", prices_per_million: config.prices,
    opencode_version: "n/a", model: config.model, pins: {}, interleaving: [], run_order: [], replay_cases: {}, sources: {}, warnings: [],
  }
  const tasks = config.tasks.map((t) => t.id)
  const runs = tasks.flatMap((task) => ARMS.map((arm) => {
    const t = taskById(config, task)
    const raw = simulateReplay({ task: t, arm, seed: "x", config, caseId: defaultCaseForTask(task), facts: t.facts, probes: config.needles.unanswerable })
    return computeRunMetrics(raw, { task: t, sheet: config.scoring[task], needles: config.needles, prices: config.prices, pricesName: "test", rawDir: "raw" })
  }))
  const doc = buildMetricsDoc({ config, runs, meta: meta as any, arms: [...ARMS], tasks })
  const text = renderReport(doc)
  for (const id of ANGLE_IDS) assert.ok(text.includes(`| ${id} |`), `report missing ${id}`)
  assert.ok(computeDelta(runs, [...ARMS], tasks).length === 36)
})

async function main(): Promise<void> {
  for (const t of tests) {
    try {
      await t.fn()
      passed++
      console.log(`ok - ${t.name}`)
    } catch (error) {
      console.error(`FAIL - ${t.name}`)
      console.error(error)
      process.exitCode = 1
    }
  }
  console.log(`\n${passed}/${tests.length} tests passed`)
}

await main()
