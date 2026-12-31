// The eligibility resolver for ledger-backed auto-compression.
//
// Run by `checks/auto-compress-eligibility.ts`; no daemon, no host, no model.
//
// A candidate transcript span may be replaced without a summariser call exactly when its
// findings already live in the ledger, because the fold then has no output tokens left to
// pay for (`C_step = 0`). That is a question about evidence, not about meaning: a span is
// linked when a ledger write event or a provenance citation inside its own turns names a
// record, and the ledger says that record still stands. This module answers that question
// and nothing else, so the answer is a value a caller can log, test and replay.
//
// Pure: no fs, no environment, no clock, no network. The records and the span's
// observations belong to the caller; the same inputs always return the same verdict. The
// only import is the ledger adapter, which is pure by the same rule — the store is never
// imported, because a resolver that read the disk would decide differently on two machines
// holding the same ledger.
//
// What counts as linkage. Only two mechanisms, both observable: `ledger-write`, a record
// the ledger wrote while the span's turns ran, and `provenance-citation`, a record id that
// the span's own turns or artifacts cite. There is deliberately no third mechanism: no
// similarity score, no model judging that a turn "is about" an item, no keyword overlap,
// because each of those turns a mechanical question into a judgement and a judgement into
// a threshold nobody can test.
//
// What the verdict carries. Linked records are the canonical item heads (`item#readingSeq`,
// the reading the ledger would publish today), not necessarily the record a turn cited: a
// citation can point at an older claim of an item the ledger has since extended, and the
// head is the honest thing to splice in. A cited record that was explicitly *corrected* by
// a decision, or an item that was abandoned, or a citation to a record the ledger does not
// carry, is not replaced by the head — it is refused, because the span's own text asserts
// something the ledger no longer says, and freezing that text under a fresh verdict is the
// failure this resolver exists to prevent.
//
// Ordering. Records are folded in ledger order — sorted by `seq`, ties broken by `hash` —
// before `materialise` sees them, because the adapter folds in the order it is handed and a
// caller's array order must not move a reading. The verdict's `records` and `epistemic`
// arrays are ordered by item id (code unit order) and then by record seq, and
// `epistemic[i].ref === records[i].ref` by construction.
//
// Fail closed, in the order the guards appear below: an ambiguous ledger, an observation the
// caller could not make, a span holding work no record covers, the protected recent tail, the
// `L*` break-even floor, missing linkage, then the linked records themselves. The first guard
// that fails names the reason; later guards are not consulted, so the detail is the first
// honest thing that went wrong rather than a list of everything suspected.

import { materialise } from "./ledger-adapter.ts"
import type {
  EpistemicStatus,
  EvidencePointer,
  LedgerItem,
  LedgerRecord,
} from "./ledger-adapter.ts"

/** A fact the caller either observed or could not. Unobservable is never read as "clear":
 * an absent observation is a reason to fall back, and the blocker travels with it so the
 * verdict can say which measurement was missing and why. */
export type Observation<T> =
  | { readonly kind: "observed"; readonly value: T }
  | { readonly kind: "unobservable"; readonly blocker: string }

/** The two mechanisms that can link a span to a record. Closed on purpose: a third value
 * would be a third way of claiming coverage, and every one of them has to be mechanical. */
export const LINK_SOURCES = ["ledger-write", "provenance-citation"] as const
export type LinkSource = (typeof LINK_SOURCES)[number]

/** One link: an item and a record seq the span's own evidence names. `item` is carried so a
 * citation that disagrees with the record's item is caught as malformed rather than
 * silently resolved to the record. */
export interface SpanLink {
  readonly item: string
  readonly seq: number
  readonly source: LinkSource
}

/** Where the candidate span sits relative to the protected recent tail. `protected` means
 * any part of it falls inside the tail the policy never compresses. */
export type TailPosition = "clear" | "protected"

/** Where the candidate span sits relative to the `L*` break-even floor, as the caller
 * computed it. This resolver does not recompute the floor: it refuses to assume clearance
 * the caller has not stated. */
export type FloorPosition = "clear" | "below"

/** What the caller knows about one candidate span. `uncovered` is the set of span rows no
 * ledger record explains, derived row by row from the span's own ids and the links it
 * carries — a mechanical set, never a judgement about relevance. */
export interface SpanFacts {
  readonly span: string
  readonly turns: number
  readonly uncovered: Observation<readonly string[]>
  readonly links: Observation<readonly SpanLink[]>
  readonly tail: Observation<TailPosition>
  readonly floor: Observation<FloorPosition>
}

/** Every reason a span falls back to the ordinary LLM fold. Closed: a new failure mode has
 * to be added here, which makes it a decision rather than a string someone invented at a
 * call site. The order is the order the guards are consulted in. */
export const FALLBACK_REASONS = [
  "evidence-malformed",
  "uncovered-work-unobservable",
  "uncovered-span",
  "tail-unobservable",
  "protected-recent-tail",
  "floor-unobservable",
  "below-break-even-floor",
  "linkage-unobservable",
  "invalidated-record",
  "superseded-record",
  "unknown-epistemic-status",
  "unknown-item-status",
  "active-work-in-span",
] as const
export type FallbackReason = (typeof FALLBACK_REASONS)[number]

/** A linked canonical record: the item, the seq of the reading, and the `item#seq` ref a
 * rendering can print and a reader can look up. */
export interface LinkedRecord {
  readonly item: string
  readonly seq: number
  readonly ref: string
}

/** The honest reading of one linked record, exactly as the adapter derived it: status,
 * record type, the text the status is about, the seq it corrects, and the evidence pointer
 * when one exists. Nothing here is inferred from the span's own wording. */
export interface LinkedEpistemic {
  readonly ref: string
  readonly status: EpistemicStatus
  readonly type: string
  readonly text: string | null
  readonly corrects: number | null
  readonly evidence: EvidencePointer | null
}

export interface AutoCompressVerdict {
  readonly kind: "auto-compress"
  readonly span: string
  readonly turns: number
  readonly records: ReadonlyArray<LinkedRecord>
  readonly epistemic: ReadonlyArray<LinkedEpistemic>
}

export interface FallbackVerdict {
  readonly kind: "fallback-to-llm"
  readonly span: string
  readonly turns: number
  readonly reason: FallbackReason
  readonly detail: string
}

export type Verdict = AutoCompressVerdict | FallbackVerdict

/** Code unit order, spelled out rather than left to `localeCompare`, whose result depends on
 * the machine's collation and would make the verdict machine-specific. */
function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

/** Ledger order: the order the store appended, independent of the caller's array. */
function sortRecords(records: readonly LedgerRecord[]): ReadonlyArray<LedgerRecord> {
  return [...records].sort((a, b) => a.seq - b.seq || compareText(a.hash, b.hash))
}

/** A seq carried twice with different hashes is two different records wearing one identity,
 * so no link to it can name a single record. Identical duplicates are the same record twice
 * and fold to one. */
function ambiguousSeq(records: readonly LedgerRecord[]): number | null {
  for (let index = 1; index < records.length; index += 1) {
    const previous = records[index - 1]
    const current = records[index]
    if (previous !== undefined && current !== undefined && current.seq === previous.seq && current.hash !== previous.hash) {
      return current.seq
    }
  }
  return null
}

/** The smallest-seq decision record that names `seq` in `data.supersedes`, in ledger order,
 * or null. Matched by seq across items: a decision that names the record is a correction of
 * it wherever the decision was filed, and missing one because it sat under another item would
 * be exactly the stale coverage this resolver refuses. */
function correctionOf(records: readonly LedgerRecord[], seq: number): LedgerRecord | null {
  for (const record of records) {
    if (record.type !== "decision") continue
    const supersedes = record.data["supersedes"]
    if (typeof supersedes === "number" && Number.isSafeInteger(supersedes) && supersedes > 0 && supersedes === seq) {
      return record
    }
  }
  return null
}

/** A link whose own shape is wrong cannot be checked against the ledger, and a citation is
 * only evidence if it names something. */
function malformedLink(link: SpanLink): string | null {
  if (typeof link.item !== "string" || link.item.length === 0) {
    return "a link names no item"
  }
  if (!Number.isSafeInteger(link.seq) || link.seq < 1) {
    return `link ${link.item}#${String(link.seq)} names a seq that is not a positive integer`
  }
  if (!(LINK_SOURCES as ReadonlyArray<string>).includes(link.source)) {
    return `link ${link.item}#${link.seq} carries an unknown source ${String(link.source)}; expected one of ${LINK_SOURCES.join(", ")}`
  }
  return null
}

interface AcceptedLink {
  readonly record: LinkedRecord
  readonly epistemic: LinkedEpistemic
}

/** One candidate span and the records the caller holds for it: a verdict. */
export function resolveAutoCompress(
  facts: SpanFacts,
  records: readonly LedgerRecord[],
): Verdict {
  const fallback = (reason: FallbackReason, detail: string): FallbackVerdict => ({
    kind: "fallback-to-llm",
    span: facts.span,
    turns: facts.turns,
    reason,
    detail,
  })

  if (facts.span.trim().length === 0) {
    return fallback("evidence-malformed", "the candidate span carries no name")
  }
  if (!Number.isSafeInteger(facts.turns) || facts.turns < 1) {
    return fallback(
      "evidence-malformed",
      `span "${facts.span}" states ${String(facts.turns)} turns; a compressible span has at least one`,
    )
  }

  const ordered = sortRecords(records)
  const clash = ambiguousSeq(ordered)
  if (clash !== null) {
    return fallback(
      "evidence-malformed",
      `the ledger carries seq ${clash} twice with different hashes, so a link to it names no single record`,
    )
  }

  if (facts.uncovered.kind === "unobservable") {
    return fallback(
      "uncovered-work-unobservable",
      `the span's uncovered work was not established: ${facts.uncovered.blocker}`,
    )
  }
  if (facts.uncovered.value.length > 0) {
    const rows = [...facts.uncovered.value].sort(compareText)
    return fallback("uncovered-span", `no ledger record covers ${rows.join(", ")} in the span`)
  }

  if (facts.tail.kind === "unobservable") {
    return fallback("tail-unobservable", `the tail position was not established: ${facts.tail.blocker}`)
  }
  if (facts.tail.value === "protected") {
    return fallback(
      "protected-recent-tail",
      `span "${facts.span}" reaches into the protected recent tail, which is never auto-compressed`,
    )
  }

  if (facts.floor.kind === "unobservable") {
    return fallback("floor-unobservable", `the break-even position was not established: ${facts.floor.blocker}`)
  }
  if (facts.floor.value === "below") {
    return fallback(
      "below-break-even-floor",
      `span "${facts.span}" does not clear the L* break-even floor, so acting now would not repay its own write`,
    )
  }

  if (facts.links.kind === "unobservable") {
    return fallback("linkage-unobservable", `the span's linkage was not established: ${facts.links.blocker}`)
  }
  for (const link of facts.links.value) {
    const malformed = malformedLink(link)
    if (malformed !== null) return fallback("evidence-malformed", malformed)
  }
  const links = [...facts.links.value].sort(
    (a, b) => compareText(a.item, b.item) || a.seq - b.seq,
  )
  if (links.length === 0) {
    return fallback("uncovered-span", `span "${facts.span}" cites no ledger record and no record was written for it`)
  }

  const view = materialise(ordered)
  const bySeq = new Map<number, LedgerRecord>()
  for (const record of ordered) {
    if (!bySeq.has(record.seq)) bySeq.set(record.seq, record)
  }
  const items = new Map<string, LedgerItem>()
  for (const item of view.items) items.set(item.id, item)

  const acceptedItems: LedgerItem[] = []
  for (const link of links) {
    const record = bySeq.get(link.seq)
    if (record === undefined) {
      return fallback(
        "invalidated-record",
        `link ${link.item}#${link.seq} names a record the ledger does not carry`,
      )
    }
    if (record.item !== link.item) {
      return fallback(
        "evidence-malformed",
        `link ${link.item}#${link.seq} names item "${link.item}" but record ${link.seq} belongs to "${record.item}"`,
      )
    }
    const item = items.get(link.item)
    if (item === undefined) {
      return fallback(
        "invalidated-record",
        `link ${link.item}#${link.seq} names item "${link.item}", which the ledger no longer carries`,
      )
    }
    if (item.status === "abandoned") {
      return fallback(
        "invalidated-record",
        `item "${item.id}" was abandoned at #${item.lastSeq}, so record ${link.seq} states nothing current`,
      )
    }
    const correction = correctionOf(ordered, link.seq)
    if (correction !== null) {
      return fallback(
        "superseded-record",
        `record ${link.item}#${link.seq} is superseded by decision record ${correction.item}#${correction.seq}`,
      )
    }
    acceptedItems.push(item)
  }

  const byRef = new Map<string, AcceptedLink>()
  for (const item of acceptedItems) {
    if (item.reading.status === "unknown") {
      return fallback(
        "unknown-epistemic-status",
        `item "${item.id}" carries a ${item.reading.tag} record whose epistemic status the ledger cannot name`,
      )
    }
    if (item.status === "open") {
      return fallback(
        "active-work-in-span",
        `item "${item.id}" is open at #${item.lastSeq}, so the span's work is unresolved`,
      )
    }
    if (item.status === "blocked") {
      const blocker = item.blocker === null ? "" : ` (${item.blocker})`
      return fallback(
        "active-work-in-span",
        `item "${item.id}" is blocked at #${item.lastSeq}${blocker}, so the span's work is unresolved`,
      )
    }
    if (item.status === "unknown") {
      return fallback(
        "unknown-item-status",
        `the ledger never states whether item "${item.id}" is open or resolved`,
      )
    }
    const ref = `${item.id}#${item.readingSeq}`
    if (byRef.has(ref)) continue
    byRef.set(ref, {
      record: { item: item.id, seq: item.readingSeq, ref },
      epistemic: {
        ref,
        status: item.reading.status,
        type: item.reading.tag,
        text: item.reading.text,
        corrects: item.reading.corrects,
        evidence: item.reading.evidence,
      },
    })
  }

  const entries = [...byRef.values()].sort(
    (a, b) => compareText(a.record.item, b.record.item) || a.record.seq - b.record.seq,
  )
  return {
    kind: "auto-compress",
    span: facts.span,
    turns: facts.turns,
    records: entries.map((entry) => entry.record),
    epistemic: entries.map((entry) => entry.epistemic),
  }
}
