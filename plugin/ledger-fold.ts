// The ledger's answer to a fold the daemon proposed.
//
// Run: bun checks/auto-compress-daemon.ts
//
// The resolver (`tools/auto-compress.ts`) decides whether a span may be replaced by
// what the ledger already holds; the renderer (`tools/ledger-replacement.ts`) writes
// the bytes. This module is the seam between them and the wire: it reads the facts the
// daemon stated about the span, finds which records the span's own rows cite, asks the
// resolver, and renders exactly the text `commit` will receive. It is pure in the
// direction the adapter established — the proposal, the rows and the records go in; a
// decision comes out. Reading the store, committing the text and recording telemetry
// are the caller's (`plugin/index.ts`), because those are the only steps that touch IO.
//
// Why the facts come from the daemon and the links do not: span choice, the protected
// tail and the break-even floor are the daemon's state, and it is the party that can
// state them (project/src/main.rs `Session::span_facts`). Which records a row cites is
// the host's reading, and the daemon deliberately never reads the ledger store. The
// daemon's own `links` field therefore states its blindness; it is kept on the wire for
// the record and dropped here, because this module is the observer it names.
//
// Every refusal is a `fallback` carrying the resolver's closed reason (`FALLBACK_REASONS`)
// or, for the states the resolver never sees, a `stage` that says which precondition
// failed. Both are recorded by the caller; neither reaches a commit.

import { type LedgerRecord, materialise } from "../tools/ledger-adapter"
import {
  type FloorPosition,
  FALLBACK_REASONS,
  type Observation,
  type SpanFacts,
  type SpanLink,
  type TailPosition,
  type Verdict,
  resolveAutoCompress,
} from "../tools/auto-compress"
import { type LedgerReplacement, renderReplacement } from "../tools/ledger-replacement"

/** One row of this turn's array, as `rowsOf` builds it (plugin/index.ts). */
export interface FoldRow {
  readonly id: string
  readonly raw: unknown
}

/** The part of a `sync` reply's `fold` this seam reads. */
export interface FoldProposal {
  readonly sources?: unknown
  readonly bound_tokens?: unknown
  readonly span_facts?: unknown
}

/** Where a fallback was decided, so a later reader knows which guard spoke. */
export type FallbackStage = "span-facts" | "resolver" | "renderer"

export type LedgerFold =
  | {
      /** The ledger holds the span's findings: `text` is what `commit` must receive. */
      readonly kind: "resolved"
      readonly text: string
      readonly span: string
      readonly turns: number
      /** `item#readingSeq` per accepted item, in canonical order. */
      readonly refs: ReadonlyArray<string>
      /** Ledger head the replacement was rendered at. */
      readonly head: number
      /** Characters of the replacement, before the daemon's own token count. */
      readonly chars: number
    }
  | {
      readonly kind: "fallback"
      readonly stage: FallbackStage
      /** A `FALLBACK_REASONS` member when `stage` is `resolver`, else a host-side token. */
      readonly reason: string
      readonly detail: string
    }

/** Host-side reasons: states the resolver is never asked about. */
export const HOST_REASONS = [
  "no-span-facts",
  "batched-fold",
  "store-unreadable",
] as const
export type HostReason = (typeof HOST_REASONS)[number]

/** Citations the ledger's own rendering writes: `ref=<item>#<seq>` and `last=<item>#<seq>`.
 *
 * Only those two keys are read. A bare `item#seq` in prose is not a citation this seam
 * can attribute — the adapter's `renderItem` is the one thing that decides how a record
 * is named, and accepting looser spellings here would make a second authority on what
 * counts as provenance.
 */
const CITATION = /\b(?:ref|last)=([a-z0-9][a-z0-9._-]{2,80})#(\d+)\b/g

/** More citations than this in one span is a rendering accident, not a provenance
 *  story; the seam refuses rather than folding a hundred lines into one summary. */
const MAX_LINKS = 64

function textOf(value: unknown): string | null {
  if (typeof value === "string") return value
  if (value === null || typeof value !== "object") return null
  try {
    return JSON.stringify(value)
  } catch {
    return null
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value)
}

/** Read one observation the daemon stated, refusing anything it could not have meant. */
function observation<T>(
  raw: unknown,
  read: (value: unknown) => T | null,
): Observation<T> | null {
  if (!isRecord(raw)) return null
  if (typeof raw.unobservable === "string" && raw.unobservable.length > 0) {
    return { kind: "unobservable", blocker: raw.unobservable }
  }
  if (!("observed" in raw)) return null
  const value = read(raw.observed)
  return value === null ? null : { kind: "observed", value }
}

function stringList(value: unknown): ReadonlyArray<string> | null {
  if (!Array.isArray(value)) return null
  const out: string[] = []
  for (const entry of value) {
    if (typeof entry !== "string") return null
    out.push(entry)
  }
  return out
}

function position<T extends string>(allowed: ReadonlyArray<T>) {
  return (value: unknown): T | null =>
    typeof value === "string" && (allowed as ReadonlyArray<string>).includes(value)
      ? (value as T)
      : null
}

/** The facts block the daemon states, or the sentence saying why it cannot be read. */
function parseFacts(raw: unknown): { facts: SpanFacts } | { refused: string } {
  if (!isRecord(raw)) return { refused: "the proposal carried no span_facts object" }
  const span = raw.span
  if (typeof span !== "string" || span.length === 0) {
    return { refused: "span_facts.span is not a non-empty string" }
  }
  const turns = raw.turns
  if (typeof turns !== "number" || !Number.isInteger(turns) || turns < 1) {
    return { refused: "span_facts.turns is not a positive integer" }
  }
  const uncovered = observation(raw.uncovered, stringList)
  if (uncovered === null) return { refused: "span_facts.uncovered is neither an observation nor an unobservable" }
  const tail = observation(raw.tail, position<TailPosition>(["clear", "protected"]))
  if (tail === null) return { refused: "span_facts.tail is neither an observation of clear/protected nor an unobservable" }
  const floor = observation(raw.floor, position<FloorPosition>(["clear", "below"]))
  if (floor === null) return { refused: "span_facts.floor is neither an observation of clear/below nor an unobservable" }
  // `links` is deliberately rebuilt from the rows below: the daemon cannot see the
  // store, and this host can.
  return { facts: { span, turns, uncovered, links: { kind: "unobservable", blocker: "not read" }, tail, floor } }
}

/** Which records the span's own rows cite.
 *
 * A row that is not in this turn's array, or that cannot be serialised, makes the whole
 * reading unobservable: a span whose rows cannot all be read is not a span whose
 * findings are known to be complete.
 */
export function spanLinks(
  sources: ReadonlyArray<string>,
  rows: ReadonlyArray<FoldRow>,
): Observation<ReadonlyArray<SpanLink>> {
  const byId = new Map<string, FoldRow>()
  for (const row of rows) byId.set(row.id, row)
  const seen = new Set<string>()
  const links: SpanLink[] = []
  for (const id of sources) {
    const row = byId.get(id)
    if (row === undefined) {
      return { kind: "unobservable", blocker: `row ${id} is not in this turn's array, so what it cites cannot be read` }
    }
    const text = textOf(row.raw)
    if (text === null) {
      return { kind: "unobservable", blocker: `row ${id} does not serialise, so what it cites cannot be read` }
    }
    for (const match of text.matchAll(CITATION)) {
      const item = match[1] ?? ""
      const seq = Number(match[2])
      if (item.length === 0 || !Number.isInteger(seq) || seq < 1) continue
      const key = `${item}#${seq}`
      if (seen.has(key)) continue
      seen.add(key)
      links.push({ item, seq, source: "provenance-citation" })
    }
  }
  if (links.length > MAX_LINKS) {
    return { kind: "unobservable", blocker: `the span cites ${links.length} records, more than the ${MAX_LINKS} this seam reads` }
  }
  links.sort((a, b) => (a.item === b.item ? a.seq - b.seq : a.item < b.item ? -1 : 1))
  return { kind: "observed", value: links }
}

/** The ordered row ids a proposal names, filtered the way `foldCoverage` filters them. */
function sourcesOf(fold: FoldProposal): ReadonlyArray<string> {
  if (!Array.isArray(fold.sources)) return []
  const out: string[] = []
  for (const entry of fold.sources) {
    const id = typeof entry === "string" ? entry : String(entry ?? "")
    if (id.length > 0) out.push(id)
  }
  return out
}

/**
 * Decide one proposal. Identical input yields an identical decision.
 *
 * `records` is the store as read; nothing here re-reads it. The replacement is rendered
 * with `maxChars = 4 * bound_tokens`, the kernel's own four-characters-per-token rule
 * (`acp-rust/src/budget.rs:34`), so a text that fits this budget also fits the daemon's
 * `commit` bound check. The multiplication is in UTF-16 units, never fewer than the
 * kernel's Unicode-scalar count, so the risk is a shorter text, never a longer one.
 */
export function ledgerFold(
  fold: FoldProposal,
  rows: ReadonlyArray<FoldRow>,
  records: ReadonlyArray<LedgerRecord>,
): LedgerFold {
  const parsed = parseFacts(fold.span_facts)
  if ("refused" in parsed) {
    return { kind: "fallback", stage: "span-facts", reason: "no-span-facts", detail: parsed.refused }
  }
  const bound = fold.bound_tokens
  if (typeof bound !== "number" || !Number.isInteger(bound) || bound < 1) {
    return {
      kind: "fallback",
      stage: "span-facts",
      reason: "no-span-facts",
      detail: "the proposal carried no positive bound_tokens, so no replacement could be sized to it",
    }
  }
  const sources = sourcesOf(fold)
  if (sources.length === 0) {
    return {
      kind: "fallback",
      stage: "span-facts",
      reason: "no-span-facts",
      detail: "the proposal named no rows, so no span exists to check",
    }
  }

  const links = spanLinks(sources, rows)
  const facts: SpanFacts = { ...parsed.facts, links }
  const verdict: Verdict = resolveAutoCompress(facts, records)
  if (verdict.kind === "fallback-to-llm") {
    return {
      kind: "fallback",
      stage: "resolver",
      reason: (FALLBACK_REASONS as ReadonlyArray<string>).includes(verdict.reason)
        ? verdict.reason
        : "evidence-malformed",
      detail: verdict.detail,
    }
  }

  const view = materialise(records)
  const itemIds: string[] = []
  for (const record of verdict.records) {
    if (!itemIds.includes(record.item)) itemIds.push(record.item)
  }
  const sourceText = sources
    .map((id) => {
      const row = rows.find((candidate) => candidate.id === id)
      return row === undefined ? "" : textOf(row.raw) ?? ""
    })
    .join("\n")
  const replacement: LedgerReplacement = renderReplacement({
    mode: "summary",
    view,
    itemIds,
    sourceText,
    sourceRef: verdict.span,
    handle: `row:${sources[0] ?? ""}`,
    maxChars: 4 * bound,
  })
  if (replacement.fallback || replacement.missing.length > 0) {
    return {
      kind: "fallback",
      stage: "renderer",
      reason: "evidence-malformed",
      detail:
        replacement.missing.length > 0
          ? `the resolver accepted records the view does not hold: ${replacement.missing.join(", ")}`
          : "the renderer found none of the resolved items in the view",
    }
  }
  return {
    kind: "resolved",
    text: replacement.text,
    span: verdict.span,
    turns: verdict.turns,
    refs: verdict.records.map((record) => record.ref),
    head: replacement.head,
    chars: replacement.text.length,
  }
}
