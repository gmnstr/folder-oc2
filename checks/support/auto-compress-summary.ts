// What the auto-compression seam did in one replay run, folded from the plugin's
// own event log.
//
// Run by `checks/support/replay-prod.ts`, which writes the result into
// `summary.json`; read by `checks/ledger-replay.ts`, which reports it per arm.
//
// The seam either replaces a fold's summariser call with a ledger rendering or
// falls back to the summariser and names why. Two of the numbers below are
// structural rather than dynamic, and they bound what the seam can ever save: how
// many proposals were a single section (the unit one ledger replacement covers) and
// which guard refused the rest. They are computed here, once, from the `auto_fold`
// events the plugin appended, so the engine's summary and the replay's report
// cannot disagree about them.

/** One `auto_fold` line's `detail`, as `noteAutoFold` writes it. */
export interface AutoFoldSummary {
  /** `auto_fold` lines seen. */
  readonly events: number
  /** Fold attempts the seam looked at; one per fold proposal. */
  readonly proposals: number
  /** Proposals the ledger replaced (activation). */
  readonly resolved: number
  /** Proposals whose replacement was committed (`saved === 1`). */
  readonly saved: number
  readonly committed: number
  readonly abandoned: number
  readonly unresolved: number
  /** Rows the proposals covered, summed. */
  readonly rows: number
  /** Estimated tokens of the replacements the ledger wrote, summed — tokens the
   *  summariser was not asked for. Zero when nothing resolved. */
  readonly tokens: number
  readonly chars: number
  /** Proposals whose `sections` was 0 (a rollup) or 1 (one checkpoint). */
  readonly single_section: number
  /** `single_section / proposals`, or null when there was no proposal. */
  readonly single_section_share: number | null
  /** Histogram of `sections` per proposal, keyed by the decimal count. */
  readonly sections: Readonly<Record<string, number>>
  /** Histogram of the fallback stage (`span-facts`, `store`, `resolver`, `renderer`). */
  readonly stages: Readonly<Record<string, number>>
  /** Histogram of the refusal: a `FALLBACK_REASONS` member or a host-side token. */
  readonly fallback: Readonly<Record<string, number>>
}

function bump(into: Record<string, number>, key: unknown): void {
  const name = typeof key === "string" && key.length > 0 ? key : "unnamed"
  into[name] = (into[name] ?? 0) + 1
}

function count(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0
}

export function summariseAutoFold(lines: ReadonlyArray<unknown>): AutoFoldSummary {
  const sections: Record<string, number> = {}
  const stages: Record<string, number> = {}
  const fallback: Record<string, number> = {}
  let events = 0
  let proposals = 0
  let resolved = 0
  let saved = 0
  let committed = 0
  let abandoned = 0
  let unresolved = 0
  let rows = 0
  let tokens = 0
  let chars = 0
  let single = 0
  for (const line of lines) {
    if (line === null || typeof line !== "object") continue
    const entry = line as { kind?: unknown; detail?: unknown }
    if (entry.kind !== "auto_fold") continue
    events += 1
    if (entry.detail === null || typeof entry.detail !== "object") continue
    const note = entry.detail as Record<string, unknown>
    proposals += 1
    const units = count(note.sections)
    bump(sections, String(units))
    if (units <= 1) single += 1
    if (note.decision === "resolved") {
      resolved += 1
      tokens += count(note.tokens)
      chars += count(note.chars)
    } else {
      bump(stages, note.stage)
      bump(fallback, note.reason)
    }
    rows += count(note.rows)
    if (note.saved === 1) saved += 1
    if (note.outcome === "committed") committed += 1
    else if (note.outcome === "abandoned") abandoned += 1
    else if (note.outcome === "unresolved") unresolved += 1
  }
  return {
    events,
    proposals,
    resolved,
    saved,
    committed,
    abandoned,
    unresolved,
    rows,
    tokens,
    chars,
    single_section: single,
    single_section_share: proposals === 0 ? null : single / proposals,
    sections,
    stages,
    fallback,
  }
}
