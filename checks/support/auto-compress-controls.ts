// The three refusals that are unique to auto-compression, each paired with a positive
// so none passes vacuously.
//
// Run by `checks/ledger-replay.ts` before any arm is graded; a control that escapes
// stops the run.
//
// The summariser may only be skipped when the ledger already holds every covered
// row's finding. A replacement that drops a row the ledger does not cover would
// delete work silently; one that keeps a claim the ledger corrected would freeze a
// superseded statement as current. Both questions are decided by `resolveAutoCompress`
// before any text is written, so both are tested here through `ledgerFold` — the same
// seam `plugin/index.ts` calls — with the same fixture store the arms are given.

import { type FoldProposal, type FoldRow, ledgerFold } from "../../plugin/ledger-fold.ts"
import type { LedgerRecord } from "../../tools/ledger-adapter.ts"

export interface SeamControl {
  readonly name: string
  readonly rejected: boolean
  /** The refusal's stage and reason, or what was written instead. */
  readonly detail: string
}

export interface SeamPositive {
  readonly name: string
  readonly accepted: boolean
  readonly detail: string
}

export interface SeamControls {
  readonly ok: boolean
  readonly controls: ReadonlyArray<SeamControl>
  readonly positives: ReadonlyArray<SeamPositive>
  readonly detail: string
}

const SPAN = "msg_00001u..msg_00004a"

/** What the daemon states for a fold that covers the whole span and clears the
 *  floor: only `uncovered` varies between the controls. */
function stated(uncovered: ReadonlyArray<string>): Record<string, unknown> {
  return {
    span: SPAN,
    turns: 4,
    uncovered: { observed: uncovered },
    links: {
      unobservable:
        "the daemon does not read the ledger store: which records these rows cite is the host's reading",
    },
    tail: { observed: "clear" },
    floor: { observed: "clear" },
  }
}

function proposal(rows: ReadonlyArray<FoldRow>, facts: Record<string, unknown>): FoldProposal {
  return { sources: rows.map((row) => row.id), bound_tokens: 500, span_facts: facts }
}

interface Attempt {
  readonly resolved: boolean
  readonly stage: string | null
  readonly reason: string | null
  readonly detail: string
}

function attempt(
  rows: ReadonlyArray<FoldRow>,
  facts: Record<string, unknown>,
  records: ReadonlyArray<LedgerRecord>,
): Attempt {
  const decision = ledgerFold(proposal(rows, facts), rows, records)
  if (decision.kind === "resolved") {
    return {
      resolved: true,
      stage: null,
      reason: null,
      detail: `wrote ${decision.chars} chars from ${decision.refs.length} record(s) at head=${decision.head}`,
    }
  }
  return {
    resolved: false,
    stage: decision.stage,
    reason: decision.reason,
    detail: decision.detail,
  }
}

/** The first record in the store that corrects an earlier one. */
function findSupersession(
  records: ReadonlyArray<LedgerRecord>,
): { readonly by: LedgerRecord; readonly of: number } | null {
  for (const record of records) {
    const target = record.data.supersedes
    if (typeof target === "number" && Number.isSafeInteger(target) && target > 0) {
      return { by: record, of: target }
    }
  }
  return null
}

/** Each item's newest record — the only seq the resolver treats as current. */
function heads(records: ReadonlyArray<LedgerRecord>): ReadonlyArray<LedgerRecord> {
  const latest = new Map<string, LedgerRecord>()
  for (const record of records) {
    const seen = latest.get(record.item)
    if (seen === undefined || record.seq > seen.seq) latest.set(record.item, record)
  }
  return [...latest.values()]
}

/** The row text a transcript would carry for a cited record: the record's own body,
 *  then the citation form `ledger-fold` recognises. Both spellings are read by the
 *  seam, so `token` lets a positive exercise each one. */
function report(record: LedgerRecord, token: "ref" | "last" = "ref"): string {
  const body = record.data.summary ?? record.data.decision
  const text = typeof body === "string" && body.length > 0 ? body : `${record.item} is ${record.type}`
  return `${text} (${token}=${record.item}#${record.seq})`
}

function span(texts: ReadonlyArray<string>): ReadonlyArray<FoldRow> {
  const ids = ["msg_00001u", "msg_00004a"]
  return texts.map((text, at) => ({
    id: ids[at] ?? `msg_0000${at}x`,
    raw: { type: at === 0 ? "user" : "assistant", text },
  }))
}

export function autoCompressSelfTest(records: ReadonlyArray<LedgerRecord>): SeamControls {
  const correction = findSupersession(records)
  if (correction === null) {
    return {
      ok: false,
      controls: [],
      positives: [],
      detail: "the store carries no supersession, so the superseded-citation control cannot be built",
    }
  }
  const current = heads(records).find(
    (record) => record.item === correction.by.item && record.seq === correction.by.seq,
  )
  if (current === undefined) {
    return {
      ok: false,
      controls: [],
      positives: [],
      detail: `record ${correction.by.item}#${correction.by.seq} supersedes ${correction.of} but is not that item's head`,
    }
  }

  // The corrected item is usually still open — its head is a decision, and no
  // `done` closes it — so a span that covers it is refused as active work before
  // the citation is even weighed. That refusal is the third control, and it is
  // also why the positives cite a settled item instead of the corrected one.
  const settled = heads(records).find((record) => record.type === "done")
  if (settled === undefined) {
    return {
      ok: false,
      controls: [],
      positives: [],
      detail: "the store holds no item closed by a done record, so no positive can resolve",
    }
  }

  const refCite = span([report(settled), "the span closed without a further claim"])
  const byRef = attempt(refCite, stated([]), records)
  const byLast = attempt(
    span([report(settled, "last"), "the span closed without a further claim"]),
    stated([]),
    records,
  )
  const positives: SeamPositive[] = [
    {
      name: `a clean span that cites a settled item (${settled.item}#${settled.seq}) resolves`,
      accepted: byRef.resolved,
      detail: byRef.detail,
    },
    {
      name: `the same span resolves through the last= token (${settled.item}#${settled.seq})`,
      accepted: byLast.resolved,
      detail: byLast.detail,
    },
  ]

  const uncovered = attempt(refCite, stated(["row:msg_00002u"]), records)
  const controls: SeamControl[] = [
    {
      name: "a projection that drops an uncovered span row is refused",
      rejected: !uncovered.resolved && uncovered.reason === "uncovered-span",
      detail: uncovered.resolved ? "it was written" : `${uncovered.stage}/${uncovered.reason}: ${uncovered.detail}`,
    },
  ]

  const stale = span([
    `${correction.by.item} previously read as it does at #${correction.of} (ref=${correction.by.item}#${correction.of})`,
    "the span closed without a further claim",
  ])
  const corrected = attempt(stale, stated([]), records)
  controls.push({
    name: "a projection that presents a superseded claim as current is refused",
    rejected: !corrected.resolved && corrected.reason === "superseded-record",
    detail: corrected.resolved
      ? "it was written"
      : `${corrected.stage}/${corrected.reason}: ${corrected.detail}`,
  })

  const active = attempt(
    span([report(current), "the span closed without a further claim"]),
    stated([]),
    records,
  )
  controls.push({
    name: `a projection that covers an open item (${current.item}#${current.seq}) is refused`,
    rejected: !active.resolved && active.reason === "active-work-in-span",
    detail: active.resolved ? "it was written" : `${active.stage}/${active.reason}: ${active.detail}`,
  })

  const escaped = controls.filter((control) => !control.rejected)
  const refusedPositive = positives.filter((positive) => !positive.accepted)
  const ok = controls.length === 3 && positives.length === 2 && escaped.length === 0 && refusedPositive.length === 0
  const detail =
    ok
      ? "all three seam refusals fired, and both clean spans resolved"
      : [
          escaped.length > 0 ? `${escaped.length} control(s) escaped` : "",
          refusedPositive.length > 0 ? `${refusedPositive.length} positive(s) were refused` : "",
          controls.length !== 3 || positives.length !== 2
            ? `controls=${controls.length} positives=${positives.length}`
            : "",
        ]
          .filter((part) => part.length > 0)
          .join("; ")
  return { ok, controls, positives, detail }
}
