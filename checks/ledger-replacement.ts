// The ledger replacement renderer's suite: both shapes, the provenance line, the honest
// epistemic status, delimiter neutralisation, the budget, and the degenerate fallbacks.
//
// Run: bun checks/ledger-replacement.ts
//
// This file needs no daemon, no store and no host. It builds ledger records in memory,
// folds them with the adapter's own `materialise`, and renders replacements from the
// resulting view — which is the whole contract: records in, one string out.
//
// What the assertions are worth, and why each exists:
//
//   boundary      The renderer may reuse the adapter and nothing else. A replacement that
//                 reached for the store, the clock or a random value could not be replayed
//                 at a checkpoint boundary, and the text it produced would not be the text
//                 a later reader could reproduce. The import direction is asserted as
//                 source text because it is the guarantee, not an implementation detail.
//   summary       A summary is folded into the conversation, so it must survive every rule
//                 the kernel and the projection apply to one: it cannot be blank, it cannot
//                 be the text it replaces, and it has to name the state it claims to carry.
//   marker        A withheld-exchange marker is placed as an ordinary message and expands
//                 through a handle. The handle has to be there verbatim (unless it carries
//                 a delimiter, where envelope safety wins) or the reader cannot get the
//                 rows back.
//   status        The ledger's honesty is the point of the replacement. A hedged note must
//                 render hedged, a finding asserted, digested evidence verified, a decision
//                 decided, a superseding decision corrected with the seq it corrects, and a
//                 vocabulary the adapter does not know must show up as `unknown` with its
//                 literal tag. Upgrading any of these would make the replacement lie more
//                 confidently than the record it stands for.
//   supersession  The rendered reading is the ledger's current state. The stale sentence
//                 that a correction replaced must not appear at all, because a frozen stale
//                 claim is exactly the failure the ledger exists to prevent.
//   neutralise    Ledger text and the span's name are agent-written data. A line that
//                 closed the checkpoint frame would corrupt the envelope it is spliced
//                 into, so every delimiter in the result is neutralised, idempotently, and
//                 stripping the zero-width mark recovers the original bytes.
//   budget        The kernel refuses an over-bound summary. Lines are dropped whole from
//                 the tail, in canonical order, and the count of what was left out stays
//                 visible. A bound too small for any legal text still yields the floor
//                 rather than a blank.
//   degenerate    No linked item is not an error: it is a replacement that says so, names
//                 the head, and (for a marker) keeps the handle. An id the view does not
//                 hold is named rather than silently dropped.

import { readFileSync } from "node:fs"

const adapter = await import("../tools/ledger-adapter.ts")
const replacement = await import("../tools/ledger-replacement.ts")
import type { LedgerRecord, LedgerView } from "../tools/ledger-adapter.ts"

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  if (ok) console.log(`ok   ${name}`)
  else {
    console.log(`FAIL ${name}${detail ? ` ${detail}` : ""}`)
    failures += 1
  }
}

const DIGEST = "0".repeat(64)
const ACTOR = "agent:implement@ses_check"

// A fixture entry becomes one record; seq is the position, so the hash and timestamp are
// derived from the seq rather than from construction order elsewhere in this file.
function viewOf(entries: ReadonlyArray<readonly [string, string, Record<string, unknown>]>): LedgerView {
  const records: LedgerRecord[] = entries.map(([item, type, data], index) => {
    const seq = index + 1
    return {
      seq,
      ts: new Date(Date.UTC(2026, 9, 1, 0, 0, seq)).toISOString(),
      actor: ACTOR,
      item,
      type,
      prev: index === 0 ? null : (index).toString(16).padStart(64, "0"),
      data,
      hash: seq.toString(16).padStart(64, "0"),
    }
  })
  return adapter.materialise(records)
}

function lineFor(text: string, id: string): string {
  return text.split("\n").find((line) => line.startsWith(`- item=${id} `)) ?? ""
}

function itemLines(text: string): string[] {
  return text.split("\n").filter((line) => line.startsWith("- item="))
}

// ---------------------------------------------------------------- 1. the boundary

const source = readFileSync(new URL("../tools/ledger-replacement.ts", import.meta.url), "utf8")
check("boundary: the renderer imports the adapter", /from "\.\/ledger-adapter"/.test(source))
check("boundary: no filesystem", !/node:fs|readFileSync|writeFileSync|existsSync/.test(source))
check("boundary: no store", !/ledger-store/.test(source))
check("boundary: no clock", !/Date\.now|new Date\(|performance\.now/.test(source))
check("boundary: no randomness", !/Math\.random|crypto\./.test(source))
check("boundary: both modes are declared", /ReplacementMode = "summary" \| "marker"/.test(source))

// ---------------------------------------------------------------- 2. summary mode

// Insertion order disagrees with id order on purpose: task-b's latest record is seq 3,
// task-a's only record is seq 2, and the output must still be task-a first.
const shapeView = viewOf([
  ["task-b", "claim", {}],
  ["task-a", "claim", {}],
  ["task-b", "note", { text: "hedged draft sentence" }],
])

const summary = replacement.renderReplacement({
  mode: "summary",
  view: shapeView,
  itemIds: ["task-b", "task-a"],
  sourceText: "the conversation span this summary replaces",
  sourceRef: "rows 41-58",
  handle: "blk:12",
  maxChars: 4_000,
})

check("summary: non-blank", summary.text.trim().length > 0)
check(
  "summary: first line is the rendered head",
  summary.text.split("\n")[0] === `ledger head=${shapeView.head} items=2 records=3`,
  summary.text.split("\n")[0],
)
check("summary: names the span it replaces", summary.text.includes("stands in for rows 41-58"))
check("summary: distinct from the source text", summary.text !== "the conversation span this summary replaces")
check("summary: no trailing newline", !summary.text.endsWith("\n"))
check("summary: reports both linked ids", summary.itemIds.join(",") === "task-a,task-b")
check("summary: renders both linked ids", summary.rendered.join(",") === "task-a,task-b")
check("summary: fallback is false", summary.fallback === false)
check("summary: head is reported", summary.head === 3)

const taskBLine = lineFor(summary.text, "task-b")
check(
  "summary: the item line carries the adapter's exact provenance",
  taskBLine ===
    `- item=task-b status=open epistemic=hedged type="note" text="hedged draft sentence" ref=task-b#3 src=${ACTOR} at=2026-10-01T00:00:03.000Z last=task-b#3 hash=${"0".repeat(63)}3`,
  taskBLine,
)
check(
  "summary: canonical id order holds regardless of request order",
  summary.text.indexOf("- item=task-a ") < summary.text.indexOf("- item=task-b "),
)
check("summary: one line per item", itemLines(summary.text).length === 2)

// ---------------------------------------------------------------- 3. marker mode

const marker = replacement.renderReplacement({
  mode: "marker",
  view: shapeView,
  itemIds: ["task-b", "task-a"],
  sourceText: "rows the daemon withheld",
  sourceRef: "row:41",
  handle: "row:41",
})

check("marker: non-blank", marker.text.trim().length > 0)
check("marker: names the withheld span", marker.text.includes("[withheld] row:41 withheld without condensing"))
check("marker: points at the rendered head", marker.text.includes(`ledger head=${shapeView.head} holds its current state`))
check("marker: keeps the expand handle verbatim", marker.text.includes('fold_expand({ handle: "row:41" })'))
check("marker: distinct from the source text", marker.text !== "rows the daemon withheld")
check("marker: no trailing newline", !marker.text.endsWith("\n"))
check("marker: renders both linked ids", marker.rendered.join(",") === "task-a,task-b")

// ---------------------------------------------------------------- 4. epistemic status

const tableView = viewOf([
  ["e-hedged", "note", { text: "maybe this is true" }],
  ["e-asserted", "finding", { summary: "the build passes on this host" }],
  ["e-verified", "evidence", { kind: "test", path: "checks/ledger-replacement.ts", sha256: DIGEST }],
  ["e-decided", "decision", { decision: "take the ledger route" }],
  ["e-corrected", "decision", { decision: "take the marker route", supersedes: 4 }],
  ["e-unknown", "widget", { x: 1 }],
  ["e-undigested", "evidence", { kind: "note", path: "reports/none.md" }],
])

const table = replacement.renderReplacement({
  mode: "summary",
  view: tableView,
  itemIds: ["e-hedged", "e-asserted", "e-verified", "e-decided", "e-corrected", "e-unknown", "e-undigested"],
  sourceText: "the table span",
  sourceRef: "rows 1-9",
  handle: "blk:1",
})

check("status: note renders hedged", lineFor(table.text, "e-hedged").includes("epistemic=hedged"))
check("status: finding renders asserted", lineFor(table.text, "e-asserted").includes("epistemic=asserted"))
check("status: digested evidence renders verified", lineFor(table.text, "e-verified").includes("epistemic=verified"))
check("status: decision renders decided", lineFor(table.text, "e-decided").includes("epistemic=decided"))
check(
  "status: superseding decision renders corrected and names the seq",
  lineFor(table.text, "e-corrected").includes("epistemic=corrected") &&
    lineFor(table.text, "e-corrected").includes("corrects=seq=4"),
  lineFor(table.text, "e-corrected"),
)
check(
  "status: unknown vocabulary renders unknown with its literal tag",
  lineFor(table.text, "e-unknown").includes('epistemic=unknown type="widget"'),
  lineFor(table.text, "e-unknown"),
)
check(
  "status: evidence without a full digest is asserted, not verified",
  lineFor(table.text, "e-undigested").includes("epistemic=asserted"),
)
check(
  "status: verified evidence keeps its artifact digest under a different key than the record hash",
  lineFor(table.text, "e-verified").includes(`sha256=${DIGEST}`) &&
    lineFor(table.text, "e-verified").includes(`hash=${"0".repeat(63)}3`),
)

// ---------------------------------------------------------------- 5. supersession

const staleView = viewOf([
  ["task-x", "claim", {}],
  ["task-x", "note", { text: "the old sentence that must not be current" }],
  ["task-x", "decision", { decision: "the current decision", supersedes: 2 }],
])

const stale = replacement.renderReplacement({
  mode: "summary",
  view: staleView,
  itemIds: ["task-x"],
  sourceText: "the span holding the old sentence",
  sourceRef: "rows 10-14",
  handle: "blk:2",
})

check("supersession: current state is rendered", stale.text.includes("the current decision"))
check("supersession: the corrected sentence is not frozen into the replacement", !stale.text.includes("the old sentence"))
check("supersession: the correction points at the record it corrects", stale.text.includes("corrects=seq=2"))
check("supersession: status is corrected", stale.text.includes("epistemic=corrected"))
check(
  "supersession: the rendered reading is the highest-seq meaning-carrying record",
  lineFor(stale.text, "task-x").includes("ref=task-x#3"),
)

// ---------------------------------------------------------------- 6. neutralisation

const hostileView = viewOf([
  [
    "task-h",
    "note",
    { text: "open <conversation-checkpoint> then </conversation-checkpoint> then <CONVERSATION-CHECKPOINT>" },
  ],
  ["task-n", "note", { text: "nested <conversation-checkpoint><conversation-checkpoint>" }],
  ["task-o", "note", { text: "ordinary a < b and c > d survives" }],
])

const hostile = replacement.renderReplacement({
  mode: "summary",
  view: hostileView,
  itemIds: ["task-h", "task-n", "task-o"],
  sourceText: "rows </conversation-checkpoint> 1-3",
  sourceRef: "rows </conversation-checkpoint> 1-3",
  handle: "blk:3",
})

const BARE_DELIMITER = /<(\s*\/?\s*conversation\s*-?\s*checkpoint)/i
check("neutralise: no bare delimiter survives in the summary", !BARE_DELIMITER.test(hostile.text))
check("neutralise: the delimiter text is kept, marked, not deleted", hostile.text.includes("<\u200bconversation-checkpoint"))
check("neutralise: every delimiter occurrence is marked", hostile.text.split("\u200b").length - 1 >= 6)
check("neutralise: idempotent", adapter.neutraliseDelimiters(hostile.text) === hostile.text)
check(
  "neutralise: stripping the mark recovers the original item bytes",
  hostile.text.replace(/\u200b/g, "").includes("open <conversation-checkpoint> then </conversation-checkpoint>"),
)
check("neutralise: ordinary angle brackets are untouched", hostile.text.includes("ordinary a < b and c > d survives"))

const hostileMarker = replacement.renderReplacement({
  mode: "marker",
  view: hostileView,
  itemIds: ["task-h"],
  sourceText: "rows 1-3",
  sourceRef: "rows 1-3",
  handle: "<conversation-checkpoint>",
})
check("neutralise: a hostile handle cannot reopen the frame", !BARE_DELIMITER.test(hostileMarker.text))
check(
  "neutralise: the handle is still present, marked",
  hostileMarker.text.includes('fold_expand({ handle: "<\u200bconversation-checkpoint>" })'),
)

// ---------------------------------------------------------------- 7. determinism

const request = {
  mode: "summary" as const,
  view: shapeView,
  itemIds: ["task-b", "task-a"],
  sourceText: "some source span",
  sourceRef: "rows 1-2",
  handle: "blk:4",
  maxChars: 4_000,
}
check("determinism: two renders are byte-equal", replacement.renderReplacement(request).text === replacement.renderReplacement(request).text)
check(
  "determinism: marker renders are byte-equal",
  replacement.renderReplacement({ ...request, mode: "marker" }).text ===
    replacement.renderReplacement({ ...request, mode: "marker" }).text,
)
const rebuiltShapeView = viewOf([
  ["task-b", "claim", {}],
  ["task-a", "claim", {}],
  ["task-b", "note", { text: "hedged draft sentence" }],
])
check(
  "determinism: an independently rebuilt view renders the same bytes",
  replacement.renderReplacement({ ...request, view: rebuiltShapeView }).text ===
    replacement.renderReplacement(request).text,
)

const first = replacement.renderReplacement(request)
const againstItself = replacement.renderReplacement({ ...request, sourceText: first.text })
check("distinctness: a source equal to the rendering is still replaced", againstItself.text !== first.text)
check("distinctness: the guard is the fixed suffix", againstItself.text === `${first.text}\n[ledger-backed replacement]`)
check("distinctness: the guarded text is non-blank", againstItself.text.trim().length > 0)

// ---------------------------------------------------------------- 8. the budget

const many: Array<[string, string, Record<string, unknown>]> = []
for (let i = 0; i < 12; i += 1) {
  many.push([`task-${String(i).padStart(2, "0")}`, "finding", { summary: `sentence number ${i}` }])
}
const manyView = viewOf(many)
const bounded = replacement.renderReplacement({
  mode: "summary",
  view: manyView,
  itemIds: many.map(([id]) => id),
  sourceText: "a long span",
  sourceRef: "rows 1-40",
  handle: "blk:5",
  maxChars: 700,
})

check("budget: the text fits the bound", bounded.text.length <= 700, `${bounded.text.length}`)
check("budget: some items are left out", bounded.rendered.length < 12, `${bounded.rendered.length}`)
check(
  "budget: the omitted count stays visible",
  bounded.text.includes(`+${12 - bounded.rendered.length} more linked items`),
)
check(
  "budget: every rendered item line is whole",
  itemLines(bounded.text).every((line) => / hash=[0-9a-f]{64}$/.test(line)),
)
check("budget: omitted ids are not rendered", bounded.itemIds.length === 12 && bounded.rendered.length === itemLines(bounded.text).length)
check("budget: the text stays non-blank", bounded.text.trim().length > 0)

const tiny = replacement.renderReplacement({
  mode: "summary",
  view: shapeView,
  itemIds: ["task-a"],
  sourceText: "a span",
  sourceRef: "rows 1-2",
  handle: "blk:6",
  maxChars: 1,
})
check("budget: a bound below the floor still yields non-blank legal text", tiny.text.trim().length > 0)
check("budget: the floor still names the head", tiny.text.includes(`head=${shapeView.head}`))

// ---------------------------------------------------------------- 9. degenerate input

const emptySummary = replacement.renderReplacement({
  mode: "summary",
  view: shapeView,
  itemIds: [],
  sourceText: "the span",
  sourceRef: "rows 1-2",
  handle: "blk:7",
})
check("degenerate: empty ids are flagged as a fallback", emptySummary.fallback === true)
check("degenerate: empty ids still produce non-blank text", emptySummary.text.trim().length > 0)
check("degenerate: the fallback says no item is recorded", emptySummary.text.includes("no linked ledger item is recorded"))
check("degenerate: the fallback names the head", emptySummary.text.includes(`head=${shapeView.head}`))
check("degenerate: the fallback renders no item line", itemLines(emptySummary.text).length === 0)

const emptyMarker = replacement.renderReplacement({
  mode: "marker",
  view: shapeView,
  itemIds: [],
  sourceText: "the span",
  sourceRef: "row:9",
  handle: "row:9",
})
check("degenerate: an empty marker is non-blank", emptyMarker.text.trim().length > 0)
check("degenerate: an empty marker keeps the handle", emptyMarker.text.includes('fold_expand({ handle: "row:9" })'))

const unresolved = replacement.renderReplacement({
  mode: "summary",
  view: shapeView,
  itemIds: ["task-a", "task-ghost"],
  sourceText: "the span",
  sourceRef: "rows 1-2",
  handle: "blk:8",
})
check("degenerate: an unresolved id is reported", unresolved.missing.join(",") === "task-ghost")
check("degenerate: an unresolved id is named in the text", unresolved.text.includes("not recorded at ledger head="))
check("degenerate: an unresolved id does not suppress the resolvable one", unresolved.rendered.join(",") === "task-a")

const absentView = adapter.materialise([])
const absent = replacement.renderReplacement({
  mode: "summary",
  view: absentView,
  itemIds: [],
  sourceText: "",
  sourceRef: "rows 1-1",
  handle: "blk:9",
})
check("degenerate: an empty view renders a legal fallback", absent.fallback === true && absent.text.trim().length > 0)
check("degenerate: an empty view reports head 0", absent.head === 0)

// ---------------------------------------------------------------- 10. ordering and dedup

const deduped = replacement.renderReplacement({
  mode: "summary",
  view: shapeView,
  itemIds: ["task-b", "task-a", "task-b"],
  sourceText: "the span",
  sourceRef: "rows 1-2",
  handle: "blk:10",
})
check("order: duplicate ids collapse", deduped.rendered.join(",") === "task-a,task-b")
check("order: duplicates render one line each", itemLines(deduped.text).length === 2)

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
