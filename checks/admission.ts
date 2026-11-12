// Admission checks: the budget arithmetic, the estimator, and the structural
// validator the hook refuses on.
//
// Run: bun checks/admission.ts
//
// Everything here is a pure function, so every branch is a literal fixture and no
// daemon, model or OpenCode runtime is involved. The two things this file is
// actually protecting:
//
//   - the validator may only reject what a provider rejects. A false positive
//     refuses a valid request, so every rule has a positive fixture (the request
//     the rule exists to catch) and a negative one (the nearly identical request
//     that must be admitted).
//   - no array that fails the validator, and no array measured above its budget,
//     may be returned from the hook. `decide` is the function that says so, and it
//     is tested on both sides of each boundary.

import { existsSync, readdirSync, readFileSync } from "node:fs"
import {
  attribution,
  calibrationOf,
  classifyFailure,
  countRequest,
  decide,
  decideSize,
  estimateChars,
  inputBudget,
  measuredChars,
  observeOverflow,
  observeUsage,
  outputLimit,
  RATIO_CEILING,
  validateStructure,
} from "../plugin/admission"
import type { Counter, Violation } from "../plugin/admission"

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}
/** The only checks allowed to report PEND, by name.
 *
 * Empty on purpose: everything this file can measure, it measures. A name not on
 * this list that pends is a FAIL, because a line that never runs must not be able
 * to look green — that is how a deleted fixture set once passed (F14). */
const PENDING_ALLOWED = new Set<string>([])
function pending(name: string, why: string) {
  if (PENDING_ALLOWED.has(name)) {
    console.log(`PEND ${name} ${why}`)
    return
  }
  console.log(`FAIL ${name} (pended but is not an allowed pending check: ${why})`)
  failures++
}

const text = (value: string) => ({ type: "text", text: value })
const user = (id: string, body: string) => ({ id, role: "user", content: [text(body)] })
const assistantText = (id: string, body: string) => ({ id, role: "assistant", content: [text(body)] })
const call = (id: string, extra: Record<string, unknown> = {}) => ({
  type: "tool-call",
  id,
  name: "read",
  input: { path: "a.ts" },
  ...extra,
})
const result = (id: string, extra: Record<string, unknown> = {}) => ({
  type: "tool-result",
  id,
  result: { output: "ok" },
  ...extra,
})

// ---------------------------------------------------------------- budget table
//
// input_budget = context_limit − max(output_limit, output_reserve_floor)
//                − admission_margin − fixed_overhead_tokens
const budgetCases: ReadonlyArray<{
  name: string
  contextLimit: number
  outputLimit?: number | null
  overheadTokens: number
  expected: number
}> = [
  { name: "a stated output limit is reserved in full", contextLimit: 200_000, outputLimit: 32_000, overheadTokens: 1_000, expected: 200_000 - 32_000 - 2_048 - 1_000 },
  { name: "no stated output limit falls back to the floor", contextLimit: 200_000, outputLimit: 0, overheadTokens: 1_000, expected: 200_000 - 8_192 - 2_048 - 1_000 },
  { name: "an output limit below the floor is lifted to it", contextLimit: 200_000, outputLimit: 4_000, overheadTokens: 1_000, expected: 200_000 - 8_192 - 2_048 - 1_000 },
  { name: "an absent output limit is the floor", contextLimit: 128_000, outputLimit: null, overheadTokens: 0, expected: 128_000 - 8_192 - 2_048 },
  { name: "system and tools overhead is subtracted", contextLimit: 128_000, outputLimit: 0, overheadTokens: 12_345, expected: 128_000 - 8_192 - 2_048 - 12_345 },
  { name: "a window too small for the reserve yields a non-positive budget", contextLimit: 1_000, outputLimit: 0, overheadTokens: 0, expected: 1_000 - 8_192 - 2_048 },
]
for (const test of budgetCases) {
  const got = inputBudget({
    contextLimit: test.contextLimit,
    outputLimit: test.outputLimit,
    outputReserveFloor: 8_192,
    admissionMargin: 2_048,
    overheadTokens: test.overheadTokens,
  })
  check(`budget: ${test.name}`, got === test.expected, `${got} vs ${test.expected}`)
}
check("budget: an unanswerable reserve is not silently clamped to zero", inputBudget({ contextLimit: 1_000, outputLimit: 0, outputReserveFloor: 8_192, admissionMargin: 2_048, overheadTokens: 0 }) <= 0)

// --------------------------------------------------------------- the estimator
const ascii = [user("m1", "the quick brown fox jumps over the lazy dog")]
const asciiChars = JSON.stringify(ascii).length
{
  const ratio = 0.3
  const counter = countRequest(ascii, { kind: "unbounded", ratio })
  check("estimator: ASCII text is chars × ratio", counter.est === Math.ceil(asciiChars * ratio), `${counter.est}`)
  // E2.6: the host exposes no tokenizer, no count route and no encoding, so a
  // byte bound + framing is the only upper any model can be given.
  const byteBound = new TextEncoder().encode(JSON.stringify(ascii)).length
  check(
    "estimator: an unbounded model still carries the byte bound, not a certified count",
    counter.upper === byteBound,
    `${counter.upper} vs ${byteBound}`,
  )
  check("estimator: the kind is carried", counter.kind === "unbounded")
}
{
  const nonAscii = [user("m1", "héllo wörld 漢字 🙂")]
  const serialised = JSON.stringify(nonAscii)
  const bytes = new TextEncoder().encode(serialised).length
  let asciiCount = 0
  for (const char of serialised) if (char.codePointAt(0)! < 0x80) asciiCount++
  const expected = Math.ceil(asciiCount * 0.25 + (bytes - asciiCount))
  const counter = countRequest(nonAscii, { kind: "unbounded", ratio: 0.25 })
  check("estimator: non-ASCII counts at its UTF-8 byte length", counter.est === expected, `${counter.est} vs ${expected}`)
  check(
    "estimator: non-ASCII costs more than the same length of ASCII",
    counter.est > estimateChars(asciiCount, 0.25),
    `${counter.est} > ${estimateChars(asciiCount, 0.25)}`,
  )
}
{
  const bounded = countRequest(ascii, { kind: "bounded", ratio: 0.3, framingBytes: 16 })
  const bytes = new TextEncoder().encode(JSON.stringify(ascii)).length
  check("estimator: a bounded model gets a byte bound plus framing", bounded.upper === bytes + 16, `${bounded.upper}`)
  check("estimator: the estimate never exceeds the bound it sits under", bounded.est <= bounded.upper!)
  const noFraming = countRequest(ascii, { kind: "bounded", ratio: 0.3 })
  check("estimator: framing defaults to nothing", noFraming.upper === bytes)
  check(
    "estimator: a validated model gets the same byte bound",
    countRequest(ascii, { kind: "validated", ratio: 0.3, framingBytes: 16 }).upper === bytes + 16,
  )
}
{
  const capped = countRequest([user("m1", "x".repeat(100))], { kind: "bounded", ratio: 4 })
  check("estimator: a ratio above one token per byte is held at the bound", capped.est <= capped.upper!, `${capped.est} <= ${capped.upper}`)
}

// ------------------------------------------------------------------- media
//
// C6.6: an image or a PDF costs a flat 1,500 / 2,000 tokens and is counted once.
// The base64 payload never reaches the estimate — a 3 MB screenshot is one image,
// not a million characters of prose — and no byte-bound derivation covers an
// image, so a request carrying media can never be the `certain` tier.
//
// UNVERIFIED ROUTE: WP1a exercised one MIME type on one route only — a
// `{"type":"media"}` part on a user message (`--file`), SHAPES.md:362-363. An image
// that arrives inside a tool result (`content:[{type:"file"}]`) has never been
// captured, so whether it lowers as a media/image/file part — and is therefore
// costed here — is unknown; if it lowers as something else the request is costed as
// text and an image-bearing request could read as fitting when it does not.
const image = (bytes: number) => ({
  type: "media",
  media: { source: { type: "base64", data: "A".repeat(bytes), mediaType: "image/png" } },
  filename: "dot.png",
})
const pdf = () => ({
  type: "media",
  media: { source: { type: "base64", data: "B".repeat(64), mediaType: "application/pdf" } },
  filename: "spec.pdf",
})
{
  const ratio = 0.3
  const big = [{ id: "m1", role: "user", content: [text("look"), image(3_000_000)] }]
  const small = [{ id: "m1", role: "user", content: [text("look"), image(16)] }]
  const bigCounter = countRequest(big, { kind: "unbounded", ratio })
  const smallCounter = countRequest(small, { kind: "unbounded", ratio })
  check("media: a 3 MB image is one flat cost", bigCounter.est < 5_000, `${bigCounter.est}`)
  check("media: the payload length does not change the estimate", bigCounter.est === smallCounter.est, `${bigCounter.est} vs ${smallCounter.est}`)
  check("media: the image is remembered as one part", bigCounter.media === 1, `${bigCounter.media}`)
  check("media: the payload does not inflate the bound either", bigCounter.upper === smallCounter.upper, `${bigCounter.upper} vs ${smallCounter.upper}`)

  // The estimate is the stripped text at the calibrated ratio plus the flat media
  // cost, so each case can be stated exactly rather than as a loose delta.
  const twoMessages = [{ id: "m1", role: "user", content: [text("look"), image(16), image(16)] }]
  const twoImages = countRequest(twoMessages, { kind: "unbounded", ratio })
  const twoExpected = Math.ceil(measuredChars(twoMessages) * ratio) + 3_000
  check("media: two images cost 3,000 tokens together", twoImages.est === twoExpected, `${twoImages.est} vs ${twoExpected}`)
  const pdfMessages = [{ id: "m1", role: "user", content: [text("look"), pdf()] }]
  const onePdf = countRequest(pdfMessages, { kind: "unbounded", ratio })
  const pdfExpected = Math.ceil(measuredChars(pdfMessages) * ratio) + 2_000
  check("media: a PDF costs 2,000 tokens", onePdf.est === pdfExpected, `${onePdf.est} vs ${pdfExpected}`)

  const mixed = [{ id: "m1", role: "user", content: [text("look"), image(16), text("and this text is counted normally")] }]
  const withText = countRequest(mixed, { kind: "unbounded", ratio })
  const mixedExpected = Math.ceil(measuredChars(mixed) * ratio) + 1_500
  check("media: text beside a media part still counts at its own length", withText.est === mixedExpected, `${withText.est} vs ${mixedExpected}`)
  check(
    "media: the same text without media costs only its characters",
    countRequest([{ id: "m1", role: "user", content: [text("look"), text("and this text is counted normally")] }], { kind: "unbounded", ratio }).est < mixedExpected,
  )

  const boundedCounter = countRequest(big, { kind: "bounded", ratio })
  const gate = decideSize(100_000, boundedCounter, "upper_bound")
  check(
    "media: a request carrying an image is never certain, even when its bound fits",
    gate.ok && gate.tier === "estimated",
    JSON.stringify(gate),
  )
  const fits = decideSize(100_000, { upper: 1_500, est: 1_400, kind: "bounded" }, "upper_bound")
  check("media: without media the same bound is still certain", fits.ok && fits.tier === "certain", JSON.stringify(fits))
}

// ------------------------------------------------- media with no known price
//
// D1: a flat cost is a claim about how the provider bills a kind. For an image or
// a PDF that claim is C6.6. An audio or video attachment is billed by duration —
// a fact its part count cannot express and its byte count cannot bound — so it has
// no flat cost and must not be elided either: elision would drop the payload from
// the measured bytes while a made-up flat cost stood in for it, and the request
// would read as cheap when a long recording can cost orders of magnitude more.
//
// The invariant: `upper` stays an upper bound on what the provider may charge under
// the family's cost model, and `est` never undercounts a payload we cannot price —
// so an unpriced kind keeps its payload in the measured bytes and gets no flat
// credit on top of them, while the known kinds keep today's treatment exactly.
const audio = (bytes: number) => ({
  type: "media",
  media: { source: { type: "base64", data: "C".repeat(bytes), mediaType: "audio/wav" } },
  filename: "voice.wav",
})
const video = () => ({
  type: "media",
  media: { source: { type: "base64", data: "D".repeat(4_096), mediaType: "video/mp4" } },
  filename: "clip.mp4",
})
{
  const ratio = 0.3
  const loud = [{ id: "m1", role: "user", content: [text("listen"), audio(40_000)] }]
  const quiet = [{ id: "m1", role: "user", content: [text("listen"), audio(16)] }]
  const bigAudio = countRequest(loud, { kind: "unbounded", ratio })
  const smallAudio = countRequest(quiet, { kind: "unbounded", ratio })
  check(
    "media: an unpriced kind keeps its payload in the measured bytes",
    typeof bigAudio.upper === "number" &&
      typeof smallAudio.upper === "number" &&
      bigAudio.upper >= 40_000 &&
      bigAudio.upper > smallAudio.upper,
    `${bigAudio.upper} vs ${smallAudio.upper}`,
  )
  check(
    "media: an unpriced kind earns no flat credit on top of its bytes",
    bigAudio.est === Math.ceil(measuredChars(loud) * ratio),
    `${bigAudio.est} vs ${Math.ceil(measuredChars(loud) * ratio)}`,
  )
  check(
    "media: an unpriced kind is never estimated below its own payload",
    bigAudio.est >= Math.ceil(measuredChars(loud) * ratio) && bigAudio.est <= bigAudio.upper!,
    `${bigAudio.est} within [${Math.ceil(measuredChars(loud) * ratio)}, ${bigAudio.upper}]`,
  )
  check("media: an unpriced kind is still one media part", bigAudio.media === 1, `${bigAudio.media}`)
  const clip = countRequest([{ id: "m1", role: "user", content: [text("watch"), video()] }], { kind: "unbounded", ratio })
  const clipUpper = clip.upper
  check(
    "media: a video payload is measured, not elided either",
    typeof clipUpper === "number" && clipUpper >= 4_096,
    `${clip.upper}`,
  )
  const unpricedGate = decideSize(100_000, countRequest(loud, { kind: "bounded", ratio }), "upper_bound")
  check(
    "media: a request carrying an unpriced kind is never certain",
    unpricedGate.ok && unpricedGate.tier === "estimated",
    JSON.stringify(unpricedGate),
  )
}
// M1: a part typed `image` is priced only when its media type actually says image.
//
// The flat credit is a claim about how the part is billed (a small image, charged at a
// fixed rate), and a priced part is lifted out of the measured text. If the type alone
// earned that credit, a part that merely says `image` — a 400 KB payload with no media
// type — would leave the measured bytes entirely and be charged 1 500 tokens, so both
// the estimate and the byte bound would sit under the real payload. `file`, `audio`,
// `video` and unknown kinds already follow the other rule: unpriceable means kept in
// the measured bytes.
{
  const ratio = 0.3
  const untyped = { type: "image", data: "A".repeat(400_000) }
  const typed = { type: "image", data: "A".repeat(400_000), mediaType: "image/png" }
  const untypedMessages = [{ id: "m1", role: "user", content: [text("see"), untyped] }]
  const typedMessages = [{ id: "m1", role: "user", content: [text("see"), typed] }]
  const untypedCount = countRequest(untypedMessages, { kind: "unbounded", ratio })
  const typedCount = countRequest(typedMessages, { kind: "unbounded", ratio })
  const untypedExpected = Math.ceil(measuredChars(untypedMessages) * ratio)
  const typedExpected = Math.ceil(measuredChars(typedMessages) * ratio) + 1_500
  check(
    "media: an image-typed part with no media type keeps its payload in the measured bytes",
    untypedCount.upper! >= 400_000,
    `${untypedCount.upper}`,
  )
  check(
    "media: an image-typed part with no media type earns no flat credit",
    untypedCount.est === untypedExpected,
    `${untypedCount.est} vs ${untypedExpected}`,
  )
  check(
    "media: an image-typed part whose media type says image is still priced",
    typedCount.est === typedExpected,
    `${typedCount.est} vs ${typedExpected}`,
  )
  check(
    "media: an image-typed part whose media type says image is still elided",
    typedCount.upper! < 400_000,
    `${typedCount.upper}`,
  )
}


const counter = (upper: number | null, est: number, kind: "bounded" | "validated" | "unbounded" = "bounded"): Counter => ({ upper, est, kind });
{
  const certain = decideSize(200, counter(150, 100), "estimate")
  check("gate: an upper bound under budget is certain", certain.ok && certain.tier === "certain")
  const estimated = decideSize(200, counter(300, 150), "estimate")
  check("gate: an estimate under budget with a larger bound is estimated", estimated.ok && estimated.tier === "estimated")
  const over = decideSize(200, counter(300, 250), "estimate")
  check(
    "gate: an estimate over budget is over_budget with the deficit",
    !over.ok && over.reason === "over_budget" && over.deficit === 50,
    JSON.stringify(over),
  )
  const validating = decideSize(200, counter(150, 150, "validated"), "estimate")
  check(
    "gate: a validated model never admits as certain, even when its bound fits",
    validating.ok && validating.tier === "estimated",
    JSON.stringify(validating),
  )
  const unbounded = decideSize(200, counter(150, 250, "unbounded"), "estimate")
  check("gate: an unbounded model over budget is refused", !unbounded.ok)
  const strict = decideSize(200, counter(300, 150), "upper_bound")
  check(
    "gate: upper_bound mode refuses what only the bound cannot place",
    !strict.ok && strict.deficit === 100,
    JSON.stringify(strict),
  )
  const strictFits = decideSize(200, counter(180, 150), "upper_bound")
  check("gate: upper_bound mode admits when the bound fits", strictFits.ok && strictFits.tier === "certain")
  const strictUnbounded = decideSize(200, counter(300, 150, "unbounded"), "upper_bound")
  check(
    "gate: upper_bound mode falls back to the estimate when the bound cannot place it",
    strictUnbounded.ok && strictUnbounded.tier === "estimated",
    JSON.stringify(strictUnbounded),
  )
}

// ------------------------------------------------- structure: three refusals, one repair
// P8: a settled call with no result is repaired by the host, not refused, so the
// rule set is three violations plus one recorded repair (checked below).
const structureCases: ReadonlyArray<{ name: string; messages: unknown; expect: Violation["rule"] | null }> = [
  {
    name: "a result with no call before it",
    messages: [{ role: "tool", content: [result("call_1")] }],
    expect: "result_without_call",
  },
  {
    name: "a result whose call is in a later message",
    messages: [{ role: "tool", content: [result("call_1")] }, { ...assistantText("m1", "x"), content: [call("call_1")] }],
    expect: "result_without_call",
  },
  {
    name: "a call id used twice",
    messages: [{ id: "m1", role: "assistant", content: [call("call_1"), call("call_1")] }],
    expect: "duplicate_call",
  },
  {
    name: "an assistant message with no content",
    messages: [{ id: "m1", role: "assistant", content: [] }],
    expect: "empty_assistant",
  },
]
for (const test of structureCases) {
  const verdict = validateStructure(test.messages)
  const rules = verdict.ok ? [] : verdict.violations.map((violation) => violation.rule)
  check(`structure: catches ${test.name}`, !verdict.ok && rules.includes(test.expect!), JSON.stringify(rules))
}

// F5 / F6: two more shapes the provider rejects, both named in DECISIONS.md.
// Each is proven both ways — the shape that must be refused, and the near-miss
// that must not be — because a rule that only ever sees its own positive case is
// a rule that can widen without anyone noticing.
{
  const empty = validateStructure([])
  const rule = empty.ok ? undefined : empty.violations[0]
  check("structure: an empty message array is refused", !empty.ok && rule?.rule === "empty_messages", JSON.stringify(empty))
  check(
    "structure: the empty array carries the reserved sentence",
    !empty.ok && rule?.detail === "empty message array",
    JSON.stringify(rule?.detail),
  )
  const one = validateStructure([user("m1", "hello")])
  check("structure: one message is not empty", one.ok, JSON.stringify(one))
}
{
  // O4/N7: the investigation found this shape reachable through a
  // provider-executed tool row and two text-only assistant rows, so the blanket
  // refusal is retired. The negative control below proves the removal did not
  // become a blanket permissive exception.
  const doubled = validateStructure([assistantText("m1", "first"), assistantText("m2", "second")])
  check("structure: two assistant turns in a row are admitted", doubled.ok, JSON.stringify(doubled))
  const broken = validateStructure([
    { id: "m1", role: "assistant", content: [call("call_1")] },
    { id: "m2", role: "assistant", content: [result("call_9")] },
  ])
  const brokenRules = broken.ok ? [] : broken.violations.map((violation) => violation.rule)
  check(
    "structure: duplicated assistant turns still enforce call/result pairing",
    !broken.ok && brokenRules.includes("result_without_call"),
    JSON.stringify(brokenRules),
  )

  // The legitimate sequence: a tool call answered before the next assistant turn.
  const answered = validateStructure([
    { id: "m1", role: "assistant", content: [call("call_1")] },
    { role: "tool", content: [result("call_1")] },
    assistantText("m2", "second"),
  ])
  check("structure: assistant → tool → assistant is not a duplicate", answered.ok, JSON.stringify(answered))

  // And a user turn between two assistant turns is a normal conversation.
  const replied = validateStructure([assistantText("m1", "first"), user("m2", "again"), assistantText("m3", "second")])
  check("structure: assistant → user → assistant is not a duplicate", replied.ok, JSON.stringify(replied))
}

// P8: an unpaired settled call is not a provider-facing violation — WP1a's live lab
// shows the host repairs it (the provider receives role:"tool" with content
// "Tool result missing"). It is recorded as evidence so the hook can tell a host
// shape from a projection that broke the pairing, never as a refusal.
const repairCases: ReadonlyArray<{ name: string; messages: unknown }> = [
  {
    name: "a settled call with no result",
    messages: [{ id: "m1", role: "assistant", content: [call("call_1", { state: { status: "completed" } })] }],
  },
  {
    name: "a settled call that failed with no result",
    messages: [{ id: "m1", role: "assistant", content: [call("call_1", { state: { status: "error" } })] }],
  },
  {
    // The shape that exists on the wire: a lowered hook array carries no status at
    // all, so a status-gated rule was unreachable on real host output (WP1a P8).
    name: "a call that carries no status at all",
    messages: [{ id: "m1", role: "assistant", content: [call("call_1")] }],
  },
]
for (const test of repairCases) {
  const verdict = validateStructure(test.messages)
  check(`repair: records ${test.name} without refusing`, verdict.ok && verdict.repairs.length === 1, JSON.stringify(verdict))
  const repair = verdict.ok ? verdict.repairs[0] : undefined
  check(`repair: names the rule for ${test.name}`, repair?.rule === "host_repaired_unpaired_call" && repair?.callId === "call_1", JSON.stringify(repair))
}
{
  const paired = validateStructure([
    { id: "m1", role: "assistant", content: [call("call_1")] },
    { role: "tool", content: [result("call_1")] },
  ])
  check("repair: a call whose result is present records no repair", paired.ok && paired.repairs.length === 0, JSON.stringify(paired))
}
{
  const broken = validateStructure([{ id: "m1", role: "assistant", content: [call("call_1", { state: { status: "completed" } })] }])
  const dropped = validateStructure([{ role: "tool", content: [result("call_1")] }])
  const origin = attribution(broken, dropped)
  check("repair: a projection that drops the result is still caught", origin.origin === "projection", origin.origin)
}
{
  // The host's array is paired; the projection keeps the call and loses the result.
  // No rule is broken in the final array, so only the repair record can carry the
  // origin — this is the case that tells the two apart.
  const paired = validateStructure([
    { id: "m1", role: "assistant", content: [call("call_1", { state: { status: "completed" } })] },
    { role: "tool", content: [result("call_1")] },
  ])
  const truncated = validateStructure([{ id: "m1", role: "assistant", content: [call("call_1", { state: { status: "completed" } })] }])
  const origin = attribution(paired, truncated)
  check(
    "repair: a projection that keeps the call and drops the result is caught by the repair record",
    origin.origin === "projection" && origin.introducedRepairs.length === 1 && origin.introduced.length === 0,
    JSON.stringify({ origin: origin.origin, repairs: origin.introducedRepairs.length, violations: origin.introduced.length }),
  )
}

const controlCases: ReadonlyArray<{ name: string; messages: unknown }> = [
  {
    name: "a call paired with a result in a later tool message",
    messages: [{ id: "m1", role: "assistant", content: [call("call_1")] }, { role: "tool", content: [result("call_1")] }],
  },
  {
    name: "two calls with distinct ids",
    messages: [{ id: "m1", role: "assistant", content: [call("call_1"), call("call_2")] }],
  },
  {
    name: "a running call with no result yet",
    messages: [{ id: "m1", role: "assistant", content: [call("call_1", { state: { status: "running" } })] }],
  },
  {
    name: "a streaming call with no result yet",
    messages: [{ id: "m1", role: "assistant", content: [call("call_1", { state: { status: "streaming" } })] }],
  },
  {
    name: "a pending call with no result yet",
    messages: [{ id: "m1", role: "assistant", content: [call("call_1", { state: { status: "pending" } })] }],
  },
  {
    name: "a call whose part carries no status at all",
    messages: [{ id: "m1", role: "assistant", content: [call("call_1")] }],
  },
  {
    name: "a provider-executed call with no separate result",
    messages: [{ id: "m1", role: "assistant", content: [call("call_1", { providerExecuted: true })] }],
  },
  {
    name: "a provider-executed settled call and its inline result",
    messages: [
      {
        id: "m1",
        role: "assistant",
        content: [call("call_1", { providerExecuted: true }), result("call_1")],
      },
    ],
  },
  {
    name: "a call flagged with 2.2.5's part-level executed bit",
    messages: [{ id: "m1", role: "assistant", content: [call("call_1", { executed: true })] }],
  },
  {
    name: "an id-less result part, which the protocol cannot name",
    messages: [{ role: "tool", content: [{ type: "tool-result", result: { output: "ok" } }] }],
  },
  {
    name: "an assistant message with text",
    messages: [assistantText("m1", "hello")],
  },
  {
    name: "a user message with no content",
    messages: [{ id: "m1", role: "user", content: [] }],
  },
  {
    name: "a lowered host request, as E1.2 describes it",
    messages: [
      { id: "m1", role: "user", content: [text("read the file")] },
      { id: "m2", role: "assistant", content: [call("call_1")] },
      { role: "tool", content: [result("call_1")] },
      { id: "m3", role: "assistant", content: [text("done")] },
    ],
  },
]
for (const test of controlCases) {
  const verdict = validateStructure(test.messages)
  check(
    `structure: admits ${test.name}`,
    verdict.ok,
    verdict.ok ? "" : JSON.stringify(verdict.violations),
  )
}

// --------------------------------------------------------------- attribution
{
  const host = [user("m1", "x")]
  const broken = [{ role: "tool", content: [result("call_1")] }]
  const found = attribution(validateStructure(host), validateStructure(broken))
  check("attribution: a violation only the projection has is the projection's", found.origin === "projection" && found.introduced.length === 1)
  const shared = attribution(validateStructure(broken), validateStructure(broken))
  check("attribution: a violation the host already had stays the host's", shared.origin === "host" && shared.introduced.length === 0)
  const clean = attribution(validateStructure(host), validateStructure(host))
  check("attribution: a clean pair has no origin", clean.origin === "none")
}

// ------------------------------------------------------------------ decide
{
  const valid = [user("m1", "x")]
  const hostInvalid = decide([{ role: "tool", content: [result("call_1")] }], 1_000, counter(10, 10), "estimate", "host")
  check("decide: an invalid host array is host_invalid", !hostInvalid.ok && hostInvalid.reason === "host_invalid")
  const projectionInvalid = decide([{ role: "tool", content: [result("call_1")] }], 1_000, counter(10, 10), "estimate", "projection")
  check("decide: an invalid final array is projection_invalid", !projectionInvalid.ok && projectionInvalid.reason === "projection_invalid")
  const fits = decide(valid, 1_000, counter(500, 400), "estimate")
  check("decide: a valid array that fits is admitted", fits.ok)
  const over = decide(valid, 100, counter(500, 400), "estimate")
  check("decide: a valid array over budget is over_budget", !over.ok && over.reason === "over_budget" && over.deficit === 300)
}

// ------------------------------------------------------------------ calibration
{
  const cal = calibrationOf({ kind: "unbounded", prior: 0.3125, safetyFactor: 1.05, overflowStep: 1.1, maxOverflows: 3 })
  check("calibration: the prior is scaled by the safety factor", Math.abs(cal.ratio - 0.3125 * 1.05) < 1e-9, `${cal.ratio}`)
  const raised = observeUsage(cal, 1_000, { uncached: 100, cache_read: 200, cache_write: 100 })
  check("calibration: all three input classes count", Math.abs(raised.ratio - 0.4 * 1.05) < 1e-9, `${raised.ratio}`)
  const notLowered = observeUsage(raised, 1_000, { uncached: 10, cache_read: 0, cache_write: 0 })
  check("calibration: an observation below the maximum does not lower it", notLowered.ratio === raised.ratio)
  check("calibration: an ignored observation leaves no streak", notLowered.overflows === 0)
  const noChars = observeUsage(cal, 0, { uncached: 100, cache_read: 0, cache_write: 0 })
  check("calibration: a zero-width observation changes nothing", noChars === cal)

  const first = observeOverflow(cal, 1_000, { limit: 400 })
  check(
    "calibration: an unstated overflow escalates by the step",
    Math.abs(first.calibration.ratio - Math.max(400 / 1_000, cal.ratio) * 1.1) < 1e-9,
    `${first.calibration.ratio}`,
  )
  const stated = observeOverflow(cal, 1_000, { limit: 400, stated: 500 })
  check("calibration: a stated count is used as an observation", Math.abs(stated.calibration.ratio - 0.5 * 1.05) < 1e-9, `${stated.calibration.ratio}`)
  check("calibration: the first overflow asks for a retry", first.disposition === "retry")

  const bounded = calibrationOf({ kind: "bounded", prior: 0.3125, safetyFactor: 1.05, overflowStep: 1.1, maxOverflows: 3 })
  let running = bounded
  let dispositions: string[] = []
  for (let i = 0; i < 5; i++) {
    const step = observeOverflow(running, 1_000_000, { limit: 900_000 })
    running = step.calibration
    dispositions.push(step.disposition)
  }
  check("calibration: a bounded model never becomes untrusted", dispositions.every((d) => d === "retry"), dispositions.join(","))
  check("calibration: the bounded ratio is capped at one token per byte", running.ratio === 1, `${running.ratio}`)

  let unbounded = calibrationOf({ kind: "unbounded", prior: 0.3125, safetyFactor: 1.05, overflowStep: 1.1, maxOverflows: 3 })
  const seen: string[] = []
  for (let i = 0; i < 3; i++) {
    const step = observeOverflow(unbounded, 1_000_000, { limit: 900_000 })
    unbounded = step.calibration
    seen.push(step.disposition)
  }
  check(
    "calibration: an unbounded model is untrusted after the configured streak",
    seen.join(",") === "retry,retry,estimator_untrusted",
    seen.join(","),
  )
  const recovered = observeUsage(unbounded, 1_000, { uncached: 500, cache_read: 0, cache_write: 0 })
  check("calibration: a successful observation clears the streak", recovered.overflows === 0 && recovered.ratio === 1)
}

// ------------------------------------------------------- failure classification
{
  // E4: the classes the host actually produces, and the two shapes that arrive
  // with no error object at all.
  const cases: ReadonlyArray<{ name: string; error: unknown; expect: string; overflow?: boolean }> = [
    { name: "an abort", error: Object.assign(new Error("The operation was aborted"), { name: "AbortError" }), expect: "aborted" },
    { name: "an invalid request", error: new Error("provider.invalid-request: 400 Bad Request"), expect: "provider.invalid-request" },
    { name: "a context overflow inside an invalid request", error: new Error("provider.invalid-request: prompt is too long: maximum context length is 200000 tokens"), expect: "provider.invalid-request", overflow: true },
    { name: "an auth failure", error: new Error("401 Unauthorized"), expect: "provider.auth" },
    { name: "a rate limit", error: new Error("429 Too Many Requests"), expect: "provider.rate-limit" },
    { name: "a transport fault", error: new Error("socket hang up (ECONNRESET)"), expect: "provider.transport" },
    { name: "an internal fault", error: new Error("503 Service Unavailable"), expect: "provider.internal" },
    { name: "an unclassified provider fault", error: new Error("provider.error: the model refused"), expect: "provider.error" },
    { name: "an unparseable answer", error: new Error("invalid-output: could not parse the tool call"), expect: "invalid-output" },
    { name: "finish = error with no object", error: undefined, expect: "unknown" },
    { name: "a plain throw", error: "boom", expect: "unknown" },
  ]
  for (const item of cases) {
    const failure = classifyFailure(item.error)
    check(
      `failure: ${item.name} is ${item.expect}${item.overflow ? " and reads as an overflow" : ""}`,
      failure.class === item.expect && failure.provider_overflow === Boolean(item.overflow),
      `${failure.class} overflow=${failure.provider_overflow}`,
    )
  }
  const ordinary = classifyFailure(new Error("provider.internal: 500"))
  check("failure: an ordinary internal fault is not read as an overflow", !ordinary.provider_overflow)

  // D5: a class is a claim about *why* the call failed, so it must follow a
  // discriminating signal — the error's own name or code, or a word boundary in its
  // prose — never a substring that happens to be there. `"AbortError: socket timed
  // out"` is a socket fault whose message mentions an abort; `author` is not `auth`,
  // and `4000` is not `400`.
  const decoys: ReadonlyArray<{ name: string; error: unknown; expect: string }> = [
    { name: "a socket timeout whose prose mentions AbortError", error: new Error("AbortError: socket timed out"), expect: "provider.transport" },
    { name: "an abort only named in prose", error: "AbortError", expect: "unknown" },
    { name: "a message that merely contains author", error: new Error("the author of the patch is unknown"), expect: "unknown" },
    { name: "a number that merely starts with 400", error: new Error("the fold covered 4000 tokens of history"), expect: "unknown" },
  ]
  for (const item of decoys) {
    const failure = classifyFailure(item.error)
    check(`failure: ${item.name} is not classified by substring`, failure.class === item.expect, `${failure.class}`)
  }
  // The names that do discriminate: a DOMException abort, an `AbortSignal.timeout()`
  // abort (`TimeoutError`), and Node's own error code for the same fact.
  const domAbort = classifyFailure(Object.assign(new Error("The operation was aborted"), { name: "TimeoutError" }))
  check("failure: an AbortSignal timeout is an abort by its name", domAbort.class === "aborted", domAbort.class)
  const nodeAbort = classifyFailure(Object.assign(new Error("The operation was aborted"), { code: "ABORT_ERR" }))
  check("failure: Node's ABORT_ERR code is an abort", nodeAbort.class === "aborted", nodeAbort.class)
  const notAnAuthor = classifyFailure(Object.assign(new Error("the author of the patch is unknown"), { name: "Error" }))
  check("failure: a named ordinary error is not read as an auth failure", notAnAuthor.class === "unknown", notAnAuthor.class)
}

// ---------------------------------------------------------- the ratio ceiling
{
  // E2.3: cache-accounting flips make single deltas nonsense (p95 13 tok/char,
  // max 898), so one observation may never push the ratio past one token per byte.
  const cal = calibrationOf({ kind: "unbounded", prior: 0.3125, safetyFactor: 1.05, overflowStep: 1.1, maxOverflows: 3 })
  const wild = observeUsage(cal, 10, { uncached: 8_000, cache_read: 0, cache_write: 0 })
  check(
    "calibration: one contaminated observation is held at the ceiling",
    wild.ratio === RATIO_CEILING,
    `${wild.ratio}`,
  )
  const squeezed = observeOverflow(cal, 10, { limit: 5_000 })
  check(
    "calibration: an overflow on a narrow request is held at the ceiling too",
    squeezed.calibration.ratio === RATIO_CEILING,
    `${squeezed.calibration.ratio}`,
  )
  check("calibration: the ceiling is one token per byte", RATIO_CEILING === 1)
}

// ------------------------------------------------------------- output limit
// C6.5 / F12. The host sizes `options.maxTokens` from its estimate of the
// *unprojected* history, with OUTPUT_TOKEN_MIN = 1,024, and never sees the array
// this hook admits. The rewrite restates the limit from the admitted input; these
// cases pin both sides of that boundary and the floor it may not go under.
{
  const HOST_FLOOR = 1_024
  const base = { contextLimit: 200_000, catalogOutputLimit: 32_000, admittedInput: 150_000, margin: 2_048, floor: HOST_FLOOR }

  const rewritten = outputLimit(base)
  check(
    "output: the limit is the catalog limit when the window has room",
    rewritten.ok && rewritten.maxTokens === 32_000,
    JSON.stringify(rewritten),
  )
  check(
    "output: without the rewrite the wire would carry the host's 1,024 floor",
    rewritten.ok && rewritten.maxTokens !== HOST_FLOOR,
  )

  const room = 200_000 - 190_000 - 2_048
  const capped = outputLimit({ ...base, admittedInput: 190_000 })
  check("output: the remaining room caps the catalog limit", capped.ok && capped.maxTokens === room, JSON.stringify(capped))

  const tight = outputLimit({ ...base, admittedInput: 198_000 })
  check(
    "output: a request that cannot leave the floor is over budget",
    !tight.ok && tight.room === 200_000 - 198_000 - 2_048 && Math.ceil(tight.floor - tight.room) > 0,
    JSON.stringify(tight),
  )

  const exact = outputLimit({ ...base, admittedInput: 200_000 - 2_048 - HOST_FLOOR })
  check("output: room exactly at the floor is still dispatchable", exact.ok && exact.maxTokens === HOST_FLOOR, JSON.stringify(exact))

  const reserved = outputLimit({ ...base, catalogOutputLimit: 0, admittedInput: 100_000 })
  check("output: an unknown catalog limit does not cap the room", reserved.ok && reserved.maxTokens === 200_000 - 100_000 - 2_048, JSON.stringify(reserved))
}

// ------------------------------------------------------- no mutation, no throw
{
  const deepFreeze = <T>(value: T): T => {
    if (typeof value === "object" && value !== null) {
      for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child)
      Object.freeze(value)
    }
    return value
  }
  const frozen = deepFreeze([
    { id: "m1", role: "assistant", content: [call("call_1", { state: { status: "completed" } })] },
    { role: "tool", content: [result("call_1")] },
  ])
  let threw = false
  try {
    validateStructure(frozen)
    countRequest(frozen, { kind: "bounded", ratio: 0.3125, framingBytes: 16 })
    decide(frozen, 1_000, countRequest(frozen, { kind: "unbounded", ratio: 0.3125 }), "estimate")
  } catch (error) {
    threw = true
    console.log(String(error))
  }
  check("the validator and the counter never mutate their input or throw", !threw)
}

// ------------------------------------------- unmeasurable is refused, not small
{
  // A value the serialiser cannot walk has no size at all. Measuring it as the
  // empty string would make it the smallest request there could be, so the counter
  // throws and the hook turns that into a refusal.
  const circular: any = [{ id: "m1", role: "user", content: [{ type: "text", text: "hello" }] }]
  circular[0].content[0].self = circular[0]
  let refusal = ""
  try {
    countRequest(circular, { kind: "unbounded", ratio: 0.3125 })
  } catch (error) {
    refusal = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
  }
  check(
    "counter: a circular message list is refused, not measured as empty",
    /Unmeasurable/.test(refusal) && /cycle/.test(refusal),
    JSON.stringify(refusal),
  )

  const unserialisable: any = [{ id: "m1", role: "user", content: [{ type: "text", text: "hello", at: 1n }] }]
  let bigintRefusal = ""
  try {
    countRequest(unserialisable, { kind: "unbounded", ratio: 0.3125 })
  } catch (error) {
    bigintRefusal = error instanceof Error ? `${error.name}: ${error.message}` : String(error)
  }
  check(
    "counter: a value JSON cannot carry is refused, not measured as empty",
    /Unmeasurable/.test(bigintRefusal) && /cannot be serialised/.test(bigintRefusal),
    JSON.stringify(bigintRefusal),
  )

  // The sentinel must not leak into the ordinary path: a large list that does
  // serialise measures normally and admits.
  const many = Array.from({ length: 4_000 }, (_, index) => ({
    id: `m${index}`,
    role: "user",
    content: [{ type: "text", text: "x".repeat(200) }],
  }))
  const large = countRequest(many, { kind: "unbounded", ratio: 0.3125 })
  const admitted = decideSize(400_000, large, "estimate")
  check(
    "counter: a large serialisable list still measures normally",
    Number.isFinite(large.est) && large.est > 250_000 && admitted.ok,
    JSON.stringify({ est: large.est, upper: large.upper, admitted }),
  )
}

// ------------------------------------------------------------ captured fixtures
//
// WP1a captured accepted requests are the only zero-false-positive evidence that
// counts: every captured array was served, so every one must come back ok. One of
// them (`repair: true`) is the capture whose wire body carries the host's
// `role:"tool"` / "Tool result missing" substitution, and it must report exactly
// that repair record and nothing else.
{
  const dir = `${import.meta.dir}/fixtures/wp1a`
  const names = existsSync(dir)
    ? readdirSync(dir).filter((name) => name.endsWith(".json") && name !== "MANIFEST.json").sort()
    : []
  if (names.length === 0) {
    check(`admission:wp1a-zero-false-positives`, false, `no captured requests under ${dir}; an empty fixture set is not a pass`)
  } else {
    const wrong: string[] = []
    let repairs = 0
    for (const name of names) {
      const captured = JSON.parse(readFileSync(`${dir}/${name}`, "utf8"))
      const verdict = validateStructure(captured?.messages ?? captured)
      const expected = captured?.expected?.admission === "ok" ? "ok" : String(captured?.expected?.admission)
      const wanted = captured?.repair === true ? 1 : 0
      const found = verdict.ok ? verdict.repairs.length : -1
      if (expected === "ok" && verdict.ok && found === wanted) {
        repairs += found
        continue
      }
      wrong.push(name)
      console.log(`  ${name}: expected ${expected}/${wanted} repair(s), got ${verdict.ok ? "ok" : "invalid"}/${found}`)
      if (!verdict.ok) console.log(`    ${JSON.stringify(verdict.violations)}`)
    }
    check(
      `structure: all ${names.length} captured accepted requests are ok`,
      wrong.length === 0,
      wrong.join(", "),
    )
    check("structure: exactly one capture reports the host's repair", repairs === 1, `${repairs}`)
  }
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
