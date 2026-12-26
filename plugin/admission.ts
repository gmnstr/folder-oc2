/**
 * Admission: is this array safe to send, and does it fit?
 *
 * Pure functions and nothing else. No OpenCode import, no daemon, no filesystem:
 * a check can drive every branch with a literal array, and the hook cannot pick up
 * a dependency it would not otherwise have.
 *
 * Two questions, kept apart because they have different owners:
 *
 *   1. **Structure.** A tool result whose call is not there, a call id used twice,
 *      a settled call with no result, an assistant message with nothing in it —
 *      every supported provider rejects these, and a rejected request is a failed
 *      turn. The validator runs on the host's own array *before* projection and on
 *      the final array, so a violation can be attributed: one that was already
 *      there belongs to the host and is refused (`host_invalid`, never repaired);
 *      one that only the projection introduced is an adapter defect, and the
 *      projection is discarded.
 *
 *   2. **Size.** A request fits when the number the gate trusts is at or below the
 *      message budget. Two numbers come out of one `Counter`: `upper`, which the
 *      provider cannot exceed and which only a `bounded` model has, and `est`,
 *      which is the ratio-scaled estimate described below. `upper <= budget` admits in the
 *      **certain** tier; `est <= budget < upper` admits in the **estimated** tier
 *      and the residual risk of a provider overflow is accepted and logged with
 *      both numbers; `est > budget` is `over_budget` with a deficit the daemon can
 *      be asked to close.
 *
 * The estimate is `ceil(ascii_chars * ratio + non_ascii_bytes)`: ASCII at the
 * operating tokens-per-character ratio — in the plugin that is
 * `estimator_prior_tokens_per_char * estimator_safety_factor` until the provider's
 * input counts arrive, then the largest recent count per byte times the safety
 * factor (`observeUsage`) — everything else at its UTF-8 byte length, because that is
 * where a prose-derived ratio fails worst.
 */
import type { ModelKind } from "./settings"

export type SizeGate = "estimate" | "upper_bound"

export interface Counter {
  /** A count the provider cannot exceed.
   *
   * Nothing in the host can count tokens: there is no tokenizer, no count route and
   * no model configuration that names an encoding (E2.6). The only bound that
   * exists is the UTF-8 byte bound plus the per-request framing allowance, so that
   * is what this is — roughly 2.5× the estimate for prose, which is why the
   * certain tier is reserved for a model explicitly declared `bounded` with a
   * written derivation and never inferred. */
  readonly upper: number | null
  /** The operating estimate at the caller's ratio. */
  readonly est: number
  readonly kind: ModelKind
  /** Media parts in the request, each counted once.
   *
   * A media part is not text: the payload is base64 and its length says nothing
   * about what the provider charges for it, so such a part is costed flat (C6.6)
   * and never priced by its byte length. Their presence also caps the tier, since
   * no derivation bounds an image. */
  readonly media?: number
}

/** The largest ratio any single observation may set.
 *
 * One token per byte is the byte bound itself, so an observation at or above it
 * carries no information the bound does not already give. Measured deltas reach
 * 13 tok/char at p95 and 898 at the maximum, and those are cache-accounting flips
 * and mid-session model switches rather than text density (E2.3). Clamping each
 * observation here means contamination can degrade the estimator to the byte bound
 * and no further; the running maximum itself is still never lowered. */
export const RATIO_CEILING = 1

/** What a counter needs to know about the model it is counting for. */
export interface CountOptions {
  readonly kind: ModelKind
  /** Operating ratio: the prior already multiplied by the safety factor.
   *
   * It starts at the seeded prior and moves with the provider's counts (`observeUsage`). */
  readonly ratio: number
  /** Non-payload bytes the byte bound adds for one request. Bounded models only. */
  readonly framingBytes?: number
}

export interface Violation {
  readonly rule:
    | "result_without_call"
    | "duplicate_call"
    | "unpaired_call"
    | "empty_assistant"
    | "empty_messages"
    /** Retired (O4/N7): retained so historical records still decode; never emitted. */
    | "duplicate_assistant"
  /** Index of the message the violation was found in. */
  readonly message: number
  readonly messageId: string | null
  /** Index of the part inside that message, when the violation is about one. */
  readonly part: number | null
  readonly partId: string | null
  readonly callId: string | null
  readonly detail: string
}

/** A settled call the host will repair, not a request a provider rejects.
 *
 * WP1a P8: dropping a tool result in the hook array does not make the request
 * invalid. The host fills the missing result with a `role:"tool"` message saying
 * "Tool result missing" and the request is accepted, so refusing an unpaired call
 * would be a false positive against a request the provider never saw as broken.
 * A repair is recorded — never refused — when it is the host's shape; the same
 * shape introduced by a projection is still refused, because the projection must
 * not drop a result while keeping its call. */
export interface Repair {
  readonly rule: "host_repaired_unpaired_call"
  readonly message: number
  readonly messageId: string | null
  readonly part: number | null
  readonly partId: string | null
  readonly callId: string
  readonly detail: string
}

export type Structure =
  | { readonly ok: true; readonly repairs: ReadonlyArray<Repair> }
  | {
      readonly ok: false
      readonly violations: ReadonlyArray<Violation>
      readonly repairs: ReadonlyArray<Repair>
    }

export interface Evidence {
  readonly budget: number
  readonly est: number
  readonly upper: number | null
  readonly kind: ModelKind
  readonly gate: SizeGate
  /** The number that failed the gate. */
  readonly deciding: number
  /** Media parts in the request; their presence is why a bound that fits is still
   * not admissible as certain. */
  readonly media?: number
  readonly violations?: ReadonlyArray<Violation>
  /** Calls the host is expected to repair; recorded so a later reader can see the
   * request was not refused silently. */
  readonly repairs?: ReadonlyArray<Repair>
}

export type Verdict =
  | { readonly ok: true; readonly tier: "certain" | "estimated"; readonly est: number }
  | {
      readonly ok: false
      readonly reason: "host_invalid" | "projection_invalid" | "over_budget"
      readonly deficit: number
      readonly evidence: Evidence
    }

const encoder = new TextEncoder()

/** A request this module cannot measure.
 *
 * Every counter here is derived from the serialised array, so a value that cannot
 * be serialised has no size at all — not an enormous size and not a small one. It
 * is thrown rather than approximated, because an empty measurement is the smallest
 * possible request and admitting on it is the one failure mode this gate exists to
 * prevent. Callers convert it into a refusal. */
export class Unmeasurable extends Error {
  constructor(readonly detail: string) {
    super(detail)
    this.name = "Unmeasurable"
  }
}

/** The text the counters measure. The serialized array rather than a hand-picked
 * subset: property names and punctuation are bytes the provider also reads, so
 * counting them over-counts rather than under-counts, and an over-count cannot
 * make the byte bound false — it only makes that bound looser and the estimate
 * larger, which is the safe direction for both. A value that cannot be serialised
 * throws `Unmeasurable`: it is refused, never admitted on a zero measurement. */
function serialise(messages: unknown): string {
  let text: string | undefined
  try {
    text = JSON.stringify(messages)
  } catch (error) {
    throw new Unmeasurable(`the message list cannot be serialised: ${error instanceof Error ? error.message : String(error)}`)
  }
  if (text === undefined) throw new Unmeasurable("the message list is not a JSON value")
  return text
}

/** Characters the estimator measures, with media payloads removed.
 *
 * Callers that pass text to the daemon (a fold target, a carried remainder) must
 * measure the same characters the counters do, or a base64 image would look like
 * a megabyte of prose and shrink the target to nothing. */
export function measuredChars(messages: unknown): number {
  return codePointLength(stripMedia(messages).text)
}

/** Flat cost of one media part the plan prices (C6.6).
 *
 * The provider bills an image by pixels, not by the size of the base64 envelope:
 * a 3 MB PNG is one image. Counting its payload as text would put the estimate
 * three times over the real cost and refuse requests that fit comfortably.
 *
 * Only the kinds in this table have an established price. A part of any other
 * kind is measured rather than flat-costed; see `mediaKind`. */
export const MEDIA_TOKEN_COST = { image: 1500, document: 2000 } as const

/** The media kinds this module can price from a part alone. */
type MediaKind = keyof typeof MEDIA_TOKEN_COST | "unpriced"

export interface MediaCost {
  readonly images: number
  readonly documents: number
  /** Media parts whose price is not established: audio, video, anything else. */
  readonly unpriced: number
  /** Media parts in total; each is costed once. */
  readonly parts: number
  /** The tokens their flat cost adds to the request; an unpriced part adds none. */
  readonly tokens: number
}

const NO_MEDIA: MediaCost = { images: 0, documents: 0, unpriced: 0, parts: 0, tokens: 0 }

/** Filename spellings of an image, used only when the part states no media type. */
const IMAGE_FILENAME = /\.(png|jpe?g|gif|webp|bmp|tiff?|heic|avif|svg)$/i

/** Whether a content part carries media, and whether its price is established.
 *
 * The lowered hook array uses `type: "media"` with the payload under
 * `media.source` (WP1a P11); `image` and `file` are the other spellings a part
 * from a tool result takes. An image and a PDF carry C6.6's flat cost rather
 * than the length of whatever the adapter put in `data`.
 *
 * A part is priced only when something in it establishes the price: the PDF test
 * reads the media type or the filename, and the image test reads the media type
 * (the filename only when no type is stated). The `type` field is a spelling, so
 * `type: "image"` with neither an image media type nor an image filename is not a
 * priced image — otherwise a 400 KB payload that happens to be typed `image` would
 * leave the measured text and be charged 1 500 tokens, and both the estimate and
 * the byte bound would sit under the payload they claim to cover.
 *
 * Everything else is `unpriced`. Audio and video are billed by duration — a fact
 * a part count cannot express and a byte count cannot bound — and a `file` part
 * whose type says nothing about how it is billed is in the same position. A flat
 * number for such a part would be invented, and inventing one is how an hour of
 * recording comes out cheaper than the tokens it costs. An unpriced part is
 * therefore left intact and measured as bytes; the price it is really charged at
 * is never asserted. */
function mediaKind(part: Record<string, unknown>): MediaKind | null {
  const type = part.type
  if (type !== "media" && type !== "image" && type !== "file") return null
  const media = part.media as Record<string, unknown> | undefined
  const source = media?.source as Record<string, unknown> | undefined
  const mediaType = String(source?.mediaType ?? media?.mediaType ?? part.mediaType ?? part.mime ?? "")
  const filename = String(part.filename ?? part.name ?? "")
  if (/pdf/i.test(mediaType) || /\.pdf$/i.test(filename)) return "document"
  // The type is a spelling, not a price. An `image` part whose media type says
  // nothing about being an image is in the same position as a `file` part: measured
  // rather than flat-costed. An absent media type falls back to the filename, and only
  // that fallback can price a part from its name.
  const image = mediaType === "" ? IMAGE_FILENAME.test(filename) : /^image\//i.test(mediaType)
  return image ? "image" : "unpriced"
}

/** A priced media part with its payload removed, so the byte bound does not count
 * it. A part whose price is not established is never passed through here. */
function elided(part: Record<string, unknown>): Record<string, unknown> {
  const copy: Record<string, unknown> = { ...part }
  for (const key of ["data", "url", "base64"]) {
    if (typeof copy[key] === "string") copy[key] = ""
  }
  const blank = (value: unknown): unknown => {
    if (value === null || typeof value !== "object") return value
    const record = { ...(value as Record<string, unknown>) }
    for (const key of ["data", "url", "base64"]) {
      if (typeof record[key] === "string") record[key] = ""
    }
    if (record.source !== null && typeof record.source === "object") record.source = blank(record.source)
    return record
  }
  if (copy.media !== undefined) copy.media = blank(copy.media)
  if (copy.source !== undefined) copy.source = blank(copy.source)
  return copy
}

/** The array as the counters should see it, with the media tally beside it.
 *
 * The walk keeps its own stack: a value that contains itself is refused as
 * unmeasurable at the point it is met, before the serialiser could recurse into
 * it. A JSON document off the wire can never be circular, so this guard only ever
 * fires on a caller that built one by hand — and that request is not measurable. */
function stripMedia(messages: unknown): { readonly text: string; readonly media: MediaCost } {
  const tally = { images: 0, documents: 0, unpriced: 0 }
  const seen = new WeakSet<object>()
  const walk = (value: unknown): unknown => {
    if (Array.isArray(value)) {
      if (seen.has(value)) throw new Unmeasurable("the message list contains a cycle")
      seen.add(value)
      const list = value.map(walk)
      seen.delete(value)
      return list
    }
    if (value === null || typeof value !== "object") return value
    if (seen.has(value as object)) throw new Unmeasurable("the message list contains a cycle")
    seen.add(value as object)
    const record = value as Record<string, unknown>
    const kind = mediaKind(record)
    if (kind === "document" || kind === "image") {
      if (kind === "document") tally.documents++
      else tally.images++
      const elision = elided(record)
      seen.delete(value as object)
      return elision
    }
    // An unpriced part keeps its payload. The flat table has no price for it, so
    // eliding it would put the payload in neither the measured bytes nor the flat
    // credit, and the counters would then report a request that is smaller than
    // the one being sent. It falls through and is copied like any other object.
    if (kind === "unpriced") tally.unpriced++
    const copy: Record<string, unknown> = {}
    for (const [key, entry] of Object.entries(record)) copy[key] = walk(entry)
    seen.delete(value as object)
    return copy
  }
  const text = serialise(walk(messages))
  const parts = tally.images + tally.documents + tally.unpriced
  if (parts === 0) return { text, media: NO_MEDIA }
  return {
    text,
    media: {
      images: tally.images,
      documents: tally.documents,
      unpriced: tally.unpriced,
      parts,
      tokens: tally.images * MEDIA_TOKEN_COST.image + tally.documents * MEDIA_TOKEN_COST.document,
    },
  }
}

interface Sizes {
  /** Code points below U+0080. */
  readonly ascii: number
  /** UTF-8 bytes of every code point at or above U+0080. */
  readonly nonAsciiBytes: number
  /** UTF-8 bytes of the whole text. */
  readonly bytes: number
}

function sizes(text: string): Sizes {
  if (!PROTO_VERIFY) return sizesFast(text)
  let ascii = 0
  for (const char of text) {
    if (char.codePointAt(0)! < 0x80) ascii++
  }
  const bytes = encoder.encode(text).length
  return { ascii, nonAsciiBytes: bytes - ascii, bytes }
}

/** The operating ratio, held at or below one token per byte: above it the
 * estimate would exceed the byte bound it is supposed to be bounded by. */
function ratioOf(ratio: number): number {
  if (!Number.isFinite(ratio) || ratio <= 0) return 1
  return Math.min(1, ratio)
}

/** Estimate a character count without a message array — the prompt and the tool
 * schemas are measured this way, so they can be subtracted from the budget. */
export function estimateChars(chars: number, ratio: number): number {
  return Math.ceil(Math.max(0, chars) * ratioOf(ratio))
}

/** Perf prototype: `FOLDER_OC2_PROTO_VERIFY=1` re-runs the original computation and throws on drift. */
export const PROTO_VERIFY = typeof process !== "undefined" && (process.env?.FOLDER_OC2_PROTO_VERIFY ?? process.env?.ACP_OC2_PROTO_VERIFY) !== undefined

/** UTF-8 byte length and code points below U+0080, in one pass over UTF-16 units.
 * Equal to the `for…of` + `TextEncoder` pair it replaces for every string: a valid
 * surrogate pair is one 4-byte code point, and a lone surrogate is one code point
 * that `TextEncoder` writes as U+FFFD (3 bytes). */
function sizesFast(text: string): Sizes {
  let ascii = 0
  let bytes = 0
  const n = text.length
  for (let i = 0; i < n; i++) {
    const c = text.charCodeAt(i)
    if (c < 0x80) {
      ascii++
      bytes += 1
    } else if (c < 0x800) {
      bytes += 2
    } else if (c >= 0xd800 && c <= 0xdbff && i + 1 < n && (text.charCodeAt(i + 1) & 0xfc00) === 0xdc00) {
      bytes += 4
      i++
    } else {
      bytes += 3
    }
  }
  return { ascii, nonAsciiBytes: bytes - ascii, bytes }
}

/** Code points in `text`: what `Array.from(text).length` counts, without the array. */
export function codePointLength(text: string): number {
  let pairs = 0
  const n = text.length
  for (let i = 0; i + 1 < n; i++) {
    const c = text.charCodeAt(i)
    if (c >= 0xd800 && c <= 0xdbff && (text.charCodeAt(i + 1) & 0xfc00) === 0xdc00) {
      pairs++
      i++
    }
  }
  return n - pairs
}

/** Whether `stripMedia`'s copy of `value` serialises to exactly `JSON.stringify(value)`:
 * only plain objects and arrays of JSON primitives, no `toJSON`, no cycle, and no
 * part `mediaKind` would elide or tally. Anything else takes the original path. */
function plainWithoutMedia(value: unknown, depth = 0): boolean {
  if (value === null) return true
  const type = typeof value
  if (type === "string" || type === "boolean") return true
  if (type === "number") return true
  if (type !== "object") return false
  if (depth > 512) return false
  if (Array.isArray(value)) {
    if (Object.getPrototypeOf(value) !== Array.prototype) return false
    for (let i = 0; i < value.length; i++) {
      if (!(i in value)) return false
      if (!plainWithoutMedia(value[i], depth + 1)) return false
    }
    return true
  }
  const proto = Object.getPrototypeOf(value)
  if (proto !== Object.prototype && proto !== null) return false
  const record = value as Record<string, unknown>
  if ("toJSON" in record) return false
  if (mediaKind(record) !== null) return false
  for (const key in record) {
    if (!Object.prototype.hasOwnProperty.call(record, key)) return false
    if (!plainWithoutMedia(record[key], depth + 1)) return false
  }
  return true
}

/** UTF-8 bytes, ASCII code units and code points of one text. */
export interface TextSizes {
  readonly ascii: number
  readonly bytes: number
  readonly points: number
}

/** Per-text memo. Message texts recur on every turn; a session's worth is a few
 * thousand entries, and the map is dropped whole if it ever grows past the bound. */
const SIZE_MEMO_LIMIT = 50_000
/** The keys are the message texts themselves, so the entry count alone does not
 * bound memory: a byte budget (UTF-16 code units held as keys) bounds it too, and a
 * text larger than a quarter of the budget is measured but not remembered. */
const SIZE_MEMO_CHARS = 32 * 1024 * 1024
const sizeMemo = new Map<string, TextSizes>()
let sizeMemoChars = 0

export function textSizes(text: string): TextSizes {
  const known = sizeMemo.get(text)
  if (known !== undefined) return known
  const measured = sizesFast(text)
  const sizes = { ascii: measured.ascii, bytes: measured.bytes, points: codePointLength(text) }
  if (text.length > SIZE_MEMO_CHARS / 4) return sizes
  if (sizeMemo.size >= SIZE_MEMO_LIMIT || sizeMemoChars + text.length > SIZE_MEMO_CHARS) {
    sizeMemo.clear()
    sizeMemoChars = 0
  }
  sizeMemo.set(text, sizes)
  sizeMemoChars += text.length
  return sizes
}

/** The sizes of `"[" + parts.join(",") + "]"` from the sizes of its parts. */
export function joinedSizes(parts: ReadonlyArray<string>): TextSizes {
  const separators = parts.length === 0 ? 2 : parts.length + 1
  let ascii = separators
  let bytes = separators
  let points = separators
  for (const part of parts) {
    const sizes = textSizes(part)
    ascii += sizes.ascii
    bytes += sizes.bytes
    points += sizes.points
  }
  return { ascii, bytes, points }
}

/** `countRequest` for an array whose `JSON.stringify` text the caller already holds. */
export function countRequestWithBody(
  messages: unknown,
  options: CountOptions,
  body: string | undefined,
  parts?: ReadonlyArray<string>,
): Counter {
  if (body === undefined || !plainWithoutMedia(messages)) return countRequest(messages, options)
  const joined = parts !== undefined ? joinedSizes(parts) : undefined
  const measured = joined !== undefined ? { ascii: joined.ascii, nonAsciiBytes: joined.bytes - joined.ascii, bytes: joined.bytes } : sizesFast(body)
  const est = Math.ceil(measured.ascii * ratioOf(options.ratio) + measured.nonAsciiBytes)
  const upper = measured.bytes + Math.max(0, options.framingBytes ?? 0)
  const counter: Counter = { upper, est, kind: options.kind }
  if (PROTO_VERIFY) {
    const expected = countRequest(messages, options)
    if (JSON.stringify(expected) !== JSON.stringify(counter)) {
      throw new Error(`proto: countRequest drifted ${JSON.stringify(expected)} vs ${JSON.stringify(counter)}`)
    }
  }
  return counter
}

export function countRequest(messages: unknown, options: CountOptions): Counter {
  // A priced media part is lifted out of the text before it is measured: its
  // base64 payload is not what the provider bills, and counting it would both
  // break the estimate and make the byte bound meaningless (C6.6). A part whose
  // price is not established is not lifted out: it stays in the measured text and
  // earns no flat credit, so the counters describe bytes that are really sent
  // instead of a payload they cannot price.
  const { text, media } = stripMedia(messages)
  const measured = sizes(text)
  const est = Math.ceil(measured.ascii * ratioOf(options.ratio) + measured.nonAsciiBytes) + media.tokens
  // A tokenizer emits at most one token per byte for any encoding an installed
  // model uses, so the byte count plus framing is a real upper bound for every
  // kind — not only for a `bounded` one. It is not a *certified* bound (no
  // derivation says how loose it is), so only a `bounded` model may spend it on
  // the certain tier; see `decideSize`. A priced media part adds its flat cost to
  // the bound too, because no byte-level derivation covers an image. An unpriced
  // part needs no addition: its payload is already inside `measured.bytes`, and
  // nothing here claims the byte bound also bounds a duration-priced part — that
  // is why any media part keeps the request out of the certain tier.
  const upper = measured.bytes + Math.max(0, options.framingBytes ?? 0) + media.tokens
  if (media.parts === 0) return { upper, est, kind: options.kind }
  return { upper, est, kind: options.kind, media: media.parts }
}

function providerExecuted(part: Record<string, unknown>): boolean {
  // OC2 2.2.5 marks these with the part-level `executed` flag; the older spelling
  // is still accepted so a capture of either shape is read the same way.
  return part.executed === true || part.providerExecuted === true || part.provider_executed === true
}

/** Whether a call part's own record says the call has finished.
 *
 * Only an explicit settled status counts. A part that carries no status, or one
 * this adapter does not recognise, is treated as *not* settled: the rule exists to
 * catch a call the host has finished and left unpaired, and a pending or running
 * call legitimately has no result yet (the host emits the call and no result). A
 * false positive here refuses a valid request, which is the one failure the
 * validator must never make. */
function statusOf(part: Record<string, unknown>): string | null {
  const state = part.state as Record<string, unknown> | undefined
  const status = state?.status ?? part.status
  return typeof status === "string" ? status : null
}

function unsettled(part: Record<string, unknown>): boolean {
  const state = part.state as Record<string, unknown> | undefined
  const status = state?.status ?? part.status
  // E4 lists completed/error/running/streaming as the statuses a tool part can
  // carry; `pending` is accepted as an older spelling and is equally unsettled.
  return status === "pending" || status === "running" || status === "streaming"
}

function partsOf(message: Record<string, unknown>): ReadonlyArray<Record<string, unknown>> | null {
  const content = message.content
  if (!Array.isArray(content)) return null
  return content.filter((part): part is Record<string, unknown> => typeof part === "object" && part !== null)
}

function idOf(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null
}

/** The rules every supported provider enforces, plus the one shape the host
 * repairs. Nothing else is checked: the validator may only reject what the provider
 * would also reject, and an unpaired settled call is repaired downstream (P8), so
 * it is reported as a repair rather than a violation. */
export function validateStructure(messages: unknown): Structure {
  const violations: Violation[] = []
  const repairs: Repair[] = []
  if (!Array.isArray(messages)) {
    // Not an array at all is not one of the rules, and the caller's types say
    // it cannot happen; treating it as a structural violation would be inventing
    // an extra rule.
    return { ok: true, repairs }
  }
  if (messages.length === 0) {
    // F5: an empty array is not "a session with no rows" — that is a different
    // condition, about the history the daemon has seen, and it says nothing about
    // the request in hand. A request with no messages is one every provider
    // rejects, so it is a violation here rather than something the hook may
    // dispatch untouched and let the provider refuse far from this adapter.
    violations.push({
      rule: "empty_messages",
      message: 0,
      messageId: null,
      part: null,
      partId: null,
      callId: null,
      detail: "empty message array",
    })
    return { ok: false, violations, repairs }
  }
  const calls = new Map<string, { message: number; messageId: string | null; part: Record<string, unknown>; answered: boolean }>()

  for (let index = 0; index < messages.length; index++) {
    const raw = messages[index]
    if (typeof raw !== "object" || raw === null) continue
    const message = raw as Record<string, unknown>
    const messageId = idOf(message.id)
    const parts = partsOf(message)

    // O4/N7: consecutive assistant turns are a reachable host shape, not a
    // structural violation. The investigation found a provider-executed tool row
    // followed by an assistant row, two text-only assistant rows, and a running
    // tool part followed by a later assistant row; the supported host path lowers
    // each of them, and no provider rejection was established. The blanket
    // `duplicate_assistant` refusal is therefore retired. Strict call/result
    // consistency is unchanged: empty messages, empty assistant messages,
    // duplicate call ids and results without calls are still refused, and a
    // settled call without a result is still recorded as a host repair.
    if (message.role === "assistant" && parts !== null && parts.length === 0) {
      violations.push({
        rule: "empty_assistant",
        message: index,
        messageId,
        part: null,
        partId: null,
        callId: null,
        detail: "an assistant message with no content is not a request any provider accepts",
      })
    }

    if (parts === null) continue
    for (let position = 0; position < parts.length; position++) {
      const part = parts[position]
      const partId = idOf(part.id)
      if (part.type === "tool-call") {
        if (partId !== null && calls.has(partId)) {
          violations.push({
            rule: "duplicate_call",
            message: index,
            messageId,
            part: position,
            partId,
            callId: partId,
            detail: `call id ${partId} is used more than once; a result cannot say which call it answers`,
          })
          continue
        }
        if (partId !== null) calls.set(partId, { message: index, messageId, part, answered: false })
        continue
      }
      if (part.type === "tool-result") {
        if (partId === null) continue
        const call = calls.get(partId)
        if (call === undefined) {
          violations.push({
            rule: "result_without_call",
            message: index,
            messageId,
            part: position,
            partId,
            callId: partId,
            detail: `a result for ${partId} has no call before it`,
          })
          continue
        }
        call.answered = true
      }
    }
  }

  for (const [callId, call] of calls) {
    if (call.answered || providerExecuted(call.part)) continue
    // A pending, running or streaming call has no result by design, so it is
    // exempt. Everything else is the shape WP1a P8 asked about: the host fills the
    // missing result with `role:"tool"` / "Tool result missing" and the provider
    // accepts the request, so this is a repair to record, not a request to refuse.
    //
    // A lowered hook array carries no status at all on its call parts (WP1a
    // p8-inv14-req021), so "no status" must fall on the repair side; gating this on
    // an explicit `completed`/`error` made the record unreachable on real output.
    if (unsettled(call.part)) continue
    repairs.push({
      rule: "host_repaired_unpaired_call",
      message: call.message,
      messageId: call.messageId,
      part: null,
      partId: idOf(call.part.id),
      callId,
      detail: statusOf(call.part) === null
        ? `the call ${callId} carries no status and has no result; the host is expected to supply "Tool result missing"`
        : `the call ${callId} is settled with no result; the host is expected to supply "Tool result missing"`,
    })
  }

  return violations.length === 0 ? { ok: true, repairs } : { ok: false, violations, repairs }
}

export interface Attribution {
  /** Violations on the host's array, before any projection. */
  readonly host: ReadonlyArray<Violation>
  /** Violations on the array about to be sent. */
  readonly final: ReadonlyArray<Violation>
  /** Final violations that the host array did not have. */
  readonly introduced: ReadonlyArray<Violation>
  /** Repairs on the array about to be sent. */
  readonly repairs: ReadonlyArray<Repair>
  /** Set when the projection introduced a shape the host would repair: a dropped
   * result under a kept call is the projection's defect and refuses the projection. */
  readonly introducedRepairs: ReadonlyArray<Repair>
  /** `host` wins: an array that was already broken is the host's defect whatever
   * else happened to it. */
  readonly origin: "none" | "host" | "projection"
}

function key(violation: Violation): string {
  return [violation.rule, violation.callId ?? "", violation.partId ?? "", violation.messageId ?? ""].join("\u0000")
}

function repairKey(repair: Repair): string {
  return [repair.rule, repair.callId, repair.partId ?? "", repair.messageId ?? ""].join("\u0000")
}

export function attribution(host: Structure, final: Structure): Attribution {
  const before = host.ok ? [] : host.violations
  const after = final.ok ? [] : final.violations
  const seen = new Set(before.map(key))
  const introduced = after.filter((violation) => !seen.has(key(violation)))
  const seenRepairs = new Set(host.repairs.map(repairKey))
  const introducedRepairs = final.repairs.filter((repair) => !seenRepairs.has(repairKey(repair)))
  return {
    host: before,
    final: after,
    introduced,
    repairs: final.repairs,
    introducedRepairs,
    origin: before.length > 0 ? "host" : introduced.length > 0 || introducedRepairs.length > 0 ? "projection" : "none",
  }
}

export interface BudgetInputs {
  /** The model's context window, from the model list. */
  readonly contextLimit: number
  /** The provider's output limit, or the hook's `maxTokens`, whichever is larger. */
  readonly outputLimit?: number | null
  /** `output_reserve_floor`: room for an answer even when the model states none. */
  readonly outputReserveFloor: number
  readonly admissionMargin: number
  /** Prompt and tool schemas, estimated in tokens. */
  readonly overheadTokens: number
}

/** `context_limit − max(output_limit, output_reserve_floor) − margin − overhead`.
 *
 * The output reserve is subtracted whatever the model says, because a request that
 * leaves no room for an answer is a request that cannot be answered. A non-positive
 * result means the window cannot hold anything and every request is over budget. */
export function inputBudget(inputs: BudgetInputs): number {
  const output = Math.max(inputs.outputLimit ?? 0, inputs.outputReserveFloor)
  return inputs.contextLimit - output - inputs.admissionMargin - inputs.overheadTokens
}

/** C6.5 / F12: the output limit the request must actually carry.
 *
 * The host sizes `options.maxTokens` from its *unprojected* history before this hook
 * runs, so a session whose history has outgrown the window arrives with the 1,024
 * floor. After admission the room is known from the array that will be sent, and the
 * limit is that room capped by the catalog's output limit — never below the floor,
 * and a request that cannot leave the floor is over budget rather than truncated. */
export interface OutputLimitInputs {
  /** The model's context window. */
  readonly contextLimit: number
  /** The provider catalog's output limit, the ceiling this may not exceed. */
  readonly catalogOutputLimit: number
  /** Estimated tokens of the array that will actually be sent. */
  readonly admittedInput: number
  readonly margin: number
  /** `output_floor_tokens`: the smallest answer worth asking for. */
  readonly floor: number
}

export type OutputLimit =
  | { readonly ok: true; readonly maxTokens: number }
  | {
      readonly ok: false
      readonly reason: "over_budget"
      readonly floor: number
      readonly room: number
      /** The best the window could give with an empty input: `min(cap, context − margin)`.
       *  A floor above this is unreachable by any amount of folding (F10). */
      readonly ceiling: number
    }

export function outputLimit(inputs: OutputLimitInputs): OutputLimit {
  const room = inputs.contextLimit - inputs.admittedInput - inputs.margin
  // A catalog without a stated output limit (`0`) caps nothing: the room is the
  // only bound. Any positive value is a real ceiling on the answer.
  const cap = inputs.catalogOutputLimit > 0 ? inputs.catalogOutputLimit : room
  const limit = Math.min(cap, room)
  if (limit < inputs.floor) {
    const zeroRoom = inputs.contextLimit - inputs.margin
    const zeroCap = inputs.catalogOutputLimit > 0 ? inputs.catalogOutputLimit : zeroRoom
    return { ok: false, reason: "over_budget", floor: inputs.floor, room, ceiling: Math.min(zeroCap, zeroRoom) }
  }
  return { ok: true, maxTokens: limit }
}

function overBudget(counter: Counter, budget: number, gate: SizeGate, deciding: number): Verdict {
  return {
    ok: false,
    reason: "over_budget",
    deficit: Math.max(0, deciding - budget),
    evidence: {
      budget,
      est: counter.est,
      upper: counter.upper,
      kind: counter.kind,
      gate,
      deciding,
      ...(counter.media !== undefined ? { media: counter.media } : {}),
    },
  }
}

/** The size decision alone, for callers that have already attributed a structure
 * result to an origin. */
export function decideSize(budget: number, counter: Counter, gate: SizeGate): Verdict {
  // The certain tier is only reachable for a model whose bound carries a written
  // derivation; for `validated` and `unbounded` the byte bound is evidence, never
  // an admission stronger than the estimate.
  //
  // A request carrying media is never certain either: the byte bound counts the
  // text around an image but nothing in it derives the image's own cost, so the
  // bound cannot certify a request that contains one (C6.6).
  const carries = (counter.media ?? 0) > 0
  if (!carries && counter.kind === "bounded" && counter.upper !== null && counter.upper <= budget) {
    return { ok: true, tier: "certain", est: counter.est }
  }
  if (gate === "upper_bound" && counter.kind === "bounded" && counter.upper !== null && counter.upper > budget) {
    // The bound is the admission, and it does not fit. A bound that fits is
    // handled above; an array carrying media falls through to the estimate, which
    // is the only tier an image can be admitted under.
    return overBudget(counter, budget, gate, counter.upper)
  }
  if (counter.est <= budget) return { ok: true, tier: "estimated", est: counter.est }
  return overBudget(counter, budget, gate, counter.est)
}

/** Structure and size together, on one array.
 *
 * `origin` names whose defect a violation is: the host's array is refused as
 * `host_invalid`; an array that only broke after projection is `projection_invalid`
 * and the caller discards the projection.
 *
 * A settled call with no result is not a violation: the host repairs it (P8), so it
 * is carried as evidence. Under `origin: "projection"` the same shape *is* refused —
 * the projection must not drop a result while keeping its call. */
export function decide(
  messages: unknown,
  budget: number,
  counter: Counter,
  gate: SizeGate,
  origin: "host" | "projection" = "host",
): Verdict {
  const structure = validateStructure(messages)
  const blocking: Violation[] = structure.ok ? [] : [...structure.violations]
  if (origin === "projection") {
    // The host array was clean, so an unpaired call here is one the projection made.
    for (const repair of structure.repairs) {
      blocking.push({
        rule: "unpaired_call",
        message: repair.message,
        messageId: repair.messageId,
        part: repair.part,
        partId: repair.partId,
        callId: repair.callId,
        detail: `the projection left ${repair.callId} without its result`,
      })
    }
  }
  if (blocking.length > 0) {
    return {
      ok: false,
      reason: origin === "projection" ? "projection_invalid" : "host_invalid",
      deficit: 0,
      evidence: {
        budget,
        est: counter.est,
        upper: counter.upper,
        kind: counter.kind,
        gate,
        deciding: counter.est,
        violations: blocking,
        repairs: structure.repairs,
      },
    }
  }
  return decideSize(budget, counter, gate)
}

export interface TokenUsage {
  readonly uncached: number
  readonly cache_read: number
  readonly cache_write: number
}

/** The state of the gate for one (provider, model), in memory only.
 *
 * `ratio` already includes the safety factor. It starts at `prior`, the seeded
 * `estimator_prior_tokens_per_char * estimator_safety_factor`, and moves with the
 * provider's own input counts (`observeUsage`, fed by plugin/usage-watch.ts) and with
 * overflows (`observeOverflow`). `forgetUsage` puts the prior back. Nothing here is
 * durable: calibration is evidence for this process, and a restart starts from the
 * prior. */
export interface Calibration {
  readonly kind: ModelKind
  readonly ratio: number
  /** The seeded ratio, safety factor included. */
  readonly prior: number
  /** Observations in the window, oldest first: provider input tokens per byte, before the safety factor. */
  readonly samples: readonly number[]
  readonly overflows: number
  readonly overflowStep: number
  readonly safetyFactor: number
  readonly maxOverflows: number
}

export interface CalibrationOptions {
  readonly kind: ModelKind
  /** `estimator_prior_tokens_per_char`, before the safety factor. */
  readonly prior: number
  readonly safetyFactor: number
  readonly overflowStep: number
  readonly maxOverflows: number
}

export function calibrationOf(options: CalibrationOptions): Calibration {
  const prior = Math.min(1, options.prior * options.safetyFactor)
  return {
    kind: options.kind,
    ratio: prior,
    prior,
    samples: [],
    overflows: 0,
    overflowStep: options.overflowStep,
    safetyFactor: options.safetyFactor,
    maxOverflows: options.maxOverflows,
  }
}

/** Observations kept for the ratio. */
export const USAGE_WINDOW = 8

/** Observations before the ratio may fall below the prior. */
export const USAGE_MIN_SAMPLES = 3

/** Counts below this are mostly the fixed part of a request (system prompt, tools,
 * framing), not its text, so they say little about text density. */
export const USAGE_MIN_TOKENS = 20_000

/** A count below this tokens-per-byte is one where the provider did not report the
 * cached part of the input, so it is not a density. */
export const USAGE_MIN_RATIO = 0.15

/** One request whose provider count is observed. */
export interface UsageRequest {
  /** The UTF-8 bytes of the dispatched messages' JSON, plus the characters outside them. */
  readonly bytes: number
  /** Whether the request carried media, which the provider does not price by bytes. */
  readonly media?: boolean
}

/** Learn from the provider's input count for one request.
 *
 * Uncached, cache-read and cache-write tokens all count: the provider bills all three
 * as input. An observation is ignored when the request had media, when it is under
 * `USAGE_MIN_TOKENS`, or when it is under `USAGE_MIN_RATIO`; an ignored observation
 * returns the calibration it was given. Otherwise it is capped at `RATIO_CEILING`,
 * kept in the window, and the ratio becomes the largest sample times the safety factor,
 * at most 1. Until `USAGE_MIN_SAMPLES` samples stand the ratio is never below the
 * prior; from then on it moves both ways. An accepted observation clears the overflow
 * streak. */
export function observeUsage(calibration: Calibration, request: UsageRequest, usage: TokenUsage): Calibration {
  const tokens = (usage.uncached ?? 0) + (usage.cache_read ?? 0) + (usage.cache_write ?? 0)
  if (request.media === true || !(request.bytes > 0) || tokens < USAGE_MIN_TOKENS) return calibration
  const observed = Math.min(RATIO_CEILING, tokens / request.bytes)
  if (observed < USAGE_MIN_RATIO) return calibration
  const samples = [...calibration.samples, observed].slice(-USAGE_WINDOW)
  const learned = Math.min(1, Math.max(...samples) * calibration.safetyFactor)
  const ratio = samples.length < USAGE_MIN_SAMPLES ? Math.max(calibration.prior, learned) : learned
  return { ...calibration, samples, ratio, overflows: 0 }
}

/** Puts the prior back and forgets the samples. Called when a request may have
 * been too large for the provider although the samples said it fits. The overflow streak is kept. */
export function forgetUsage(calibration: Calibration): Calibration {
  return { ...calibration, ratio: calibration.prior, samples: [] }
}

export interface OverflowInputs {
  /** The window the provider rejected against. */
  readonly limit: number
  /** The count the provider stated in its error, when it stated one. */
  readonly stated?: number | null
}

export interface OverflowResult {
  readonly calibration: Calibration
  readonly disposition: "retry" | "estimator_untrusted"
}

/** Learn from a provider overflow.
 *
 * The plugin has no provider rejection to feed this (its daemon reports over-budget
 * before dispatch, not the provider after it), so the callers are the checks and the
 * soak driver.
 *
 * A stated count is a true observation and is used directly. Otherwise the
 * rejection proves only `tokens > limit`, a lower bound on the ratio, so the ratio
 * becomes `max(limit / chars, ratio) * overflow_step` — escalating, capped by the
 * byte bound at one token per byte. A `bounded` model cannot exceed that cap, so
 * its streak ends in the certain tier; a `validated` or `unbounded` model has no
 * such cap, and after `max_consecutive_overflows` the gate stops spending failed
 * turns and refuses locally with `estimator_untrusted`. */
export function observeOverflow(
  calibration: Calibration,
  chars: number,
  inputs: OverflowInputs,
): OverflowResult {
  const width = chars > 0 ? chars : 1
  const stated = inputs.stated
  const next = Math.min(
    RATIO_CEILING,
    typeof stated === "number" && Number.isFinite(stated) && stated > 0
      ? (stated / width) * calibration.safetyFactor
      : Math.max(inputs.limit / width, calibration.ratio) * calibration.overflowStep,
  )
  const ratio = Math.min(1, Math.max(calibration.ratio, next))
  const overflows = calibration.overflows + 1
  const updated: Calibration = { ...calibration, ratio, overflows }
  const disposition =
    calibration.kind === "bounded" || overflows < calibration.maxOverflows ? "retry" : "estimator_untrusted"
  return { calibration: updated, disposition }
}

/** The failure classes the host actually produces.
 *
 * Taken from the recorded session evidence (E4): the provider surfaces arrive as
 * `provider.<class>`, and an aborted turn and a bare `finish = error` arrive with
 * no error object at all. Naming them keeps a refusal readable and makes the one
 * class the gate could mistake for a size problem — `provider.invalid-request`
 * carrying a context-overflow message, which is terminal for the session — easy
 * to single out. */
export type FailureClass =
  | "aborted"
  | "provider.error"
  | "provider.internal"
  | "provider.invalid-request"
  | "provider.auth"
  | "provider.rate-limit"
  | "provider.transport"
  | "provider.unknown"
  | "invalid-output"
  | "unknown"

export interface Failure {
  readonly class: FailureClass
  /** True when the message reads as a context-window rejection rather than a bug. */
  readonly provider_overflow: boolean
  readonly detail: string
}

const OVERFLOW_MESSAGE =
  /context (length|window|limit)|maximum context|too many tokens|prompt is too long|exceed(s|ed)? (the )?(context|token)/i

/** Failure classes an error names about itself, in the `<class>: <detail>` shape
 * the daemon writes. The class word is matched at the start of the detail: the
 * same word inside a sentence is prose, not a signal, and a run of prose that
 * happens to contain "author" is not an authentication failure. */
const NAMED_CLASSES: readonly (readonly [RegExp, FailureClass])[] = [
  [/^invalid[-_ ]output\b/i, "invalid-output"],
  [/^(provider\.)?invalid[-_ ]request\b/i, "provider.invalid-request"],
  [/^(provider\.)?auth\b/i, "provider.auth"],
  [/^(provider\.)?rate[-_ ]?limit\b/i, "provider.rate-limit"],
  [/^(provider\.)?transport\b/i, "provider.transport"],
  [/^(provider\.)?internal\b/i, "provider.internal"],
  [/^(provider\.)?error\b/i, "provider.error"],
]

/** The HTTP status a failure reports, as a whole number. Whole-number matching is
 * the discriminating part: a message about 4000 tokens is not a 400. */
const STATUS_CLASSES: readonly (readonly [RegExp, FailureClass])[] = [
  [/\b(400|422)\b/, "provider.invalid-request"],
  [/\b(401|403)\b/, "provider.auth"],
  [/\b(429|529)\b/, "provider.rate-limit"],
  [/\b(500|502|503|504)\b/, "provider.internal"],
]

/** The socket-level codes and phrases a transport failure carries. */
const TRANSPORT_SIGNAL = /\b(ECONNRESET|ECONNREFUSED|ECONNABORTED|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|EPIPE|EHOSTUNREACH|socket|network)\b/i

/** An abort is a fact about the error's type, never about the words in it. A
 * timeout the layer above reports as "socket timed out" is a transport failure
 * even when its prose mentions AbortError, and the type is the only field
 * `AbortSignal`, the DOM and Node agree on: `abort()` throws `AbortError`,
 * `AbortSignal.timeout()` throws `TimeoutError`, and Node's own abort carries
 * `ABORT_ERR` (Bun's fetch uses `ERR_CANCELED`). */
function isAbort(name: string, code: string): boolean {
  return (
    name === "AbortError" ||
    name === "TimeoutError" ||
    name === "CanceledError" ||
    code === "ABORT_ERR" ||
    code === "ERR_CANCELED"
  )
}

function classOf(table: readonly (readonly [RegExp, FailureClass])[], text: string): FailureClass | null {
  for (const [pattern, klass] of table) if (pattern.test(text)) return klass
  return null
}

export function classifyFailure(error: unknown): Failure {
  if (error === null || error === undefined) {
    // `finish = error` without an error object, and an abort, both land here.
    return { class: "unknown", provider_overflow: false, detail: "no error object" }
  }
  const record = (typeof error === "object" ? error : {}) as Record<string, unknown>
  const name = typeof record.name === "string" ? record.name : ""
  const code = typeof record.code === "string" ? record.code : ""
  const detail = String(record.message ?? record.detail ?? error)
  const status = record.status ?? record.statusCode
  const klass: FailureClass = isAbort(name, code)
    ? "aborted"
    : ((typeof status === "number" ? classOf(STATUS_CLASSES, String(status)) : null) ??
      classOf(NAMED_CLASSES, detail) ??
      classOf(STATUS_CLASSES, detail) ??
      (TRANSPORT_SIGNAL.test(detail) ? "provider.transport" : "unknown"))
  return { class: klass, provider_overflow: OVERFLOW_MESSAGE.test(detail), detail }
}
