// Learns the size estimate from the provider's own input counts.
//
// The host reports each model step: `session.step.started` when a request begins,
// `session.step.ended` with the tokens it was billed, and `session.step.failed` when it
// fails. Every request the plugin hands to the host is noted (`noteDispatch`). A started
// step is paired with the newest note of its session that began no later than the step
// did, and that note is used once. The ended count then moves the ratio of the note's
// model. A step that fails for a reason that may be its size, and a compaction the host
// starts by itself (its answer to an overflow), put the prior back for the model. A step
// the user stopped, or one that failed on a rate limit or the network, says nothing about
// size and changes nothing.
//
// The stream is read in the background. Nothing here throws into the host or holds a
// turn: a stream that fails is logged once and the ratios stay where they are.

import { forgetUsage, observeUsage, type Calibration, type TokenUsage } from "./admission"

/** Sessions, notes per session, and steps awaiting their end: each map is bounded. */
const SESSIONS = 256
const NOTES_PER_SESSION = 4
const PENDING = 256

const EVENT_TYPES = ["session.step.started", "session.step.ended", "session.step.failed", "session.compaction.started"]

/** Failure types the host states that are not about the size of the request. Every other type,
 * a new one included, puts the prior back. */
const NOT_SIZE = new Set([
  "aborted",
  "provider.auth",
  "provider.rate-limit",
  "provider.quota",
  "provider.transport",
  "provider.timeout",
  "provider.internal",
  "provider.content-filter",
])

/** One request the plugin handed to the host. */
export interface DispatchNote {
  /** The (provider, model) key the calibration is held under. */
  readonly key: string
  /** The UTF-8 bytes of the dispatched messages' JSON, plus the characters outside them. */
  readonly bytes: number
  readonly media: boolean
}

export interface UsageWatch {
  /** Records a request the plugin has just handed to the host. */
  noteDispatch(sessionID: string, note: DispatchNote): void
  /** Ends the stream and forgets every note. */
  dispose(): void
}

export interface UsageWatchOptions {
  /** The per (provider, model) calibration the turns read. */
  readonly calibrations: Map<string, Calibration>
  readonly log: (message: string) => void
  /** The clock the notes are timed by. Defaults to `Date.now`. */
  readonly now?: () => number
  /** Seeds the calibration for a key no turn has seeded yet, so its first provider
   * count still teaches the ratio instead of being dropped. Without it, a count
   * whose key has no entry is reported once and dropped. */
  readonly seed?: (key: string) => Calibration | undefined
}

/** A step timestamp as the pairing clock reads it: a number, a numeric string, or
 * a date string. `NaN` when the host stated none of those — an unparsable stamp
 * must not pair a note with a step it did not answer. */
function atOf(value: unknown): number {
  if (typeof value === "number") return Number.isFinite(value) ? value : NaN
  if (typeof value === "string" && value.trim() !== "") {
    const numeric = Number(value)
    if (Number.isFinite(numeric)) return numeric
    const parsed = Date.parse(value)
    return Number.isNaN(parsed) ? NaN : parsed
  }
  return NaN
}

interface Note extends DispatchNote {
  readonly at: number
}

interface Pending {
  readonly sessionID: string
  readonly note: Note
}

/** Inserts or replaces `key` as the newest entry, dropping the oldest past `bound`. */
function remember<K, V>(map: Map<K, V>, key: K, value: V, bound: number): void {
  map.delete(key)
  map.set(key, value)
  while (map.size > bound) {
    const oldest = map.keys().next().value
    if (oldest === undefined) break
    map.delete(oldest)
  }
}

function countOf(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0
}

/** Starts reading the host's step events. A host without `event.subscribe` gets a watch that
 * does nothing. */
export function startUsageWatch(ctx: any, options: UsageWatchOptions): UsageWatch {
  if (typeof ctx?.event?.subscribe !== "function") {
    return { noteDispatch() {}, dispose() {} }
  }
  const now = options.now ?? Date.now
  const notes = new Map<string, Note[]>()
  const pending = new Map<string, Pending>()
  /** Per session: the model of the last request sent. */
  const lastKey = new Map<string, string>()
  const controller = new AbortController()
  let stopped = false
  let reported = false

  const report = (message: string): void => {
    if (reported) return
    reported = true
    options.log(message)
  }

  const forget = (key: string): void => {
    const current = options.calibrations.get(key)
    if (current !== undefined) options.calibrations.set(key, forgetUsage(current))
  }

  const onEvent = (event: any): void => {
    const data = event?.data ?? {}
    const sessionID = String(data.sessionID ?? "")
    const id = String(data.assistantMessageID ?? "")
    if (sessionID === "") return
    if (event.type === "session.compaction.started") {
      if (data.reason !== "auto") return
      // An overflow the host answers by compacting ends no step, so the model is the last one sent to.
      const last = lastKey.get(sessionID)
      if (last !== undefined) forget(last)
      return
    }
    if (id === "") return
    if (event.type === "session.step.started") {
      const list = notes.get(sessionID)
      const began = atOf(data.started ?? event.created)
      if (list === undefined || !Number.isFinite(began)) return
      for (let at = list.length - 1; at >= 0; at--) {
        if (list[at].at <= began) {
          const [note] = list.splice(at, 1)
          remember(pending, id, { sessionID, note }, PENDING)
          return
        }
      }
      return
    }
    if (event.type === "session.step.ended") {
      const entry = pending.get(id)
      if (entry === undefined) return
      pending.delete(id)
      const tokens = data.tokens
      const usage: TokenUsage = {
        uncached: countOf(tokens?.input),
        cache_read: countOf(tokens?.cache?.read),
        cache_write: countOf(tokens?.cache?.write),
      }
      let current = options.calibrations.get(entry.note.key)
      if (current === undefined) {
        // No turn seeded this key (the dispatch was noted by a path that never
        // reads the calibration). Seed it here: dropping the provider's own
        // count would leave the ratio at the prior for this model forever.
        current = options.seed?.(entry.note.key)
        if (current !== undefined) options.calibrations.set(entry.note.key, current)
      }
      if (current === undefined) {
        report(`a provider count for ${entry.note.key} was dropped: no calibration stands for it and none could be seeded`)
        return
      }
      options.calibrations.set(
        entry.note.key,
        observeUsage(current, { bytes: entry.note.bytes, media: entry.note.media }, usage),
      )
      return
    }
    if (event.type === "session.step.failed") {
      const entry = pending.get(id)
      if (entry === undefined) return
      pending.delete(id)
      if (!NOT_SIZE.has(String(data.error?.type ?? ""))) forget(entry.note.key)
    }
  }

  const run = async (): Promise<void> => {
    try {
      const stream = await ctx.event.subscribe({ types: EVENT_TYPES, signal: controller.signal })
      for await (const event of stream) {
        if (stopped) break
        try {
          onEvent(event)
        } catch (error) {
          report(`the usage stream skipped an event: ${error instanceof Error ? error.message : String(error)}`)
        }
      }
    } catch (error) {
      if (!stopped) {
        report(
          `the usage stream stopped: ${error instanceof Error ? error.message : String(error)}; ` +
            "the estimate keeps the ratios it has",
        )
      }
    }
  }
  void run()

  return {
    noteDispatch(sessionID: string, note: DispatchNote): void {
      if (stopped || sessionID === "") return
      const at = now()
      const list = [...(notes.get(sessionID) ?? []), { ...note, at }].slice(-NOTES_PER_SESSION)
      remember(notes, sessionID, list, SESSIONS)
      remember(lastKey, sessionID, note.key, SESSIONS)
    },
    dispose(): void {
      stopped = true
      controller.abort()
      notes.clear()
      pending.clear()
      lastKey.clear()
    },
  }
}
