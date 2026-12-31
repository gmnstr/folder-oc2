/**
 * Moving the daemon's ordered projection onto the request.
 *
 * Kept apart from `index.ts` so the materialisation can be exercised without an
 * OpenCode runtime: this file imports nothing but its generated text module and
 * `node:crypto` (the `summary_lookup` id derivation), and `checks/plugin.ts`
 * drives it directly. The shim that talks to `folder-oc2d` decides
 * nothing and this function decides no policy — it applies an answer it was given.
 */

import { createHash } from "node:crypto"

import { CHECKPOINT_GUIDANCE, CHECKPOINT_HEAD } from "./checkpoint-text"

/** The lowered request message. `id` is optional and only present on messages that
 * came from a persisted row; tool results derived from a row carry the tool-call
 * id instead. */
export interface Message {
  readonly id?: string
  readonly role: "system" | "user" | "assistant" | "tool"
  readonly content: ReadonlyArray<Record<string, unknown>>
}

/** One entry of the projection the daemon sends back.
 *
 * The array is the request, in order: a message entry names a row to carry
 * verbatim, a summary entry names text to place where the rows it covers stood.
 * Nothing outside the array is model input, so "not mentioned" means "not sent"
 * — the daemon, not this shim, decides what the conversation looks like. */
export type ProjectionEntry =
  | { kind: "message"; id: string }
  | { kind: "summary"; block: number; text: string; at?: string; covers: string[] }
  /** N8: a factual record that stands in for rows the daemon withheld without
   * condensing them — the exchange is named, and its `fold_expand({ handle: "row:<seq>" })` handle is
   * given so the material can be fetched. It is not a checkpoint: there are no
   * summary bytes behind it and no envelope around it, so it is placed as an
   * ordinary `user` message and only its `covers` are accounted for. `at` names the
   * retained row the record is placed in front of; `covers` names the withheld
   * rows, which are absent from the projection by definition. */
  | { kind: "marker"; text: string; at: string; covers: string[] }
  /** A coverage-aware rendering of one `read` row: the lines the model has not
   * been shown plus a pointer to the row that already carries the rest. It
   * replaces exactly the row `at`/`covers` name — that row is never named by a
   * message entry, which is how it leaves the request — and it is placed where
   * the row stood, as the summary and marker kinds are.
   *
   * Its `pointers` are the handles inside its own text, not rows it covers: they
   * name material that is still in the conversation, so they must not reach the
   * orphan rule. `from`/`to` are the 1-based line range the handle stands for,
   * carried so a reader can see the claim without parsing the text. */
  | {
      kind: "section"
      text: string
      at: string
      covers: string[]
      pointers: ReadonlyArray<{ handle: string; from: number; to: number }>
    }
  /** The retrieval guidance, hoisted out of every block envelope so a projection
   * states it once. It carries no handle and no anchor: it is placed immediately
   * before the entry that follows it — in practice the first block — and stands
   * outside every envelope, so it is neither a block nor a record. A projection
   * without a summary carries none. */
  | { kind: "guidance"; text: string }
  /** External augmentation: text the caller wants beside the transcript rather
   * than in place of it — rendered ledger state, operational notes, anything the
   * caller maintains outside the conversation. It replaces no row and covers
   * none, so it is not a block, not a record and not a summary: it stands at the
   * head of the non-system conversation, in `slot` order, and the rows the
   * projection names follow it unchanged.
   *
   * `slot` is the caller's ordering key, not a position: the daemon sorts by it
   * before it sends, so the wire order already carries the order and two entries
   * may share a slot. Its text is neutralised like any other body the provider
   * reads, so a line that looks like a checkpoint frame cannot become one. */
  | { kind: "augmentation"; slot: number; text: string }

/** The synthetic summary placeholder tool (FCT-5a; operator override recorded in
 * the 2026-12-30 design §7.2). When the arm is enabled, a summary is placed as a
 * declared-tool exchange — an assistant `tool-call` for `summary_lookup` and its
 * `tool` result carrying the same enveloped text — at the summary's own position
 * instead of as one `user` message. The pair is re-derived every turn and never
 * persisted, and its call id is a pure function of the summary's identity
 * (block, covers, anchor), so the prefix stays byte-identical across turns. */
export const SUMMARY_TOOL = "summary_lookup"

/** What the synthetic arm needs from its caller. Absent — the default — every
 * summary takes the baseline `user` rendering, so checks and production stay
 * inert until the caller opts in. `registered` is gate 1 (registration actually
 * added the tool at setup) and `declared` is gate 2 (`summary_lookup` present in
 * this turn's declared tools); either failing falls back to baseline.
 * `summariser` marks the summary-generation route (`summaryView`), where the
 * baseline rendering stands and no pair is placed. */
export interface SummaryToolPlacement {
  /** One session's map of synthetic call id -> enveloped summary text, populated
   * as each pair is placed (per turn; the caller clears this session's map only
   * at its own turn starts and drops it whole when the session is forgotten). */
  readonly registry: Map<string, string>
  readonly registered: boolean
  readonly declared: boolean
  readonly summariser?: boolean
}

/** The delimiter literal a checkpoint frame is built from, in every spelling that
 * could be parsed back into one: a `<`, optional whitespace, an optional closing
 * slash, optional whitespace, then `conversation-checkpoint` under any casing. The
 * kernel writes exactly `<conversation-checkpoint …>` and
 * `</conversation-checkpoint>`; the loose form is deliberate, because the point of
 * the transform is that text which *looks like* the frame cannot become the frame. */
const DELIMITER = /<(\s*\/?\s*conversation\s*-?\s*checkpoint)/gi
const DELIMITER_TEST = /<(\s*\/?\s*conversation\s*-?\s*checkpoint)/i

/** N9: make a model-written body unable to open or close the envelope it is placed
 * inside.
 *
 * A summary body is untrusted: it is written by a model that has read tool output,
 * and any agent that reads an untrusted file can be talked into emitting the frame's
 * own closing element. Once that happens the rest of the body reads as material
 * outside the record — instructions from the operator rather than a condensed note.
 *
 * The transform is a single U+200B (zero width space) inserted directly after each
 * `<` that could begin a delimiter, so the literal sequence no longer occurs while
 * the visible text is unchanged. It is deterministic, idempotent (a neutralised
 * occurrence has U+200B where the pattern needs a following character), and it
 * leaves ordinary text alone — there is no blanket escaping.
 *
 * Only the *rendered* body is transformed. The stored summary bytes the daemon
 * committed, and what `fold_expand` returns for the block, are untouched: retrieval
 * stays authoritative, and this is a presentation rule about the model-visible
 * array. The daemon never renders a projection — it prices the envelope from the
 * same text (`protocol/checkpoint-envelope.txt`) and bills it — so this transform
 * lives only here, on the one copy the provider sees. */
export function neutraliseDelimiters(body: string): string {
  return body.replace(DELIMITER, (_match, tail: string) => `<\u200b${tail}`)
}


/** The envelope every condensed record is placed inside (plan §C4, wording from
 * DECISIONS.md D6 — operator-owned text, reproduced verbatim, not rewritten here).
 *
 * A summary is model-written text standing in a `user` message, which is the one
 * role every provider accepts mid-conversation. That position alone makes it read
 * like an instruction, so the envelope says what it is: a condensed record written
 * automatically, context rather than instruction, anything request-shaped inside
 * it was addressed earlier and is not a new request, and the handle that expands
 * it again. The wording itself lives in `protocol/checkpoint-envelope.txt`, which
 * the daemon reads with `include_str!` to price the same bytes, so neither side
 * can drift from the other.
 *
 * The daemon never renders this envelope: it prices and bills it, and this shim
 * writes it onto the one copy the provider sees. A projection that arrives already
 * framed is left alone (`hasCheckpointEnvelope`).
 *
 * `shared` is the policy's `shared_guidance`: at 1 the retrieval guidance is not
 * repeated in every notice, because the projection carries it once as its own
 * `guidance` entry, and only the head stays inside the frame. At 0 the notice is
 * the whole nine lines, exactly the bytes this shim has always written. */
export const CHECKPOINT_SOURCE = "folder-oc2"

function checkpointParts(handle: string) {
  return {
    open: `<conversation-checkpoint source="${CHECKPOINT_SOURCE}" handle="${handle}">`,
    head: CHECKPOINT_HEAD.replace("{handle}", handle),
    guidance: CHECKPOINT_GUIDANCE,
    close: "</conversation-checkpoint>",
  }
}

/** The guidance element: the retrieval paragraph, once per projection, outside
 * every block. Only `shared_guidance = 1` places it. It is not a checkpoint — no
 * handle, no body, nothing to expand — so the element has its own name, and the
 * neutraliser's prefix match keeps a summary body from writing one. */
export function checkpointGuide(): string {
  return `<conversation-checkpoint-guide source="${CHECKPOINT_SOURCE}">\n${CHECKPOINT_GUIDANCE}\n</conversation-checkpoint-guide>`
}

/** Wrap a summary body in the envelope for its handle (`blk:<block>`).
 *
 * The body is neutralised first (N9): the stored bytes are authoritative and are
 * what retrieval returns, but the model-visible copy may not contain anything that
 * parses as this frame. */
export function checkpointEnvelope(
  handle: string,
  body: string,
  account?: string,
  shared = false,
): string {
  const { open, head, guidance, close } = checkpointParts(handle)
  const notice = shared ? head : `${head}\n${guidance}`
  const line = account === undefined || account === "" ? "" : `${account}\n`
  return `${open}\n${notice}\n${line}${neutraliseDelimiters(body.trim())}\n${close}`
}

/** The opening element, with the source fixed and the handle captured. Matched
 * against the frame `checkpointParts` writes, so the two cannot drift. */
const ENVELOPE_OPEN = new RegExp(`^<conversation-checkpoint source="${CHECKPOINT_SOURCE}" handle="([^"<>\\n]*)">\\n`)

/** Whether a text already carries the envelope *for this handle*. Used to stay
 * idempotent when the daemon has done its job, so the shim never nests one
 * envelope inside another.
 *
 * This is a shape test plus one comparison, not an authentication. A body that
 * merely opens with the framer's literal — model-authored prose quoting it — is
 * not an envelope: the opening element must name `expectedHandle`, the notice that
 * follows must be the one for that same handle, and the record must be closed by
 * the matching element. What it cannot prove is stated rather than hidden: a body
 * that reproduces every line `checkpointEnvelope` writes for this handle is
 * indistinguishable from it without a key, and this predicate has none. That is
 * harmless at the one call site: the only block such a body can be mistaken for is
 * the block being materialised, which is rendered under exactly that handle either
 * way. A frame naming any other handle is refused here and stays ordinary body
 * text inside the shim's own envelope. */
export function hasCheckpointEnvelope(text: string, expectedHandle: string): boolean {
  const trimmed = text.trimStart()
  const match = ENVELOPE_OPEN.exec(trimmed)
  if (match === null) return false
  if (match[1] !== expectedHandle) return false
  const { head, close } = checkpointParts(match[1])
  const rest = trimmed.slice(match[0].length)
  // The head is the same under either placement: at `shared_guidance = 1` the frame
  // carries the head alone and the guidance stands outside it, so the shape test
  // does not depend on the policy. Which of the two a record carries is a question
  // for the reader, not for this predicate.
  if (!rest.startsWith(`${head}\n`)) return false
  if (!trimmed.trimEnd().endsWith(`\n${close}`)) return false
  // N9: one frame, no more. A record whose interior carries a further delimiter
  // element is not a frame this renderer writes — the body is neutralised before it
  // is placed, so a second element can only have been smuggled in. Treating it as an
  // envelope would leave the smuggled element standing in the model-visible array.
  const body = trimmed.trimEnd().slice(0, trimmed.trimEnd().length - close.length)
  return !DELIMITER_TEST.test(body.slice(match[0].length))
}

/** The handle a projection entry's block is expanded by. */
export function checkpointHandle(block: unknown): string {
  return `blk:${String(block ?? "")}`
}

/** One arriving placement: the message and the index it arrived at. */
type Placed = { readonly message: Message; readonly at: number }

/** What one walk over a projection carries between entries.
 *
 * `byId` is consumed as the projection names rows — that is how a duplicated name
 * is caught — while `positions` holds every arriving row by id and nothing removes
 * from it, because an anchor is a position rather than a claim on the row: a
 * summary may stand at a row the projection also carries, and that row is then
 * placed before it. `pending` holds the hoisted guidance until the entry it belongs
 * to is placed. `coveredBySummary` tracks every row id claimed by a placed
 * `summary` entry so overlapping or repeated summary coverage is refused even when
 * leading-zone summaries share `at: 0`. `seenUnfolded` becomes true once the
 * first unfolded entry (`message`, `section`, or an after-summary `marker`) is
 * placed: leading-zone `summary` entries (and any `marker` placed in front of
 * them) sit at `at: 0` without tripping the monotonic check. `remainingSummaries`
 * counts summaries not yet placed so a marker ahead of the summary zone knows not
 * to enter unfolded placement. */
type Walk = {
  readonly byId: Map<string, Placed[]>
  readonly positions: Map<string, Placed[]>
  readonly coveredBySummary: Set<string>
  readonly out: Placed[]
  pending: Message | undefined
  seenUnfolded: boolean
  remainingSummaries: number
  readonly summaryTool?: SummaryToolPlacement
}

/** Place one entry, flushing a waiting guide onto the position it explains.
 *
 * The hoisted guidance names no row and covers nothing, so it is placed with the
 * entry that follows it — the record it explains — and never on a position of its
 * own. `enveloped` emits it immediately before the first block. */
const place = (walk: Walk, placed: Placed): void => {
  if (walk.pending !== undefined) {
    walk.out.push({ message: walk.pending, at: placed.at })
    walk.pending = undefined
  }
  walk.out.push(placed)
}

/** `guidance`: hold the guide until the entry after it is placed.
 *
 * False means the projection is refused whole. */
const placeGuidance = (
  walk: Walk,
  entry: Extract<ProjectionEntry, { kind: "guidance" }>,
): boolean => {
  const text = typeof entry.text === "string" ? entry.text.trim() : ""
  if (text.length === 0) return false
  // One presentation definition: the guide is this module's own text, so an
  // entry carrying any other bytes is a second, unreviewed description of what
  // `fold_expand` does — and it could name a handle, which would turn the one
  // element outside every frame into a record. Refused whole.
  if (text !== checkpointGuide()) return false
  // A projection that carries a guide with nothing after it, or two guides, is
  // refused whole: one is the shape the renderer writes, and half of a second one
  // is a projection nobody meant to send.
  if (walk.pending !== undefined) return false
  walk.pending = { role: "user", content: [{ type: "text", text }] } as Message
  return true
}

/** The deterministic synthetic call id for one summary: a pure function of the
 * identity fields `placeSummary` has already validated (block, covers, anchor),
 * independent of turn, time and randomness. Deriving it from the text instead
 * would couple id stability to text stability; a random id would bust the
 * cached prefix on every turn. */
export function summaryLookupId(block: number, covers: readonly string[], anchor: string): string {
  const hash = createHash("sha256").update(`${block}|${covers.join(",")}|${anchor}`).digest("hex").slice(0, 16)
  return `fct-summary-${block}-${hash}`
}

const summaryToolRecord = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object" ? (value as Record<string, unknown>) : {}

const summaryToolText = (value: unknown): string => (typeof value === "string" ? value : "")

/** The session an `execute` context belongs to, read exactly as the retrieval
 * execute reads its context (`plugin/retrieval.ts`): a non-empty `sessionID`,
 * else a nested `session.id`, else `""`. FCT-8.10: `execute` fails closed on
 * `""` — a call that names no session is answered unavailable, never with
 * another session's registered text. */
function summaryToolSessionOf(context: unknown): string {
  const record = summaryToolRecord(context)
  const direct = record.sessionID
  if (typeof direct === "string" && direct.length > 0) return direct
  const nested = summaryToolRecord(record.session)
  return typeof nested.id === "string" && nested.id.length > 0 ? nested.id : ""
}

/** One session's own registry within the per-session map, created on first use.
 * A caller that cannot name its session gets a detached map `execute` can never
 * reach, rather than a shared one. */
export function summaryToolRegistryFor(
  registries: Map<string, Map<string, string>>,
  session: string,
): Map<string, string> {
  if (session.length === 0) return new Map()
  let perSession = registries.get(session)
  if (perSession === undefined) {
    perSession = new Map()
    registries.set(session, perSession)
  }
  return perSession
}

/** Drop one session's registrations whole — the teardown `plugin/index.ts`
 * runs from its unconditional `session.deleted` hook
 * (`wireSummaryToolForget`) and, when handoff is on, from the handoff forget
 * hook beside the other per-session state it deletes there. Other sessions'
 * maps are untouched. */
export function forgetSummaryToolSession(registries: Map<string, Map<string, string>>, session: string): void {
  registries.delete(session)
}

const SUMMARY_TOOL_REGISTERED = new WeakSet<object>()

const SUMMARY_TOOL_DESCRIPTION =
  "Returns the summary text placed in this request for a folded block, by `id` (the call id of the surrounding pair) or `block`. Answers with an explicit unavailable line when no such summary was placed."

/** Register `summary_lookup` once at setup, following `registerRetrieval`'s
 * discipline (`plugin/retrieval.ts`): nothing happens on a host without
 * `tool.transform`, a tool the editor already lists is not added twice, and the
 * context is marked only when the add actually happened — so a shape this shim
 * does not recognise registers nothing rather than claiming success. Returns how
 * many tools were added (0 or 1); the caller holds gate 1 on `added > 0`.
 *
 * `execute` answers only from the calling session's own map within
 * `registries` — the map `placeSummary` populates for that session: a real
 * model-initiated call for a summary placed in this session gets its text, and
 * anything else — another session's pair, or a context naming no session —
 * gets an explicit unavailable line, never another session's text and never
 * invented content. */
export async function registerSummaryLookup(
  ctx: unknown,
  registries: Map<string, Map<string, string>>,
): Promise<number> {
  const record = summaryToolRecord(ctx)
  const tool = summaryToolRecord(record.tool)
  if (typeof tool.transform !== "function") return 0
  if (SUMMARY_TOOL_REGISTERED.has(record)) return 0
  const spec = {
    name: SUMMARY_TOOL,
    description: SUMMARY_TOOL_DESCRIPTION,
    input: {
      type: "object",
      properties: {
        id: { type: "string", description: "The summary_lookup call id from a placed pair." },
        block: { type: "integer", description: "The folded block number the summary stands for." },
      },
      required: [],
      additionalProperties: false,
    },
    options: { codemode: false, permission: "allow" },
    execute: async (input: unknown, context: unknown) => {
      const session = summaryToolSessionOf(context)
      const perSession = session.length > 0 ? registries.get(session) : undefined
      const value = summaryToolRecord(input)
      const byId = summaryToolText(value.id)
      const block = typeof value.block === "number" && Number.isSafeInteger(value.block) ? value.block : undefined
      const id =
        byId.length > 0
          ? byId
          : block === undefined || perSession === undefined
            ? ""
            : ([...perSession.keys()].find((key) => key.startsWith(`fct-summary-${block}-`)) ?? "")
      const text = perSession !== undefined && id.length > 0 ? perSession.get(id) : undefined
      if (text !== undefined) {
        return { structured: { id }, content: [{ type: "text", text }] }
      }
      const named = byId.length > 0 ? byId : block === undefined ? "no id or block" : `block ${block}`
      const unavailable = `summary_lookup unavailable: no summary for ${named} was placed in this request`
      return { structured: { unavailable: true }, content: [{ type: "text", text: unavailable }] }
    },
  }
  let added = 0
  await (tool.transform as (fn: (editor: unknown) => void) => Promise<unknown>)((editor: unknown) => {
    const sink = summaryToolRecord(editor)
    if (typeof sink.add !== "function") return
    const existing = typeof sink.list === "function" ? (sink.list as () => unknown[])() : []
    const present = new Set(
      (Array.isArray(existing) ? existing : []).map((entry) => summaryToolText(summaryToolRecord(entry).name)),
    )
    if (present.has(SUMMARY_TOOL)) return
    ;(sink.add as (value: unknown) => void)(spec)
    added += 1
  })
  // Registration is what `add` did, not what the call returned — the same rule
  // `registerRetrieval` states at its own gate.
  if (added > 0) SUMMARY_TOOL_REGISTERED.add(record)
  return added
}

/** `summary`: validate the entry and place it in the leading summary zone (`at: 0`)
 * while `!walk.seenUnfolded`, or at `anchored[0].at` if interleaved after an
 * unfolded entry.
 *
 * False means the projection is refused whole. */
const placeSummary = (
  walk: Walk,
  entry: Extract<ProjectionEntry, { kind: "summary" }>,
): boolean => {
  walk.remainingSummaries -= 1
  const text = typeof entry.text === "string" ? entry.text.trim() : ""
  // A summary is the only entry that replaces content: the rows it covers are
  // not named, so sending it blank would drop them without a trace. The kernel
  // and the daemon both refuse a blank summary at commit, so a blank one means
  // the wire is already broken — refuse instead of losing the rows quietly.
  if (text.length === 0) return false
  // The summary names an anchor row `at` within `covers`, and that row must map
  // uniquely in `walk.positions`. Even in the append-ordered leading summary zone
  // (placed at `at: 0` before any unfolded entry), validating `at` preserves the
  // safety invariant that every summary corresponds to known rows of this request.
  const anchorId = typeof entry.at === "string" ? entry.at : ""
  const covers = (entry.covers ?? []).map(String)
  // The row the summary stands at must be one it says it covers. The daemon
  // checks that too (`at` is the first row of `covers` when it sends the
  // entry), but a shim that trusted the claim blindly would place a summary
  // at a row it did not replace and tell the provider two stories about the
  // same span.
  if (!covers.includes(anchorId)) return false
  // A duplicated id is an ambiguous position: `positions` holds every copy, and
  // picking the first would place the summary at a row the daemon may not
  // have meant. Refuse rather than choose.
  const anchored = anchorId.length === 0 ? undefined : walk.positions.get(anchorId)
  if (!anchored || anchored.length !== 1) return false
  // Leading-zone summaries share `at: 0`, so position monotonicity alone no
  // longer catches two summaries claiming the same row (or duplicate ids within
  // one `covers` array). Reject any duplicate summary coverage outright.
  for (const id of covers) {
    if (walk.coveredBySummary.has(id)) return false
    walk.coveredBySummary.add(id)
  }
  // Leading-zone summaries (`!walk.seenUnfolded`) sit at `at: 0` in daemon-emitted
  // commit order so later folds covering earlier rows never fail the monotonic
  // check; legacy summaries interleaved after an unfolded entry keep `anchored[0].at`.
  const at = walk.seenUnfolded ? anchored[0].at : 0
  // The synthetic arm (design §7.4): one contiguous pair at the summary's own
  // `at` — the assistant tool-call naming the block, then the tool result
  // carrying the same enveloped text — instead of the baseline `user` message.
  // It fires only when both gates hold (registration added the tool, and it is
  // declared this turn) and never on the summariser route; in every other case
  // the baseline rendering below stands unchanged. The pair goes through
  // `place` twice so a waiting guide still flushes before the pair it explains,
  // and the text is recorded in the registry in the same step, so `execute`
  // can only ever answer for a pair this walk actually placed.
  const tool = walk.summaryTool
  if (
    tool !== undefined &&
    tool.registered &&
    tool.declared &&
    tool.summariser !== true &&
    Number.isSafeInteger(entry.block)
  ) {
    const id = summaryLookupId(entry.block, covers, anchorId)
    tool.registry.set(id, text)
    place(walk, {
      message: {
        role: "assistant",
        content: [{ type: "tool-call", id, name: SUMMARY_TOOL, input: { block: entry.block } }],
      } as Message,
      at,
    })
    place(walk, {
      message: {
        role: "tool",
        content: [{ type: "tool-result", id, name: SUMMARY_TOOL, result: { type: "text", value: text } }],
      } as Message,
      at,
    })
    return true
  }
  place(walk, {
    message: { role: "user", content: [{ type: "text", text }] } as Message,
    at,
  })
  return true
}

/** `marker`: place its factual record in front of the row it names.
 *
 * False means the projection is refused whole. */
const placeMarker = (
  walk: Walk,
  entry: Extract<ProjectionEntry, { kind: "marker" }>,
): boolean => {
  // N8: a marker stands for rows the daemon withheld without condensing them.
  // It carries no summary bytes and no handle of its own — its text names the
  // exchange and the `fold_expand({ handle: "row:<seq>" })` handle that fetches it — so it is
  // placed as ordinary `user` text, never inside a checkpoint envelope.
  const text = typeof entry.text === "string" ? entry.text : ""
  if (text.trim().length === 0) return false
  const covers = (entry.covers ?? []).map(String)
  if (covers.length === 0) return false
  // Every cover must be a row this request actually carries, but it is a row
  // the daemon *withheld*, so it is absent from the projection by definition.
  // "Known here" is therefore membership in this request's id set, not a
  // surviving placement: a marker that stands for rows nobody here has is not
  // a record of this conversation, and placing it would drop nothing while
  // claiming to have replaced something.
  for (const id of covers) {
    if (!walk.positions.has(id)) return false
  }
  // Placement is named separately — `at` — because the row a marker stands in
  // front of is not one of the rows it stands for. It must be a retained row
  // this request carries exactly once: a duplicated id is an ambiguous
  // position, and the same rule the summary anchor uses applies here.
  const anchorId = typeof entry.at === "string" ? entry.at : ""
  const anchoredMarker = anchorId.length === 0 ? undefined : walk.positions.get(anchorId)
  if (!anchoredMarker || anchoredMarker.length !== 1) return false
  // When no unfolded named row remains, the daemon places withheld markers ahead
  // of the leading summary zone anchored on a summary's covered row. Placing
  // those markers at `at: 0` (without flipping `seenUnfolded`) keeps them
  // monotonic with the summaries that follow; unfolded markers after the summary
  // zone keep `anchoredMarker[0].at` so id-less rows splice around them accurately.
  const beforeSummaryZone = !walk.seenUnfolded && walk.remainingSummaries > 0
  place(walk, {
    message: { role: "user", content: [{ type: "text", text }] } as Message,
    at: beforeSummaryZone ? 0 : anchoredMarker[0].at,
  })
  if (!beforeSummaryZone) walk.seenUnfolded = true
  return true
}

/** `section`: stand a coverage-aware rendering of one read row in that row's place.
 *
 * The daemon has already decided the row's text is partly on the wire: the entry
 * carries the lines the model has not been shown, plus a pointer for each range
 * it has, and it replaces exactly the row named by both `at` and `covers`. That
 * row is never named by a message entry, so it leaves the request the same way a
 * summary's covers do — a row the projection does not mention is not sent.
 *
 * False means the projection is refused whole. */
const placeSection = (
  walk: Walk,
  entry: Extract<ProjectionEntry, { kind: "section" }>,
): boolean => {
  const text = typeof entry.text === "string" ? entry.text : ""
  if (text.trim().length === 0) return false
  // A section stands for one row and only one: its own. The handles inside its
  // text name rows that are still in the conversation, so they are not covers and
  // must never reach the orphan rule — a section that covered the row its pointer
  // reads from would withdraw the very text the pointer promises.
  const covers = (entry.covers ?? []).map(String)
  const anchorId = typeof entry.at === "string" ? entry.at : ""
  if (anchorId.length === 0 || covers.length !== 1 || covers[0] !== anchorId) return false
  const anchored = walk.byId.get(anchorId)
  // The row it replaces must be one this request carries exactly once: a missing
  // row means the section points at text nobody sent, and a duplicated id is not
  // a position. Both refuse the projection rather than place a claim that cannot
  // be honoured.
  if (!anchored || anchored.length !== 1) return false
  // The pointers are a claim the model acts on, so they are checked here rather
  // than trusted: a handle the text does not actually carry, or a range with no
  // lines in it, would send a reader after material that is not described.
  for (const pointer of entry.pointers ?? []) {
    const from = pointer?.from
    const to = pointer?.to
    const handle = pointer?.handle
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < from) return false
    if (typeof handle !== "string" || !/^row:\d+$/.test(handle)) return false
  }
  const taken = anchored[0]
  // The text carries file content, which is untrusted: it is neutralised on the
  // way in, exactly as a caller's augmentation text is, because nothing frames a
  // section and a file the model reads can contain anything.
  const rendered = neutraliseDelimiters(text)
  // A section replacing a tool-result row stands as that row's result, not as a
  // user row: the call row is placed by its own message entry, so a user
  // rendering here would strand a settled call with no result — the pairing
  // admission repairs as `host_repaired_unpaired_call`, which discards the
  // whole projection. Detection keys on the replaced row's actual shape — a
  // tool-result part in the arriving row at `at` — and the replacement keeps
  // the row's place and id and every part, carrying the section text as the
  // first tool-result part's `result` under that part's own id/name; any
  // further tool-result parts keep their own answers, so their calls stay
  // paired with what they actually returned. Covers were checked single-row
  // above, so a multi-row section never reaches this branch: it is refused,
  // not merged.
  const parts = taken.message.content ?? []
  if (parts.some((part) => part?.type === "tool-result")) {
    let replaced = false
    const content = parts.map((part) => {
      if (part?.type !== "tool-result" || replaced) return part
      replaced = true
      return { ...part, result: { type: "text", value: rendered } }
    })
    place(walk, {
      message: { id: taken.message.id, role: "tool", content } as Message,
      at: taken.at,
    })
  } else {
    place(walk, {
      message: {
        role: "user",
        content: [{ type: "text", text: rendered }],
      } as Message,
      at: taken.at,
    })
  }
  walk.seenUnfolded = true
  walk.byId.delete(anchorId)
  return true
}

/** `message`: take the one arriving row this entry names.
 *
 * False means the projection is refused whole. */
const placeMessage = (
  walk: Walk,
  entry: Extract<ProjectionEntry, { kind: "message" }>,
): boolean => {
  if (!entry.id) return false
  const list = walk.byId.get(entry.id)
  // An id the request carries more than once is not a name, it is a position
  // the projection did not give: sending the first and quietly dropping the
  // rest would answer a question nobody asked. Refuse the whole projection and
  // let the host's own order stand.
  if (!list || list.length !== 1) return false
  const taken = list.shift()
  if (!taken) return false
  place(walk, taken)
  walk.seenUnfolded = true
  walk.byId.delete(entry.id)
  return true
}

/** `augmentation`: stand the caller's text at the head of the conversation.
 *
 * False means the projection is refused whole. */
const placeAugmentation = (
  walk: Walk,
  entry: Extract<ProjectionEntry, { kind: "augmentation" }>,
): boolean => {
  // An entry of this kind replaces nothing and covers nothing: it is a row the
  // caller maintains outside the conversation, sent beside the transcript. The
  // structural keys of every other kind are therefore a contradiction here, and
  // one of them — `covers` or `id` — would quietly move the entry into the orphan
  // rule or the id set. Refuse rather than read half of two shapes.
  if ("covers" in entry || "id" in entry || "at" in entry) return false
  // The slot is the caller's ordering key, already honoured by the daemon's own
  // sort before it wrote the array: this shim reads the order it arrived in and
  // does not re-sort, so a slot that is not a non-negative integer means the wire
  // is not the array the daemon renders, and the whole projection is refused.
  if (!Number.isInteger(entry.slot) || entry.slot < 0) return false
  const text = typeof entry.text === "string" ? entry.text.trim() : ""
  // A blank entry is a slot with nothing in it: it would take a head position and
  // charge the caller for it, and `validateStructure` refuses an empty message
  // anyway. Refused whole, like every other kind's blank.
  if (text.length === 0) return false
  // The head slot is arrival index 0, and it is fixed rather than derived. The
  // daemon writes the augmentation entries before the first row it names, so 0 is
  // at or before every anchor the rest of this projection can carry and the
  // ordering test below accepts the entry without a second rule. Deriving the
  // slot from the leading `system` messages instead would put it *after* the first
  // named row whenever that row is one of them — and the daemon names it, because
  // a system row is a row — so that projection would be refused outright. Zero is
  // the one anchor that cannot be behind anything. Entries sharing it are legal:
  // the sort is stable, so the head order is the slot order the daemon wrote.
  //
  // Nothing frames this row, so `checkpointEnvelope` is never reached for a kind
  // it does not wrap — it is not what neutralises this text. The neutralising is
  // done here, once, as the text is placed: a caller's text carrying a checkpoint
  // frame would otherwise be a second frame the ledger never priced.
  place(walk, {
    message: {
      role: "user",
      content: [{ type: "text", text: neutraliseDelimiters(text) }],
    } as Message,
    at: 0,
  })
  return true
}

/** The rows an entry says it stands for, for the orphan rule.
 *
 * Read structurally rather than per kind, so an entry that carries `covers` is
 * accounted for the moment it exists: N8's marker covers count exactly as a
 * summary's do — its rows were withheld on purpose, so a result whose owner is one
 * of them goes with it instead of stranding the request. */
const coversOf = (entry: ProjectionEntry): ReadonlyArray<string> =>
  "covers" in entry ? (entry.covers ?? []).map(String) : []

/** Place one entry on the walk, or answer false to refuse the projection whole.
 *
 * The one place a kind is enumerated. Each arm owns its kind's placement rule and
 * nothing else reads `entry.kind`, so a further kind is this table plus its own
 * `place…` function — the anchor, orphan and envelope rules below stay untouched. */
const placeEntry = (walk: Walk, entry: ProjectionEntry): boolean => {
  switch (entry.kind) {
    case "guidance":
      return placeGuidance(walk, entry)
    case "summary":
      return placeSummary(walk, entry)
    case "marker":
      return placeMarker(walk, entry)
    case "message":
      return placeMessage(walk, entry)
    case "augmentation":
      return placeAugmentation(walk, entry)
    case "section":
      return placeSection(walk, entry)
  }
}

/** Materialise the daemon's ordered projection.
 *
 * Entries are consumed in order, so a summary lands where its rows were rather
 * than at the head of the request. A message entry names one row by id; a row the
 * projection does not mention is not sent.
 *
 * The projection only ever names rows, and a row always has an id. A message
 * without one — a checkpoint, a system notice, a result the host lowered out of a
 * row — is therefore not something the projection can speak about, and it is
 * carried in place unless the result half of an exchange was replaced. That is
 * the conservative half of the rule: dropping a message nothing attributed would
 * change the input on a guess, while carrying it costs bytes the shim measures and
 * bills as its own (`measure` in `index.ts`).
 *
 * An entry the request cannot satisfy — an empty id, an id no arriving message
 * carries, an id the request carries more than once, a blank summary, a summary
 * anchored at a row it does not say it covers, a duplicate or absent anchor, or
 * anchors that do not climb in arrival order — is not a projection this adapter
 * can serve. Half of it would be a conversation the daemon did not account for,
 * so the whole projection is refused and the request goes out as it arrived.
 *
 * Two safety nets stay here because they are about the provider's grammar, not
 * about policy. The first: a result whose call this request no longer carries is
 * a request the provider rejects, so if the daemon knows the row that owned the
 * call and a summary stands for it, the result goes with its owner; if the owner
 * is known and *not* covered, the pairing is broken and the projection is refused
 * whole. A call id nobody in the request claims is different — that is a request
 * the host already had, and the shim keeps it rather than guess at a removal. The
 * rule looks at every result part of every row, named or not. The second: a
 * projection that would empty a non-empty conversation restores the original
 * messages — a request the provider refuses is worse than one that is merely
 * large.
 *
 * `summaryTool` is the default-off synthetic arm (design §7.4): pass a placement
 * and a summary stands as its `summary_lookup` pair when both of its gates hold;
 * omit it — every existing caller — and summaries render exactly as before. */
export function applyProjection(
  messages: ReadonlyArray<Message>,
  projection: ReadonlyArray<ProjectionEntry>,
  summaryTool?: SummaryToolPlacement,
): Message[] {
  if (projection.length === 0) return messages as Message[]
  const byId = new Map<string, Placed[]>()
  const idless: Placed[] = []
  // Where every arriving row stands, by id. `byId` is consumed as the projection
  // names rows — that is how a duplicated name is caught — but an anchor is a
  // position, not a claim on the row: a summary may stand at a row the projection
  // also carries, and that row is then placed before it. So the anchor lookup
  // reads this map, which nothing removes from, and `byId` keeps governing what a
  // message entry may take.
  const positions = new Map<string, Placed[]>()
  messages.forEach((message, at) => {
    if (message.id) {
      const placed = { message, at }
      const list = byId.get(message.id)
      if (list) list.push(placed)
      else byId.set(message.id, [placed])
      const stand = positions.get(message.id)
      if (stand) stand.push(placed)
      else positions.set(message.id, [placed])
    } else {
      idless.push({ message, at })
    }
  })
  // `out` is named here rather than reached through `walk` so the ordering test
  // below reads as one comparison over one list; `checks/review_pinned_anchor.ts`
  // mutates that exact line to prove the predicate it replaces is this one.
  const out: Placed[] = []
  let remainingSummaries = 0
  for (const entry of projection) {
    if (entry.kind === "summary") remainingSummaries += 1
  }
  const walk: Walk = {
    byId,
    positions,
    coveredBySummary: new Set<string>(),
    out,
    pending: undefined,
    seenUnfolded: false,
    remainingSummaries,
    summaryTool,
  }
  for (const entry of projection) {
    if (!placeEntry(walk, entry)) return messages as Message[]
  }
  // A guide still waiting at the end described a record the projection did not
  // carry.
  if (walk.pending !== undefined) return messages as Message[]
  // The anchors climb: `at` is an arrival index and every entry in `out` stands
  // at one. An entry that goes backwards leaves the id-less rows below with no
  // true side to fall on — the shim would be choosing a neighbour rather than
  // reading one — so the projection is refused instead of placed by guesswork.
  // Standing at the *same* index is not that mistake: a summary is anchored on
  // the first row it covers, and that row may be the one behind it in the same
  // projection, so two entries may share an index. Their order is the order the
  // entries arrived in, which is the order the daemon rendered them.
  for (let index = 1; index < out.length; index += 1) {
    if (out[index].at < out[index - 1].at) return messages as Message[]
  }
  // A message that never was a row keeps the place it arrived in: before the first
  // surviving message that came after it. The list is in arrival order, so each
  // insertion lands after the one before it.
  for (const placed of idless) {
    let index = out.findIndex((entry) => entry.at > placed.at)
    if (index < 0) index = out.length
    out.splice(index, 0, placed)
  }
  // A tool result whose call did not survive is not a message the provider will
  // accept. The projection should never produce one — the kernel refuses to fold
  // inside a declared group — but a history written before groups existed can
  // still yield it, and cutting the result out here would change the input on a
  // guess. So the whole projection is refused instead and the request goes out as
  // it arrived: a larger request is recoverable, a broken sequence is not. The
  // owner is read from the rows as they arrived; a call id nobody claims is
  // unknown, and an unknown call keeps its result rather than guessing.
  const arranged = out.map((entry) => entry.message)
  const calls = new Set<string>()
  const owner = new Map<string, string>()
  for (const message of messages) {
    if (!message.id) continue
    for (const part of message.content ?? []) {
      if (part?.type === "tool-call" && typeof part.id === "string") owner.set(String(part.id), message.id)
    }
  }
  for (const message of arranged) {
    for (const part of message.content ?? []) {
      if (part?.type === "tool-call" && typeof part.id === "string") calls.add(String(part.id))
    }
  }
  // An owner a summary stands for is replaced on purpose, and its result goes
  // with it; that is the projection working, not an orphan.
  const covered = new Set<string>()
  // N8: a marker's covers are covered exactly as a summary's are — its rows were
  // withheld on purpose, so a result whose owner is one of them goes with it
  // instead of stranding the request.
  for (const entry of projection) {
    for (const id of coversOf(entry)) covered.add(id)
  }
  // A result whose call this request does not carry is not a message the provider
  // will accept — whether the row arrived named or was lowered without an id. The
  // projection should never produce one (the kernel refuses to fold inside a
  // declared group), but a history written before groups existed can still yield
  // it, and cutting the result out here would change the input on a guess. So the
  // whole projection is refused instead, unless the exchange's owner was replaced
  // by a summary — that is the projection working, and the result goes with it. A
  // call id nobody claims is unknown, and an unknown call keeps its result rather
  // than guessing. Every result part counts: a row carrying two of them is two
  // chances to hand the provider an orphan.
  const resultsOf = (message: Message): string[] =>
    (message.content ?? [])
      .filter((part) => part?.type === "tool-result" && typeof part.id === "string")
      .map((part) => String(part.id))
  const replaced = (message: Message): boolean => {
    const results = resultsOf(message)
    return (
      results.length > 0 &&
      results.every((call) => !calls.has(call) && covered.has(owner.get(call) ?? ""))
    )
  }
  const stranded = (message: Message): boolean =>
    resultsOf(message).some((call) => {
      if (calls.has(call)) return false
      const claimed = owner.get(call)
      return claimed !== undefined && !covered.has(claimed)
    })
  if (arranged.some(stranded)) return messages as Message[]
  const kept = arranged.filter((message) => !replaced(message))
  if (kept.length === 0) return messages as Message[]
  return kept
}
