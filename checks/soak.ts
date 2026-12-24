/**
 * WP16 soak harness self-check — the negative controls are the point.
 *
 * Runs the paired soak harness (reports/soak-drive.ts) end to end against the
 * local stub provider, then feeds the JSONL through the analyser
 * (reports/soak-analyse.ts). A clean planted run must PASS (exit 0); each
 * planted defect must be caught and named (exit 1 with the specific failure).
 * A harness that passes a run containing a planted structural error is broken.
 *
 * Every defect is planted in the *stub provider*, on the wire, one arm only, so
 * the failure the analyser reports is a real provider-bound outcome and not a
 * row the driver wrote by hand. The stub ledger is checked to prove the planted
 * mode actually reached the wire.
 *
 * Run: bun checks/soak.ts
 */

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { analyseRun, type Analysis } from "../reports/soak-analyse"
import { runSoak, type SoakConfig } from "../reports/soak-drive"
import { readJsonl, writeJsonl, isRequestRow, isTurnRow, type Arm, type RequestRow, type RunManifest, type SoakRow, type TurnRow } from "../reports/soak-rows"
import type { StubPlanEntry, StubLedgerEntry } from "../reports/soak-stub-provider"

// The controls below plant defects by rewriting a manifest or a row *after* the
// run has been written, then re-reading the directory from disk. The wire types
// mark those fields read-only because only the builder writes them; a control
// needs the same record with the write allowed, which is what these views are.
// Same object, same serialisation — only the type differs.
type RunFileEntry = RunManifest["files"][number]
type TamperFile = { -readonly [K in keyof RunFileEntry]: RunFileEntry[K] }
/** A declared pair whose run map the pair-with-no-rows control leaves empty. */
type TamperPair = {
  pair: string
  session: string
  seed: number
  order: Arm[]
  runs: Partial<Record<Arm, string>>
}
type TamperManifest = {
  -readonly [K in keyof RunManifest]: K extends "files" ? TamperFile[] : K extends "pairs" ? TamperPair[] : RunManifest[K]
}
type TamperRequest = { -readonly [K in keyof RequestRow]: RequestRow[K] }

// This run's own scratch tree. A fixed path would collide with an earlier run by
// another user (EACCES) and with a concurrent run; it is removed on every exit
// path, including the failing one, which exits through process.exit(1).
const ROOT = mkdtempSync(join(tmpdir(), "folder-oc2-soak-"))
process.on("exit", () => rmSync(ROOT, { recursive: true, force: true }))
const FIXTURES = join(import.meta.dir, "fixtures/soak")
const CONTROLS = join(ROOT, "controls")
mkdirSync(CONTROLS, { recursive: true })
const emptyPairsPath = join(CONTROLS, "pairs-empty.json")
writeFileSync(
  emptyPairsPath,
  JSON.stringify(
    { schema: "acp-oc2-soak-pairs/v1", seed: 20261111, model: { name: "soak-stub", kind: "bounded" }, gate: "estimate", budget: 120000, pairs: [] },
    null,
    2,
  ) + "\n",
)

let failures = 0
function check(name: string, condition: boolean, detail?: unknown): void {
  if (condition) {
    console.log(`ok   ${name}`)
    return
  }
  failures++
  console.log(`FAIL ${name} ${JSON.stringify(detail ?? null).slice(0, 400)}`)
}

function hasCode(analysis: Analysis, code: string, arm: string | null = "candidate"): boolean {
  return analysis.failures.some((finding) => finding.code === code && (arm === null || finding.arm === arm))
}

function ledgers(dir: string): StubLedgerEntry[] {
  const path = join(dir, "stub/state/ledger.jsonl")
  try {
    return readJsonl<StubLedgerEntry>(path)
  } catch {
    return []
  }
}

async function scenario(label: string, extra: Partial<SoakConfig> = {}): Promise<{ dir: string; analysis: Analysis }> {
  const dir = join(ROOT, label)
  rmSync(dir, { recursive: true, force: true })
  mkdirSync(dir, { recursive: true })
  await runSoak({
    runId: label,
    corpusDir: join(FIXTURES, "corpus"),
    manifestPath: join(FIXTURES, "corpus-manifest.json"),
    pairsPath: join(FIXTURES, "pairs.json"),
    outDir: dir,
    stubRoot: join(dir, "stub"),
    ...extra,
  })
  const analysis = analyseRun(dir)
  writeFileSync(join(dir, "analysis.md"), analysis.markdown + "\n")
  writeFileSync(join(dir, "analysis.json"), JSON.stringify(analysis, null, 2) + "\n")
  return { dir, analysis }
}

const onlyCandidate = (plan: ReadonlyArray<StubPlanEntry>) => (arm: string) => (arm === "candidate" ? plan : [])

// 1. Clean planted run — no defect anywhere. Must pass.
{
  console.log("# scenario clean (no planted defect; expect PASS)")
  const { dir, analysis } = await scenario("clean")
  console.log(analysis.verdict.summary)
  check("clean: analysis verdict passes", analysis.verdict.pass, analysis.failures)
  check("clean: zero failure rows", analysis.failures.length === 0, analysis.failures)
  check("clean: both arms present", analysis.arms.baseline !== null && analysis.arms.candidate !== null)
  check("clean: turns were replayed", (analysis.arms.candidate?.turns ?? 0) > 0 && (analysis.arms.baseline?.turns ?? 0) > 0)
  check(
    "clean: candidate completed every replayed turn",
    (analysis.arms.candidate?.completed ?? 0) === (analysis.arms.candidate?.turns ?? -1),
    analysis.arms.candidate,
  )
  check("clean: peak context measured", (analysis.arms.candidate?.peak_input_tokens ?? 0) > 0, analysis.arms.candidate)
  check("clean: estimate error population present", analysis.estimate_error.admitted_with_usage > 0, analysis.estimate_error)
  const ledger = ledgers(dir)
  check("clean: stub served every request 200", ledger.length > 0 && ledger.every((entry) => entry.status === 200), ledger.slice(0, 3))
  check("clean: engine declared replay", analysis.engine === "replay", analysis.engine)
}

// 2. Planted 400 structural rejection on candidate turn 3.
{
  console.log("# scenario structural400 (candidate turn 3; expect FAIL structural.structural_error)")
  const { dir, analysis } = await scenario("structural400", { planFor: onlyCandidate([{ turn: 3, mode: "structural400" }]) })
  console.log(analysis.verdict.summary)
  const finding = analysis.failures.find((entry) => entry.code === "structural.structural_error")
  check("structural400: run fails", !analysis.verdict.pass, analysis.verdict)
  check("structural400: failure named and located", Boolean(finding && finding.arm === "candidate" && finding.turn === 3), analysis.failures)
  check("structural400: failure class reported", Boolean(finding?.detail.includes("provider.invalid-request")), finding)
  check(
    "structural400: planted mode reached the wire",
    ledgers(dir).some((entry) => entry.mode === "structural400" && entry.status === 400),
    ledgers(dir).filter((entry) => entry.mode !== "normal"),
  )
}

// 3. Planted context-overflow rejection on candidate turn 4.
{
  console.log("# scenario context_overflow (candidate turn 4; expect FAIL overflow.where_baseline_completed)")
  const { dir, analysis } = await scenario("context_overflow", { planFor: onlyCandidate([{ turn: 4, mode: "context_overflow" }]) })
  console.log(analysis.verdict.summary)
  check("overflow: run fails", !analysis.verdict.pass, analysis.verdict)
  check("overflow: failure named as provider overflow", hasCode(analysis, "overflow.where_baseline_completed"), analysis.failures)
  check("overflow: planted 400 reached the wire", ledgers(dir).some((entry) => entry.mode === "context_overflow" && entry.status === 400))
}

// 4. Planted truncated stream on candidate turn 5.
{
  console.log("# scenario truncated (candidate turn 5; expect FAIL structural.stream_truncated)")
  const { analysis } = await scenario("truncated", { planFor: onlyCandidate([{ turn: 5, mode: "truncated" }]) })
  console.log(analysis.verdict.summary)
  check("truncated: run fails", !analysis.verdict.pass, analysis.verdict)
  check("truncated: failure named", hasCode(analysis, "structural.stream_truncated"), analysis.failures)
}

// 5. Planted unresolved fold commit — adapter bookkeeping loss, not a provider error.
{
  console.log("# scenario commit_unresolved (candidate turn 3; expect FAIL commit_unresolved)")
  const { analysis } = await scenario("commit-unresolved", { plant: [{ turn: 3, arm: "candidate", commit_unresolved: true }] })
  console.log(analysis.verdict.summary)
  check("commit_unresolved: run fails", !analysis.verdict.pass, analysis.verdict)
  check("commit_unresolved: failure named", hasCode(analysis, "commit_unresolved"), analysis.failures)
}

// 6. Planted authoritative material loss.
{
  console.log("# scenario authoritative_loss (candidate turn 4; expect FAIL authoritative_loss)")
  const { analysis } = await scenario("authoritative-loss", {
    plant: [{ turn: 4, arm: "candidate", authoritative_loss: "latest user instruction dropped by fold" }],
  })
  console.log(analysis.verdict.summary)
  check("authoritative_loss: run fails", !analysis.verdict.pass, analysis.verdict)
  check("authoritative_loss: failure named", hasCode(analysis, "authoritative_loss"), analysis.failures)
}

// 7. Missing request row — the "incomplete pair" control.
{
  console.log("# scenario missing-request (candidate turn 1 request row deleted; expect FAIL incomplete.missing_request)")
  const { dir, analysis } = await scenario("missing-request")
  check("missing-request: harness baseline run is clean", analysis.verdict.pass, analysis.failures)
  const manifestPath = join(dir, "run.json")
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as TamperManifest
  const target = manifest.files.find((entry) => entry.file.endsWith("--candidate.jsonl"))
  check("missing-request: candidate file located", Boolean(target), manifest.files.map((entry) => entry.file))
  if (target) {
    const path = join(dir, target.file)
    const rows = readJsonl<SoakRow>(path)
    const dropAt = rows.findIndex((row) => row.type === "request")
    check("missing-request: a request row was found to drop", dropAt >= 0)
    if (dropAt >= 0) {
      rows.splice(dropAt, 1)
      const digest = writeJsonl(path, rows)
      target.sha256 = digest
      target.rows = rows.length
      writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n")
      const tampered = analyseRun(dir)
      console.log(tampered.verdict.summary)
      check("missing-request: tampered run fails", !tampered.verdict.pass, tampered.verdict)
      check("missing-request: failure named", hasCode(tampered, "incomplete.missing_request"), tampered.failures)
    }
  }
}

// 8. Deliberately over-budget candidate arm — must fail, not be averaged away.
{
  console.log("# scenario over-budget (candidate budget 6000; expect FAIL refused.where_baseline_completed)")
  const { analysis } = await scenario("over-budget", { budgetFor: (arm) => (arm === "candidate" ? 6000 : undefined) })
  console.log(analysis.verdict.summary)
  check("over-budget: run fails", !analysis.verdict.pass, analysis.verdict)
  check("over-budget: candidate refusals named against completed baseline turns", hasCode(analysis, "refused.where_baseline_completed"), analysis.failures)
  check("over-budget: baseline still completed its turns", (analysis.arms.baseline?.completed ?? 0) > 0, analysis.arms.baseline)
}

// 9. Candidate arm stops early on a rate limit — the pair is incomplete.
{
  console.log("# scenario rate429 (candidate turn 2; expect FAIL incomplete.candidate_stopped)")
  const { analysis } = await scenario("rate429", { planFor: onlyCandidate([{ turn: 2, mode: "rate429" }]) })
  console.log(analysis.verdict.summary)
  check("rate429: run fails", !analysis.verdict.pass, analysis.verdict)
  const stopped = analysis.failures.find((entry) => entry.code === "incomplete.candidate_stopped")
  check("rate429: stop named with its terminal state", Boolean(stopped?.detail.includes("rate_limited")), stopped)
}

// 10. Rate limit on the candidate's FINAL turn — candidateLast === baselineLast,
// so incomplete.candidate_stopped cannot fire; the row itself must fail.
{
  console.log("# scenario rate429-last (candidate final turn 8; expect FAIL rate_limited.where_baseline_completed)")
  const { analysis } = await scenario("rate429-last", {
    sessions: ["ses_soak_overflow"],
    planFor: onlyCandidate([{ turn: 8, mode: "rate429" }]),
  })
  console.log(analysis.verdict.summary)
  check("rate429-last: run fails", !analysis.verdict.pass, analysis.verdict)
  check("rate429-last: failure named", hasCode(analysis, "rate_limited.where_baseline_completed"), analysis.failures)
  check(
    "rate429-last: candidate reached the final turn the baseline completed",
    (analysis.arms.candidate?.turns ?? 0) === (analysis.arms.baseline?.turns ?? -1),
    analysis.arms,
  )
}

// 11. No declared pairs and no evidence files — a pass here would be vacuous.
{
  console.log("# scenario empty-pairs (pairs: []; expect FAIL incomplete.empty_manifest)")
  const { analysis } = await scenario("empty-pairs", { pairsPath: emptyPairsPath })
  console.log(analysis.verdict.summary)
  check("empty-pairs: run fails", !analysis.verdict.pass, analysis.verdict)
  check("empty-pairs: manifest named as empty", hasCode(analysis, "incomplete.empty_manifest", null), analysis.failures)
  check("empty-pairs: empty run named", hasCode(analysis, "incomplete.empty_run", null), analysis.failures)
}

// 12. Pairs declared, but the manifest carries no evidence files.
{
  console.log("# scenario empty-files (manifest.files: []; expect FAIL incomplete.empty_manifest)")
  const { dir, analysis } = await scenario("empty-files")
  check("empty-files: harness run is clean before tampering", analysis.verdict.pass, analysis.failures)
  const manifest = JSON.parse(readFileSync(join(dir, "run.json"), "utf8")) as TamperManifest
  manifest.files = []
  writeFileSync(join(dir, "run.json"), JSON.stringify(manifest, null, 2) + "\n")
  const tampered = analyseRun(dir)
  console.log(tampered.verdict.summary)
  check("empty-files: tampered run fails", !tampered.verdict.pass, tampered.verdict)
  check("empty-files: manifest named as empty", hasCode(tampered, "incomplete.empty_manifest", null), tampered.failures)
}

// 13. A declared pair with no rows at all.
{
  console.log("# scenario pair-no-rows (one ghost pair, no files; expect FAIL incomplete.empty_run)")
  const { dir, analysis } = await scenario("pair-no-rows")
  check("pair-no-rows: harness run is clean before tampering", analysis.verdict.pass, analysis.failures)
  const manifest = JSON.parse(readFileSync(join(dir, "run.json"), "utf8")) as TamperManifest
  manifest.files = []
  manifest.pairs = [{ pair: "ghost@20261111", session: "ghost", seed: 20261111, order: ["baseline", "candidate"], runs: {} }]
  writeFileSync(join(dir, "run.json"), JSON.stringify(manifest, null, 2) + "\n")
  const tampered = analyseRun(dir)
  console.log(tampered.verdict.summary)
  check("pair-no-rows: tampered run fails", !tampered.verdict.pass, tampered.verdict)
  check("pair-no-rows: empty run named", hasCode(tampered, "incomplete.empty_run", null), tampered.failures)
}

// 14. Duplicate turn row — the second copy must not silently overwrite the first.
{
  console.log("# scenario duplicate-turn (candidate turn 5 recorded twice; expect FAIL incomplete.duplicate_turn)")
  const { dir, analysis } = await scenario("duplicate-turn")
  check("duplicate-turn: harness run is clean before tampering", analysis.verdict.pass, analysis.failures)
  const manifestPath = join(dir, "run.json")
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as TamperManifest
  const target = manifest.files.find((entry) => entry.file.endsWith("--candidate.jsonl"))
  check("duplicate-turn: candidate file located", Boolean(target), manifest.files.map((entry) => entry.file))
  if (target) {
    const path = join(dir, target.file)
    const rows = readJsonl<SoakRow>(path)
    const duplicate = rows.find((row): row is TurnRow => isTurnRow(row) && row.turn === 5)
    check("duplicate-turn: a turn row was found to duplicate", Boolean(duplicate))
    if (duplicate) {
      rows.push({ ...duplicate })
      target.sha256 = writeJsonl(path, rows)
      target.rows = rows.length
      writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n")
      const tampered = analyseRun(dir)
      console.log(tampered.verdict.summary)
      check("duplicate-turn: tampered run fails", !tampered.verdict.pass, tampered.verdict)
      check("duplicate-turn: failure named", hasCode(tampered, "incomplete.duplicate_turn"), tampered.failures)
    }
  }
}

// 15. Request row and turn row disagree — corrupt evidence must fail, not pass.
{
  console.log("# scenario divergence (candidate state says structural_error, turn row says completed; expect FAIL divergence.terminal_state)")
  const { dir, analysis } = await scenario("divergence")
  check("divergence: harness run is clean before tampering", analysis.verdict.pass, analysis.failures)
  const manifestPath = join(dir, "run.json")
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as TamperManifest
  const target = manifest.files.find((entry) => entry.file.endsWith("--candidate.jsonl"))
  check("divergence: candidate file located", Boolean(target), manifest.files.map((entry) => entry.file))
  if (target) {
    const path = join(dir, target.file)
    const rows = readJsonl<SoakRow>(path)
    const request: TamperRequest | undefined = rows.find((row): row is RequestRow => isRequestRow(row) && row.turn === 2)
    check("divergence: a completed request row was found", request?.terminal_state === "completed", request)
    if (request) {
      request.terminal_state = "structural_error"
      request.failure = { class: "provider.invalid-request", provider_overflow: false, detail: "control divergence" }
      target.sha256 = writeJsonl(path, rows)
      writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n")
      const tampered = analyseRun(dir)
      console.log(tampered.verdict.summary)
      check("divergence: tampered run fails", !tampered.verdict.pass, tampered.verdict)
      check("divergence: disagreement named", hasCode(tampered, "divergence.terminal_state"), tampered.failures)
      check("divergence: structural state read from the request row", hasCode(tampered, "structural.structural_error"), tampered.failures)
    }
  }
}

console.log("")
console.log(failures === 0 ? "soak harness self-check: PASS" : `soak harness self-check: FAIL (${failures} assertion(s))`)
process.exit(failures === 0 ? 0 : 1)
