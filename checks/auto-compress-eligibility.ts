#!/usr/bin/env bun
/**
 * Auto-compression eligibility: one candidate span in, one verdict out, no model anywhere.
 *
 * Run: `bun checks/auto-compress-eligibility.ts`.
 *
 * This check proves a decision table, and the decision table is the whole deliverable: a
 * span is replaced without a summariser call only when its own evidence already names
 * ledger records that still stand, and every other case must fall back with a reason a
 * person can act on. The fixtures are a small ledger written here and a set of span
 * observations written here; nothing is read from the vault, no daemon runs, and no clock
 * is consulted, so the check is the same on every machine and can be re-run by anyone
 * reviewing the verdict.
 *
 * What the assertions are worth, and why each exists:
 *
 * - **linkage** (a) is the positive control without which every refusal below would pass on
 *   a resolver that refused everything. It also pins the two accepted mechanisms and the
 *   ordering rule, and compares the linked refs with the adapter's own materialised heads
 *   rather than with strings typed here, so the verdict is checked against the seam it
 *   consumes.
 * - **refusal** (b)-(f) are the negative controls the spec asks for: no linkage, a
 *   superseded link, an invalidated link, an unknown epistemic status, unresolved work.
 *   Each names its reason and, where a name exists, the record the reason is about.
 * - **guards** are the observations a caller could not make, and the policy floors. An
 *   unobservable fact must never read as clear; the precedence legs prove the first failing
 *   guard names the verdict rather than the last one written.
 * - **epistemic** compares the verdict's statuses with `deriveEpistemicStatus` on the same
 *   records: a hedged note must stay hedged, an evidence pointer without a digest must stay
 *   an assertion, and only a digested pointer reads as verified. This is the assertion that
 *   a deterministic replacement cannot upgrade a claim on the way out.
 * - **reachability** proves the closed reason enum is not aspirational: every member is
 *   produced by some leg above, and no leg invents a reason outside it.
 * - **determinism** permutes the caller's record array, the record `data` key order and the
 *   link array, and requires byte-identical verdicts, because a resolver that folded in
 *   caller order would decide differently on the same ledger.
 * - **boundary** reads this module's own source: one import, the ledger adapter, and no
 *   filesystem, clock, environment, network or model call anywhere in it. The adapter must
 *   also not have learned about this module.
 *
 * What this check does NOT measure: whether a rendering of the linked records is pleasant
 * or short (another lane owns the renderer), whether the fold's replacement is billed
 * correctly, or any live-route saving. It decides eligibility only.
 */
import { join } from "node:path"
import { deriveEpistemicStatus, materialise } from "../tools/ledger-adapter.ts"
import type { LedgerRecord } from "../tools/ledger-adapter.ts"
import { FALLBACK_REASONS, LINK_SOURCES, resolveAutoCompress } from "../tools/auto-compress.ts"
import type { LinkSource, SpanFacts, Verdict } from "../tools/auto-compress.ts"

const DIGEST = "0".repeat(64)

function record(
  seq: number,
  item: string,
  type: string,
  data: Record<string, unknown> = {},
  actor = "agent:implement@ses_check",
): LedgerRecord {
  const ts = new Date(Date.UTC(2026, 9, 1, 0, 0, seq)).toISOString()
  return { seq, ts, actor, item, type, prev: seq === 1 ? null : DIGEST, data, hash: DIGEST }
}

// One ledger holding one item per case: resolved, hedged, evidence with and without a
// digest, corrected, abandoned, unknown-typed, open, blocked, and status-less.
const LEDGER: ReadonlyArray<LedgerRecord> = [
  record(1, "a-ledger", "claim"),
  record(2, "a-ledger", "done"),
  record(3, "b-render", "claim"),
  record(4, "b-render", "finding", { summary: "one render line per record" }),
  record(5, "b-render", "done"),
  record(6, "c-note", "claim"),
  record(7, "c-note", "note", { text: "probably alpha, not measured" }),
  record(8, "c-note", "done"),
  record(9, "d-ev", "claim"),
  record(10, "d-ev", "evidence", { path: "reports/2026-12-01-d.md" }),
  record(11, "d-ev", "done"),
  record(12, "e-pin", "claim"),
  record(13, "e-pin", "evidence", { path: "reports/2026-12-01-e.md", sha256: DIGEST }),
  record(14, "e-pin", "done"),
  record(15, "f-plan", "claim"),
  record(16, "f-plan", "decision", { decision: "use beta", supersedes: 15 }),
  record(17, "f-plan", "done"),
  record(18, "g-drop", "claim"),
  record(19, "g-drop", "abandon"),
  record(20, "h-odd", "speculation", { text: "maybe" }),
  record(21, "i-open", "claim"),
  record(22, "i-open", "finding", { summary: "still investigating" }),
  record(23, "j-block", "claim"),
  record(24, "j-block", "block", { reason: "waiting on CI" }),
  record(25, "k-finding", "finding", { summary: "observed only" }),
]

function facts(overrides: Partial<SpanFacts> = {}): SpanFacts {
  const base: SpanFacts = {
    span: "span_000..span_002",
    turns: 3,
    uncovered: { kind: "observed", value: [] },
    links: { kind: "observed", value: [] },
    tail: { kind: "observed", value: "clear" },
    floor: { kind: "observed", value: "clear" },
  }
  return { ...base, ...overrides }
}

let passed = 0
let failures = 0
function check(name: string, ok: boolean, detail = ""): void {
  if (ok) {
    console.log(`ok   ${name}`)
    passed += 1
  } else {
    console.log(`FAIL ${name}${detail ? ` ${detail}` : ""}`)
    failures += 1
  }
}

const produced = new Set<string>()

function run(input: SpanFacts, records: ReadonlyArray<LedgerRecord> = LEDGER): Verdict {
  const verdict = resolveAutoCompress(input, records)
  if (verdict.kind === "fallback-to-llm") produced.add(verdict.reason)
  return verdict
}

function reasonOf(verdict: Verdict): string {
  return verdict.kind === "fallback-to-llm" ? verdict.reason : "auto-compress"
}

function shows(verdict: Verdict, reason: string, fragment: string | null = null): boolean {
  if (verdict.kind !== "fallback-to-llm") return false
  if (verdict.reason !== reason) return false
  return fragment === null || verdict.detail.includes(fragment)
}

const LINKED: SpanFacts = facts({
  links: {
    kind: "observed",
    value: [
      { item: "a-ledger", seq: 1, source: "ledger-write" },
      { item: "b-render", seq: 4, source: "provenance-citation" },
    ],
  },
})

// ---------------------------------------------------------------- 1. linkage
const linked = run(LINKED)
check("a span whose evidence names surviving records is auto-compressible", linked.kind === "auto-compress", JSON.stringify(linked))
if (linked.kind === "auto-compress") {
  check(
    "linked records are the canonical heads, ordered by item id then seq",
    JSON.stringify(linked.records) ===
      JSON.stringify([
        { item: "a-ledger", seq: 1, ref: "a-ledger#1" },
        { item: "b-render", seq: 4, ref: "b-render#4" },
      ]),
    JSON.stringify(linked.records),
  )
  check(
    "epistemic[i].ref is records[i].ref",
    linked.epistemic.every((entry, index) => entry.ref === linked.records[index]?.ref),
    JSON.stringify(linked.epistemic.map((entry) => entry.ref)),
  )
  check(
    "both accepted mechanisms reach the same verdict shape",
    linked.records.length === 2 && LINK_SOURCES.includes("ledger-write") && LINK_SOURCES.includes("provenance-citation"),
  )
  check(
    "the verdict reports the span and its turn count from the caller's facts",
    linked.span === LINKED.span && linked.turns === LINKED.turns,
  )

  // Independent of this check's own strings: the head refs are what the adapter
  // materialises from the same records.
  const view = materialise([...LEDGER].sort((a, b) => a.seq - b.seq))
  const heads = view.items
    .filter((item) => item.id === "a-ledger" || item.id === "b-render")
    .map((item) => `${item.id}#${item.readingSeq}`)
  check(
    "the linked refs are the adapter's own heads",
    linked.records.map((entry) => entry.ref).join(",") === heads.join(","),
    heads.join(","),
  )
  check(
    "the linked records carry the adapter's own last seq for each item",
    linked.records.every((entry) => {
      const item = view.items.find((candidate) => candidate.id === entry.item)
      return item !== undefined && item.lastSeq >= entry.seq
    }),
  )
}

// ---------------------------------------------------------------- 2. refusal
const uncovered = run(facts())
check("a span with no linkage falls back as uncovered", shows(uncovered, "uncovered-span", "cites no ledger record"), JSON.stringify(uncovered))

const uncoveredRows = run(
  facts({
    uncovered: { kind: "observed", value: ["span_002", "span_001"] },
    links: { kind: "observed", value: [{ item: "a-ledger", seq: 1, source: "ledger-write" }] },
  }),
)
check(
  "a span with rows no record covers falls back, naming them in order",
  shows(uncoveredRows, "uncovered-span", "span_001, span_002"),
  JSON.stringify(uncoveredRows),
)

const superseded = run(
  facts({ links: { kind: "observed", value: [{ item: "f-plan", seq: 15, source: "provenance-citation" }] } }),
)
check(
  "a record corrected by a decision falls back as superseded",
  shows(superseded, "superseded-record", "f-plan#16"),
  JSON.stringify(superseded),
)

const absent = run(
  facts({ links: { kind: "observed", value: [{ item: "l-aged", seq: 99, source: "provenance-citation" }] } }),
)
check("a citation to a record the ledger does not carry is invalid", shows(absent, "invalidated-record", "does not carry"), JSON.stringify(absent))

const dropped = run(
  facts({ links: { kind: "observed", value: [{ item: "g-drop", seq: 18, source: "ledger-write" }] } }),
)
check("a record under an abandoned item is invalidated", shows(dropped, "invalidated-record", "abandoned"), JSON.stringify(dropped))

const active = run(
  facts({ links: { kind: "observed", value: [{ item: "i-open", seq: 21, source: "ledger-write" }] } }),
)
check("an open item in the span falls back as active work", shows(active, "active-work-in-span", "i-open"), JSON.stringify(active))

const blocked = run(
  facts({ links: { kind: "observed", value: [{ item: "j-block", seq: 23, source: "ledger-write" }] } }),
)
check("a blocked item in the span falls back as active work, naming its blocker", shows(blocked, "active-work-in-span", "waiting on CI"), JSON.stringify(blocked))

// ---------------------------------------------------------------- 3. epistemic
const epistemic = run(
  facts({
    links: {
      kind: "observed",
      value: [
        { item: "c-note", seq: 7, source: "provenance-citation" },
        { item: "d-ev", seq: 10, source: "provenance-citation" },
        { item: "e-pin", seq: 13, source: "provenance-citation" },
      ],
    },
  }),
)
check("hedged notes, plain evidence and digested evidence all link", epistemic.kind === "auto-compress", JSON.stringify(epistemic))
if (epistemic.kind === "auto-compress") {
  check(
    "a hedged note stays hedged and is not upgraded",
    epistemic.epistemic[0]?.status === "hedged" && epistemic.epistemic[0]?.status === deriveEpistemicStatus(record(7, "c-note", "note", { text: "probably alpha, not measured" })).status,
    JSON.stringify(epistemic.epistemic.map((entry) => entry.status)),
  )
  check(
    "an evidence pointer without a digest stays an assertion",
    epistemic.epistemic[1]?.status === "asserted",
    String(epistemic.epistemic[1]?.status),
  )
  check(
    "only a digested pointer reads as verified",
    epistemic.epistemic[2]?.status === "verified",
    String(epistemic.epistemic[2]?.status),
  )
  check(
    "the linked text is the adapter's own, not the span's wording",
    epistemic.epistemic[0]?.text === "probably alpha, not measured",
    String(epistemic.epistemic[0]?.text),
  )
}

const unknownStatus = run(
  facts({ links: { kind: "observed", value: [{ item: "h-odd", seq: 20, source: "provenance-citation" }] } }),
)
check(
  "an unknown epistemic status falls back instead of being upgraded",
  shows(unknownStatus, "unknown-epistemic-status", "speculation"),
  JSON.stringify(unknownStatus),
)

const unknownItem = run(
  facts({ links: { kind: "observed", value: [{ item: "k-finding", seq: 25, source: "provenance-citation" }] } }),
)
check(
  "an item the ledger never opened or closed falls back as unknown",
  shows(unknownItem, "unknown-item-status", "k-finding"),
  JSON.stringify(unknownItem),
)

// ---------------------------------------------------------------- 4. guards
const blankSpan = run(facts({ span: "  " }))
check("a nameless span is malformed evidence", shows(blankSpan, "evidence-malformed", "no name"), JSON.stringify(blankSpan))

const noTurns = run(facts({ turns: 0 }))
check("a span with no turns is malformed evidence", shows(noTurns, "evidence-malformed", "at least one"), JSON.stringify(noTurns))

const clash = run(LINKED, [...LEDGER, { ...record(4, "b-render", "finding", { summary: "one render line per record" }), hash: "1".repeat(64) }])
check("a seq carried twice with different hashes is malformed evidence", shows(clash, "evidence-malformed", "no single record"), JSON.stringify(clash))

const wrongItem = run(
  facts({ links: { kind: "observed", value: [{ item: "b-render", seq: 1, source: "provenance-citation" }] } }),
)
check("a link that disagrees with the record's item is malformed", shows(wrongItem, "evidence-malformed", "belongs to"), JSON.stringify(wrongItem))

const badSource = run(
  facts({
    links: {
      kind: "observed",
      value: [{ item: "a-ledger", seq: 1, source: "vibes" as unknown as LinkSource }],
    },
  }),
)
check("a link from an unlisted mechanism is malformed", shows(badSource, "evidence-malformed", "unknown source"), JSON.stringify(badSource))

const uncoveredUnknown = run(
  facts({ uncovered: { kind: "unobservable", blocker: "the projection never recorded row ids" }, links: LINKED.links }),
)
check(
  "unobservable coverage falls back rather than reading as clear",
  shows(uncoveredUnknown, "uncovered-work-unobservable", "row ids"),
  JSON.stringify(uncoveredUnknown),
)

const tailUnknown = run(facts({ tail: { kind: "unobservable", blocker: "no tail measurement at this call site" }, links: LINKED.links }))
check("an unobservable tail position falls back", shows(tailUnknown, "tail-unobservable", "tail measurement"), JSON.stringify(tailUnknown))

const tailProtected = run(facts({ tail: { kind: "observed", value: "protected" }, links: LINKED.links }))
check("a span inside the protected recent tail falls back", shows(tailProtected, "protected-recent-tail", "protected recent tail"), JSON.stringify(tailProtected))

const floorUnknown = run(facts({ floor: { kind: "unobservable", blocker: "the lifetime observation is censored" }, links: LINKED.links }))
check("an unobservable break-even position falls back", shows(floorUnknown, "floor-unobservable", "censored"), JSON.stringify(floorUnknown))

const floorBelow = run(facts({ floor: { kind: "observed", value: "below" }, links: LINKED.links }))
check("a span below the L* floor falls back", shows(floorBelow, "below-break-even-floor", "L*"), JSON.stringify(floorBelow))

const linksUnknown = run(facts({ links: { kind: "unobservable", blocker: "the capture proxy dropped provenance" } }))
check("unobservable linkage falls back", shows(linksUnknown, "linkage-unobservable", "capture proxy"), JSON.stringify(linksUnknown))

// Precedence: the first guard in the closed order names the verdict, so a caller acting on
// the reason is not sent to fix a measurement that was never consulted.
const precedenceCoverage = run(
  facts({
    uncovered: { kind: "unobservable", blocker: "no rows" },
    tail: { kind: "observed", value: "protected" },
    links: LINKED.links,
  }),
)
check("coverage outranks the tail when both fail", reasonOf(precedenceCoverage) === "uncovered-work-unobservable", reasonOf(precedenceCoverage))

const precedenceTail = run(
  facts({ tail: { kind: "observed", value: "protected" }, floor: { kind: "observed", value: "below" }, links: LINKED.links }),
)
check("the tail outranks the floor when both fail", reasonOf(precedenceTail) === "protected-recent-tail", reasonOf(precedenceTail))

const precedenceFloor = run(
  facts({ floor: { kind: "observed", value: "below" }, links: { kind: "unobservable", blocker: "no provenance" } }),
)
check("the floor outranks linkage when both fail", reasonOf(precedenceFloor) === "below-break-even-floor", reasonOf(precedenceFloor))

// ---------------------------------------------------------------- 5. determinism
const twice = run(LINKED)
check("the same inputs return the identical verdict twice", JSON.stringify(twice) === JSON.stringify(linked))

const reversedRecords = run(LINKED, [...LEDGER].reverse())
check("the caller's record order does not change the verdict", JSON.stringify(reversedRecords) === JSON.stringify(linked), JSON.stringify(reversedRecords))

function reversedKeys(records: ReadonlyArray<LedgerRecord>): ReadonlyArray<LedgerRecord> {
  return records.map((entry) => {
    const data: Record<string, unknown> = {}
    for (const key of Object.keys(entry.data).reverse()) data[key] = entry.data[key]
    return { ...entry, data }
  })
}

check(
  "record data key order does not change the verdict",
  JSON.stringify(run(LINKED, reversedKeys(LEDGER))) === JSON.stringify(linked),
)

check(
  "link order does not change the verdict",
  JSON.stringify(
    run(
      facts({
        links: {
          kind: "observed",
          value: [
            { item: "b-render", seq: 4, source: "provenance-citation" },
            { item: "a-ledger", seq: 1, source: "ledger-write" },
          ],
        },
      }),
    ),
  ) === JSON.stringify(linked),
)

check(
  "a fallback verdict is equally order-independent",
  JSON.stringify(run(facts({ links: { kind: "observed", value: [{ item: "f-plan", seq: 15, source: "provenance-citation" }] } }), [...LEDGER].reverse())) ===
    JSON.stringify(superseded),
)

check(
  "the caller's arrays are not mutated",
  LEDGER.map((entry) => entry.seq).join(",") === Array.from({ length: 25 }, (_, index) => index + 1).join(","),
)

// ---------------------------------------------------------------- 6. reachability
const missing = FALLBACK_REASONS.filter((reason) => !produced.has(reason))
const extra = [...produced].filter((reason) => !(FALLBACK_REASONS as ReadonlyArray<string>).includes(reason))
check("every reason in the closed enum is produced by a leg", missing.length === 0, missing.join(","))
check("no leg produced a reason outside the closed enum", extra.length === 0, extra.join(","))
check("the reason enum has no duplicates", new Set(FALLBACK_REASONS).size === FALLBACK_REASONS.length)
check(
  "the link-source list is closed to the two observable mechanisms",
  LINK_SOURCES.length === 2 && LINK_SOURCES[0] === "ledger-write" && LINK_SOURCES[1] === "provenance-citation",
  LINK_SOURCES.join(","),
)

// ---------------------------------------------------------------- 7. boundary
const root = join(import.meta.dir, "..")
const source = await Bun.file(join(root, "tools", "auto-compress.ts")).text()
const adapterSource = await Bun.file(join(root, "tools", "ledger-adapter.ts")).text()

const imports = [...source.matchAll(/from\s+"([^"]+)"/g)].map((match) => match[1])
const modules = [...new Set(imports)]
check("the resolver imports exactly one module, the ledger adapter", modules.length === 1 && modules[0] === "./ledger-adapter.ts", modules.join(","))
check("the resolver never imports the store", !/ledger-store/.test(source))
check("the resolver reaches no filesystem or process", !/\bfrom\s+"node:|\brequire\(/.test(source), "")
check(
  "the resolver reads no file, spawns nothing and fetches nothing",
  !/\breadFileSync\b|\bwriteFileSync\b|\bstatSync\b|\bBun\.(file|spawn|write|serve)\b|\bfetch\(/.test(source),
)
check(
  "the resolver consults no clock, environment or randomness",
  !/\bDate\.now\b|\bnew Date\(|\bprocess\.env\b|\bMath\.random\b|\bperformance\.now\b/.test(source),
)
check("the resolver exports one entry point", /export function resolveAutoCompress\(/.test(source))
check("the adapter did not learn about this module", !/auto-compress|resolveAutoCompress/.test(adapterSource))

console.log(failures === 0 ? `PASS (${passed} checks)` : `FAIL (${failures} of ${passed + failures})`)
process.exit(failures === 0 ? 0 : 1)
