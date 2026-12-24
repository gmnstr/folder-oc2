// The ledger tool (T9): the checkpoint expectation rides on a response.
//
// One model-callable tool, `fold_ledger`, answers with the ledger's head and items
// as the projection text already carries them (`renderCanonical`), and when the
// daemon's last sync reply said this projection's lifetime sits below its
// break-even point, the same response ends with one rendered expectation line from
// `tools/checkpoint-signal.ts`. Nothing else in the response changes: with no live
// trigger the body is byte-identical to the rendering, so an arm that compares
// treated and untreated responses measures the line and only the line.
//
// Why a response and not a nudge: a nudge costs a turn that arrives whether or not
// the agent is about to act; a line on a tool result arrives where the agent is
// already reading, and it costs nothing when the tool is never called. The
// expectation is operational text — "no fold will repay its rewrite, keep working"
// — stated once per delivered response, with the ids the event log can join it by.
//
// Nothing here may throw: a tool that throws costs the model a turn, while a tool
// that answers costs it one sentence. Delivery telemetry is written after the body
// is built and cannot change it; an event log that refuses the line is a missing
// record, never a wrong answer. The action is not observable from inside this
// tool — the plugin sees its own response, not the host's next tool choice — so a
// signal log records `acted: null` with a named blocker rather than a zero that
// would read as "the agent never acted".

import { renderCanonical } from "../tools/ledger-adapter"
import { readStore } from "../tools/ledger-store"
import type { StoreRead } from "../tools/ledger-store"
import {
  LIFETIME_REASON,
  deliver,
  noteDelivery,
  noteOpportunity,
  openLog,
  tally,
} from "../tools/checkpoint-signal"
import type { Delivery, SignalLog, Tally, Trigger } from "../tools/checkpoint-signal"
import type { EventLog } from "./events"

export const LEDGER_TOOL = "fold_ledger"

/** Registered wording, in one place so a drift is a one-line diff. */
export const LEDGER_DESCRIPTION =
  "Read the decision ledger as text: its head, every item with the record it rests on, and the reader's diagnostics — the same rendering a checkpoint projection carries. Read-only."

/** Why a signal log opened here cannot count actions. */
export const ACTION_BLOCKER =
  "the ledger tool sees its own response and the store, not the host's tool choice: a fold the model starts after a delivery is invisible here, so no action can be attributed"

/** What the tool needs: the event log to write deliveries into, and — for the
 * checks, never for production — a store directory other than the process cwd. */
export interface CheckpointBase {
  readonly events?: EventLog
  readonly dir?: string
}

/** The trigger the daemon last stated for each session, and the per-session
 * delivery bookkeeping. Module state, one entry per live session. */
const TRIGGERS = new Map<string, Trigger>()
const INVOCATIONS = new Map<string, number>()
const LOGS = new Map<string, SignalLog>()
/** Signals already written to the event log, per session, so a retried call cannot double-log. */
const RECORDED = new Map<string, Set<string>>()

/** The newest signals kept for one session. A retry repeats a recent call, so an older signal is not
 * needed to recognise one; the event log on disk has them all. */
const SIGNALS_KEPT = 256

/** The sessions a per-session cache of the plugin keeps. */
export const SESSION_CAP = 256

/** Writes a session's entry as its newest, then forgets the entries written longest ago while more
 * than `SESSION_CAP` sessions are kept. An entry `keep` protects is passed over. Reads do not
 * refresh an entry: the order is the order of writes. */
export function writeSession<V>(map: Map<string, V>, session: string, value: V, keep: (session: string) => boolean = () => false): void {
  map.delete(session)
  map.set(session, value)
  for (const key of map.keys()) {
    if (map.size <= SESSION_CAP) return
    if (!keep(key)) map.delete(key)
  }
}

/** Entry counts of the module-level maps, for the checks. */
export function checkpointSizes(): Record<string, number> {
  return { triggers: TRIGGERS.size, invocations: INVOCATIONS.size, logs: LOGS.size, recorded: RECORDED.size }
}

/** Install the latest statement, or clear it when a later reply carries none. */
export function rememberTrigger(session: string, trigger: Trigger | null): void {
  if (session === "") return
  if (trigger === null) TRIGGERS.delete(session)
  else writeSession(TRIGGERS, session, trigger)
}

export function triggerOf(session: string): Trigger | null {
  return TRIGGERS.get(session) ?? null
}

/** The signals this session has been offered, for a check or an operator log. */
export function checkpointLog(session: string): SignalLog | null {
  return LOGS.get(session) ?? null
}

export function checkpointTally(session: string): Tally | null {
  const log = LOGS.get(session)
  return log === undefined ? null : tally(log)
}

/** Drop all per-session state. Called by the checks between arms; nothing in
 * production calls it, because a session's statement outlives one call. */
export function resetCheckpoints(): void {
  TRIGGERS.clear()
  INVOCATIONS.clear()
  LOGS.clear()
  RECORDED.clear()
}

function invocationOf(session: string): number {
  const next = (INVOCATIONS.get(session) ?? 0) + 1
  writeSession(INVOCATIONS, session, next)
  return next
}

function logFor(session: string): SignalLog {
  return LOGS.get(session) ?? openLog({ kind: "unobservable", blocker: ACTION_BLOCKER })
}

function detailOf(error: unknown): string {
  if (error instanceof Error) {
    const code = (error as { code?: unknown }).code
    return typeof code === "string" ? `${code}: ${error.message}` : error.message
  }
  return String(error)
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" ? (value as Record<string, unknown>) : {}
}

function textOf(value: unknown): string {
  return typeof value === "string" ? value : ""
}

function sessionOf(context: unknown): string {
  const record = asRecord(context)
  const direct = record.sessionID
  if (typeof direct === "string" && direct.length > 0) return direct
  const nested = asRecord(record.session)
  return typeof nested.id === "string" ? nested.id : ""
}

/** One line per delivered response, joined by ids, with the deferral cause the
 * daemon stated. Written once per (session, invocation, tool). */
function recordDelivery(
  base: CheckpointBase,
  session: string,
  invocation: number,
  trigger: Trigger,
  delivery: Delivery,
): void {
  const seen = RECORDED.get(session) ?? new Set<string>()
  if (seen.has(delivery.signal)) return
  seen.add(delivery.signal)
  for (const oldest of seen) {
    if (seen.size <= SIGNALS_KEPT) break
    seen.delete(oldest)
  }
  writeSession(RECORDED, session, seen)
  const log = logFor(session)
  // Rewritten as the newest, so a session that is still being answered keeps its log.
  writeSession(LOGS, session, log)
  noteOpportunity(log, {
    id: delivery.opportunity,
    session,
    invocation,
    eligible: true,
    reason: LIFETIME_REASON,
  })
  noteDelivery(log, delivery)
  if (log.opportunities.length > SIGNALS_KEPT) log.opportunities.splice(0, log.opportunities.length - SIGNALS_KEPT)
  if (log.deliveries.length > SIGNALS_KEPT) log.deliveries.splice(0, log.deliveries.length - SIGNALS_KEPT)
  base.events?.append("checkpoint", session, {
    channel: delivery.channel,
    tool: delivery.tool,
    opportunity: delivery.opportunity,
    signal: delivery.signal,
    appended_chars: delivery.appended_chars,
    reason: trigger.kind,
    expected_turns: trigger.expected_turns,
    needed_turns: trigger.needed_turns,
    observed: trigger.observed,
    censored: trigger.censored,
    action: "unobservable",
    blocker: ACTION_BLOCKER,
  })
}

function storeBody(store: StoreRead): string {
  return renderCanonical({ records: store.records, diagnostics: store.diagnostics })
}

async function readLedger(base: CheckpointBase, context: unknown): Promise<unknown> {
  const session = sessionOf(context)
  const invocation = invocationOf(session)
  let body: string
  try {
    body = storeBody(readStore(base.dir ?? process.cwd()))
  } catch (error) {
    // The answer is a sentence, not a thrown turn.
    body = `the ledger store could not be read: ${detailOf(error)}`
  }
  const trigger = triggerOf(session)
  const delivered = deliver(body, trigger, { session, invocation, tool: LEDGER_TOOL })
  if (trigger !== null && delivered.delivery !== null) {
    try {
      recordDelivery(base, session, invocation, trigger, delivered.delivery)
    } catch {
      // Telemetry is written after the body; a log that refuses the line is a
      // missing record, never a wrong answer.
    }
  }
  return { content: [{ type: "text", text: delivered.body }] }
}

/** Identity of the setup call, so a second setup on the same context registers
 * nothing twice — the editor has no "already added" answer to ask for. */
const REGISTERED = new WeakSet<object>()

/** Register the tool once, after the hook.
 *
 * The tool is registered whether or not a trigger is live: a tool that appears
 * only after the daemon states something cannot be relied on by the instructions
 * already in the request, and its absence would itself be the signal. */
export async function registerCheckpoint(ctx: unknown, base: CheckpointBase = {}): Promise<void> {
  const record = asRecord(ctx)
  const tool = asRecord(record.tool)
  if (typeof tool.transform !== "function") return
  if (REGISTERED.has(record)) return

  const spec = {
    name: LEDGER_TOOL,
    description: LEDGER_DESCRIPTION,
    input: { type: "object", properties: {}, required: [], additionalProperties: false },
    options: { codemode: false, permission: "allow" },
    execute: async (_input: unknown, context: unknown) => readLedger(base, context),
  }

  let added = 0
  await (tool.transform as (fn: (editor: unknown) => void) => Promise<unknown>)((editor: unknown) => {
    const sink = asRecord(editor)
    if (typeof sink.add !== "function") return
    const existing = typeof sink.list === "function" ? (sink.list as () => unknown[])() : []
    const present = new Set(
      (Array.isArray(existing) ? existing : []).map((entry) => textOf(asRecord(entry).name)),
    )
    if (present.has(spec.name)) return
    ;(sink.add as (value: unknown) => void)(spec)
    added += 1
  })
  // Registration is what `add` did, not what the call returned: marking the
  // record after an editor shape this shim did not recognise would make every
  // later setup call return early, with the tool absent and no trace of why.
  if (added > 0) REGISTERED.add(record)
}
