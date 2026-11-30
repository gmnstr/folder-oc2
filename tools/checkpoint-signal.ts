/**
 * Operational checkpoint expectations, carried inside ledger tool responses.
 *
 * The daemon already says, on the wire, whether a fold is worth making: when the
 * L* floor declines a leaf fold it publishes `deferred` beside `terminal`, with
 * `reason: "lifetime_below_break_even"` and the lifetime the projection needs.
 * What it does not do — and must not, because the daemon has no ledger surface —
 * is tell the agent what that means for its next turns. The spec puts that
 * sentence in the ledger tool layer, delivered inside a response the agent is
 * already reading, rather than as an unsolicited message injected mid-task.
 *
 * This module is the ledger-side half of that seam and nothing else:
 *
 * - `expectationOf` decides *whether* to speak, from the reply alone. Silence is
 *   the default and is returned for every reply that is not an eligibility event
 *   with the numbers attached — a certificate naming the reason but no deferral
 *   says nothing, because there is no lifetime to state.
 * - `renderExpectation` is the one wording, deterministic and bounded.
 * - `deliver` appends that one line to a response body and returns the delivery
 *   record; it never edits the body in place and never speaks without a trigger.
 * - the log keeps three lists, never one: opportunities (the denominator), the
 *   deliveries that were actually attached to a response, and the actions the
 *   agent was *observed* to take. A delivery with no action is an activation with
 *   no effect, and a tally that merged the two could not tell them apart.
 *
 * Pure: no fs, no environment, no clock, no network. Time and identity are the
 * caller's, passed in, so the same inputs always render the same bytes.
 */

/** The one eligibility reason this module speaks for. */
export const LIFETIME_REASON = "lifetime_below_break_even"

/** The expectation is one line; this bounds it so a response stays readable. */
export const MAX_EXPECTATION_CHARS = 240

/** The label the appended line starts with, in the ledger renderer's lowercase style. */
export const EXPECTATION_LABEL = "checkpoint expectation"

/** What the daemon's deferral means, in the fields this module needs. */
export interface Trigger {
  readonly kind: typeof LIFETIME_REASON
  /** `deferred.expected_turns`: the lifetime the projection is measured to have had, in turns. */
  readonly expected_turns: number
  /** `deferred.needed_turns`: the lifetime a fold would need to repay its rewrite; null when no lifetime would. */
  readonly needed_turns: number | null
  /** `deferred.observed`: turns the lifetime curve has actually seen. */
  readonly observed: number
  /** `deferred.censored`: turns that left the risk set without counting as a death. */
  readonly censored: number
}

function asObject(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null
}

/** A non-negative safe integer, or null: fractions and strings are not counts. */
function asCount(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null
}

/**
 * The eligibility event in a `sync` reply, or null.
 *
 * The daemon publishes `deferred` only when the L* gate actually declined a fold it
 * had planned, and it publishes it beside `terminal`, which may still read `within`:
 * the reason a deferral exists is the deferral, not the verdict. So the key is
 * `deferred.reason`, and the numbers are the gate's own, not reconstructed here:
 *
 * - `deferred.reason` is `lifetime_below_break_even` (not a benefit floor, a growth
 *   gate or a capacity refusal);
 * - `expected_turns` is a positive integer — a floor of zero turns is not a lifetime;
 * - `observed` and `censored` are non-negative integers, and `needed_turns` is a
 *   non-negative integer when present.
 */
export function expectationOf(reply: unknown): Trigger | null {
  const root = asObject(reply)
  if (root === null) return null
  const deferred = asObject(root.deferred)
  if (deferred === null || deferred.reason !== LIFETIME_REASON) return null
  const expected = asCount(deferred.expected_turns)
  const observed = asCount(deferred.observed)
  const censored = asCount(deferred.censored)
  if (expected === null || expected === 0 || observed === null || censored === null) return null
  const needed = deferred.needed_turns === null || deferred.needed_turns === undefined
    ? null
    : asCount(deferred.needed_turns)
  if (needed === null && deferred.needed_turns !== null && deferred.needed_turns !== undefined) return null
  return {
    kind: LIFETIME_REASON,
    expected_turns: expected,
    needed_turns: needed,
    observed,
    censored,
  }
}

/**
 * The expectation, as one line: what the projection's own lifetime was measured at,
 * what a fold would need, and that none will start.
 *
 * It states no saving and no cache behaviour — the daemon measured neither, and
 * this repository has no route measurement to cite.
 */
export function renderExpectation(trigger: Trigger): string {
  const lived =
    trigger.expected_turns === 1
      ? "this projection lived about 1 turn on this route"
      : `this projection lived about ${trigger.expected_turns} turns on this route`
  const evidence = ` (${trigger.observed === 1 ? "1 observed turn" : `${trigger.observed} observed turns`}${
    trigger.censored > 0 ? `, ${trigger.censored} censored` : ""
  })`
  const verdict =
    trigger.needed_turns === null
      ? "a fold of it cannot repay its rewrite at any lifetime, so none will start"
      : `a fold of it needs ${trigger.needed_turns === 1 ? "1 turn" : `${trigger.needed_turns} turns`} to repay its rewrite, so none will start`
  return `${EXPECTATION_LABEL}: ${lived}${evidence}; ${verdict}. Treat the next turns as continuous work; nothing to do now.`
}

/** Where a delivery happens: which session, which reply, which tool answered. */
export interface DeliveryContext {
  readonly session: string
  readonly invocation: number
  readonly tool: string
}

/** One attached line. Distinct from an action by construction. */
export interface Delivery {
  readonly signal: string
  readonly opportunity: string
  readonly channel: "ledger_tool_response"
  readonly tool: string
  /** Bytes the line added to the response, newline included. */
  readonly appended_chars: number
}

export interface Delivered {
  readonly body: string
  readonly delivery: Delivery | null
}

export function opportunityId(context: DeliveryContext): string {
  return `opp:${context.session}:${context.invocation}`
}

export function signalId(context: DeliveryContext): string {
  return `sig:${context.session}:${context.invocation}:${context.tool}`
}

/**
 * Append the expectation to a ledger response body, or leave it byte-identical.
 *
 * `trigger === null` is the common case and returns the same string object back,
 * so a silent response cannot differ from the one the renderer produced.
 */
export function deliver(body: string, trigger: Trigger | null, context: DeliveryContext): Delivered {
  if (trigger === null) return { body, delivery: null }
  const line = renderExpectation(trigger)
  const separator = body.length === 0 ? "" : "\n"
  return {
    body: `${body}${separator}${line}`,
    delivery: {
      signal: signalId(context),
      opportunity: opportunityId(context),
      channel: "ledger_tool_response",
      tool: context.tool,
      appended_chars: line.length + separator.length,
    },
  }
}

/** An occasion the daemon offered. The denominator of activation. */
export interface Opportunity {
  readonly id: string
  readonly session: string
  readonly invocation: number
  /** Whether the reply was an eligibility event at all. */
  readonly eligible: boolean
  /** `terminal.certificate.reason` when there was one, for the silent rows. */
  readonly reason: string | null
}

/** A turn the agent was observed to take after a delivery. */
export type ActionKind = "read" | "expand" | "acknowledged" | "other"

export interface ActionEntry {
  readonly signal: string
  readonly kind: ActionKind
  readonly detail: string
}

/**
 * Whether a later action can be seen at all in the system this log is kept in.
 *
 * Required rather than defaulted: an unobservable surface and a surface where
 * nothing happened are different facts, and only the caller knows which it has.
 */
export type ActionSource =
  | { readonly kind: "observed"; readonly source: string }
  | { readonly kind: "unobservable"; readonly blocker: string }

export interface SignalLog {
  readonly opportunities: Opportunity[]
  readonly deliveries: Delivery[]
  readonly actions: ActionEntry[]
  readonly source: ActionSource
}

export function openLog(source: ActionSource): SignalLog {
  return { opportunities: [], deliveries: [], actions: [], source }
}

export function noteOpportunity(log: SignalLog, opportunity: Opportunity): void {
  log.opportunities.push(opportunity)
}

export function noteDelivery(log: SignalLog, delivery: Delivery): void {
  log.deliveries.push(delivery)
}

/**
 * Record an observed action. Refused outright when the source cannot see actions:
 * a log that accepted one would be claiming an observation it could not make.
 */
export function noteAction(log: SignalLog, action: ActionEntry): void {
  if (log.source.kind !== "observed") {
    throw new Error(`this log cannot observe actions: ${log.source.blocker}`)
  }
  log.actions.push(action)
}

/** The separation, as numbers: no ratio here merges eligibility with effect. */
export interface Tally {
  readonly opportunities: number
  readonly eligible: number
  readonly delivered: number
  /**
   * Deliveries a later turn was observed to answer; `null` when the source
   * cannot see actions at all. Never `0` for an unobservable surface — that
   * would read as "measured, and none happened".
   */
  readonly acted: number | null
  /** `delivered / eligible` when anything was eligible, else null. */
  readonly delivery_ratio: number | null
  /** `acted / delivered` when both are known and anything was delivered, else null. */
  readonly action_ratio: number | null
  readonly action_source: ActionSource
}

export function tally(log: SignalLog): Tally {
  const eligible = log.opportunities.filter((entry) => entry.eligible).length
  const delivered = log.deliveries.length
  const signals = new Set(log.deliveries.map((entry) => entry.signal))
  const acted =
    log.source.kind === "unobservable"
      ? null
      : new Set(log.actions.map((entry) => entry.signal).filter((signal) => signals.has(signal))).size
  return {
    opportunities: log.opportunities.length,
    eligible,
    delivered,
    acted,
    delivery_ratio: eligible === 0 ? null : delivered / eligible,
    action_ratio: acted === null || delivered === 0 ? null : acted / delivered,
    action_source: log.source,
  }
}
