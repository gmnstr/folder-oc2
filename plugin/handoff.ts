/**
 * Staged handoff for the provider's prompt cache.
 *
 * After a fold commits, the next request carries a shorter message array, so the
 * provider's prompt cache misses once. The fix is to keep sending the old projection
 * (which only grows at the end) while one background request sends the new projection,
 * so the provider caches it; then the conversation switches to the new projection.
 *
 * This file does no I/O, reads no clock and calls no host. The caller reports the facts
 * of each request, sends whichever projection it is told to, builds the prime request
 * from the ticket's target, and reports the prime's outcome. State is per session and
 * lives in an instance from `createHandoff`, so tests can build as many as they need.
 */

import type { ProjectionEntry } from "./projection"

/** Foreground requests a hold may answer with the old projection. The next request
 * after these switches, so a hold cannot outlive its cache benefit. */
export const HOLD_REQUEST_CAP = 24

/** Sessions kept with state. Past this the least recently used session is forgotten,
 * and a forgotten session with a hold answers "new" at its next request. */
export const SESSION_CAP = 32

/** What a hold depends on. Ids and digests come from the host; nothing here hashes. */
export interface Anchor {
  /** Ordered ids of the rows the old projection was built over. */
  readonly rowIds: readonly string[]
  readonly model: string
  readonly agent: string
  readonly systemDigest: string
  readonly toolsDigest: string
}

/** The facts of one foreground request. `forked` is set when the host reports that the
 * session was forked; `oldFits` is the caller's check that the old projection still
 * fits the context window. */
export interface Facts extends Anchor {
  readonly forked: boolean
  readonly oldFits: boolean
}

/** Why a hold ended. Each one answers "new" at the next foreground request. */
export type EndReason =
  | "primed"
  | "prime-failed"
  | "cap"
  | "forked"
  | "model-changed"
  | "agent-changed"
  | "system-changed"
  | "tools-changed"
  | "rows-changed"
  | "old-no-longer-fits"

export type Reason = "idle" | "holding" | "priming" | EndReason

export interface Decision {
  readonly use: "old" | "new"
  readonly reason: Reason
}

/** Split between the unchanged leading prefix (frozen head) and the new boundary region. */
export interface BoundarySplit {
  readonly stablePrefixCount: number
  readonly boundaryStartIndex: number
  readonly boundaryEntries: readonly ProjectionEntry[]
  readonly fullPrefixPreserved: boolean
}

/** A ticket names one prime attempt. It is compared by identity, so a copy built by a
 * caller is refused even when its fields match. `target` is the projection the prime
 * request must send: the one the hold was last retargeted to. */
export interface Ticket {
  readonly session: string
  readonly target: readonly ProjectionEntry[]
  /** The rows the session last sent when this target was set. The hold keeps the rows it began on,
   * and those say nothing about a row that came after them and before this target. */
  readonly rows: readonly string[]
  /** Split between the frozen head and the boundary region computed when `begin()` issued
   * this ticket. Optional so existing structural Ticket literals stay source-compatible. */
  readonly boundary?: BoundarySplit
}

export type BeginRefusal = "pending-end" | EndReason

export type Begun = { readonly ok: true; readonly ticket: Ticket } | { readonly ok: false; readonly code: BeginRefusal }

export type TicketRefusal = "foreign" | "stale" | "reused"

export type TicketStep = { readonly ok: true } | { readonly ok: false; readonly code: TicketRefusal }

/** How the session's requests reach the provider. Only an HTTP route the plugin has
 * seen through the `http.request` hook can take a hold; anything else switches at once. */
export interface Route {
  readonly kind: "http" | "websocket" | "unknown"
  readonly observed: "http.request" | null
}

/** Background prime traffic accounted apart from foreground request totals. */
export interface PrimeTraffic {
  readonly requests: number
  readonly tokens: number
  readonly cachedTokens: number
}

export interface HandoffStats {
  readonly state: "idle" | "holding" | "priming"
  /** Foreground requests answered with the old projection in the current or last hold. */
  readonly held: number
  readonly endReason: EndReason | null
  readonly primed: boolean
  readonly cachedTokens: number
  /** Prime traffic accumulated separately so it is never folded into foreground arm totals. */
  readonly primeTraffic: PrimeTraffic
}

export interface Handoff {
  /** Opens a hold, or, during a hold, retargets it to `newEntries` after a second fold.
   * A retarget keeps the anchor and the request count, so holds cannot chain past the
   * cap, and it voids any ticket already issued or running. */
  begin(
    session: string,
    input: {
      anchor: Anchor
      oldEntries?: readonly ProjectionEntry[]
      newEntries: readonly ProjectionEntry[]
      facts: Facts
    },
  ): Begun
  /** Asked on each foreground request. Returns "old" only while the hold stands and the
   * current rows extend the anchored rows. */
  project(session: string, facts: Facts): Decision
  primeStarted(session: string, ticket: Ticket): TicketStep
  primeSettled(
    session: string,
    ticket: Ticket,
    result: { readonly ok: boolean; readonly cachedTokens: number; readonly primeTokens?: number },
  ): TicketStep
  /** Drops the session's record. `onForget` is told, so the copies a caller keeps go too. */
  forget(session: string): void
  /** Records a session as seen, with no decision, so the cap governs its copies too. */
  observe(session: string): void
  /** The ticket the hold's latest begin issued, or null when no hold stands. A copy held under
   * any other ticket is stale. */
  current(session: string): Ticket | null
  stats(session: string): HandoffStats
}

type Phase = "holding" | "priming" | "ended"

interface Hold {
  readonly anchor: Anchor
  target: readonly ProjectionEntry[]
  phase: Phase
  /** The ticket awaiting `primeStarted`. Cleared once it starts, so it is good once. */
  issued: Ticket | null
  /** The ticket whose prime is running. Cleared when a retarget voids it. */
  running: Ticket | null
  /** Set when the hold ends; the next `project` answers with it and drops the hold. */
  end: EndReason | null
  /** The ticket of the latest begin. Kept once issued, so `current` can name it. */
  latest: Ticket | null
}

interface Session {
  hold: Hold | null
  stats: { held: number; endReason: EndReason | null; primed: boolean; cachedTokens: number }
  /** Cumulative across holds for this session until `forget` or LRU eviction. */
  primeTraffic: { requests: number; tokens: number; cachedTokens: number }
}

function blankStats(): Session["stats"] {
  return { held: 0, endReason: null, primed: false, cachedTokens: 0 }
}

function blankPrimeTraffic(): Session["primeTraffic"] {
  return { requests: 0, tokens: 0, cachedTokens: 0 }
}

function safeCount(value: number | undefined): number {
  return value !== undefined && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0
}

function stringArraysEqual(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false
  }
  return true
}

function pointersEqual(
  a: ReadonlyArray<{ handle: string; from: number; to: number }>,
  b: ReadonlyArray<{ handle: string; from: number; to: number }>,
): boolean {
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    const pa = a[i]
    const pb = b[i]
    if (pa.handle !== pb.handle || pa.from !== pb.from || pa.to !== pb.to) return false
  }
  return true
}

function entriesEqual(a: ProjectionEntry, b: ProjectionEntry): boolean {
  if (a === b) return true
  if (a.kind !== b.kind) return false
  switch (a.kind) {
    case "message":
      return b.kind === "message" && a.id === b.id
    case "guidance":
      return b.kind === "guidance" && a.text === b.text
    case "augmentation":
      return b.kind === "augmentation" && a.slot === b.slot && a.text === b.text
    case "summary":
      return (
        b.kind === "summary" &&
        a.block === b.block &&
        a.text === b.text &&
        a.at === b.at &&
        stringArraysEqual(a.covers, b.covers)
      )
    case "marker":
      return (
        b.kind === "marker" &&
        a.text === b.text &&
        a.at === b.at &&
        stringArraysEqual(a.covers, b.covers)
      )
    case "section":
      return (
        b.kind === "section" &&
        a.text === b.text &&
        a.at === b.at &&
        stringArraysEqual(a.covers, b.covers) &&
        pointersEqual(a.pointers, b.pointers)
      )
  }
}

/** Computes the exact longest identical leading prefix between `oldEntries` and `newEntries`,
 * returning where the stable frozen head ends and the remaining boundary entries slice. */
export function splitBoundary(
  oldEntries: readonly ProjectionEntry[],
  newEntries: readonly ProjectionEntry[],
): BoundarySplit {
  const limit = Math.min(oldEntries.length, newEntries.length)
  let stablePrefixCount = 0
  while (stablePrefixCount < limit && entriesEqual(oldEntries[stablePrefixCount], newEntries[stablePrefixCount])) {
    stablePrefixCount++
  }
  return Object.freeze({
    stablePrefixCount,
    boundaryStartIndex: stablePrefixCount,
    boundaryEntries: Object.freeze(newEntries.slice(stablePrefixCount)),
    fullPrefixPreserved: stablePrefixCount === oldEntries.length,
  })
}

/** True when `current` begins with every id in `anchored`, in order: the rows were only
 * appended to. A revert, a reorder or an edit in the middle all fail this. */
export function extendsRows(anchored: readonly string[], current: readonly string[]): boolean {
  if (current.length < anchored.length) return false
  for (let i = 0; i < anchored.length; i++) {
    if (current[i] !== anchored[i]) return false
  }
  return true
}

/** The first reason the facts contradict the anchor, or null when they still agree. The
 * order is fixed so the reported reason is the same for the same facts. */
function breakReason(anchor: Anchor, facts: Facts): EndReason | null {
  if (facts.forked) return "forked"
  if (facts.model !== anchor.model) return "model-changed"
  if (facts.agent !== anchor.agent) return "agent-changed"
  if (facts.systemDigest !== anchor.systemDigest) return "system-changed"
  if (facts.toolsDigest !== anchor.toolsDigest) return "tools-changed"
  if (!extendsRows(anchor.rowIds, facts.rowIds)) return "rows-changed"
  if (!facts.oldFits) return "old-no-longer-fits"
  return null
}

/** Whether a route can take a staged hold. Anything but an HTTP route the plugin has seen
 * through `http.request` switches immediately, because the plugin cannot read the final
 * request bytes or the provider's cache usage on those routes. */
export function available(input: { route: Route; enabled: boolean }): boolean {
  return input.enabled && input.route.kind === "http" && input.route.observed === "http.request"
}

/** Length in bytes of the longest common prefix of `a` and `b`. */
export function commonPrefixBytes(a: Uint8Array, b: Uint8Array): number {
  const n = Math.min(a.length, b.length)
  let i = 0
  while (i < n && a[i] === b[i]) i++
  return i
}

/** Whether the foreground body starts with at least `minShare` of the prime body. This
 * confirms, from real request bytes, that the prefix the prime cached is the prefix the
 * conversation then sends. An empty prime body, or a share outside (0, 1], never matches. */
export function primeBodyMatches(primeBody: Uint8Array, foregroundBody: Uint8Array, minShare: number): boolean {
  if (primeBody.length === 0 || !(minShare > 0 && minShare <= 1)) return false
  return commonPrefixBytes(primeBody, foregroundBody) >= minShare * primeBody.length
}

/** A new machine with no sessions. `onForget` is told each session the machine drops, whether
 * the cap evicts it or `forget` names it, so per-session state kept outside shares its lifetime. */
export function createHandoff(options: { onForget?: (session: string) => void } = {}): Handoff {
  // Insertion order is recency: a touched session is moved to the end.
  const sessions = new Map<string, Session>()

  function touch(session: string): Session | undefined {
    const found = sessions.get(session)
    if (found !== undefined) {
      sessions.delete(session)
      sessions.set(session, found)
    }
    return found
  }

  function open(session: string): Session {
    const found = touch(session)
    if (found !== undefined) return found
    const fresh: Session = { hold: null, stats: blankStats(), primeTraffic: blankPrimeTraffic() }
    sessions.set(session, fresh)
    while (sessions.size > SESSION_CAP) {
      const [oldest] = sessions.keys()
      if (oldest === undefined) break
      sessions.delete(oldest)
      options.onForget?.(oldest)
    }
    return fresh
  }

  function end(record: Session, hold: Hold, reason: EndReason): void {
    hold.phase = "ended"
    hold.end = reason
    hold.issued = null
    hold.running = null
    record.stats.endReason = reason
  }

  return {
    begin(session, input) {
      const record = open(session)
      const held = record.hold
      if (held !== null && held.phase === "ended") return { ok: false, code: "pending-end" }

      const reason = breakReason(held !== null ? held.anchor : input.anchor, input.facts)
      if (reason !== null) return { ok: false, code: reason }

      let hold: Hold
      if (held === null) {
        record.stats = blankStats()
        hold = { anchor: input.anchor, target: input.newEntries, phase: "holding", issued: null, running: null, end: null, latest: null }
        record.hold = hold
      } else {
        // A second fold during the hold: the target moves, the running prime is void, and
        // the request count stands so the cap still applies to the whole chain.
        held.target = input.newEntries
        held.phase = "holding"
        held.running = null
        hold = held
      }

      const boundary = splitBoundary(input.oldEntries ?? [], input.newEntries)
      const ticket: Ticket = Object.freeze({
        session,
        target: hold.target,
        rows: [...input.facts.rowIds],
        boundary,
      })
      hold.issued = ticket
      hold.latest = ticket
      return { ok: true, ticket }
    },

    project(session, facts) {
      // Opening the record here, not only in `begin`, puts every session a request reaches under the cap.
      const record = open(session)
      const held = record?.hold
      if (record === undefined || held === undefined || held === null) return { use: "new", reason: "idle" }

      if (held.phase === "ended") {
        record.hold = null
        return { use: "new", reason: held.end ?? "idle" }
      }

      const reason = breakReason(held.anchor, facts)
      if (reason !== null) {
        end(record, held, reason)
        record.hold = null
        return { use: "new", reason }
      }

      if (record.stats.held >= HOLD_REQUEST_CAP) {
        end(record, held, "cap")
        record.hold = null
        return { use: "new", reason: "cap" }
      }

      record.stats.held++
      return { use: "old", reason: held.phase }
    },

    primeStarted(session, ticket) {
      if (ticket.session !== session) return { ok: false, code: "foreign" }
      const record = touch(session)
      const held = record?.hold
      if (record === undefined || held === undefined || held === null || held.phase === "ended") {
        return { ok: false, code: "stale" }
      }
      if (held.issued !== ticket) {
        return { ok: false, code: held.running === ticket ? "reused" : "stale" }
      }
      held.issued = null
      held.running = ticket
      held.phase = "priming"
      record.primeTraffic.requests++
      return { ok: true }
    },

    primeSettled(session, ticket, result) {
      if (ticket.session !== session) return { ok: false, code: "foreign" }
      const record = touch(session)
      const held = record?.hold
      if (record === undefined || held === undefined || held === null) return { ok: false, code: "stale" }
      if (held.phase !== "priming" || held.running !== ticket) return { ok: false, code: "stale" }

      held.running = null
      const cached = safeCount(result.cachedTokens)
      const tokens = safeCount(result.primeTokens)
      record.primeTraffic.tokens += tokens
      record.primeTraffic.cachedTokens += cached
      if (result.ok) {
        record.stats.primed = true
        record.stats.cachedTokens = cached
        end(record, held, "primed")
      } else {
        end(record, held, "prime-failed")
      }
      return { ok: true }
    },

    forget(session) {
      sessions.delete(session)
      options.onForget?.(session)
    },

    observe(session) {
      open(session)
    },

    current(session) {
      const held = touch(session)?.hold ?? null
      if (held === null || held.phase === "ended") return null
      return held.latest
    },

    stats(session) {
      const record = touch(session)
      const held = record?.hold ?? null
      const state = held === null || held.phase === "ended" ? "idle" : held.phase
      return {
        state,
        held: record?.stats.held ?? 0,
        endReason: record?.stats.endReason ?? null,
        primed: record?.stats.primed ?? false,
        cachedTokens: record?.stats.cachedTokens ?? 0,
        primeTraffic: record !== undefined ? { ...record.primeTraffic } : blankPrimeTraffic(),
      }
    },
  }
}
