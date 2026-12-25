// The ledger adapter: the one boundary between canonical ledger records and the
// semantic text a projection carries.
//
// Run: bun checks/ledger-adapter.ts
//
// Three properties hold this module together.
//
// It is pure. Nothing here reads a byte from disk, opens a socket or calls a model:
// records arrive as plain objects and text leaves as a string.
// `tools/ledger-store.ts` is the only thing that touches the store, so a caller that
// already holds records — a test, a replay, a future wire path — imports this file
// alone and needs no filesystem at all. The import direction is the rule that keeps it
// true: the store module imports its record type from here, never the reverse.
//
// Epistemic status is derived, never upgraded. The ledger records who said what and
// when; it carries no verification field. So each record type maps to the strongest
// claim it can honestly support: a `note` is prose somebody wrote and stays hedged, a
// `finding` is an assertion the ledger attributes to an actor and a seq and stays an
// assertion however often it is rendered — even when it cites a digested artifact,
// because the digest fixes the bytes and says nothing about the sentence, a `decision`
// that names the seq it replaces is a correction and names that seq, and only an
// `evidence` record with a full sha256 reads as verified. A record type this module
// does not know renders as `unknown` with its literal tag preserved rather than being
// folded into a neighbouring category.
//
// The differential is mechanical. Given the snapshot materialised at the last
// checkpoint, additions are records the snapshot did not hold (by seq *and* hash, since
// a rewritten record is not the one it replaced), supersessions are decisions naming an
// earlier decision seq that was already materialised, and invalidations are the
// operational facts the snapshot stated that no longer hold — an item that vanished, an
// item whose status moved. Nothing is inferred from prose: a correction is recognised
// only because `data.supersedes` names a positive integer seq.

/** One canonical ledger record, as `scripts/ledger.ts` writes it. */
export interface LedgerRecord {
  readonly seq: number
  readonly ts: string
  readonly actor: string
  readonly item: string
  readonly type: string
  readonly prev: string | null
  readonly data: Readonly<Record<string, unknown>>
  readonly hash: string
}

/** A record the reader refused, and why. A refusal is always reported, never a skip. */
export interface StoreDiagnostic {
  readonly code:
    | "unreadable-store"
    | "malformed-json"
    | "torn-tail"
    | "malformed-record"
    | "duplicate-seq"
    | "sequence-gap"
  readonly message: string
  /** 1-based line in the store file, when the problem belongs to one line. */
  readonly line: number | null
  /** Record seq, when the line was readable enough to carry one. */
  readonly seq: number | null
}

/** What a record can honestly be said to be. */
export type EpistemicStatus =
  | "hedged"
  | "asserted"
  | "verified"
  | "decided"
  | "corrected"
  | "operational"
  | "blocked"
  | "unknown"

export interface EvidencePointer {
  readonly path: string
  readonly sha256: string | null
}

export interface EpistemicReading {
  readonly status: EpistemicStatus
  /** The record type exactly as written, even when this module does not know it. */
  readonly tag: string
  /** The record's own semantic body, or null when it only mutates operational state. */
  readonly text: string | null
  /** The seq this record corrects, when it names one. */
  readonly corrects: number | null
  /** The artifact the record points at, with its digest when the record carried one. */
  readonly evidence: EvidencePointer | null
}

export type ItemStatus = "open" | "blocked" | "done" | "abandoned" | "unknown"

export interface LedgerItem {
  readonly id: string
  readonly status: ItemStatus
  readonly lastSeq: number
  readonly lastTs: string
  readonly actor: string
  readonly path: string | null
  readonly blocker: string | null
  /** The meaning-bearing record this line states. */
  readonly reading: EpistemicReading
  readonly readingSeq: number
  readonly readingActor: string
  readonly readingTs: string
  /** Seqs of every decision recorded for the item, in order. */
  readonly decisions: ReadonlyArray<number>
}

export interface RecordIdentity {
  readonly seq: number
  readonly hash: string
}

export interface LedgerView {
  /** Highest seq read; 0 for an empty store. */
  readonly head: number
  /** Items in id order. */
  readonly items: ReadonlyArray<LedgerItem>
  /** Record identities in seq order: enough to tell an addition from a record seen before. */
  readonly records: ReadonlyArray<RecordIdentity>
}

/** The state materialised at a checkpoint. Plain data: it survives a JSON round trip. */
export interface LedgerSnapshot {
  readonly head: number
  readonly records: ReadonlyArray<RecordIdentity>
  readonly items: ReadonlyArray<{
    readonly id: string
    readonly status: ItemStatus
    readonly lastSeq: number
    readonly decisions: ReadonlyArray<number>
  }>
}

export interface DiffLine {
  readonly kind: "added" | "superseded" | "invalidated"
  readonly text: string
}

/** Every record type `scripts/ledger.ts` can write. Exported so a check can prove the
 * status table covers the whole vocabulary rather than the subset one store happens to
 * contain. */
export const KNOWN_RECORD_TYPES: ReadonlyArray<string> = [
  "claim",
  "renew",
  "note",
  "finding",
  "decision",
  "evidence",
  "block",
  "unblock",
  "release",
  "done",
  "abandon",
]

const SHA256_HEX = /^[0-9a-f]{64}$/
/** One zero-width space after a `<` that could begin a checkpoint delimiter — the same
 * transform `plugin/projection.ts:74` applies, restated rather than imported because
 * this module must not depend on the shim. */
const ZERO_WIDTH = "\u200b"
const DELIMITER = /<(\s*\/?\s*conversation\s*-?\s*checkpoint)/gi

/** Deterministic for identical input, and idempotent: a second pass adds nothing. */
export function neutraliseDelimiters(text: string): string {
  return text.replace(DELIMITER, (_match, tail: string) => `<${ZERO_WIDTH}${tail}`)
}

function textField(data: Readonly<Record<string, unknown>>, key: string): string | null {
  const value = data[key]
  return typeof value === "string" && value.length > 0 ? value : null
}

function numberField(data: Readonly<Record<string, unknown>>, key: string): number | null {
  const value = data[key]
  return typeof value === "number" && Number.isInteger(value) ? value : null
}

function digestOf(value: unknown): string | null {
  return typeof value === "string" && SHA256_HEX.test(value) ? value : null
}

/** The evidence pointer a record carries, in either shape the writer produces: a
 * `finding`'s nested `data.evidence`, and an `evidence` record's own
 * `data.path`/`data.sha256`. A pointer with no path is no pointer. */
export function evidenceOf(record: LedgerRecord): EvidencePointer | null {
  if (record.type === "evidence") {
    const path = textField(record.data, "path")
    return path === null ? null : { path, sha256: digestOf(record.data.sha256) }
  }
  const nested = record.data.evidence
  if (!nested || typeof nested !== "object" || Array.isArray(nested)) return null
  const fields = nested as Record<string, unknown>
  const path = textField(fields, "path")
  return path === null ? null : { path, sha256: digestOf(fields.sha256) }
}

/**
 * Map one record onto the strongest statement it can honestly support.
 *
 * The mapping is total: an unrecognised `type` yields `unknown` with `tag` holding the
 * literal the store wrote, so a future vocabulary shows up as itself instead of being
 * absorbed into a category it does not belong to.
 */
export function deriveEpistemicStatus(record: LedgerRecord): EpistemicReading {
  const tag = record.type
  const evidence = evidenceOf(record)
  const base = { tag, evidence } as const

  switch (tag) {
    case "claim":
      return { ...base, status: "operational", text: null, corrects: null }
    case "renew": {
      const seconds = numberField(record.data, "lease_seconds")
      return {
        ...base,
        status: "operational",
        text: seconds === null ? null : `lease renewed ${seconds}s`,
        corrects: null,
      }
    }
    case "release": {
      const handoff = textField(record.data, "handoff")
      const broke = record.data.break === true
      return {
        ...base,
        status: "operational",
        text: handoff === null ? (broke ? "released (break)" : null) : `handoff: ${handoff}`,
        corrects: null,
      }
    }
    case "unblock": {
      const note = textField(record.data, "note")
      return { ...base, status: "operational", text: note === null ? null : `unblocked: ${note}`, corrects: null }
    }
    case "done": {
      const summary = textField(record.data, "summary")
      return { ...base, status: "operational", text: summary === null ? null : `done: ${summary}`, corrects: null }
    }
    case "abandon": {
      const reason = textField(record.data, "reason")
      return { ...base, status: "operational", text: reason === null ? null : `abandoned: ${reason}`, corrects: null }
    }
    // Prose somebody wrote. No digest, no reviewer, no verification: hedged.
    case "note":
      return { ...base, status: "hedged", text: textField(record.data, "text"), corrects: null }
    // A claim the ledger attributes to an actor and a seq. An evidence pointer digests
    // the artifact, not the sentence, so the sentence stays an assertion.
    case "finding":
      return { ...base, status: "asserted", text: textField(record.data, "summary"), corrects: null }
    case "decision": {
      const supersedes = numberField(record.data, "supersedes")
      const corrects = supersedes !== null && supersedes > 0 ? supersedes : null
      return {
        ...base,
        status: corrects === null ? "decided" : "corrected",
        text: textField(record.data, "decision"),
        corrects,
      }
    }
    // The one record type whose digest can make anything read as verified: it points at
    // bytes and carries the hash that fixes them. Without the hash it is a pointer only.
    case "evidence":
      return {
        ...base,
        status: evidence !== null && evidence.sha256 !== null ? "verified" : "asserted",
        text: evidence === null ? null : `${textField(record.data, "kind") ?? "evidence"}: ${evidence.path}`,
        corrects: null,
      }
    case "block":
      return { ...base, status: "blocked", text: textField(record.data, "reason"), corrects: null }
    default:
      return { ...base, status: "unknown", text: null, corrects: null }
  }
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

interface MutableItem {
  id: string
  status: ItemStatus
  lastSeq: number
  lastTs: string
  actor: string
  path: string | null
  blocker: string | null
  reading: EpistemicReading
  readingSeq: number
  readingActor: string
  readingTs: string
  decisions: number[]
}

function newItem(id: string): MutableItem {
  return {
    id,
    status: "unknown",
    lastSeq: 0,
    lastTs: "",
    actor: "",
    path: null,
    blocker: null,
    reading: { status: "unknown", tag: "", text: null, corrects: null, evidence: null },
    readingSeq: 0,
    readingActor: "",
    readingTs: "",
    decisions: [],
  }
}

/** Whether a reading says something beyond "this record exists". */
function carriesMeaning(record: LedgerRecord, reading: EpistemicReading): boolean {
  return reading.text !== null || reading.corrects !== null || record.type === "evidence"
}

/**
 * Fold records into one view per item.
 *
 * Only the transitions the store's own writer can produce are applied, so a record a
 * valid store could not hold (a claim after `done`) moves nothing. This is a reading of
 * what is written, never a repair of it.
 */
export function materialise(records: ReadonlyArray<LedgerRecord>): LedgerView {
  const items = new Map<string, MutableItem>()
  let head = 0

  for (const record of records) {
    const item = items.get(record.item) ?? newItem(record.item)
    const reading = deriveEpistemicStatus(record)
    item.lastSeq = record.seq
    item.lastTs = record.ts
    item.actor = record.actor
    if (record.seq > head) head = record.seq

    switch (record.type) {
      case "claim": {
        const path = textField(record.data, "path")
        if (path !== null) item.path = path
        if (item.status !== "blocked" && item.status !== "done" && item.status !== "abandoned") {
          item.status = "open"
        }
        break
      }
      case "release":
        item.path = null
        break
      case "block":
        item.status = "blocked"
        item.blocker = textField(record.data, "reason")
        break
      case "unblock":
        if (item.status === "blocked") item.status = "open"
        item.blocker = null
        break
      case "done":
        item.status = "done"
        item.path = null
        break
      case "abandon":
        item.status = "abandoned"
        item.path = null
        break
      default:
        // note, finding, decision, evidence and any type this module does not know:
        // they carry meaning but move no operational state on their own.
        break
    }

    if (record.type === "decision") item.decisions.push(record.seq)

    if (carriesMeaning(record, reading) || item.readingSeq === 0) {
      item.reading = reading
      item.readingSeq = record.seq
      item.readingActor = record.actor
      item.readingTs = record.ts
    }

    items.set(record.item, item)
  }

  const ordered = [...items.values()].sort((a, b) => compareText(a.id, b.id))
  return {
    head,
    items: ordered.map((item) => ({
      id: item.id,
      status: item.status,
      lastSeq: item.lastSeq,
      lastTs: item.lastTs,
      actor: item.actor,
      path: item.path,
      blocker: item.blocker,
      reading: item.reading,
      readingSeq: item.readingSeq,
      readingActor: item.readingActor,
      readingTs: item.readingTs,
      decisions: item.decisions,
    })),
    records: records.map((record) => ({ seq: record.seq, hash: record.hash })),
  }
}

/** The snapshot to materialise at a checkpoint: plain data, JSON-safe. */
export function snapshotOf(view: LedgerView): LedgerSnapshot {
  return {
    head: view.head,
    records: view.records.map((record) => ({ seq: record.seq, hash: record.hash })),
    items: view.items.map((item) => ({
      id: item.id,
      status: item.status,
      lastSeq: item.lastSeq,
      decisions: item.decisions,
    })),
  }
}

/** Quote so a rendered line stays one line, and so it splits unambiguously outside quotes. */
export function quote(value: string): string {
  const escaped = value
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\r/g, "\\r")
    .replace(/\n/g, "\\n")
    .replace(/\t/g, "\\t")
  return `"${escaped}"`
}

/**
 * Diff the state materialised at the last checkpoint against the records now.
 *
 * Three classes, each line naming the record it rests on, in a fixed order — additions
 * by seq, supersessions by seq, invalidations by item then seq — so identical inputs
 * give byte-identical output:
 *   added        a record the snapshot did not hold
 *   superseded   a decision naming an earlier decision seq the snapshot had materialised
 *   invalidated  a materialised fact that no longer holds: an item whose status moved,
 *                an item the view no longer carries, a decision a later one replaced
 */
export function diffCheckpoints(
  previous: LedgerSnapshot,
  records: ReadonlyArray<LedgerRecord>,
): DiffLine[] {
  const view = materialise(records)
  // Identity is the (seq, hash) pair, not the seq alone: a store whose record at a seq is
  // not the record the snapshot materialised — rewritten, or replaced — did not hold that
  // record, so it is an addition. The adapter reads what is written and never assumes the
  // store is append-only because the writer is.
  const seenPairs = new Set(previous.records.map((record) => `${record.seq}:${record.hash}`))
  const knownSeqs = new Set(previous.records.map((record) => record.seq))
  const additions = [...records]
    .filter((record) => !seenPairs.has(`${record.seq}:${record.hash}`))
    .sort((a, b) => a.seq - b.seq)

  const added: DiffLine[] = additions.map((record) => {
    const reading = deriveEpistemicStatus(record)
    const parts = [
      `added seq=${record.seq}`,
      `item=${record.item}`,
      `epistemic=${reading.status}`,
      `type=${quote(reading.tag)}`,
    ]
    if (reading.text !== null) parts.push(`text=${quote(reading.text)}`)
    if (reading.corrects !== null) parts.push(`corrects=seq=${reading.corrects}`)
    if (reading.evidence !== null) {
      parts.push(`evidence=${quote(reading.evidence.path)}`)
      parts.push(`sha256=${reading.evidence.sha256 ?? "unrecorded"}`)
    }
    parts.push(`ref=${record.item}#${record.seq}`)
    parts.push(`src=${record.actor}`)
    parts.push(`at=${record.ts}`)
    return { kind: "added" as const, text: parts.join(" ") }
  })

  // A decision supersedes an earlier one only when the snapshot had already
  // materialised that earlier decision: replacing something the reader never showed is
  // not a checkpoint differential.
  const materialisedDecisions = new Set(previous.items.flatMap((item) => item.decisions))
  const superseded: DiffLine[] = []
  for (const record of additions) {
    if (record.type !== "decision") continue
    const reading = deriveEpistemicStatus(record)
    if (reading.corrects === null) continue
    if (!knownSeqs.has(reading.corrects) || !materialisedDecisions.has(reading.corrects)) continue
    superseded.push({
      kind: "superseded",
      text: `superseded seq=${reading.corrects} by=seq=${record.seq} item=${record.item} ref=${record.item}#${record.seq}`,
    })
  }

  // Invalidation is about operational state the snapshot stated and the store no longer
  // supports: an item that vanished, and an item whose status moved. A replaced decision
  // is a supersession and is reported there, not twice.
  const invalidated: DiffLine[] = []
  const currentItems = new Map(view.items.map((item) => [item.id, item]))
  for (const before of previous.items) {
    const now = currentItems.get(before.id)
    if (now === undefined) {
      invalidated.push({
        kind: "invalidated",
        text: `invalidated item=${before.id} reason=absent status=${before.status} ref=${before.id}#${before.lastSeq}`,
      })
      continue
    }
    if (now.status !== before.status) {
      invalidated.push({
        kind: "invalidated",
        text: `invalidated item=${before.id} reason=status status=${before.status}->${now.status} by=seq=${now.lastSeq} ref=${before.id}#${now.lastSeq}`,
      })
    }
  }
  invalidated.sort((a, b) => compareText(a.text, b.text))

  return [...added, ...superseded, ...invalidated]
}

export interface RenderInput {
  readonly records: ReadonlyArray<LedgerRecord>
  readonly diagnostics?: ReadonlyArray<StoreDiagnostic>
  readonly previous?: LedgerSnapshot
}

/** One line per item: status, epistemic reading, record id and provenance, inline.
 *
 * Provenance is not decoration: a sentence in a projection is only citable if the record
 * it came from travels with it. So the line names the record the status rests on
 * (`last=<item>#<seq>`) and the record the stated text came from
 * (`ref=<item>#<seq>`), each with the actor and timestamp that wrote it. */
export function renderItem(item: LedgerItem): string {
  const parts = [
    `item=${item.id}`,
    `status=${item.status}`,
    `epistemic=${item.reading.status}`,
    `type=${quote(item.reading.tag === "" ? "unknown" : item.reading.tag)}`,
  ]
  if (item.reading.text !== null) parts.push(`text=${quote(item.reading.text)}`)
  if (item.reading.corrects !== null) parts.push(`corrects=seq=${item.reading.corrects}`)
  if (item.reading.evidence !== null) {
    parts.push(`evidence=${quote(item.reading.evidence.path)}`)
    parts.push(`sha256=${item.reading.evidence.sha256 ?? "unrecorded"}`)
  }
  parts.push(`ref=${item.id}#${item.readingSeq}`)
  parts.push(`src=${item.readingActor}`)
  parts.push(`at=${item.readingTs}`)
  parts.push(`last=${item.id}#${item.lastSeq}`)
  if (item.path !== null) parts.push(`path=${quote(item.path)}`)
  if (item.blocker !== null) parts.push(`blocker=${quote(item.blocker)}`)
  return parts.join(" ")
}

/**
 * Canonical semantic text: a header, one line per item in id order, the reader's
 * diagnostics, and — when a previous snapshot is supplied — the differential since that
 * checkpoint.
 *
 * The whole result is delimiter-neutralised, so nothing a record carried can close the
 * projection's checkpoint frame. No trailing newline: the caller decides where it lands.
 */
export function renderCanonical(input: RenderInput): string {
  const view = materialise(input.records)
  const lines: string[] = [
    `ledger head=${view.head} items=${view.items.length} records=${view.records.length}`,
  ]
  for (const item of view.items) lines.push(renderItem(item))

  const diagnostics = [...(input.diagnostics ?? [])].sort(
    (a, b) => (a.line ?? 0) - (b.line ?? 0) || compareText(a.code, b.code),
  )
  if (diagnostics.length === 0) {
    lines.push("diagnostics none")
  } else {
    lines.push(`diagnostics count=${diagnostics.length}`)
    for (const diagnostic of diagnostics) {
      const where = diagnostic.line === null ? "" : ` line=${diagnostic.line}`
      lines.push(`refused${where} code=${diagnostic.code} message=${quote(diagnostic.message)}`)
    }
  }

  if (input.previous !== undefined) {
    const diff = diffCheckpoints(input.previous, input.records)
    lines.push(`delta head=${input.previous.head}->${view.head} count=${diff.length}`)
    for (const line of diff) lines.push(line.text)
  }

  return neutraliseDelimiters(lines.join("\n"))
}
