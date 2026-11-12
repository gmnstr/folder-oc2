/**
 * Outgoing-request oracle.
 *
 * Run: bun checks/oracle.ts <file.json>
 *      bun checks/oracle.ts --fixtures [dir]
 *
 * The oracle decides one question: could this array be the final lowered provider
 * request that the host lowering and `applyProjection` produce? It is the
 * independent half of the pair — `plugin/admission.ts` decides whether to send a
 * request, and this file decides whether it *could* be sent. The two are written
 * from the same contract and never from each other: nothing here imports
 * `plugin/admission.ts`, so a disagreement between them is information rather
 * than a shared blind spot.
 *
 * The input shape is the one evidence/e1-e3-host-contract.md records for 2.2.5
 * (and to-llm-message.ts:70-113 for the pinned tree):
 *   { id?: string, role: "system"|"user"|"assistant"|"tool", content: Part[] }
 * A lowered tool result is its own `role:"tool"` message with no message-level
 * id (E1.2); a provider-executed call keeps its result inside the assistant
 * message (to-llm-message.ts:88-94).
 *
 * A document may be a bare array (the request alone — rules R1-R4, R7) or an
 * object {request, preProjection, wire, expect, expectRepairs, expectWire}.
 * `preProjection` is the host array before the projection was applied; only R5
 * and R6 need it, because "preserved" is a claim about a difference and cannot
 * be evaluated against one array.
 *
 * ## The hook array is not the wire body (CORRECTIONS-OC2-2.2.5.md §2.3)
 *
 * Two host transforms run after the `context` hook returns and before the
 * request leaves the process. They are declared here, not inferred:
 *
 *   T1 media substitution — `boundImages(unsupportedParts(shaped.messages, …))`
 *      (model-request.ts:310) replaces media parts with short text; the passes
 *      are media-only, structure-preserving and size-reducing [I: §2.3].
 *   T2 missing-result repair — a tool call that reaches the daemon with no
 *      result is given a synthetic "Tool result missing" result (parent
 *      correction, §2.2/§2.3), so a lowered call with no result is not a wire
 *      defect.
 *
 * Consequences, and they are deliberate:
 *   - R1 no longer fails a call that has *no* result. Zero results is T2's input
 *     and is recorded as a repair, not a violation. What R1 still fails is a
 *     call with *two or more* results: the daemon only ever inserts a result
 *     where none exists, so a doubled result is not explainable by T2 and is
 *     exactly the adapter-introduced class this oracle exists to catch.
 *   - R5 and R6 compare the pre-projection array with the hook array, both of
 *     which are upstream of T1/T2, so neither is affected by the transforms.
 *   - When a document carries `wire` (the body a capture recorded), the hook
 *     array is compared with it allowing only T1 and T2 differences; anything
 *     else is a wire finding and makes the request invalid. With no capture the
 *     wire check reports `not-covered` — an absent comparison is not a pass, and
 *     claiming one would be the silent weakening this file must not do. The CLI
 *     enforces that: `not-covered` fails a document unless it carries an explicit
 *     `expectWire: "not-covered"`, which names the absence instead of hiding it.
 *
 * Known limit: no rule detects a *whole message* duplicated when the message
 * carries no tool-call id (a duplicated `user` or `system` message). A duplicated
 * assistant message that carries a call is caught, because its call id repeats
 * (R3); a duplicated id-less message is indistinguishable from a legitimate
 * repeated turn by content alone, and R6 skips a media part whose survivor is
 * ambiguous for the same reason. Adding a rule for it would need a shape signal
 * this array does not carry.
 */
import * as fs from "node:fs/promises"
import * as path from "node:path"

export const RULES = ["R1", "R2", "R3", "R4", "R5", "R6", "R7"] as const
export type RuleId = (typeof RULES)[number]
export type Side = "request" | "pre"

/** One rule violation. `message` is an index into the array named by `side`:
 * `request` is the final array, `pre` the pre-projection one. `part` carries the
 * tool-call id when the violation is about an exchange, otherwise a locator. */
export interface Violation {
  rule: RuleId
  side: Side
  message: number
  part: string
  detail: string
}

export interface Verdict {
  valid: boolean
  violations: Violation[]
  /** Host-transform effects the oracle accepted instead of failing (T1/T2). */
  repairs: Repair[]
  wire: WireStatus
  wireFindings: WireFinding[]
}

/** A declared host transform that explains an apparent defect. Recorded so a
 * reader can see what the oracle forgave rather than only what it caught. */
export interface Repair {
  kind: "daemon-missing-result"
  side: Side
  message: number
  part: string
  detail: string
}

export type WireStatus = "matched" | "mismatch" | "not-covered"

export interface WireFinding {
  /** Path into the wire body, e.g. "3.content.1". */
  at: string
  detail: string
}

export type Part = Record<string, unknown>

export interface RequestMessage {
  readonly id?: string
  readonly role: string
  readonly content: ReadonlyArray<Part>
}

// --- reading the array ------------------------------------------------------

function asObject(value: unknown): Record<string, unknown> {
  if (typeof value === "object" && value !== null) return value as Record<string, unknown>
  return {}
}

/** Normalise whatever arrived into the message shape the rules speak about.
 *
 * A missing or non-array `content` becomes `[]` rather than an exception: that
 * *is* the empty-content violation, and R4 is the rule that names it. A part
 * that is not an object becomes `{}`, which no rule matches — the rule set says
 * nothing about part vocabularies, and inventing a rule for it would refuse
 * requests on a claim this file cannot ground in the host contract. */
export function asRequest(value: unknown, label = "request"): RequestMessage[] {
  if (!Array.isArray(value)) throw new Error(`${label} must be an array of messages`)
  return value.map((raw) => {
    const message = asObject(raw)
    const content = Array.isArray(message.content) ? message.content.map(asObject) : []
    return {
      id: typeof message.id === "string" && message.id.length > 0 ? message.id : undefined,
      role: typeof message.role === "string" ? message.role : "",
      content,
    }
  })
}

/** The id of a tool part, or "" when it has none. A call or result without a
 * string id cannot be paired with anything, so it is invisible to R1/R2 — that
 * is the host's own condition, not a rule this file can invent (E4: no stored
 * tool part lacks an id). */
function partId(part: Part): string {
  return typeof part.id === "string" ? part.id : ""
}

function isCall(part: Part): boolean {
  return part.type === "tool-call" && typeof part.id === "string"
}

function isResult(part: Part): boolean {
  return part.type === "tool-result" && typeof part.id === "string"
}

function isMedia(part: Part): boolean {
  return part.type === "media"
}

/** `providerExecuted` is the host's marker for a call the provider ran itself:
 * to-llm-message.ts:35 sets it from `tool.provider?.executed`, and :89 keeps the
 * result beside such a call instead of lowering it to its own message.
 *
 * The spelling is not stable across the shapes this oracle is asked to read, so
 * the declared set is the union of what the two sibling implementations accept:
 * `part.executed` (OC2 2.2.5, `plugin/admission.ts:301-305`,
 * `project/src/rows.rs:482-485`), `part.providerExecuted` (the lowered hook array),
 * `part.provider_executed`, and the older nested `part.provider.executed`
 * (`project/src/rows.rs:482-485`, declared in PLAN-AMENDMENTS A2). Reading a
 * vocabulary the other implementations accept is what keeps the two from drifting;
 * a fixture per spelling pins it. */
function providerExecuted(part: Part): boolean {
  if (part.executed === true || part.providerExecuted === true || part.provider_executed === true) return true
  const provider = part.provider
  return typeof provider === "object" && provider !== null && (provider as Part).executed === true
}

/** Order-insensitive canonical form. Two media parts are "byte-identical" here
 * when they serialise identically apart from key order — which is what JSON
 * object identity means, and stricter than comparing only `data`. */
export function canonical(value: unknown): string {
  if (value === undefined) return "null"
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null"
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`
  const record = value as Record<string, unknown>
  const keys = Object.keys(record).sort()
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonical(record[key])}`).join(",")}}`
}

// --- rules ------------------------------------------------------------------

/** Index of the next assistant message after `from`, or the array length. This
 * is the exchange boundary: lowering places every result of an assistant message
 * immediately after it (to-llm-message.ts:101-112), so a result that turns up
 * past the next assistant message belongs to a different turn. */
function nextAssistant(messages: ReadonlyArray<RequestMessage>, from: number): number {
  for (let index = from + 1; index < messages.length; index += 1) {
    if (messages[index].role === "assistant") return index
  }
  return messages.length
}

/** R1 duplicated call-result.
 *
 * A non-provider-executed tool-call must not have more than one matching
 * tool-result in the messages after it and before the next assistant message.
 * Provider-executed calls are exempt because R7 governs them, not because their
 * pairing is unconstrained.
 *
 * Zero results is NOT a violation since CORRECTIONS-OC2-2.2.5.md §2.2/§2.3: a
 * `streaming` or `running` tool part lowers to a call with no result
 * (to-llm-message.ts:129-155 returns undefined unless the state is completed or
 * error), and the daemon repairs that call to a synthetic "Tool result missing"
 * result before sending. The repair is reported as a declared transform (T2), so
 * the array is accepted and the forgiveness is visible in the output. A doubled
 * result stays a violation: the daemon only inserts where none exists, so two
 * results for one id is not explainable by T2 and is the adapter-introduced
 * class this oracle is for.
 *
 * This supersedes the earlier reading of PLAN §C6 (a call with no result is
 * `host_invalid`, never dispatched). The review downgraded that: every drain
 * calls `settleStaleToolCalls` (`runner/llm.ts:79-80, 409-433`), so an unsettled
 * part reaching the hook was not found in 2.2.5 — but absence is not proven and
 * WP1a capture decides. Either way the host shape must not be reported as an
 * oracle failure.
 */
function checkCallsHaveResults(
  messages: ReadonlyArray<RequestMessage>,
  out: Violation[],
  repairs: Repair[],
) {
  messages.forEach((message, index) => {
    const end = nextAssistant(messages, index)
    message.content.forEach((part) => {
      if (!isCall(part) || providerExecuted(part)) return
      const id = partId(part)
      let count = 0
      for (let after = index + 1; after < end; after += 1) {
        for (const other of messages[after].content) {
          if (isResult(other) && partId(other) === id) count += 1
        }
      }
      if (count === 0) {
        repairs.push({
          kind: "daemon-missing-result",
          side: "request",
          message: index,
          part: id,
          detail: `tool-call ${id} has no result in the hook array; accepted as T2 (daemon inserts "Tool result missing")`,
        })
        return
      }
      if (count === 1) return
      out.push({
        rule: "R1",
        side: "request",
        message: index,
        part: id,
        detail: `tool-call ${id} has ${count} matching tool-result parts before the next assistant message (at most 1; the daemon never doubles a result)`,
      })
    })
  })
}

/** R2 result-without-call.
 *
 * Every tool-result must have a tool-call with the same id in its own segment:
 * the nearest assistant message at or before it, and no assistant message in
 * between. A provider-executed result shares its call's message and must follow
 * the call inside that message.
 *
 * The segment bound is the "no intervening next-assistant boundary" clause: a
 * result that survives its call's folding, or that lands after a later assistant
 * turn, is an orphan on the wire whichever way the array was built.
 */
function checkResultsHaveCalls(messages: ReadonlyArray<RequestMessage>, out: Violation[]) {
  messages.forEach((message, index) => {
    const inline = message.role === "assistant"
    let start = -1
    for (let before = inline ? index : index - 1; before >= 0; before -= 1) {
      if (messages[before].role === "assistant") {
        start = before
        break
      }
    }
    message.content.forEach((part, offset) => {
      if (!isResult(part)) return
      const id = partId(part)
      let found = false
      for (let at = start; at >= 0 && at <= index; at += 1) {
        messages[at].content.forEach((other, otherOffset) => {
          if (!isCall(other) || partId(other) !== id) return
          // An inline result is only paired by a call that precedes it.
          if (at === index && at === start && otherOffset > offset) return
          found = true
        })
        if (found) break
      }
      if (found) return
      out.push({
        rule: "R2",
        side: "request",
        message: index,
        part: id,
        detail: `tool-result ${id} has no tool-call with the same id before the next assistant boundary`,
      })
    })
  })
}

/** R3 duplicate-call-id. A call id is the pairing key; two calls sharing one
 * make every result ambiguous, and the store never produces it (E4.2: 0
 * duplicate tool-part ids per session). */
function checkDuplicateCallIds(messages: ReadonlyArray<RequestMessage>, out: Violation[]) {
  const seen = new Map<string, number>()
  messages.forEach((message, index) => {
    message.content.forEach((part) => {
      if (!isCall(part)) return
      const id = partId(part)
      const first = seen.get(id)
      if (first === undefined) {
        seen.set(id, index)
        return
      }
      out.push({
        rule: "R3",
        side: "request",
        message: index,
        part: id,
        detail: `tool-call id ${id} appears more than once (first at message ${first}, again at message ${index})`,
      })
    })
  })
}

/** R4 empty-content. No message has an empty content array, and no assistant
 * message is left with zero parts. Lowering never emits one — an assistant row
 * whose parts all filter out returns only its results, and with none it returns
 * nothing at all (to-llm-message.ts:96-108) — so an empty message in the array
 * is either a projection defect or a mutation. */
function checkEmptyContent(messages: ReadonlyArray<RequestMessage>, out: Violation[]) {
  messages.forEach((message, index) => {
    if (message.content.length > 0) return
    out.push({
      rule: "R4",
      side: "request",
      message: index,
      part: "-",
      detail: `message ${index} (role ${message.role || "?"}) has no parts`,
    })
  })
}

/** R7 provider-executed-inline. A provider-executed call need not have a result
 * at all (to-llm-message.ts:94 emits the call alone while the state is
 * unsettled), but it must not be duplicated by a separate one: the inline result
 * is the whole exchange, and a second copy is a request no provider accepts. */
function checkProviderExecuted(messages: ReadonlyArray<RequestMessage>, out: Violation[]) {
  const results = new Map<string, Array<{ message: number; offset: number }>>()
  messages.forEach((message, index) => {
    message.content.forEach((part, offset) => {
      if (!isResult(part)) return
      const id = partId(part)
      const list = results.get(id)
      if (list) list.push({ message: index, offset })
      else results.set(id, [{ message: index, offset }])
    })
  })
  messages.forEach((message, index) => {
    message.content.forEach((part, offset) => {
      if (!isCall(part) || !providerExecuted(part)) return
      const id = partId(part)
      const found = results.get(id) ?? []
      const inline = found.filter((entry) => entry.message === index && entry.offset > offset).length
      if (found.length <= 1 && (found.length === 0 || inline === 1)) return
      out.push({
        rule: "R7",
        side: "request",
        message: index,
        part: id,
        detail: `provider-executed tool-call ${id} carries ${found.length} tool-result parts (${inline} inline); it must not be duplicated by a separate result`,
      })
    })
  })
}

/** R5 system-preserved.
 *
 * System messages present before the projection are present after it, in order,
 * unchanged, and nothing else is: identity is the content itself (pin lowering
 * gives them no row id, `Message.system(message.text)`, to-llm-message.ts:134-135).
 * Two directions, because one mechanism cannot see both faults: the forward pass
 * is an order-preserving subsequence test, which catches a drop, a rewrite and a
 * reorder; the per-row counting pass catches an injection, including a repeat of
 * a row that was already there. A duplicate that the projection did have stays
 * correct because both directions count it.
 */
function checkSystemPreserved(
  before: ReadonlyArray<RequestMessage>,
  after: ReadonlyArray<RequestMessage>,
  out: Violation[],
) {
  const pre: Array<{ index: number; key: string }> = []
  before.forEach((message, index) => {
    if (message.role !== "system") return
    pre.push({ index, key: canonical({ role: message.role, content: message.content }) })
  })
  const post: Array<{ index: number; key: string }> = []
  after.forEach((message, index) => {
    if (message.role !== "system") return
    post.push({ index, key: canonical({ role: message.role, content: message.content }) })
  })
  let cursor = 0
  for (const entry of pre) {
    let found = -1
    for (let index = cursor; index < post.length; index += 1) {
      if (post[index].key === entry.key) {
        found = index
        break
      }
    }
    if (found < 0) {
      out.push({
        rule: "R5",
        side: "pre",
        message: entry.index,
        part: "-",
        detail: `system message ${entry.index} is missing from the request, changed, or out of order`,
      })
      continue
    }
    cursor = found + 1
  }
  const expected = new Map<string, number>()
  for (const entry of pre) expected.set(entry.key, (expected.get(entry.key) ?? 0) + 1)
  const seen = new Map<string, number>()
  for (const entry of post) {
    const count = (seen.get(entry.key) ?? 0) + 1
    seen.set(entry.key, count)
    if (count <= (expected.get(entry.key) ?? 0)) continue
    out.push({
      rule: "R5",
      side: "request",
      message: entry.index,
      part: "-",
      detail: `system message ${entry.index} is not in the pre-projection array, or repeats a row the projection did not repeat`,
    })
  }
}

function mediaOf(messages: ReadonlyArray<RequestMessage>) {
  const parts: Array<{ message: number; offset: number; owner?: string; key: string }> = []
  messages.forEach((message, index) => {
    message.content.forEach((part, offset) => {
      if (!isMedia(part)) return
      parts.push({ message: index, offset, owner: message.id, key: canonical(part) })
    })
  })
  return parts
}

/** R6 media-preserved.
 *
 * Media parts are byte-identical and in the same relative position. Two
 * directions, because they catch different faults:
 *
 *  - Every media part in the request must exist identically in the pre-projection
 *    array, and in the same order. That is the direction that catches a rewrite
 *    (the per-provider MIME adaptation `Goe` and the payload caps `Xoe` run after
 *    the hook, so a request the hook saw can come back different) and a
 *    substitution.
 *  - A media part inside a row that survived must still be there, at the same
 *    index of that message's content. The projection copies messages verbatim
 *    (`applyProjection` moves whole `Message` objects, plugin/projection.ts:163-178),
 *    so a part that moved inside a surviving message was not the projection. A
 *    row id that appears more than once is checked once per surviving copy;
 *    duplication makes a copy harder to attribute, never exempt.
 *
 * A row the projection dropped is not a violation: folding a question that
 * carried an image replaces it with the summary by design, and the daemon bills
 * the bytes. Only an id-less message escapes this check, and lowering never puts
 * media there (media is attached to `user` rows, to-llm-message.ts:120-131).
 */
function checkMediaPreserved(
  before: ReadonlyArray<RequestMessage>,
  after: ReadonlyArray<RequestMessage>,
  out: Violation[],
) {
  const pre = mediaOf(before)
  const post = mediaOf(after)
  let cursor = 0
  for (const part of post) {
    const at = pre.findIndex((entry) => entry.key === part.key)
    if (at < 0) {
      out.push({
        rule: "R6",
        side: "request",
        message: part.message,
        part: "media",
        detail: `media part at request[${part.message}][${part.offset}] is not byte-identical to any pre-projection media part`,
      })
      continue
    }
    let ordered = -1
    for (let index = cursor; index < pre.length; index += 1) {
      if (pre[index].key === part.key) {
        ordered = index
        break
      }
    }
    if (ordered < 0) {
      out.push({
        rule: "R6",
        side: "request",
        message: part.message,
        part: "media",
        detail: `media part at request[${part.message}][${part.offset}] is out of its pre-projection order`,
      })
      continue
    }
    cursor = ordered + 1
  }
  const survivors = new Map<string, number[]>()
  after.forEach((message, index) => {
    if (!message.id) return
    const list = survivors.get(message.id)
    if (list) list.push(index)
    else survivors.set(message.id, [index])
  })
  for (const part of pre) {
    if (!part.owner) continue
    const targets = survivors.get(part.owner)
    // A dropped row is not a violation (above). A row that survived, however
    // often, must still carry the media at the same index of its content: a
    // duplicated id makes every copy checkable, not none.
    if (!targets) continue
    const lost = targets.filter((index) => {
      const changed = after[index].content[part.offset]
      return !(changed !== undefined && isMedia(changed) && canonical(changed) === part.key)
    })
    if (lost.length === 0) continue
    out.push({
      rule: "R6",
      side: "pre",
      message: part.message,
      part: "media",
      detail:
        targets.length === 1
          ? `media part pre[${part.message}][${part.offset}] (row ${part.owner}) is gone or altered in the request`
          : `media part pre[${part.message}][${part.offset}] (row ${part.owner}) is gone or altered in ${lost.length} of ${targets.length} surviving copies of the row`,
    })
  }
}

// --- wire body: T1 media substitution, T2 result repair ---------------------

type Token =
  | { kind: "message"; role: string; id: string | undefined; at: string }
  | { kind: "media"; json: string; at: string }
  | { kind: "call"; id: string; json: string; at: string }
  | { kind: "result"; id: string; json: string; at: string }
  | { kind: "part"; json: string; at: string; label: string; type: string }

function tokens(messages: ReadonlyArray<RequestMessage>): Token[] {
  const out: Token[] = []
  messages.forEach((message, index) => {
    out.push({ kind: "message", role: message.role, id: message.id, at: `${index}` })
    message.content.forEach((part, offset) => {
      const at = `${index}.content.${offset}`
      const json = canonical(part)
      if (isMedia(part)) return out.push({ kind: "media", json, at })
      if (isCall(part)) return out.push({ kind: "call", id: partId(part), json, at })
      if (isResult(part)) return out.push({ kind: "result", id: partId(part), json, at })
      out.push({ kind: "part", json, at, label: partLabel(part), type: typeof part.type === "string" ? part.type : "" })
    })
  })
  return out
}

function partLabel(part: Part): string {
  const type = typeof part.type === "string" ? part.type : "unknown"
  if (type !== "text" || typeof part.text !== "string") return `${type} part`
  const preview = part.text.length > 40 ? `${part.text.slice(0, 40)}…` : part.text
  return `text part ${JSON.stringify(preview)}`
}

function describe(token: Token): string {
  if (token.kind === "message") return `message role=${token.role}${token.id === undefined ? "" : ` id=${token.id}`}`
  if (token.kind === "media") return "media part"
  if (token.kind === "call") return `tool-call ${token.id}`
  if (token.kind === "result") return `tool-result ${token.id}`
  return token.label
}

/** True when the wire tokens from `start` form a whole message made only of
 * results the daemon invented (T2): a `role:"tool"` message whose every result
 * has an id that the hook array carries no result for. That message is inserted
 * by the repair, so the hook side has no counterpart and skipping it is a
 * declared difference rather than a finding. */
function isInsertedRepairMessage(
  wireTokens: ReadonlyArray<Token>,
  start: number,
  repaired: ReadonlySet<string>,
  hookResultIds: ReadonlySet<string>,
): boolean {
  const first = wireTokens[start]
  if (first === undefined || first.kind !== "message" || first.role !== "tool") return false
  const parts = wireTokens.slice(start + 1).filter((token) => token.kind !== "message")
  const count = wireTokens.slice(start + 1).findIndex((token) => token.kind === "message")
  const own = count === -1 ? parts : parts.slice(0, count)
  return (
    own.length > 0 &&
    own.every((token) => token.kind === "result" && repaired.has(token.id) && !hookResultIds.has(token.id))
  )
}

/** Compare the hook array with a captured wire body, allowing exactly T1 (a
 * media part replaced by a text part, one slot for one slot) and T2 (a result
 * invented for a call that had none). Everything else is a finding: no tolerance
 * for reordered, dropped or duplicated non-media content. */
export function compareWire(
  hook: ReadonlyArray<RequestMessage>,
  wire: ReadonlyArray<RequestMessage>,
  repairs: ReadonlyArray<Repair>,
): WireFinding[] {
  const hookTokens = tokens(hook)
  const wireTokens = tokens(wire)
  const repaired = new Set(repairs.map((repair) => repair.part))
  const hookResultIds = new Set(
    hook.flatMap((message) => message.content.filter(isResult).map((part) => partId(part))),
  )
  const findings: WireFinding[] = []
  let from = 0
  let to = 0
  while (from < hookTokens.length || to < wireTokens.length) {
    const left = hookTokens[from]
    const right = wireTokens[to]
    // T2 is declared, so it is settled before either side is called exhausted: a
    // repair at the tail of the body leaves the hook with nothing left to pair
    // against, and reading that as "the wire has an extra message" would refuse a
    // body the header (lines 36-39) declares acceptable. Both tolerances are
    // keyed on the wire side only, so neither needs `left`.
    if (isInsertedRepairMessage(wireTokens, to, repaired, hookResultIds)) {
      to += 1
      while (to < wireTokens.length && wireTokens[to].kind !== "message") to += 1
      continue
    }
    if (right !== undefined && right.kind === "result" && repaired.has(right.id) && !hookResultIds.has(right.id)) {
      // T2 inline repair: the daemon appended the invented result to the call's message.
      to += 1
      continue
    }
    if (left === undefined) {
      findings.push({ at: right.at, detail: `wire body has an extra ${describe(right)}` })
      to += 1
      continue
    }
    if (right === undefined) {
      findings.push({ at: left.at, detail: `wire body is missing ${describe(left)}` })
      from += 1
      continue
    }
    if (left.kind === "media" && right.kind !== "message") {
      if (right.kind === "media") {
        if (right.json !== left.json) findings.push({ at: left.at, detail: "media part differs between hook and wire" })
      } else if (right.kind !== "part" || right.type !== "text") {
        // T1 is `unsupportedParts` replacing a media part with a text part, one
        // slot for one slot (model-request.ts:310). A call, a result or any
        // non-text part standing in that slot is not the declared transform.
        findings.push({ at: left.at, detail: `wire has ${describe(right)}, hook has ${describe(left)}` })
      }
      from += 1
      to += 1
      continue
    }
    if (left.kind === "message") {
      if (right.kind !== "message" || right.role !== left.role || right.id !== left.id) {
        findings.push({ at: left.at, detail: `wire has ${describe(right)}, hook has ${describe(left)}` })
      }
      from += 1
      to += 1
      continue
    }
    // The kinds that reach here are a call, a result, a text part and a media part:
    // a message was answered above, and a media part only survives against a
    // message. A call and a result are the pair that must still be the same call,
    // so their ids are compared; a part and a media part carry no id to compare —
    // for those two, being the same kind is the whole test.
    const sameShape =
      right.kind !== left.kind
        ? false
        : left.kind === "call"
          ? right.kind === "call" && right.id === left.id
          : left.kind === "result"
            ? right.kind === "result" && right.id === left.id
            : true
    // `sameShape` can be true only where the two kinds agree, so a message on the
    // right is already a mismatch; the bodies compared here belong to the four
    // kinds that carry one.
    if (!sameShape || (right.kind !== "message" && right.json !== left.json)) {
      findings.push({ at: left.at, detail: `wire has ${describe(right)}, hook has ${describe(left)}` })
    }
    from += 1
    to += 1
  }
  return findings
}

// --- entry points -----------------------------------------------------------

/** Decide one request. `before` is the pre-projection array; without it the
 * rules that speak about preservation (R5, R6) are not evaluated, because they
 * cannot be — an absent comparison is not a pass. `wire` is the body a capture
 * recorded; without it the wire check is `not-covered`, which is reported and
 * never counted as a match. */
export function validate(requestValue: unknown, beforeValue?: unknown, wireValue?: unknown): Verdict {
  const messages = asRequest(requestValue)
  const before = beforeValue === undefined ? undefined : asRequest(beforeValue, "preProjection")
  const violations: Violation[] = []
  const repairs: Repair[] = []
  checkCallsHaveResults(messages, violations, repairs)
  checkResultsHaveCalls(messages, violations)
  checkDuplicateCallIds(messages, violations)
  checkEmptyContent(messages, violations)
  checkProviderExecuted(messages, violations)
  if (before) {
    checkSystemPreserved(before, messages, violations)
    checkMediaPreserved(before, messages, violations)
  }
  violations.sort((left, right) => {
    if (left.message !== right.message) return left.message - right.message
    return left.rule < right.rule ? -1 : left.rule > right.rule ? 1 : 0
  })
  const wireFindings =
    wireValue === undefined ? [] : compareWire(messages, asRequest(wireValue, "wire"), repairs)
  const wire: WireStatus =
    wireValue === undefined ? "not-covered" : wireFindings.length === 0 ? "matched" : "mismatch"
  return { valid: violations.length === 0 && wire !== "mismatch", violations, repairs, wire, wireFindings }
}

/** A fixture may carry the rule ids it exercises. The expectation is the exact
 * set — a fixture that claims R1 and also produces R4 is a broken fixture, not a
 * passing one. */
export function expectedRules(document: unknown): RuleId[] | undefined {
  if (Array.isArray(document)) return undefined
  const record = asObject(document)
  if (record.expect === undefined) return undefined
  if (!Array.isArray(record.expect)) throw new Error("expect must be an array of rule ids")
  return record.expect.map((value) => {
    const rule = String(value)
    if (!(RULES as ReadonlyArray<string>).includes(rule)) throw new Error(`unknown rule id in expect: ${rule}`)
    return rule as RuleId
  })
}

export function validateDocument(document: unknown): Verdict {
  if (Array.isArray(document)) return validate(document)
  const record = asObject(document)
  // Capture-derived fixtures name the array `messages` (it mirrors the hook
  // payload); hand-written ones name it `request`. Both are the same array.
  const request = record.request ?? record.messages
  if (!Array.isArray(request)) throw new Error("document.request must be an array of messages")
  return validate(request, record.preProjection, record.wire)
}

/** How many declared-transform repairs the document claims. A fixture that
 * exercises T2 states it, so a silently different repair count fails. */
export function expectedRepairs(document: unknown): number | undefined {
  if (Array.isArray(document)) return undefined
  const value = asObject(document).expectRepairs
  if (value === undefined) return undefined
  if (typeof value !== "number") throw new Error("expectRepairs must be a number")
  return value
}

export function expectedWire(document: unknown): WireStatus | undefined {
  if (Array.isArray(document)) return undefined
  const value = asObject(document).expectWire
  if (value === undefined) return undefined
  const status = String(value)
  if (status !== "matched" && status !== "mismatch" && status !== "not-covered") {
    throw new Error(`unknown expectWire value: ${status}`)
  }
  return status
}

export function sameRules(found: ReadonlyArray<RuleId>, expected: ReadonlyArray<RuleId>): boolean {
  const left = [...new Set(found)].sort().join(",")
  const right = [...new Set(expected)].sort().join(",")
  return left === right
}

// --- CLI --------------------------------------------------------------------

const FIXTURES = path.join(import.meta.dir, "fixtures", "requests")

function report(file: string, document: unknown) {
  const verdict = validateDocument(document)
  const expected = expectedRules(document)
  const repairs = expectedRepairs(document)
  const wire = expectedWire(document)
  for (const violation of verdict.violations) {
    console.log(`FAIL ${violation.rule} [${violation.side}:${violation.message}] ${violation.detail}`)
  }
  for (const repair of verdict.repairs) {
    console.log(`repair ${repair.kind} [${repair.side}:${repair.message}] ${repair.detail}`)
  }
  for (const finding of verdict.wireFindings) {
    console.log(`WIRE FAIL [${finding.at}] ${finding.detail}`)
  }
  console.log(`wire ${verdict.wire}${verdict.wire === "not-covered" ? " (no capture in document; not a pass)" : ""}`)
  if (verdict.valid) console.log("request ok")
  console.log(
    JSON.stringify({
      valid: verdict.valid,
      violations: verdict.violations,
      repairs: verdict.repairs,
      wire: verdict.wire,
      wireFindings: verdict.wireFindings,
    }),
  )
  const rules = verdict.violations.map((violation) => violation.rule)
  const matched = expected === undefined ? undefined : sameRules(rules, expected)
  if (expected !== undefined) {
    console.log(`expect ${expected.join("+") || "none"} ${matched ? "ok" : `FAIL got ${rules.join("+") || "none"}`}`)
  }
  const repairsMatch = repairs === undefined || repairs === verdict.repairs.length
  if (repairs !== undefined) {
    console.log(`expect repairs ${repairs} ${repairsMatch ? "ok" : `FAIL got ${verdict.repairs.length}`}`)
  }
  const wireMatch = wire === undefined ? verdict.wire !== "not-covered" : wire === verdict.wire
  if (wire !== undefined) {
    console.log(`expect wire ${wire} ${wireMatch ? "ok" : `FAIL got ${verdict.wire}`}`)
  } else if (verdict.wire === "not-covered") {
    console.log("expect wire FAIL not-covered with no expectWire opt-out (name the absence to accept it)")
  }
  const ok = verdict.valid && (matched ?? true) && repairsMatch && wireMatch
  return { ok, file }
}

async function single(file: string) {
  const document = JSON.parse(await Bun.file(file).text())
  const result = report(file, document)
  console.log(`${result.ok ? "ok  " : "FAIL"} ${path.basename(file)}`)
  process.exit(result.ok ? 0 : 1)
}

async function fixtures(dir: string) {
  const names = (await fs.readdir(dir))
    .filter((name) => name.endsWith(".json") && name !== "MANIFEST.json")
    .sort()
  if (names.length === 0) throw new Error(`no fixtures in ${dir}`)
  const outcomes: Array<{ file: string; expect: RuleId[]; valid: boolean; ok: boolean }> = []
  for (const name of names) {
    const file = path.join(dir, name)
    const document = JSON.parse(await Bun.file(file).text())
    const expected = expectedRules(document) ?? []
    const repairs = expectedRepairs(document)
    const wire = expectedWire(document)
    const verdict = validateDocument(document)
    const rules = verdict.violations.map((violation) => violation.rule)
    const repairsOk = repairs === undefined || repairs === verdict.repairs.length
    const wireOk = wire === undefined ? verdict.wire !== "not-covered" : wire === verdict.wire
    const ok = sameRules(rules, expected) && repairsOk && wireOk
    outcomes.push({ file: name, expect: expected, valid: verdict.valid, ok })
    const extras = [
      repairs === undefined ? "" : ` repairs ${repairs}${repairsOk ? "" : ` got ${verdict.repairs.length}`}`,
      wire === undefined
        ? verdict.wire === "not-covered"
          ? " wire not-covered (no expectWire opt-out)"
          : ""
        : ` wire ${wire}${wireOk ? "" : ` got ${verdict.wire}`}`,
    ].join("")
    console.log(
      `${ok ? "ok  " : "FAIL"} ${name} expect ${expected.join("+") || "none"} got ${rules.join("+") || "none"}${extras}`,
    )
    if (!ok) {
      for (const violation of verdict.violations) {
        console.log(`     ${violation.rule} [${violation.side}:${violation.message}] ${violation.detail}`)
      }
      for (const finding of verdict.wireFindings) {
        console.log(`     WIRE [${finding.at}] ${finding.detail}`)
      }
    }
  }
  const failed = outcomes.filter((outcome) => !outcome.ok).length
  console.log(JSON.stringify({ fixtures: outcomes.length, failed }))
  process.exit(failed === 0 ? 0 : 1)
}

async function main() {
  const args = process.argv.slice(2)
  // Bare invocation is the gate's mode (`verify.sh` runs every checks/*.ts with no
  // arguments), so it must be self-sufficient: the checked-in fixtures, no argv.
  if (args.length === 0) {
    await fixtures(FIXTURES)
    return
  }
  if (args[0] === "--fixtures") {
    await fixtures(args[1] ? path.resolve(args[1]) : FIXTURES)
    return
  }
  if (args[0].startsWith("--")) {
    console.log("usage: bun checks/oracle.ts [<file.json> | --fixtures [dir]]  (no arguments = --fixtures)")
    process.exit(2)
  }
  await single(path.resolve(args[0]))
}

if (import.meta.main) await main()
