/**
 * folder-oc2 A5, the single entry: four arms on each of two histories, and the
 * deterministic fidelity grader for the text the ledger arms carry.
 *
 * The four arms are a 2x2 — the projection (shipped policy vs the canonical ledger
 * head) against the switch (`settings.auto_compression`) — so every pair differs
 * by exactly one variable: `shipped` vs `shipped+switch` is the switch alone,
 * `ledger` vs `ledger+switch` is the switch alone, `shipped` vs `ledger` is the
 * projection alone, and the diagonal is both. The pair runs on two histories:
 * `live28` (no row cites a record, so the seam can only fall back) and
 * `live28-cited` (some rows report a ledger finding in the citation form the seam
 * reads). Each history is reported on its own and never pooled: their token
 * columns describe two different sequences of rows, and an average of them would
 * describe neither.
 *
 * Order is the point. The four fidelity controls and the three seam controls run
 * before any arm is spawned: a dropped fact, an invented fact, a misattributed
 * tag, an unheeded supersession, a projection that drops a row the span does not
 * cover, a superseded claim presented as current, and a span that would retire an
 * item the ledger still shows open must each be rejected, by
 * the same code path that accepts an untouched projection, before a real
 * projection is graded. If a control escapes, this entry refuses to run the
 * matrix at all — a grader that passes its own negative controls proves nothing.
 *
 * What is compared (acceptance 1): summariser calls, dispatched estimated tokens,
 * common-prefix rows and est, recovery pages, folds, the break-even lifetime, and
 * per arm the seam's own record: proposals, activation (resolved proposals), the
 * share of proposals with `sections <= 1` and the histogram of the reason each
 * refusal gave. Every arm of a history must have seen the same seeded host history
 * first — asserted from the harness's own per-invocation `hostEst` sums, which are
 * built before any projection exists, so they cannot legitimately differ between
 * two policies of one history.
 *
 * What is graded (acceptance 2): the text the daemon actually placed at the head
 * of each ledger arm's dispatches, read from that arm's `summary.json` — FACT (item)
 * retention against the records, tag attribution (record type and text), honest
 * epistemic status (including a finding that may not be upgraded to verified by
 * its own digest), and adherence to the superseded and invalidated claims
 * recorded between the previous checkpoint and the head.
 *
 * What cannot be claimed: `summary.cache` is literal zeros in this harness, so no
 * cache hit rate, and no cost comparison, is decided here. A constant head text is
 * charged on every invocation at chars/4, while a real wire would cache it and
 * charge it once as a write: the per-arm token column is an upper bound on the
 * ledger arms' cost, not evidence about price.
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
import { autoCompressSelfTest } from "./support/auto-compress-controls.ts"
import type { AutoFoldSummary } from "./support/auto-compress-summary.ts"
import { breakEvenFloor } from "./support/cache-floor.ts"
import { gradeProjection, ledgerFidelitySelfTest, truthOf } from "./support/ledger-fidelity.ts"

const ROOT = resolve(import.meta.dir, "..")
const ENGINE = join(ROOT, "checks", "support", "replay-prod.ts")
const FIXTURES = join(ROOT, "checks", "fixtures", "ledger-replay")
const RECORDS_FILE = join(FIXTURES, "records.jsonl")
const PROJECTION_FILE = join(FIXTURES, "augmentation.txt")

/** One history and the four arms that run on it. The arm names carry the history
 *  only so the matrix directory layout stays readable; the arm's own arguments
 *  are the authority. */
interface History {
  readonly name: string
  readonly shipped: string
  readonly switched: string
  readonly ledger: string
  readonly both: string
}

const HISTORIES: ReadonlyArray<History> = [
  {
    name: "live28",
    shipped: "baseline-shipped",
    switched: "shipped-auto-compress",
    ledger: "ledger-augmented-200k",
    both: "ledger-auto-compress",
  },
  {
    name: "live28-cited",
    shipped: "baseline-shipped-cited",
    switched: "shipped-auto-compress-cited",
    ledger: "ledger-augmented-200k-cited",
    both: "ledger-auto-compress-cited",
  },
]

const armsOf = (history: History): string[] => [history.shipped, history.switched, history.ledger, history.both]
const ARMS = HISTORIES.flatMap(armsOf)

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
check("the untouched projection is accepted, and all four fidelity controls are rejected", controls.ok, controls.detail)
// The seam controls run the resolver and renderer the live fold runs, on the
// facts the daemon states, against the committed records: a control that never
// reaches the guard it names would pass vacuously, so each is paired with a
// positive that must resolve.
const seam = autoCompressSelfTest(records)
for (const control of seam.controls) {
  console.log(`     ${control.rejected ? "rejected" : "ESCAPED "} ${control.name} — ${control.detail}`)
}
for (const positive of seam.positives) {
  console.log(`     ${positive.accepted ? "accepted" : "REFUSED "} ${positive.name} — ${positive.detail}`)
}
check(
  `all ${seam.controls.length} seam control(s) are rejected and all ${seam.positives.length} positive(s) resolve`,
  seam.ok,
  seam.detail,
)
if (!controls.ok || !seam.ok) {
  console.log(`ledger-replay: ${passed} ok, ${failures} failed — refusing to grade a real run while a control escapes (${BASE})`)
  process.exit(1)
}

// ---------------------------------------------------------------------------
// Matrix: four arms on each of two histories
// ---------------------------------------------------------------------------
console.log("ledger-replay: matrix")
const REQUIRED = [ENGINE, RECORDS_FILE, PROJECTION_FILE]
const engineBefore = existsSync(ENGINE) ? new Bun.CryptoHasher("sha256").update(readFileSync(ENGINE)).digest("hex") : null
const command = ["bun", ENGINE, "--matrix", "--only", ARMS.join(","), "--base", BASE, "--jobs", "1"]
console.log(`     ${command.join(" ")}`)
const startedAt = Date.now()
const child = Bun.spawnSync({ cmd: command, cwd: ROOT, stdout: "pipe", stderr: "pipe" })
const wallMs = Date.now() - startedAt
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
    : `${REQUIRED.length} required file(s) still present with the engine at ${engineBefore?.slice(0, 12) ?? "?"}; ${(wallMs / 1000).toFixed(1)} s wall`,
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
const runOf = (tag: string): Run => runs.find((run) => run.tag === tag)!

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
  readonly auto: AutoFoldSummary | null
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
    auto: (run.summary.auto_compression ?? null) as AutoFoldSummary | null,
  }
}

const measured = runs.map(measure)
const byTag = new Map(measured.map((arm) => [arm.tag, arm]))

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

// A history's own arms must have seen the same seeded host history and differ
// only where the arm's arguments differ. Across histories nothing is compared:
// `live28-cited` carries citations its sibling does not, so its rows are a
// different sequence of rows.
for (const history of HISTORIES) {
  const signature = (tag: string): string => runOf(tag).records.map((record) => record.hostEst).join(",")
  const signatures = armsOf(history).map(signature)
  check(
    `every arm of ${history.name} saw the same seeded host history`,
    signatures.every((value) => value === signatures[0]) && new Set(signatures[0]).size > 1,
    `${signatures.length} arm(s), ${runOf(history.shipped).records.length} invocation(s), host est ${runOf(history.shipped).records.reduce((sum: number, record: any) => sum + (record.hostEst ?? 0), 0)} tokens in total`,
  )
  const citations = armsOf(history).map((tag) => numberOr(runOf(tag).summary.citations, Number.NaN))
  const expected = history.name === "live28-cited"
  check(
    `${history.name} carries ${expected ? "the citations its arms are supposed to read" : "no citation, so the seam can only fall back"}`,
    citations.every((value) => value === citations[0]) && (expected ? citations[0] > 0 : citations[0] === 0),
    `${citations[0]} citation token(s) in the history`
  )
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback
}

// ---------------------------------------------------------------------------
// The switch: what it changed, and what it did
// ---------------------------------------------------------------------------
const stripped = (policy: Record<string, unknown>): string => {
  const copy: Record<string, unknown> = { ...policy }
  delete copy.auto_compression
  return JSON.stringify(copy)
}
for (const history of HISTORIES) {
  const policyOf = (tag: string): Record<string, unknown> => (runOf(tag).summary.policy?.effective ?? {}) as Record<string, unknown>
  const values = armsOf(history).map((tag) => numberOr(policyOf(tag).auto_compression, Number.NaN))
  check(
    `${history.name}: the switch reached the policy, and the two settings files differ by it alone`,
    values[0] === 0 && values[1] === 1 && values[2] === 0 && values[3] === 1 && armsOf(history).every((tag) => stripped(policyOf(tag)) === stripped(policyOf(history.shipped))),
    `auto_compression ${values.join(" / ")} (shipped / shipped+switch / ledger / ledger+switch); every other key identical`,
  )
  const recorded = armsOf(history).map((tag) => (runOf(tag).summary.auto_compression ?? null) === null)
  check(
    `${history.name}: only the switched arms record the seam's events`,
    recorded[0] === true && recorded[1] === false && recorded[2] === true && recorded[3] === false,
    `seam section present: ${recorded.map((absent) => (absent ? "no" : "yes")).join(" / ")}`,
  )
  const pairs: Array<[string, string]> = [
    [history.shipped, history.switched],
    [history.ledger, history.both],
  ]
  for (const [without, with_] of pairs) {
    const before = byTag.get(without)!
    const after = byTag.get(with_)!
    const auto = after.auto
    check(
      `${history.name}: ${with_} never asks the summariser more often than ${without}`,
      after.calls <= before.calls,
      `${after.calls} call(s) vs ${before.calls}; the seam resolved ${auto?.resolved ?? 0} of ${auto?.proposals ?? 0} proposal(s) and saved ${auto?.saved ?? 0} fold(s)`,
    )
  }
}

// ---------------------------------------------------------------------------
// Comparison tables, one per history (acceptance 1)
// ---------------------------------------------------------------------------
for (const history of HISTORIES) {
  console.log(`ledger-replay: arms (${history.name})`)
  console.log(
    "     | arm | summariser calls | dispatched est (upper bound) | prompt chars | out chars | prefix rows (mean) | prefix est (mean) | host prefix rows (mean) | zero-prefix invocations | recovery pages (max / total) | folds | L* (calls, median) | proposals | activation | single-section | top fallback |",
  )
  for (const tag of armsOf(history)) {
    const arm = byTag.get(tag)!
    const auto = arm.auto
    const pagesMax = arm.pages.length ? Math.max(...arm.pages) : 0
    const pagesSum = arm.pages.reduce((sum, page) => sum + page, 0)
    const lifetime = Number.isNaN(arm.lifetime) ? "n/a" : arm.lifetime.toFixed(2)
    const top = auto === null ? "—" : Object.entries(auto.fallback).sort((left, right) => right[1] - left[1])[0]?.[0] ?? "none"
    console.log(
      `     | ${arm.tag} | ${arm.calls} | ${arm.dispatchedEst} | ${arm.promptChars} | ${arm.outChars} | ${arm.prefixRows.toFixed(1)} | ${arm.prefixEst.toFixed(0)} | ${arm.prefixRowsHost.toFixed(1)} | ${arm.prefixZeros} | ${pagesMax} / ${pagesSum} | ${arm.folds} | ${lifetime} | ${auto?.proposals ?? "—"} | ${auto?.resolved ?? "—"} | ${auto === null ? "—" : share(auto.single_section_share)} | ${top} |`,
    )
  }
  // The histograms, verbatim: the share alone cannot say which guard refused the
  // rest, and the structural bound A4's closure review named lives in that shape.
  for (const tag of [history.switched, history.both]) {
    const auto = byTag.get(tag)!.auto
    if (auto === null) continue
    console.log(`     ${tag}: sections ${spacedShow(auto.sections)}; stages ${spacedShow(auto.stages)}; refused ${spacedShow(auto.fallback)}; rows ${auto.rows}, replacement est ${auto.tokens} token(s), committed ${auto.committed}, abandoned ${auto.abandoned}, unresolved ${auto.unresolved}`)
  }
  const both = byTag.get(history.both)!
  check(
    `${history.name}: every proposal is accounted for — resolved, or refused and counted`,
    both.auto !== null && both.auto.resolved <= both.auto.proposals && both.auto.saved <= both.auto.resolved,
    both.auto === null
      ? "the arm recorded no seam section"
      : `${both.auto.resolved} resolved of ${both.auto.proposals} proposal(s), ${both.auto.saved} committed; single-section share ${share(both.auto.single_section_share)}`,
  )
  const shipped = byTag.get(history.shipped)!
  check(
    `${history.name}: the ledger projection is comparable to the shipped prefix`,
    both.prefixRowsHost > 0 && shipped.prefixRows > 0,
    `ledger arm host prefix rows ${both.prefixRowsHost.toFixed(1)} vs shipped prefix rows ${shipped.prefixRows.toFixed(1)}; the raw positional figure for the ledger arm is ${both.prefixRows.toFixed(1)} because the constant head shifts every position by one`,
  )
}

function share(value: number | null): string {
  return value === null ? "n/a" : `${(value * 100).toFixed(0)}%`
}

function spacedShow(histogram: Readonly<Record<string, number>>): string {
  const entries = Object.entries(histogram).sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
  return entries.length === 0 ? "none" : entries.map(([key, count]) => `${key} ${count}`).join(", ")
}

// ---------------------------------------------------------------------------
// The ledger arms' own assertions (acceptance 1 and 2)
// ---------------------------------------------------------------------------
console.log("ledger-replay: ledger arms")
for (const history of HISTORIES) {
  const carried = runOf(history.both)
  const twin = runOf(history.ledger)
  const augmentation = carried.summary.augmentation ?? null
  const dispatchedText = typeof augmentation?.text === "string" ? augmentation.text : ""
  const a1 = (carried.summary.conditions ?? []).find((condition: any) => String(condition.id).startsWith("A1 "))
  check(
    `${history.name} A1: the projection reached the head of every dispatch byte for byte`,
    a1 !== undefined && a1.ok === true,
    a1 === undefined ? `the arm published no A1 condition` : String(a1.detail),
  )
  check(
    `${history.name}: the dispatched projection is the committed fixture, after neutralisation`,
    dispatchedText !== "" && dispatchedText === projectionText && dispatchedText === (twin.summary.augmentation?.text ?? null),
    `${dispatchedText.length} dispatched char(s) vs ${projectionText.length} fixture char(s); at_head ${augmentation?.at_head ?? "?"}/${augmentation?.admitted ?? "?"}, distinct heads ${augmentation?.distinct_heads ?? "?"}`,
  )

  const dispatchedGrade = gradeProjection(dispatchedText, truth)
  const dispatchedControls = ledgerFidelitySelfTest({ text: dispatchedText, truth })
  console.log(
    `     ${history.name} graded: facts ${dispatchedGrade.facts.present}/${dispatchedGrade.facts.expected} retained, tags ${dispatchedGrade.attribution.checked - dispatchedGrade.attribution.tags.length}/${dispatchedGrade.attribution.checked}, ` +
      `epistemic ${dispatchedGrade.epistemic.checked - dispatchedGrade.epistemic.wrong.length}/${dispatchedGrade.epistemic.checked}, supersessions ${dispatchedGrade.supersession.honoured}/${dispatchedGrade.supersession.expected}, invalidations ${dispatchedGrade.invalidation.shown}/${dispatchedGrade.invalidation.expected}`,
  )
  check(
    `${history.name}: the dispatched projection is graded accepted on all four axes`,
    dispatchedGrade.ok,
    dispatchedGrade.ok ? "no failure" : dispatchedGrade.failures.join(" | "),
  )
  check(
    `${history.name}: the same four controls also reject corruptions of the dispatched text`,
    dispatchedControls.ok,
    dispatchedControls.detail,
  )
}

// The T1 bar is a published comparison, not a gate this ticket may move: T1
// measured the shipped arm at 4 folds, 1 rollup and 5 summariser calls with
// median L* 7.45 at price ratio 2, and each history's ledger arm is printed
// against its own shipped arm. When it does not beat the bar the entry says so
// with the mechanism instead of failing, because a verdict written as a threshold
// on the lifetime would be the instrument tuned to the arm. With the switch on,
// the comparison that matters is the ledger arm against its own switch twin: the
// seam's saving is the calls it did not make, not the lifetime.
const lifetimeOf = (value: number) => (Number.isFinite(value) ? value.toFixed(2) : "n/a")
for (const history of HISTORIES) {
  const shipped = byTag.get(history.shipped)!
  const ledger = byTag.get(history.ledger)!
  const both = byTag.get(history.both)!
  const beatsBar = Number.isFinite(ledger.lifetime) && Number.isFinite(shipped.lifetime) && ledger.lifetime >= shipped.lifetime
  const headEst = Math.ceil(projectionText.length / 4)
  console.log(
    `     ${history.name} T1 bar: shipped ${shipped.folds} fold(s) / ${shipped.calls} call(s) at median L* ${lifetimeOf(shipped.lifetime)}; ` +
      `ledger ${ledger.folds} fold(s) / ${ledger.calls} call(s) at median L* ${lifetimeOf(ledger.lifetime)} — ` +
      (beatsBar
        ? "the ledger arm reaches the bar."
        : `the ledger arm does NOT beat the bar. Mechanism: the ${projectionText.length}-char head costs ${headEst} estimated tokens by the chars/4 price this metric charges on every invocation and is not part of the shim's own managed accounting, so each fold's reused tail grows by that much and the median break-even lifetime shortens. The head is constant, so on a real wire it is cached and charged once as a write, while this metric charges it on every invocation: that figure is an upper bound on the ledger arm's cost, not a measured one.`) +
      ` With the switch on, the same history makes ${both.calls} call(s) at median L* ${lifetimeOf(both.lifetime)}.`,
  )
}

console.log(
  "     cost note: summary.cache counters are literal zeros in this harness, so no cache hit rate is measured. The ledger arms' dispatch figure includes the projection on every invocation at chars/4; a constant head text is cached on a real wire and charged once as a write, so its figure is an upper bound, not a measured cost.",
)
console.log(
  "     acceptance: 1 = identical host history per history + per-arm token/prefix/recovery table + activation and refusal histograms; 2 = dispatched grade on facts/tags/epistemic/supersession/invalidation; 3 = four fidelity controls and three seam controls rejected before the matrix spawned. Undecided: cache hit rate and priced cost (no captured live route); FACT-n retention of the e6like workload (the ledger projection carries item facts, not FACT ids — that path is graded by checks/real-summary-fidelity.ts).",
)

console.log(`ledger-replay: ${passed} ok, ${failures} failed (${BASE})`)
process.exit(failures === 0 ? 0 : 1)
