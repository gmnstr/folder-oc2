/**
 * T8, the single entry: the ledger-augmented arm against the shipped policy and
 * the four tuned non-ledger baselines on one recorded history, and the
 * deterministic fidelity grader for the projection that arm carried.
 *
 * Order is the point. The four negative controls run before any arm is spawned:
 * a dropped fact, an invented fact, a misattributed tag and an unheeded
 * supersession must each be rejected, by the same code path that accepts the
 * untouched projection, before a real projection is graded. If a control
 * escapes, this entry refuses to run the matrix at all — a grader that passes
 * its own negative controls proves nothing.
 *
 * What is compared (acceptance 1): dispatched estimated tokens, summariser
 * calls, common-prefix rows and est, recovery pages, folds and the break-even
 * lifetime. Every arm must have seen the same seeded host history first —
 * asserted from the harness's own per-invocation `hostEst` sums, which are built
 * before any projection exists, so they cannot legitimately differ between two
 * policies.
 *
 * What is graded (acceptance 2): the text the daemon actually placed at the head
 * of the ledger arm's dispatches, read from that arm's `summary.json` — FACT (item)
 * retention against the records, tag attribution (record type and text), honest
 * epistemic status (including a finding that may not be upgraded to verified by
 * its own digest), and adherence to the superseded and invalidated claims
 * recorded between the previous checkpoint and the head.
 *
 * What cannot be claimed: `summary.cache` is literal zeros in this harness, so
 * no cache hit rate, and no cost comparison, is decided here. The augmentation
 * text is constant across turns; on a wire model it lands in the cached prefix
 * and is charged once as a write, while this harness charges it on every
 * invocation at chars/4. The per-arm token column is therefore an upper bound on
 * the ledger arm's cost, not evidence that the arm costs more. See the report.
 *
 * Run: bun checks/ledger-replay.ts [--base DIR]
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import {
  type LedgerRecord,
  type LedgerSnapshot,
  materialise,
  neutraliseDelimiters,
  renderCanonical,
  snapshotOf,
} from "../tools/ledger-adapter.ts"
import { parseStoreText } from "../tools/ledger-store.ts"
import { breakEvenFloor } from "./support/cache-floor.ts"
import { gradeProjection, ledgerFidelitySelfTest, truthOf } from "./support/ledger-fidelity.ts"

const ROOT = resolve(import.meta.dir, "..")
const ENGINE = join(ROOT, "checks", "support", "replay-prod.ts")
const FIXTURES = join(ROOT, "checks", "fixtures", "ledger-replay")
const RECORDS_FILE = join(FIXTURES, "records.jsonl")
const PROJECTION_FILE = join(FIXTURES, "augmentation.txt")

// The shipped policy first, then T1's four tuned non-ledger baselines, then the
// ledger arm. The ledger arm runs the same workload, seed, context and output as
// `baseline-shipped` and adds only the projection at the head.
const ARMS = ["baseline-shipped", "baseline-band-soft", "baseline-band-hard", "baseline-lazy", "baseline-batch", "ledger-augmented-200k"]
const LEDGER_ARM = "ledger-augmented-200k"

const PREVIOUS_THROUGH = 6
// Same unit prices as T1: a cached token costs 1 and a cache write costs 3, so a
// fold pays once its reused tail is worth twice its rewritten body.
const UNIT = { cached: 1, write: 3 }

function flag(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`)
  return at < 0 || process.argv[at + 1] === undefined ? fallback : process.argv[at + 1]
}

let passed = 0
let failures = 0
function check(name: string, ok: boolean, detail: string): void {
  console.log(`     ${ok ? "ok  " : "FAIL"} ${name}: ${detail}`)
  if (ok) passed += 1
  else failures += 1
}

const BASE = flag("base", "") || mkdtempSync(join(tmpdir(), "acp-ledger-replay-"))
mkdirSync(BASE, { recursive: true })

// ---------------------------------------------------------------------------
// Fixtures and truth
// ---------------------------------------------------------------------------
console.log("ledger-replay: fixtures")
const store = parseStoreText(readFileSync(RECORDS_FILE, "utf8"), RECORDS_FILE)
const records: ReadonlyArray<LedgerRecord> = store.records
const previous: LedgerSnapshot = snapshotOf(materialise(records.filter((record) => record.seq <= PREVIOUS_THROUGH)))
const truth = truthOf(records, previous)
const projectionText = readFileSync(PROJECTION_FILE, "utf8").replace(/\r\n/g, "\n").trim()

check("the records fixture parses with no refusal", store.diagnostics.length === 0, `${records.length} record(s), ${store.diagnostics.length} diagnostic(s)`)
check(
  "the committed projection is the canonical render of the records",
  renderCanonical({ records, previous }) === neutraliseDelimiters(projectionText) && renderCanonical({ records, previous }) === projectionText,
  `re-rendered at the head ${truth.head}, ${projectionText.length} chars, byte-identical after neutralisation`,
)
check(
  "neutralisation is idempotent on the projection",
  neutraliseDelimiters(projectionText) === projectionText,
  `${truth.items.length} item(s), ${truth.supersessions.length} supersession(s), ${truth.invalidations.length} invalidation(s) to grade`,
)

// The caller channel is the only way the projection reaches the shim
// (`Options.augmentationFile`, read where the hook builds its sync request). It
// must stay unreachable from anything a production host reads by itself: an
// environment variable or a settings file that named it would let a deployment
// be pointed at a file by configuration rather than by the caller that already
// builds the context. Asserted on the source, because the property is about the
// absence of a path and there is no runtime input that would reveal it.
const pluginSource = readFileSync(join(ROOT, "plugin", "index.ts"), "utf8")
const optionUses = pluginSource
  .split("\n")
  .map((text, at) => ({ text, at: at + 1 }))
  .filter((entry) => entry.text.includes("augmentationFile"))
const declaresOption = optionUses.filter((entry) => /^\s*augmentationFile\?: string/.test(entry.text))
const readsOption = optionUses.filter((entry) => entry.text.includes("deps.options.augmentationFile"))
const reachesConfig = optionUses.filter((entry) => /process\.env|readSettings|settingsFile/i.test(entry.text))
check(
  "the augmentation file is reachable only from a caller that builds the context",
  declaresOption.length === 1 && readsOption.length >= 1 && optionUses.length === declaresOption.length + readsOption.length && reachesConfig.length === 0,
  optionUses.length === 0
    ? "the option is absent from plugin/index.ts"
    : `${optionUses.length} use(s) at line(s) ${optionUses.map((entry) => entry.at).join(", ")}: ${declaresOption.length} declaration, ${readsOption.length} sync read, ${reachesConfig.length} on a config or environment line`,
)

// ---------------------------------------------------------------------------
// Negative controls, before any arm is spawned (acceptance 3 gate)
// ---------------------------------------------------------------------------
console.log("ledger-replay: negative controls (must reject before grading)")
const controls = ledgerFidelitySelfTest({ text: projectionText, truth })
for (const control of controls.controls) {
  console.log(`     ${control.rejected ? "rejected" : "ESCAPED "} ${control.name} — ${control.detail}`)
}
check("the untouched projection is accepted, and all four controls are rejected", controls.ok, controls.detail)
if (!controls.ok) {
  console.log(`ledger-replay: ${passed} ok, ${failures} failed — refusing to grade a real run while a control escapes (${BASE})`)
  process.exit(1)
}

// ---------------------------------------------------------------------------
// Matrix: six arms on one history
// ---------------------------------------------------------------------------
console.log("ledger-replay: matrix")
const REQUIRED = [ENGINE, RECORDS_FILE, PROJECTION_FILE]
const engineBefore = existsSync(ENGINE) ? new Bun.CryptoHasher("sha256").update(readFileSync(ENGINE)).digest("hex") : null
const command = ["bun", ENGINE, "--matrix", "--only", ARMS.join(","), "--base", BASE, "--jobs", "1"]
console.log(`     ${command.join(" ")}`)
const child = Bun.spawnSync({ cmd: command, cwd: ROOT, stdout: "pipe", stderr: "pipe" })
const stdout = child.stdout.toString()
const stderr = child.stderr.toString()
const verdicts = stdout.split("\n").filter((line) => /^(ok  |FAIL) /.test(line))

const surviveMissing = REQUIRED.filter((path) => !existsSync(path))
const engineAfter = existsSync(ENGINE) ? new Bun.CryptoHasher("sha256").update(readFileSync(ENGINE)).digest("hex") : null
const replaced = surviveMissing.length > 0 || (engineBefore !== null && engineAfter !== engineBefore)
check(
  "the checkout was not replaced under the run",
  !replaced,
  replaced
    ? `the checkout changed while the run was in flight (${surviveMissing.length > 0 ? `missing: ${surviveMissing.map((path) => path.slice(ROOT.length + 1)).join(", ")}` : "the engine's content changed"}) — let this lane run alone`
    : `${REQUIRED.length} required file(s) still present with the engine at ${engineBefore?.slice(0, 12) ?? "?"}`,
)
check("the matrix ran every arm", verdicts.length === ARMS.length, `${verdicts.length}/${ARMS.length} verdict line(s)`)
const red = verdicts.filter((line) => line.startsWith("FAIL "))
check("every arm is green under its own policy", red.length === 0 && /^REPLAY MATRIX PASS/m.test(stdout), red.length ? red.join(" | ") : "REPLAY MATRIX PASS")
if (replaced) {
  console.log(`ledger-replay: ${passed} ok, ${failures} failed (${BASE}) — the run was destroyed by a concurrent re-staging of this checkout; nothing was measured`)
  process.exit(1)
}
if (verdicts.length !== ARMS.length) {
  console.log(`     child exit ${child.exitCode}; stdout tail: ${stdout.split("\n").slice(-6).join(" | ")}; stderr: ${stderr.slice(0, 800)}`)
  console.log(`ledger-replay: ${passed} ok, ${failures} failed (${BASE})`)
  process.exit(1)
}

// ---------------------------------------------------------------------------
// Per-arm measurement
// ---------------------------------------------------------------------------
interface Run {
  readonly tag: string
  readonly out: string
  readonly summary: any
  readonly calls: any[]
  readonly records: any[]
}

function readArm(tag: string): Run {
  const out = join(BASE, tag)
  const summary = JSON.parse(readFileSync(join(out, "summary.json"), "utf8"))
  const lines = (path: string): any[] =>
    readFileSync(path, "utf8")
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line))
  return { tag, out, summary, calls: lines(join(out, "summaries.jsonl")), records: lines(join(out, "records.jsonl")) }
}

const runs = ARMS.map(readArm)

const hostSignature = runs.map((run) => run.records.map((record) => record.hostEst).join(","))
check(
  "every arm saw the same seeded host history",
  hostSignature.every((signature) => signature === hostSignature[0]) && new Set(hostSignature[0]).size > 1,
  `${runs.length} arm(s), ${runs[0].records.length} invocation(s), host est ${runs[0].records.reduce((sum: number, record: any) => sum + (record.hostEst ?? 0), 0)} tokens in total`,
)

interface Measured {
  readonly tag: string
  readonly folds: number
  readonly calls: number
  readonly dispatchedEst: number
  readonly promptChars: number
  readonly outChars: number
  readonly prefixRows: number
  readonly prefixEst: number
  readonly prefixRowsHost: number
  readonly prefixEstHost: number
  readonly prefixZeros: number
  readonly pages: number[]
  readonly lifetime: number
}

function measure(run: Run): Measured {
  const folds = run.records.filter((record) => (record.newCheckpoints ?? 0) > 0 && record.dispatchedEst !== undefined)
  const lifetimes: number[] = []
  for (const record of folds) {
    const result = breakEvenFloor({
      R: record.hostEst,
      S: record.dispatchedEst,
      tail: record.tailBehindEst,
      pWrite: UNIT.write,
      pCached: UNIT.cached,
    })
    if (result.eligible) lifetimes.push(result.calls)
  }
  const prefixMeasured = run.records.filter((record) => typeof record.prefixRows === "number")
  const hostMeasured = run.records.filter((record) => typeof record.prefixRowsHost === "number")
  const mean = (values: number[]): number => (values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length)
  const expand = (run.summary.final_expand ?? []) as Array<{ pages?: number }>
  lifetimes.sort((left, right) => left - right)
  return {
    tag: run.tag,
    folds: folds.length,
    calls: run.calls.length,
    dispatchedEst: run.records.reduce((sum, record) => sum + (record.dispatchedEst ?? 0), 0),
    promptChars: run.calls.reduce((sum, entry) => sum + (entry.promptChars ?? 0), 0),
    outChars: run.calls.reduce((sum, entry) => sum + (entry.outChars ?? 0), 0),
    prefixRows: mean(prefixMeasured.map((record) => record.prefixRows)),
    prefixEst: mean(prefixMeasured.map((record) => record.prefixEst ?? 0)),
    prefixRowsHost: mean(hostMeasured.map((record) => record.prefixRowsHost)),
    prefixEstHost: mean(hostMeasured.map((record) => record.prefixEstHost ?? 0)),
    prefixZeros: prefixMeasured.filter((record) => record.prefixRows === 0).length,
    pages: expand.map((entry) => entry.pages ?? 0),
    lifetime: lifetimes.length === 0 ? Number.NaN : lifetimes[Math.floor((lifetimes.length - 1) / 2)],
  }
}

const measured = runs.map(measure)
const byTag = new Map(measured.map((arm) => [arm.tag, arm]))
const ledger = byTag.get(LEDGER_ARM)!
const shipped = byTag.get("baseline-shipped")!

check(
  "every arm folds and calls the summariser",
  measured.every((arm) => arm.folds > 0) && measured.every((arm) => arm.calls > 0),
  measured.map((arm) => `${arm.tag}: ${arm.folds} fold(s), ${arm.calls} call(s)`).join("; "),
)
check(
  "every arm recovers a planted literal through expansion pages",
  measured.every((arm) => arm.pages.length > 0 && Math.max(...arm.pages) > 0),
  measured.map((arm) => `${arm.tag}: ${arm.pages.length} handle(s), max ${arm.pages.length ? Math.max(...arm.pages) : 0} page(s)`).join("; "),
)

// ---------------------------------------------------------------------------
// The ledger arm's own assertions (acceptance 1 and 2)
// ---------------------------------------------------------------------------
console.log("ledger-replay: ledger arm")
const augmentation = runs.find((run) => run.tag === LEDGER_ARM)!.summary.augmentation ?? null
const dispatchedText = typeof augmentation?.text === "string" ? augmentation.text : ""
const carried = runs.find((run) => run.tag === LEDGER_ARM)!.summary as any
const a1 = (carried.conditions ?? []).find((condition: any) => String(condition.id).startsWith("A1 "))
check(
  "A1: the projection reached the head of every dispatch byte for byte",
  a1 !== undefined && a1.ok === true,
  a1 === undefined ? "the ledger arm published no A1 condition" : String(a1.detail),
)
check(
  "the dispatched projection is the committed fixture, after neutralisation",
  dispatchedText !== "" && dispatchedText === projectionText,
  `${dispatchedText.length} dispatched char(s) vs ${projectionText.length} fixture char(s); at_head ${augmentation?.at_head ?? "?"}/${augmentation?.admitted ?? "?"}, distinct heads ${augmentation?.distinct_heads ?? "?"}`,
)

const dispatchedGrade = gradeProjection(dispatchedText, truth)
const dispatchedControls = ledgerFidelitySelfTest({ text: dispatchedText, truth })
console.log(
  `     graded: facts ${dispatchedGrade.facts.present}/${dispatchedGrade.facts.expected} retained, tags ${dispatchedGrade.attribution.checked - dispatchedGrade.attribution.tags.length}/${dispatchedGrade.attribution.checked}, ` +
    `epistemic ${dispatchedGrade.epistemic.checked - dispatchedGrade.epistemic.wrong.length}/${dispatchedGrade.epistemic.checked}, supersessions ${dispatchedGrade.supersession.honoured}/${dispatchedGrade.supersession.expected}, invalidations ${dispatchedGrade.invalidation.shown}/${dispatchedGrade.invalidation.expected}`,
)
check(
  "the dispatched projection is graded accepted on all four axes",
  dispatchedGrade.ok,
  dispatchedGrade.ok ? "no failure" : dispatchedGrade.failures.join(" | "),
)
check(
  "the same four controls also reject corruptions of the dispatched text",
  dispatchedControls.ok,
  dispatchedControls.detail,
)

// ---------------------------------------------------------------------------
// Comparison table (acceptance 1)
// ---------------------------------------------------------------------------
console.log("ledger-replay: arms")
console.log("     | arm | dispatched est | summariser calls | prompt chars | out chars | prefix rows (mean) | prefix est (mean) | host prefix rows (mean) | zero-prefix invocations | recovery pages (max / total) | folds | L* (calls, median) |")
for (const arm of measured) {
  const pagesMax = arm.pages.length ? Math.max(...arm.pages) : 0
  const pagesSum = arm.pages.reduce((sum, page) => sum + page, 0)
  const calls = Number.isNaN(arm.lifetime) ? "n/a" : arm.lifetime.toFixed(2)
  console.log(
    `     | ${arm.tag} | ${arm.dispatchedEst} | ${arm.calls} | ${arm.promptChars} | ${arm.outChars} | ${arm.prefixRows.toFixed(1)} | ${arm.prefixEst.toFixed(0)} | ${arm.prefixRowsHost === 0 && arm.tag !== LEDGER_ARM ? "—" : arm.prefixRowsHost.toFixed(1)} | ${arm.prefixZeros} | ${pagesMax} / ${pagesSum} | ${arm.folds} | ${calls} |`,
  )
}
check(
  "the ledger arm's host-only prefix is comparable to the shipped arm's prefix",
  ledger.prefixRowsHost > 0 && shipped.prefixRows > 0,
  `ledger host prefix rows ${ledger.prefixRowsHost.toFixed(1)} vs shipped prefix rows ${shipped.prefixRows.toFixed(1)}; the raw positional figure for the ledger arm is ${ledger.prefixRows.toFixed(1)} because the constant head shifts every position by one`,
)

// The T1 bar is a published comparison, not a gate this ticket may move: T1
// measured the shipped arm at 4 folds, 1 rollup and 5 summariser calls with
// median L* 7.45 at price ratio 2, and the ledger arm is printed against it.
// When the ledger arm does not beat the bar the entry says so with the
// mechanism instead of failing, because a verdict written as a threshold on the
// lifetime would be the instrument tuned to the arm.
const scheduleOf = (tag: string): string => {
  const summary = runs.find((run) => run.tag === tag)?.summary ?? {}
  const show = (value: unknown) => (typeof value === "number" ? String(value) : "n/a")
  return `${show(summary.folds)} fold(s) / ${show(summary.rollups)} rollup(s) / ${show(summary.summary_calls)} summariser call(s)`
}
const lifetimeOf = (value: number) => (Number.isFinite(value) ? value.toFixed(2) : "n/a")
// A fold commits on the admission that follows the dispatch growth it replaces,
// so the commit is visible as a dispatch smaller than the one before it.
const foldInvocations = (tag: string): string => {
  const records = runs.find((run) => run.tag === tag)?.records ?? []
  const found: number[] = []
  for (let at = 1; at < records.length; at += 1) {
    if (Number(records[at].dispatched) < Number(records[at - 1].dispatched)) found.push(at + 1)
  }
  return found.length === 0 ? "none" : found.join(", ")
}
const beatsBar = Number.isFinite(ledger.lifetime) && Number.isFinite(shipped.lifetime) && ledger.lifetime >= shipped.lifetime
const headEst = Math.ceil(projectionText.length / 4)
console.log(
  `     T1 bar: shipped ${scheduleOf("baseline-shipped")} at median L* ${lifetimeOf(shipped.lifetime)} (T1 published 4 folds / 1 rollup / 5 calls, 7.45 at ratio 2); ` +
    `ledger ${scheduleOf(LEDGER_ARM)} at median L* ${lifetimeOf(ledger.lifetime)} — ` +
    (beatsBar
      ? "the ledger arm reaches the bar."
      : `the ledger arm does NOT beat the bar. Mechanism: the ${projectionText.length}-char head costs ${headEst} estimated tokens by the chars/4 price this metric charges on every invocation (the harness estimator prices the placed message at ${typeof augmentation?.est_tokens === "number" ? augmentation.est_tokens : "n/a"} tokens) and is not part of the shim's own managed accounting, so each fold's reused tail grows by that much and the median break-even lifetime shortens. The fold commits are at invocation(s) ${foldInvocations("baseline-shipped")} for shipped and ${foldInvocations(LEDGER_ARM)} for the ledger arm: the count and the first fold agree, and a fold sitting near the threshold lands one invocation earlier when the reused tail grows. The head is constant across invocations, so on a real wire it is cached and charged once as a write, while this metric charges it on every invocation: that figure is an upper bound on the ledger arm's cost, not a measured one.`),
)

console.log(
  "     cost note: summary.cache counters are literal zeros in this harness, so no cache hit rate is measured. The ledger arm's dispatch figure includes the projection on every invocation at chars/4; a constant head text is cached on a real wire and charged once as a write, so its figure is an upper bound, not a measured cost.",
)
console.log(`     acceptance: 1 = identical host history + per-arm token/prefix/recovery table + host-prefix comparison; 2 = dispatched grade on facts/tags/epistemic/supersession/invalidation; 3 = four controls rejected before the matrix spawned. Undecided: cache hit rate and priced cost (no captured live route); FACT-n retention of the e6like workload (the ledger projection carries item facts, not FACT ids — that path is graded by checks/real-summary-fidelity.ts).`)

console.log(`ledger-replay: ${passed} ok, ${failures} failed (${BASE})`)
process.exit(failures === 0 ? 0 : 1)
