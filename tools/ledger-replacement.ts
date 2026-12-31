// The ledger replacement renderer: the deterministic text that stands in for a span
// when the ledger can say what the span contained.
//
// Run: bun checks/ledger-replacement.ts
//
// Two shapes, one input. A `summary` is spliced into the normal fold path, so it obeys
// the kernel's summary rules: non-blank, distinct from the text it stands in for, within
// the bound the caller was given, and free of anything that could close the checkpoint
// frame. A `marker` is the daemon's withheld-exchange record: the same ledger-backed
// lines, the same pointer at the rendered head, plus the verbatim `expand` handle that
// returns the original rows.
//
// The module is pure in the direction the adapter established. It imports the adapter and
// nothing else: records arrive inside a `LedgerView`, text leaves as a string, and no
// clock, socket, model or file is consulted. `renderItem` is reused rather than restated,
// because the adapter's one job is to decide how a record reads — an epistemic status and
// its provenance — and a second rendering here would be a second authority on honesty.
//
// Determinism: the only ordering is the adapter's item order (ids compared as code units,
// the same comparison `materialise` sorts by), and an item's current state is the reading
// `materialise` folded, which is its highest-seq meaning-carrying record. Decisions are
// therefore represented by exactly one thing: the item's current reading. A decision that
// names the seq it replaces shows up as `epistemic=corrected corrects=seq=N`, and the
// superseded sentence is not rendered at all — the ledger's current state replaces it.
//
// Provenance: every line carries `item=<id>`, `ref=<id>#<seq>` and `hash=<record hash>`,
// so a sentence in a replacement can be traced to the record that produced it without
// reading the ledger back. The hash is the record hash, never an artifact digest; the
// adapter already renders an evidence record's artifact digest as `sha256=` on the same
// line, and conflating the two keys would make one line mean two things.

import {
  type LedgerItem,
  type LedgerView,
  neutraliseDelimiters,
  renderItem,
} from "./ledger-adapter"

/** The two replacement shapes the spec allows. */
export type ReplacementMode = "summary" | "marker"

export interface ReplacementRequest {
  /** `summary` is folded; `marker` stands where the daemon withheld rows. */
  readonly mode: ReplacementMode
  /** The canonical view the replacement must reflect — never a stale copy. */
  readonly view: LedgerView
  /** Ledger item ids the span is linked to. Order and duplicates are ignored. */
  readonly itemIds: ReadonlyArray<string>
  /** The span text this replacement stands in for. Used only for the distinctness rule. */
  readonly sourceText: string
  /** How the span is named to a reader, e.g. `rows 41-58` or `blk:12`. */
  readonly sourceRef: string
  /** The verbatim `expand` handle for the original rows (marker mode prints it). */
  readonly handle: string
  /**
   * The summary bound in characters, as the caller received it. Omitted means no budget
   * is enforced; a caller committing through the kernel should always pass the bound it
   * was given. Item lines are dropped whole, never cut mid-line.
   */
  readonly maxChars?: number
}

export interface LedgerReplacement {
  readonly mode: ReplacementMode
  /** Non-blank, delimiter-neutralised, and never equal to `sourceText`. */
  readonly text: string
  readonly head: number
  /** Linked ids present in the view, in canonical item order. */
  readonly itemIds: ReadonlyArray<string>
  /** The subset of `itemIds` whose line the budget allowed into `text`. */
  readonly rendered: ReadonlyArray<string>
  /** Linked ids the view does not hold at all, sorted. */
  readonly missing: ReadonlyArray<string>
  /** True when no linked id resolved: the text is the header-only legal fallback. */
  readonly fallback: boolean
}

/** Conservative character floor: ~1000 tokens at the four characters per token the
 * kernel's bound arithmetic assumes, below the repo's `summary_max_tokens: 4000`. */
export const DEFAULT_MAX_CHARS = 4_000

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

/** The record hash for a seq, as the view carries it. */
function hashOf(view: LedgerView, seq: number): string {
  for (const record of view.records) if (record.seq === seq) return record.hash
  return "unrecorded"
}

function itemLine(view: LedgerView, item: LedgerItem): string {
  return `- ${renderItem(item)} hash=${hashOf(view, item.readingSeq)}`
}

function compose(
  request: ReplacementRequest,
  view: LedgerView,
  lines: ReadonlyArray<string>,
  omitted: number,
  missing: ReadonlyArray<string>,
  fallback: boolean,
): string {
  const { mode, sourceRef, handle } = request
  const body: string[] = []
  if (mode === "summary") {
    body.push(`ledger head=${view.head} items=${view.items.length} records=${view.records.length}`)
    body.push(
      fallback
        ? `[ledger summary] stands in for ${sourceRef}; no linked ledger item is recorded at head=${view.head}.`
        : `[ledger summary] stands in for ${sourceRef}; the linked items read as follows at head=${view.head}:`,
    )
  } else {
    body.push(`[withheld] ${sourceRef} withheld without condensing; ledger head=${view.head} holds its current state`)
    if (fallback) body.push(`no linked ledger item is recorded at head=${view.head}.`)
  }
  body.push(...lines)
  if (omitted > 0) {
    body.push(`+${omitted} more linked item${omitted === 1 ? "" : "s"}: ledger head=${view.head} holds their current state`)
  }
  if (missing.length > 0) {
    body.push(`not recorded at ledger head=${view.head}: ${missing.join(", ")}`)
  }
  if (mode === "marker") body.push(`the original rows are retained: fold_expand({ handle: "${handle}" })`)

  let text = neutraliseDelimiters(body.join("\n"))
  // The one rule the caller cannot see in the lines themselves: a summary that happened
  // to spell itself exactly like the text it replaces would be refused downstream as no
  // replacement at all. The guard is a fixed suffix, so it stays deterministic.
  if (text === request.sourceText) text = neutraliseDelimiters(`${text}\n[ledger-backed replacement]`)
  return text
}

/**
 * Render one replacement. Identical input yields identical bytes.
 *
 * An empty (or wholly unresolved) item list is not an error and never an empty string:
 * the result is the header-only fallback naming the head (and, for a marker, the expand
 * handle), with `fallback: true`. If `maxChars` is below even that floor the floor is
 * still returned — a bound that cannot hold a legal replacement is the caller's problem
 * to notice, not a licence to emit a blank summary.
 */
export function renderReplacement(request: ReplacementRequest): LedgerReplacement {
  const wanted = new Set(request.itemIds.map((id) => String(id)))
  const resolved = request.view.items.filter((item) => wanted.has(item.id))
  const present = new Set(resolved.map((item) => item.id))
  const missing = [...wanted].filter((id) => !present.has(id)).sort(compareText)

  const allLines = resolved.map((item) => itemLine(request.view, item))
  const fallback = resolved.length === 0

  let included = allLines.length
  if (request.maxChars !== undefined) {
    // Whole lines only: drop from the tail until the rendered text fits. Deterministic
    // because canonical order and line content are both fixed.
    while (
      included > 0 &&
      compose(request, request.view, allLines.slice(0, included), allLines.length - included, missing, fallback)
        .length > request.maxChars
    ) {
      included -= 1
    }
  }

  const lines = allLines.slice(0, included)
  const text = compose(request, request.view, lines, allLines.length - included, missing, fallback)
  return {
    mode: request.mode,
    text,
    head: request.view.head,
    itemIds: resolved.map((item) => item.id),
    rendered: resolved.slice(0, included).map((item) => item.id),
    missing,
    fallback,
  }
}
