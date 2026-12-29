/**
 * The shim's half of the event log (WP12, plan C13).
 *
 * One writer per file: the daemon writes `events.jsonl`, this writes
 * `plugin-events.jsonl`, so no locking or interleaving is needed between them.
 * The wire protocol is unchanged — nothing here travels over the daemon pipe.
 *
 * `detail` is structural by construction: counts, token numbers, rule ids,
 * refusal codes, tiers, deficits. Never message text, never a digest body,
 * never a path taken from content. `structural()` enforces that on the way in
 * rather than trusting every call site to remember it.
 *
 * Writes are best effort. A failed append must not change an admission
 * decision or end a turn, but it must not disappear either: the failure count
 * is reported through `status()` instead of thrown.
 */
import { appendFileSync, mkdirSync, openSync, closeSync, readSync, statSync, truncateSync } from "node:fs"
import { join, resolve } from "node:path"

/** What a line records. `unmanaged` is the one outcome that is neither an admission
 * nor a refusal: the daemon was never asked (it could not start, or it died), so the
 * host array was dispatched untended and nothing about the turn was folded, measured
 * or reconciled. Recording it as `admission` would put a turn the daemon never saw in
 * the same column as the turns it decided. */
/** `usage` is the one kind that records a paid call rather than a decision: one line
 * per summariser generation, written where the outcome is known, with sizes and
 * durations only — the prompt and the summary never reach it. */
export type EventKind =
  | "admission"
  | "handoff"
  | "refusal"
  | "calibration"
  | "size_gate"
  | "resync"
  | "unmanaged"
  | "notice"
  | "usage"
  /** One line per delivered checkpoint expectation: the ids the response carries,
   * the deferral the daemon stated, and the fact that the action could not be
   * observed. Telemetry only — no answer is built from it, and the response body
   * is byte-identical whether or not this line is written. */
  | "checkpoint"
  /** One line per fold the host tried to resolve from the ledger before paying a
   * summary model for it (`plugin/ledger-fold.ts`): the decision, the closed reason
   * when it fell back, the replacement's size when it did not, and whether the model
   * was spared. Telemetry only — no commit is built from it, and a fold that resolves
   * from the ledger commits exactly the text the resolver produced either way. */
  | "auto_fold"
  /** One line when a turn reached its wait limit: the fold, whether a request could be sent then, the
   * limit, the time the turn was blocked, and the answer tokens the request had room for. */
  | "wait_limit"
  /** One line when a summary call passed the wait limit and its one duplicate was started: the fold, and
   * how long the first call had run. */
  | "summary_duplicate"
  /** One line when a turn waited for a running detached fold to settle before sending. */
  | "settle_wait"

export interface EventStatus {
  /** Absolute path of the file this writer appends to. */
  readonly path: string
  /** Sequence number of the last line this writer accepted. */
  readonly seq: number
  /** Appends that could not be written since this writer opened. */
  readonly failed: number
}

/** Detail values longer than this are replaced, not truncated into a fragment
 * that could still carry a sentence of message text. */
const MAX_STRING = 120
const MAX_DEPTH = 4
/** The first window read back to recover `seq`. A partial final line is always at
 * the very end, so one window usually holds everything needed and the cost does
 * not grow with the log — but it is a cost bound, not a bound on what may be
 * recovered: `structural` caps a string and a collection separately, so a legal
 * event can be larger than this. */
const TAIL_BYTES = 64 * 1024
/** The largest window recovery will read. Growth stops here rather than reading
 * an arbitrarily large log into memory. A cost bound, not a proven bound on the
 * widest line: `structural` caps one string and one collection, not their
 * composition — a depth-4 nest of 64-wide collections composes to roughly 3.8 GiB,
 * about 972 times this — so a line wider than the window is a case the code below
 * handles, not one these caps rule out. */
const MAX_TAIL_BYTES = 4 * 1024 * 1024

function structuralString(text: string): string {
  // Control characters would not survive a JSONL reader intact; a value this
  // long is prose, which does not belong in an event.
  // eslint-disable-next-line no-control-regex
  const clean = text.replace(/[\u0000-\u001f\u007f]/g, " ")
  return clean.length <= MAX_STRING ? clean : `<${clean.length} chars>`
}

/** How much of a session id survives verbatim. Long enough for the ids the host
 * issues, and stated rather than tuned: an id at most this long is written whole. */
const SESSION_PREFIX = 64

/** The `session` field of an event is the one string a reader correlates log lines
 * on, so it does not go through `structuralString`: replacing a long id with
 * `<200 chars>` would erase the very value that ties the line to a turn. Instead an
 * id past `SESSION_PREFIX` is cut once and stays identifiable — the prefix verbatim,
 * its full length, and a hash of the whole id, so two ids that agree past the cut
 * remain distinct and a line can be matched against an id a caller holds. The result
 * is bounded: 64 + 1 + 10 digits + 1 + 16 hex characters = at most 92 characters,
 * under `MAX_STRING`, whatever the id's length. */
function sessionLabel(session: string): string {
  // Control characters would not survive a JSONL reader intact.
  // eslint-disable-next-line no-control-regex
  const clean = session.replace(/[\u0000-\u001f\u007f]/g, " ")
  if (clean.length <= SESSION_PREFIX) return clean
  return `${clean.slice(0, SESSION_PREFIX)}…${clean.length}:${Bun.hash(session).toString(16)}`
}

/** Copies only values an event may carry. Anything else becomes a type name. */
export function structural(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return null
  if (typeof value === "number") return Number.isFinite(value) ? value : String(value)
  if (typeof value === "boolean") return value
  if (typeof value === "string") return structuralString(value)
  if (typeof value === "bigint") return `${value.toString()}n`
  if (depth >= MAX_DEPTH) return "<deep>"
  if (Array.isArray(value)) return value.slice(0, 64).map((item) => structural(item, depth + 1))
  if (typeof value === "object") {
    const out: Record<string, unknown> = {}
    let kept = 0
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      if (kept >= 64) break
      if (item === undefined) continue
      out[structuralString(key)] = structural(item, depth + 1)
      kept += 1
    }
    return out
  }
  return String(value)
}

function readTail(path: string, window = TAIL_BYTES): { bytes: Buffer; size: number } {
  let size: number
  try {
    size = statSync(path).size
  } catch {
    return { bytes: Buffer.alloc(0), size: 0 }
  }
  if (size <= 0) return { bytes: Buffer.alloc(0), size: 0 }
  const length = Math.min(window, size)
  const buffer = Buffer.alloc(length)
  let handle: number | undefined
  try {
    handle = openSync(path, "r")
    const read = readSync(handle, buffer, 0, length, size - length)
    return { bytes: buffer.subarray(0, read), size }
  } catch {
    return { bytes: Buffer.alloc(0), size }
  } finally {
    if (handle !== undefined) {
      try {
        closeSync(handle)
      } catch {
        // the read already failed; closing is all that is left to try
      }
    }
  }
}

/**
 * Reads the tail and drops a final line that has no newline: it was interrupted
 * mid-write, so it is not an event. This writer is the file's only writer, which
 * is what makes cutting the fragment off safe; a file that cannot be cut (read
 * only) keeps the fragment, and recovery simply looks past it.
 *
 * The window begins at an arbitrary byte, so it normally opens inside an event.
 * That leading fragment is skipped, and the window grows when it holds no newline
 * at all: a fragment can be larger than the window, and a reader that assumes the
 * window starts on a line boundary either finds no seq or cuts the fragment off at
 * a byte that is not a boundary.
 */
function readCompleteTail(path: string): string {
  let window = TAIL_BYTES
  for (;;) {
    const { bytes, size } = readTail(path, window)
    if (bytes.length === 0) return ""
    // `bytes.length < size` means the read did not start at the start of the file,
    // so its first line is a fragment: step over it.
    const from = bytes.length < size ? bytes.indexOf(0x0a) + 1 : 0
    const region = from > 0 ? bytes.subarray(from) : bytes
    const end = region.lastIndexOf(0x0a)
    if (end >= 0 && end === region.length - 1) {
      // The file ends with a newline, so nothing was interrupted.
      return region.toString("utf8")
    }
    if (end >= 0) {
      // Cut at the last newline this window actually saw, never at `size - window`:
      // an oversized fragment reaches further back than the window does.
      try {
        truncateSync(path, Math.max(0, size - (region.length - 1 - end)))
      } catch {
        // read only: leave the fragment in place, it is skipped by recovery anyway
      }
      return region.subarray(0, end + 1).toString("utf8")
    }
    if (bytes.length >= size) {
      // The file is one unterminated line: there is no earlier event to keep.
      try {
        truncateSync(path, 0)
      } catch {
        // read only: recovery returns no seq either way
      }
      return ""
    }
    if (window >= MAX_TAIL_BYTES) {
      // No newline anywhere in `MAX_TAIL_BYTES` of tail, so the last line may be
      // wider than the window. Nothing is cut: with no boundary seen there is none
      // the cut could trust. The cost of that choice is stated rather than hidden —
      // recovery returns "" and the log restarts at seq 1 — and it is not ruled out
      // by `structural`'s caps, which bound one string and one collection, not a
      // composition of them.
      return ""
    }
    window = Math.min(window * 2, MAX_TAIL_BYTES)
  }
}

/** Drops a final line that has no newline: it was interrupted mid-write. */
function completeLines(text: string): string[] {
  if (text.length === 0) return []
  const end = text.lastIndexOf("\n")
  if (end < 0) return []
  return text.slice(0, end).split("\n")
}

export function recoverSeq(text: string): number {
  const lines = completeLines(text)
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index]
    if (line === undefined || line.trim() === "") continue
    try {
      const parsed = JSON.parse(line) as { seq?: unknown }
      if (typeof parsed.seq === "number" && Number.isInteger(parsed.seq) && parsed.seq >= 0) return parsed.seq
    } catch {
      // an unreadable earlier line is not this writer's business; keep looking
    }
  }
  return 0
}

export class EventLog {
  private seq: number
  private failed = 0
  private warned = false

  private constructor(
    readonly path: string,
    seq: number,
  ) {
    this.seq = seq
  }

  static open(stateDir: string): EventLog {
    const dir = resolve(stateDir)
    const path = join(dir, "plugin-events.jsonl")
    try {
      mkdirSync(dir, { recursive: true })
    } catch {
      // An unusable directory is not fatal: the first append reports it through
      // the failure counter, exactly like a read-only one.
    }
    return new EventLog(path, recoverSeq(readCompleteTail(path)))
  }

  /** Appends one event. Never throws. Returns whether the line reached the log:
   * the counter and the one-time notice say the log is failing, and this return
   * lets a caller that must persist before it acts (the shortening admission)
   * refuse instead of dispatching on a record nobody holds. */
  append(kind: EventKind, session: string, detail: Record<string, unknown>): boolean {
    const seq = this.seq + 1
    const line = JSON.stringify({
      seq,
      ts: new Date().toISOString(),
      kind,
      session: sessionLabel(session),
      detail: structural(detail) ?? {},
    })
    try {
      appendFileSync(this.path, `${line}\n`, { encoding: "utf8" })
      this.seq = seq
      return true
    } catch (error) {
      // The counter is the visible signal and stderr the one-time notice. For
      // most records that is enough; a caller that must persist first reads the
      // `false` this returns and acts on it itself.
      this.failed += 1
      if (!this.warned) {
        this.warned = true
        try {
          const reason = error instanceof Error ? error.message : String(error)
          console.error(`[folder-oc2] the event log ${this.path} cannot be written (${reason}); events are dropped, requests continue`)
        } catch {
          // stderr may be closed
        }
      }
      return false
    }
  }

  status(): EventStatus {
    return { path: this.path, seq: this.seq, failed: this.failed }
  }
}
