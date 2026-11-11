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

export type EventKind = "admission" | "refusal" | "calibration" | "size_gate" | "resync"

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
/** How much of the file is read back to recover `seq`. A partial final line is
 * always at the very end, so the tail is enough and the cost does not grow with
 * the log. */
const TAIL_BYTES = 64 * 1024

function structuralString(text: string): string {
  // Control characters would not survive a JSONL reader intact; a value this
  // long is prose, which does not belong in an event.
  // eslint-disable-next-line no-control-regex
  const clean = text.replace(/[\u0000-\u001f\u007f]/g, " ")
  return clean.length <= MAX_STRING ? clean : `<${clean.length} chars>`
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

function readTail(path: string): { bytes: Buffer; size: number } {
  let size: number
  try {
    size = statSync(path).size
  } catch {
    return { bytes: Buffer.alloc(0), size: 0 }
  }
  if (size <= 0) return { bytes: Buffer.alloc(0), size: 0 }
  const length = Math.min(TAIL_BYTES, size)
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
 */
function readCompleteTail(path: string): string {
  const { bytes, size } = readTail(path)
  if (bytes.length === 0) return ""
  const end = bytes.lastIndexOf(0x0a)
  if (end === bytes.length - 1) return bytes.toString("utf8")
  try {
    truncateSync(path, Math.max(0, size - (bytes.length - 1 - end)))
  } catch {
    // read only: leave the fragment in place, it is skipped by recovery anyway
  }
  return end < 0 ? "" : bytes.subarray(0, end + 1).toString("utf8")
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

  /** Appends one event. Never throws and never changes the caller's decision. */
  append(kind: EventKind, session: string, detail: Record<string, unknown>): void {
    const seq = this.seq + 1
    const line = JSON.stringify({
      seq,
      ts: new Date().toISOString(),
      kind,
      session: structuralString(session),
      detail: structural(detail) ?? {},
    })
    try {
      appendFileSync(this.path, `${line}\n`, { encoding: "utf8" })
      this.seq = seq
    } catch (error) {
      // Best effort: the counter is the visible signal, stderr is the one-time
      // notice. Neither reaches the admission decision.
      this.failed += 1
      if (!this.warned) {
        this.warned = true
        try {
          const reason = error instanceof Error ? error.message : String(error)
          console.error(`[acp-oc2] the event log ${this.path} cannot be written (${reason}); events are dropped, requests continue`)
        } catch {
          // stderr may be closed
        }
      }
    }
  }

  status(): EventStatus {
    return { path: this.path, seq: this.seq, failed: this.failed }
  }
}
