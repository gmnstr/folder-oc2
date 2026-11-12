/**
 * Notices: what a fold did, said once per turn that actually folded.
 *
 * A projection changes what the model sees but says nothing about itself: the
 * checkpoint envelope carries the retained material and a handle, not the row
 * count or the size either side of the fold. Two audiences therefore get a
 * notice, and they need different surfaces:
 *
 * - the agent, through the projection itself (the marker/checkpoint text it
 *   reads), and through the event log;
 * - a human watching the conversation, which OpenCode 2.2.5 exposes only in the
 *   TUI process as `ui.toast.show({title, message, variant, duration, sessionID})`
 *   — see `chatNotifier`.
 *
 * This module owns the wording and the shape of that one notice so the two
 * audiences cannot drift apart, and it owns the probe for the human surface so
 * that "no toast here" is a named absence (`chatNotifier` returns null and the
 * caller records why) rather than a silent drop.
 */

import { closeSync, openSync, readSync, statSync } from "node:fs"

/** One turn's folding, as the notice reports it. */
export interface FoldNotice {
  readonly sessionID: string
  /** Rows the projection withheld from this turn's request. */
  readonly rows: number
  /** Estimated tokens in the array before the fold and in the array dispatched. */
  readonly before: number
  readonly after: number
  /** Handles the fold's own summaries carry, in commit order. */
  readonly handles: readonly string[]
}

/**
 * The notice in one line: what happened, how much it removed, and the handle to
 * read it back with. Estimates, not measurements — the provider's own count is
 * never handed to the context hook, so anything else here would be a claim.
 */
export function foldNoticeText(notice: FoldNotice): string {
  const removed = `${notice.rows} row${notice.rows === 1 ? "" : "s"} removed`
  const size = `estimated ${notice.before} → ${notice.after} tokens`
  // The event log caps a string at 120 characters and the toast is a one-liner, so
  // the handle list is stated as far as it fits rather than truncated mid-handle.
  const named = notice.handles.slice(0, 2)
  const more = notice.handles.length - named.length
  const where =
    named.length === 0
      ? ""
      : named.length === 1
        ? `, checkpoint ${named[0]}${more > 0 ? ` and ${more} more` : ""}`
        : `, checkpoints ${named.join(", ")}${more > 0 ? ` and ${more} more` : ""}`
  return `Context folded: ${removed}, ${size}${where}.`
}

/** A chat-visible notice surface, if this evaluation has one. */
export interface ChatNotifier {
  show(text: string, sessionID?: string): void
}

/**
 * The chat surface, when the host exposes one.
 *
 * The TUI-process plugin API has `ui.toast.show(m)` (`m` is
 * `{title?, message, variant?, duration?, sessionID?}`; a `sessionID` for a
 * conversation the operator is not looking at becomes an "Open" action). The
 * server-side plugin context — the one this shim is normally evaluated with —
 * carries no `ui`, no `client` and no publish path, so the answer there is null
 * and the caller records the notice instead of inventing a delivery.
 *
 * Both shapes are probed by presence and called through their owner object, so a
 * host that binds `this` keeps working; a surface that throws is a notice that
 * could not be shown, never a failed turn.
 */
export function chatNotifier(ctx: unknown): ChatNotifier | null {
  const api = ctx as
    | { ui?: { toast?: { show?: unknown } }; client?: { tui?: { toast?: { show?: unknown } } } }
    | null
    | undefined
  const owner = api?.ui?.toast ?? api?.client?.tui?.toast ?? null
  const show = owner?.show
  if (owner === null || typeof show !== "function") return null
  return {
    show(text: string, sessionID?: string): void {
      try {
        ;(show as (message: Record<string, unknown>) => unknown).call(owner, {
          message: text,
          variant: "info",
          ...(sessionID === undefined ? {} : { sessionID }),
        })
      } catch {
        // A refused notice is not a refused turn: the event log already has it.
      }
    },
  }
}

/** One recorded notice, read back from the shim's event log. */
export interface NoticeEntry {
  readonly seq: number
  readonly sessionID: string
  readonly text: string
}

/** How far a reader has consumed the log, and which events it already reported. */
export interface NoticeCursor {
  offset: number
  seen: number[]
}

/** Enough remembered sequence numbers that a burst of events cannot make the log
 * re-report one of them, and few enough that a long-lived watcher stays bounded. */
const SEEN = 128
/** The largest single read. A notice is one short line, so this is a cost bound on
 * a burst, not a bound on what the log may hold: unfinished bytes stay unread until
 * the next pass. */
const READ_MAX = 1024 * 1024

function sizeOf(path: string): number {
  try {
    return statSync(path).size
  } catch {
    return -1
  }
}

/**
 * Reads the `notice` events appended after `cursor`, advancing it past every
 * complete line. A partial final line is left for the next pass: the server-side
 * writer may be mid-append. A log that shrank (rotated, truncated) restarts at the
 * beginning, which is the only reading that cannot silently drop an event.
 *
 * Exported so a check can step the reader without waiting on a timer; the watcher
 * below is the same function on an interval.
 */
export function readNotices(path: string, cursor: NoticeCursor): NoticeEntry[] {
  let size: number
  try {
    size = statSync(path).size
  } catch {
    return []
  }
  if (size < cursor.offset) cursor.offset = 0
  if (size <= cursor.offset) return []
  const length = Math.min(size - cursor.offset, READ_MAX)
  const buffer = Buffer.alloc(length)
  let handle: number | undefined
  let read = 0
  try {
    handle = openSync(path, "r")
    read = readSync(handle, buffer, 0, length, cursor.offset)
  } catch {
    return []
  } finally {
    if (handle !== undefined) {
      try {
        closeSync(handle)
      } catch {
        // the read already failed; closing is all that is left to try
      }
    }
  }
  const region = buffer.subarray(0, read)
  const end = region.lastIndexOf(0x0a)
  if (end < 0) return [] // no complete line yet
  cursor.offset += end + 1
  const found: NoticeEntry[] = []
  for (const line of region.subarray(0, end).toString("utf8").split("\n")) {
    if (line.trim() === "") continue
    let parsed: { seq?: unknown; kind?: unknown; session?: unknown; detail?: unknown }
    try {
      parsed = JSON.parse(line) as typeof parsed
    } catch {
      continue // a line this reader cannot parse is not a notice it may guess at
    }
    if (parsed.kind !== "notice") continue
    if (typeof parsed.seq !== "number" || !Number.isInteger(parsed.seq)) continue
    const detail = parsed.detail as { kind?: unknown; text?: unknown } | null | undefined
    if (detail?.kind !== "fold" || typeof detail.text !== "string") continue
    if (cursor.seen.includes(parsed.seq)) continue
    cursor.seen.push(parsed.seq)
    if (cursor.seen.length > SEEN) cursor.seen.splice(0, cursor.seen.length - SEEN)
    found.push({
      seq: parsed.seq,
      sessionID: typeof parsed.session === "string" ? parsed.session : "",
      text: detail.text,
    })
  }
  return found
}

/**
 * Reports `notice` events written to the shim's log to a chat surface, one call per
 * fold — no per-sync traffic, because only a committed fold writes one.
 *
 * This exists for the split evaluation: the fold happens in the server-side
 * evaluation, which has no `ui` (see `chatNotifier`), while the chat surface exists
 * only in the TUI-process evaluation. Both resolve the same state directory and
 * therefore the same `plugin-events.jsonl`, so the TUI side can read what the
 * server side recorded. When the two processes do not share a filesystem the
 * watcher simply never sees an event — a missing notice, not a wrong one.
 *
 * Reading starts at the end of the file: a TUI that loads mid-session must not
 * replay every fold the session ever made.
 */
export function watchNotices(path: string, notifier: ChatNotifier, intervalMs = 1000): () => void {
  const start = sizeOf(path)
  const cursor: NoticeCursor = { offset: start > 0 ? start : 0, seen: [] }
  const timer = setInterval(() => {
    try {
      for (const entry of readNotices(path, cursor)) notifier.show(entry.text, entry.sessionID || undefined)
    } catch {
      // A watcher must never take the host down: the next pass tries again.
    }
  }, intervalMs)
  ;(timer as { unref?: () => void }).unref?.()
  return () => clearInterval(timer)
}
