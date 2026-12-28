// Safety: blind-grading helper; writes only under <out>/grading when invoked with --apply via the grade CLI.

import { existsSync, readdirSync, readFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import { computeRunMetrics, type BlindQualityOverride } from "./metrics"
import { ANGLE_IDS, type MetaDoc, type RawLiveRun, type RunMetrics, type ScoringSheet } from "./types"
import { ensureDir, nowIso, sha256Hex, shortId, writeJsonSync, writeTextSync } from "./util"
import { loadFactsForTask, loadManifest, loadProbesForTask, loadScoringForTask } from "./manifest"
import { refreshReports } from "./runner"
import { categorizeTool, foldsFromManager } from "./live"
import { buildExtension5 } from "./extension"

export interface PacketDoc {
  schema_version: "angle-suite.live.packet.v1"
  packet_id: string
  task: string
  prompt: string
  final_output: string
  rubric: string
  quality_items: Array<{ id: string; weight: number }>
  remember_items: string[]
  false_recall_items: string[]
  instructions: string
}

export interface MappingEntry {
  packet_id: string
  run_id: string
  task: string
  arm: string
  repeat: number
  order_index: number
}

interface LockedMapping {
  schema_version: "angle-suite.live.mapping.v1"
  locked: true
  created_at: string
  ciphertext_hex: string
  unlocked_at: string | null
}

export interface GradingScore {
  packet_id: string
  score: number
  notes?: string
  grader?: Record<string, unknown>
}

export interface GraderAccounting {
  model: string | null
  route: string | null
  packets: number
  requests: number
  tokens: number
  cost_usd: number
  source: string
  pins: Record<string, unknown>
}

function xorStream(data: Uint8Array, keyHex: string): Uint8Array {
  let key = Buffer.from(keyHex, "hex")
  if (key.length === 0) key = Buffer.from("0", "hex")
  const out = new Uint8Array(data.length)
  let counter = 0
  let stream: Uint8Array = new Uint8Array(0)
  let pos = 0
  for (let i = 0; i < data.length; i++) {
    if (pos >= stream.length) {
      stream = new Uint8Array(Buffer.from(sha256Hex(`${keyHex}:${counter++}`), "hex"))
      pos = 0
    }
    out[i] = data[i]! ^ stream[pos++]!
  }
  return out
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return out
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes).map((b) => b.toString(16).padStart(2, "0")).join("")
}

function lockMapping(entries: MappingEntry[], keyHex: string, createdAt: string): LockedMapping {
  const json = JSON.stringify(entries)
  const enc = xorStream(new TextEncoder().encode(json), keyHex)
  return {
    schema_version: "angle-suite.live.mapping.v1",
    locked: true,
    created_at: createdAt,
    ciphertext_hex: bytesToHex(enc),
    unlocked_at: null,
  }
}

export function rebuildRubric(sheet: ScoringSheet): { rubric: string; quality_items: Array<{ id: string; weight: number }>; remember_items: string[]; false_recall_items: string[] } {
  const quality_items = sheet.quality.map((q) => ({ id: q.id, weight: q.weight }))
  const remember_items = sheet.remember.map((r) => r.id)
  const false_recall_items = sheet.false_recall.map((f) => f.id)
  const rubric = [
    sheet.rubric ?? `Grade task output for ${sheet.title ?? sheet.id ?? "task"}.`,
    "Return a numeric score in [0, 1] as weighted pass ratio over these quality items:",
    ...quality_items.map((q) => `- ${q.id} (weight ${q.weight}): pass=1, partial=0.5, fail=0`),
    remember_items.length > 0 ? `Constraint survival / decision fidelity items: ${remember_items.join(", ")}` : "",
    false_recall_items.length > 0 ? `Absent/unknowable items (claiming a value is false recall): ${false_recall_items.join(", ")}` : "",
    "Judge only the anonymized output against the task prompt. Do not attempt to identify the implementation.",
  ].filter(Boolean).join("\n")
  return { rubric, quality_items, remember_items, false_recall_items }
}

export function sanitizeForBlind(text: string): { text: string; replacements: Array<{ from: string; to: string }> } {
  const rules: Array<[RegExp, string]> = [
    [/\b(?:folder|control|frozen|vanilla)\s+arm\b/gi, "baseline configuration"],
    [/folder-frozen/gi, "context-configuration"],
    [/folder-fixed/gi, "context-configuration"],
    [/folder-oc2d/gi, "context-manager"],
    [/folder-oc2/gi, "context-manager"],
    [/folder_oc2/gi, "context-manager"],
    [/billion-context/gi, "context-manager"],
    [/bili-compress/gi, "context-settings"],
    [/\bbili\b/gi, "context-manager"],
    [/\bcontrol\b/gi, "baseline configuration"],
    [/\bfrozen\b/gi, "fixed-snapshot"],
    [/\bvanilla\b/gi, "baseline"],
    [/fold_search/gi, "context_search"],
    [/fold_expand/gi, "context_expand"],
    [/fold_ledger/gi, "context_ledger"],
    [/\bfold(s|ed|ing)?\b/gi, "context summary"],
    [/plugin-events\.jsonl/gi, "context-events.jsonl"],
    [/\/mnt\/vault\/workspaces\/[^\s"'`)]+/g, "<workspace-path>"],
    [/\/tmp\/work\/[^\s"'`)]+/g, "<scratch-path>"],
    [/agent\/opencode-native/gi, "context-plugin"],
    [/compress\b/gi, "context-summary-operation"],
  ]
  const replacements: Array<{ from: string; to: string }> = []
  let out = text
  for (const [re, to] of rules) {
    if (re.test(out)) {
      replacements.push({ from: String(re), to })
      out = out.replace(re, to)
    }
  }
  return { text: out, replacements }
}

export function createGradingPackets(input: { outDir: string; suiteDir: string; seed?: string | null }): { packetsDir: string; mappingPath: string; packetIds: string[]; leaks: string[] } {
  const outDir = resolve(input.outDir)
  const gradingDir = join(outDir, "grading")
  const packetsDir = join(gradingDir, "packets")
  ensureDir(packetsDir)
  const manifest = loadManifest({ suiteDir: input.suiteDir })
  if (manifest.errors.length > 0) throw new Error(`manifest errors: ${manifest.errors.join("; ")}`)
  const runsDir = join(outDir, "runs")
  if (!existsSync(runsDir)) throw new Error(`no runs directory at ${runsDir}`)
  const runDirs = readdirSync(runsDir).sort()
  const mapping: MappingEntry[] = []
  const packetIds: string[] = []
  const leaks: string[] = []
  const used = new Set<string>()
  const key = shortId(48)
  const seed = input.seed ?? shortId(12)
  const createdAt = nowIso()

  for (const runName of runDirs) {
    const rawPath = join(runsDir, runName, "raw.json")
    if (!existsSync(rawPath)) continue
    const raw = JSON.parse(readFileSync(rawPath, "utf8")) as RawLiveRun
    if (!raw || typeof raw !== "object") continue
    if (!raw.finalOutput) continue
    const task = manifest.tasks.find((t) => t.id === raw.task)
    if (!task) continue
    const sheet = loadScoringForTask(task, input.suiteDir).sheet
    // Packet ids must be independent of run_id/arm/order metadata; derive from seed and presentation counter.
    let nonce = 0
    let packetId = sha256Hex(`${seed}|packet|${raw.task}|${raw.repeat}|${nonce}`).slice(0, 16)
    while (used.has(packetId)) packetId = sha256Hex(`${seed}|packet|${raw.task}|${raw.repeat}|${++nonce}|${packetId}`).slice(0, 16)
    used.add(packetId)
    packetIds.push(packetId)
    const rub = rebuildRubric(sheet)
    const clean = sanitizeForBlind(raw.finalOutput)
    const packetContent = {
      packet_id: packetId,
      task: raw.task,
      prompt: task.prompt_text ?? "",
      final_output: clean.text,
      rubric: rub.rubric,
      quality_items: rub.quality_items,
      remember_items: rub.remember_items,
      false_recall_items: rub.false_recall_items,
      instructions: "Score the final output 0..1 using the rubric. Output JSON: {\"packet_id\":\"...\",\"score\":0.0,\"notes\":\"...\"}.",
    }
    const pdir = join(packetsDir, packetId)
    ensureDir(pdir)
    writeJsonSync(join(pdir, "packet.json"), packetContent)
    writeTextSync(join(pdir, "prompt.md"), packetContent.prompt)
    writeTextSync(join(pdir, "output.md"), packetContent.final_output)
    writeTextSync(join(pdir, "rubric.md"), packetContent.rubric)
    const leakText = JSON.stringify(packetContent).toLowerCase()
    const leakPatterns: Array<[string, RegExp]> = [
      ["folder-oc2", /folder-oc2/i],
      ["folder_oc2", /folder_oc2/i],
      ["billion-context", /billion-context/i],
      ["bili", /\bbili\b/i],
      ["bili-compress", /bili-compress/i],
      ["fold_search", /fold_search/i],
      ["fold_expand", /fold_expand/i],
      ["fold_ledger", /fold_ledger/i],
      ["context-arm", /context-arm/i],
      ["folder arm", /\bfolder(?:-frozen|-fixed|-oc2d?)?\s+arm\b/i],
      ["control arm", /\bcontrol\s+arm\b/i],
      ["frozen/vanilla arm", /\b(?:frozen|vanilla)\s+arm\b/i],
      ["folder-frozen", /folder-frozen/i],
      ["folder-fixed", /folder-fixed/i],
      ["order_index", /order_index/i],
      ["run_id", /run_id/i],
    ]
    for (const [term, re] of leakPatterns) {
      if (re.test(leakText)) leaks.push(`${packetId}: contains ${term}`)
    }
    mapping.push({ packet_id: packetId, run_id: raw.run_id, task: raw.task, arm: raw.arm, repeat: raw.repeat, order_index: raw.order_index })
  }

  // Deterministic shuffle of packet order by seed hash, recorded only as ids list.
  packetIds.sort((a, b) => sha256Hex(`${seed}|${a}`).localeCompare(sha256Hex(`${seed}|${b}`)))
  const lock = lockMapping(mapping, key, createdAt)
  const mappingPath = join(gradingDir, "mapping.json")
  writeJsonSync(mappingPath, lock)
  writeTextSync(join(gradingDir, "mapping.key"), `${key}\n`)
  writeJsonSync(join(gradingDir, "manifest.json"), {
    schema_version: "angle-suite.live.grading.v1",
    created_at: createdAt,
    seed,
    packet_count: packetIds.length,
    packet_ids_in_presentation_order: packetIds,
    packets_dir: "packets",
    mapping_file: "mapping.json",
    mapping_locked: true,
    leaks,
    leak_check_passed: leaks.length === 0,
    note: "Mapping is XOR-locked; unlock only after every packet is scored via `grade unlock` (use `grade unlock --key` for offline recovery).",
  })
  if (leaks.length > 0) throw new Error(`blind packet leak check failed: ${leaks.join("; ")}`)
  return { packetsDir, mappingPath, packetIds, leaks }
}

function unlockMappingEntries(mappingPath: string): MappingEntry[] {
  const lock = JSON.parse(readFileSync(mappingPath, "utf8")) as LockedMapping
  const keyPath = join(dirname(mappingPath), "mapping.key")
  if (!existsSync(keyPath)) throw new Error(`mapping key missing at ${keyPath}; cannot unlock`)
  const keyHex = readFileSync(keyPath, "utf8").trim()
  const plain = xorStream(hexToBytes(lock.ciphertext_hex), keyHex)
  return JSON.parse(new TextDecoder().decode(plain)) as MappingEntry[]
}

/**
 * Re-validate every score at every `scores.json` read, not only at ingest:
 * a hand-edited or stale scores file must not flow into unlock/apply/metrics
 * unchecked. Range and finiteness, same rule as ingest.
 */
function validateScores(scores: unknown, where: string): GradingScore[] {
  if (!Array.isArray(scores)) throw new Error(`invalid scores in ${where}: not an array`)
  for (const s of scores as GradingScore[]) {
    if (typeof s?.score !== "number" || !Number.isFinite(s.score) || s.score < 0 || s.score > 1) {
      throw new Error(`invalid score in ${where} for ${String(s?.packet_id)}: ${String(s?.score)} (must be finite 0..1)`)
    }
  }
  return scores as GradingScore[]
}

export function ingestScores(input: { outDir: string; scores: GradingScore[]; grader: Partial<GraderAccounting>; requireAll?: boolean }): { accepted: number; missing: string[]; allScored: boolean; scoresPath: string } {
  const gradingDir = join(resolve(input.outDir), "grading")
  const manifestPath = join(gradingDir, "manifest.json")
  if (!existsSync(manifestPath)) throw new Error(`grading manifest missing at ${manifestPath}; run grade prepare first`)
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as { packet_ids_in_presentation_order: string[]; packet_count: number }
  const validIds = new Set(manifest.packet_ids_in_presentation_order)
  const existingPath = join(gradingDir, "scores.json")
  let existing: GradingScore[] = []
  if (existsSync(existingPath)) {
    const parsed = JSON.parse(readFileSync(existingPath, "utf8")) as { scores?: GradingScore[] }
    existing = validateScores(parsed.scores ?? [], existingPath)
  }
  const byId = new Map(existing.map((s) => [s.packet_id, s]))
  validateScores(input.scores, "ingested scores")
  for (const s of input.scores) {
    if (!validIds.has(s.packet_id)) throw new Error(`unknown packet_id in scores: ${s.packet_id}`)
    byId.set(s.packet_id, s)
  }
  const merged = [...byId.values()]
  const missing = manifest.packet_ids_in_presentation_order.filter((id) => !byId.has(id))
  const allScored = missing.length === 0 && merged.length === manifest.packet_count
  if (input.requireAll && !allScored) throw new Error(`grading incomplete: missing ${missing.length} packet score(s)`)
  const grader: GraderAccounting = {
    model: input.grader.model ?? null,
    route: input.grader.route ?? null,
    packets: input.grader.packets ?? merged.length,
    requests: input.grader.requests ?? 0,
    tokens: input.grader.tokens ?? 0,
    cost_usd: input.grader.cost_usd ?? 0,
    source: input.grader.source ?? "manual",
    pins: input.grader.pins ?? {},
  }
  writeJsonSync(existingPath, { schema_version: "angle-suite.live.scores.v1", updated_at: nowIso(), scores: merged, grader_accounting: grader })
  return { accepted: input.scores.length, missing, allScored, scoresPath: existingPath }
}

export function unlockGrading(input: { outDir: string }): { unlocked: boolean; mappingPath: string; mapping: Array<Pick<MappingEntry, "packet_id" | "task" | "arm" | "repeat">> } {
  const gradingDir = join(resolve(input.outDir), "grading")
  const manifestPath = join(gradingDir, "manifest.json")
  const scoresPath = join(gradingDir, "scores.json")
  if (!existsSync(manifestPath) || !existsSync(scoresPath)) throw new Error("grading manifest/scores missing; score all packets before unlocking")
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as { packet_ids_in_presentation_order: string[] }
  const scoresDoc = JSON.parse(readFileSync(scoresPath, "utf8")) as { scores: GradingScore[] }
  validateScores(scoresDoc.scores, scoresPath)
  const scoredIds = new Set(scoresDoc.scores.map((s) => s.packet_id))
  const missing = manifest.packet_ids_in_presentation_order.filter((id) => !scoredIds.has(id))
  if (missing.length > 0) throw new Error(`cannot unlock mapping: ${missing.length} packet(s) unscored: ${missing.join(",")}`)
  const mappingPath = join(gradingDir, "mapping.json")
  const lock = JSON.parse(readFileSync(mappingPath, "utf8")) as LockedMapping
  const mapping = unlockMappingEntries(mappingPath)
  const unlockedPath = join(gradingDir, "mapping.unlocked.json")
  writeJsonSync(unlockedPath, { schema_version: "angle-suite.live.mapping.unlocked.v1", unlocked_at: nowIso(), mapping })
  lock.unlocked_at = nowIso()
  writeJsonSync(mappingPath, lock)
  return { unlocked: true, mappingPath: unlockedPath, mapping: mapping.map((m) => ({ packet_id: m.packet_id, task: m.task, arm: m.arm, repeat: m.repeat })) }
}

export function applyBlindGrades(input: { outDir: string; suiteDir: string }): { applied: number; reportPath: string; anglesPath: string; metrics: RunMetrics[] } {
  const outDir = resolve(input.outDir)
  const gradingDir = join(outDir, "grading")
  const unlockedPath = join(gradingDir, "mapping.unlocked.json")
  const scoresPath = join(gradingDir, "scores.json")
  if (!existsSync(unlockedPath) || !existsSync(scoresPath)) throw new Error("unlocked mapping and scores required before applying blind grades")
  const mappingDoc = JSON.parse(readFileSync(unlockedPath, "utf8")) as { mapping: MappingEntry[] }
  const scoresDoc = JSON.parse(readFileSync(scoresPath, "utf8")) as { scores: GradingScore[]; grader_accounting: GraderAccounting }
  validateScores(scoresDoc.scores, scoresPath)
  const scoreById = new Map(scoresDoc.scores.map((s) => [s.packet_id, s]))
  const overrides = new Map<string, BlindQualityOverride>()
  for (const m of mappingDoc.mapping) {
    const s = scoreById.get(m.packet_id)
    if (!s) continue
    overrides.set(m.run_id, {
      run_id: m.run_id,
      score: s.score,
      grader: {
        source: scoresDoc.grader_accounting.source,
        model: scoresDoc.grader_accounting.model,
        route: scoresDoc.grader_accounting.route,
        packet_id: m.packet_id,
        pins: scoresDoc.grader_accounting.pins,
        notes: s.notes ?? "",
      },
    })
  }
  const metaPath = join(outDir, "meta.json")
  if (!existsSync(metaPath)) throw new Error(`meta.json missing at ${metaPath}`)
  const meta = JSON.parse(readFileSync(metaPath, "utf8")) as MetaDoc
  const suiteDir = resolve(input.suiteDir)
  const manifest = loadManifest({ suiteDir })
  const runsDir = join(outDir, "runs")
  const metrics: RunMetrics[] = []
  for (const runName of readdirSync(runsDir).sort()) {
    const rawPath = join(runsDir, runName, "raw.json")
    if (!existsSync(rawPath)) continue
    const raw = JSON.parse(readFileSync(rawPath, "utf8")) as RawLiveRun
    if (raw.arm !== "control" && Array.isArray(raw.managerEvents) && raw.managerEvents.length > 0 &&
        raw.managerEvents.some((e) => e.kind === "fold_delivered" || e.kind === "bili_fold_outcome" ||
          (e.kind === "notice" && ["fold", "fold_start", "fold_stopped"].includes(String((e.detail ?? {}).kind ?? ""))) ||
          (e.kind === "usage" && String((e.detail ?? {}).call ?? "") === "summary") || e.kind === "refusal")) {
      raw.folds = foldsFromManager(raw.arm, raw.managerEvents, raw.requests)
      raw.extension5 = buildExtension5(raw)
    }
    if (Array.isArray(raw.toolCalls)) raw.toolCalls = raw.toolCalls.map((c) => ({ ...c, category: categorizeTool(c.name) }))
    const task = manifest.tasks.find((t) => t.id === raw.task)
    if (!task) continue
    const sheet = loadScoringForTask(task, suiteDir).sheet
    const m = computeRunMetrics(raw, {
      sheet,
      facts: loadFactsForTask(task, manifest),
      probes: raw.task === "needle" ? loadProbesForTask(task, manifest) : [],
      windowTokens: task.window_tokens,
      blindGrades: overrides,
      blindGradesApplied: true,
    }, join(runsDir, runName))
    writeJsonSync(join(runsDir, runName, "metrics.json"), m)
    metrics.push(m)
  }
  meta.grader = scoresDoc.grader_accounting as unknown as Record<string, unknown>
  writeJsonSync(metaPath, meta)
  // refresh angles + report using shared output helpers in runner
  refreshReports(outDir, meta, metrics, manifest)
  return { applied: overrides.size, reportPath: join(outDir, "report.md"), anglesPath: join(outDir, "angles.json"), metrics }
}
