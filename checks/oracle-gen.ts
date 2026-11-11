/**
 * Generative state-machine harness for the outgoing-request oracle.
 *
 * Run: bun checks/oracle-gen.ts --seed 1 --count 200
 *
 * Two properties, both load-bearing:
 *
 * 1. Every request the host lowering and `applyProjection` can produce is
 *    `valid`. The generator emits host-shaped arrays (assistant rows with calls,
 *    results as separate id-less `tool` messages or inline for provider-executed
 *    calls, system prefixes with no id, media inside user rows) and pushes them
 *    through the real `applyProjection`, never a local imitation. A violation
 *    here is a false positive in the oracle or a projection defect: the host does
 *    send these arrays.
 *
 * 2. Every mutation of a valid request is caught, and caught by the exact rule
 *    named for it. "invalid" is not the assertion — an assertion that only says
 *    "invalid" passes when the oracle refuses for the wrong reason, which is
 *    exactly the failure mode a gate cannot afford. The expected set is exact,
 *    so a mutant that trips two rules fails the harness unless both are declared.
 *
 * Determinism: one mulberry32 stream seeded by --seed, consumed in a fixed order.
 * Nothing here reads the clock, the filesystem or a system random source, so a
 * seed reproduces its output byte for byte.
 *
 * The generator never emits a non-provider-executed call without a result: that
 * shape is the one the daemon repairs with a synthetic "Tool result missing"
 * (CORRECTIONS-OC2-2.2.5.md §2.3), so it belongs in the fixtures as a declared
 * transform case, not in the population the host is expected to hand the hook.
 * The harness still measures it: `hostRepairs` counts repairs granted on
 * unmutated requests and must stay 0.
 *
 * 3. The wire comparison accepts exactly the declared transforms. Each generated
 *    request is also run against a wire body built by applying T1 (media
 *    substituted by short text) and must come back `matched`; dropping a message
 *    from that wire body must come back `mismatch`. Without this the transform
 *    allowance would be asserted only by fixtures, which a broader rule could
 *    widen without any generated case noticing.
 */
import { applyProjection } from "../plugin/projection"
import type { Message, ProjectionEntry } from "../plugin/projection"
import { RULES, sameRules, validate, type RuleId } from "./oracle"

type Rng = () => number

/** mulberry32: 32 bits of state, good enough distribution for generation, and
 * trivially reproducible from a decimal seed. */
function mulberry32(seed: number): Rng {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

const int = (rng: Rng, bound: number) => Math.floor(rng() * bound)
const chance = (rng: Rng, likelihood: number) => rng() < likelihood
const pick = <T,>(rng: Rng, values: ReadonlyArray<T>): T => values[int(rng, values.length)]

// --- generation -------------------------------------------------------------

const TOOL_NAMES = ["read", "write", "glob", "grep", "bash", "task"] as const

/** A synthetic image payload. The bytes are a 1x1 transparent PNG prefix; nothing
 * here is a provider capture and nothing is transcript text. */
function mediaPart(rng: Rng) {
  return {
    type: "media",
    mediaType: pick(rng, ["image/png", "image/jpeg"] as const),
    data: `data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8${int(rng, 10)}Q8`,
    filename: `synthetic-${int(rng, 1000)}.png`,
  }
}

interface Sample {
  readonly pre: Message[]
  readonly request: Message[]
  readonly projection: ProjectionEntry[] | null
}

function conversation(rng: Rng): Message[] {
  const messages: Message[] = []
  let messageSeq = 0
  let callSeq = 0
  const total = 1 + int(rng, 40)

  // A system prefix. Pin lowering gives these no row id (`Message.system(text)`),
  // so identity in R5 is the content, not an id.
  if (chance(rng, 0.6)) {
    for (let count = 1 + int(rng, 2); count > 0; count -= 1) {
      messages.push({ role: "system", content: [{ type: "text", text: `synthetic system notice ${messages.length}` }] })
    }
  }

  while (messages.length < total) {
    messages.push({
      id: `msg_u${messageSeq}`,
      role: "user",
      content: [
        { type: "text", text: `synthetic user turn ${messageSeq}` },
        ...(chance(rng, 0.25) ? [mediaPart(rng)] : []),
      ],
    })
    messageSeq += 1
    if (messages.length >= total) break

    const content: Array<Record<string, unknown>> = []
    const calls = int(rng, 7)
    if (calls === 0 || chance(rng, 0.6)) {
      content.push({ type: "text", text: `synthetic assistant turn ${messageSeq}` })
    }
    if (chance(rng, 0.3)) {
      content.push({ type: "reasoning", text: `synthetic reasoning ${messageSeq}` })
    }
    const results: Message[] = []
    for (let call = 0; call < calls; call += 1) {
      callSeq += 1
      const id = `call_${callSeq}`
      const name = pick(rng, TOOL_NAMES)
      if (chance(rng, 0.15)) {
        // Provider-executed: the result stays inside this message when settled,
        // and an unsettled provider-executed call carries no result at all.
        content.push({ type: "tool-call", id, name, input: { path: `synthetic/${id}` }, providerExecuted: true })
        if (chance(rng, 0.8)) {
          content.push({ type: "tool-result", id, name, result: { ok: true }, providerExecuted: true })
        }
        continue
      }
      content.push({ type: "tool-call", id, name, input: { path: `synthetic/${id}` } })
      // One part per tool message: that is the lowered shape (to-llm-message.ts:101-112).
      results.push({ role: "tool", content: [{ type: "tool-result", id, name, result: { ok: true } }] })
    }
    messages.push({ id: `msg_a${messageSeq}`, role: "assistant", content })
    messageSeq += 1
    messages.push(...results)
  }

  return messages
}

/** A projection over the rows of `messages`. Every entry is well formed: anchors
 * are arriving ids, `at` never decreases, and no row is named twice — the shape
 * the shim actually sends. One variant deliberately mis-anchors a summary to
 * exercise the refusal path (`applyProjection` returns the input unchanged). */
function makeProjection(rng: Rng, messages: ReadonlyArray<Message>): ProjectionEntry[] | null {
  if (!chance(rng, 0.7)) return null
  const ids = messages.flatMap((message) => (message.id ? [message.id] : []))
  if (ids.length < 3) return null
  const start = int(rng, ids.length)
  const room = ids.length - start
  const span = 1 + int(rng, Math.min(room, 6))
  const covers = ids.slice(start, start + span)
  const entries: ProjectionEntry[] = []
  for (const id of ids.slice(0, start)) entries.push({ kind: "message", id })
  // An anchor that is not in the cover set is refused by applyProjection, whole.
  const at = chance(rng, 0.1) ? ids[ids.length - 1] : covers[0]
  entries.push({
    kind: "summary",
    block: int(rng, 4),
    text: `synthetic checkpoint covering ${covers.length} rows`,
    at,
    covers,
  })
  for (const id of ids.slice(start + span)) entries.push({ kind: "message", id })
  return entries
}

function sample(rng: Rng): Sample {
  const pre = conversation(rng)
  const projection = makeProjection(rng, pre)
  const request = projection ? applyProjection(pre, projection) : pre
  return { pre, request, projection }
}

// --- mutations --------------------------------------------------------------

interface Mutation {
  readonly id: string
  readonly expect: ReadonlyArray<RuleId>
  /** Declared host-transform repairs the mutant must produce (T2). Undefined
   * means "not asserted"; 0 asserts that the mutation is not forgiven. */
  readonly repairs?: number
  /** null when this request has no target for the mutation. */
  readonly apply: (request: ReadonlyArray<Message>, pre: ReadonlyArray<Message>) => Message[] | null
}

const isResultPart = (part: Record<string, unknown>) => part.type === "tool-result" && typeof part.id === "string"
const isCallPart = (part: Record<string, unknown>) => part.type === "tool-call" && typeof part.id === "string"

/** Declared host transform T1, as the host applies it after the hook returns:
 * every media part becomes short text and nothing else moves (CORRECTIONS-OC2-2.2.5.md
 * §2.3). Modelling it here is what makes "media-only" a testable claim. */
function substituted(messages: ReadonlyArray<Message>): Message[] {
  return messages.map((message) => ({
    ...message,
    content: message.content.map((part) =>
      part.type === "media" ? { type: "text", text: "[synthetic media substituted by the host]" } : part,
    ),
  }))
}

const MUTATIONS: ReadonlyArray<Mutation> = [
  {
    // The result message goes away. This is NOT a violation any more: the daemon
    // repairs a call with no result to a synthetic "Tool result missing" before
    // sending (CORRECTIONS-OC2-2.2.5.md §2.3), so the mutant must come back valid
    // with exactly one declared repair. Asserting the repair count is what keeps
    // the tolerance from widening silently: R1 must still be quiet here and the
    // repair must still be the one the daemon performs.
    id: "delete-result-message",
    expect: [],
    repairs: 1,
    apply(request) {
      const index = request.findIndex(
        (message) => message.role === "tool" && message.content.length === 1 && isResultPart(message.content[0]),
      )
      if (index < 0) return null
      return [...request.slice(0, index), ...request.slice(index + 1)]
    },
  },
  {
    // The result part is copied: the call now has two results in its window. The
    // daemon only inserts where none exists, so two is not explainable by T2 and
    // R1 must catch it.
    id: "duplicate-result-part",
    expect: ["R1"],
    repairs: 0,
    apply(request) {
      const index = request.findIndex(
        (message) => message.role === "tool" && message.content.length === 1 && isResultPart(message.content[0]),
      )
      if (index < 0) return null
      const message = request[index]
      return request.map((entry, at) =>
        at === index ? { ...message, content: [message.content[0], { ...message.content[0] }] } : entry,
      )
    },
  },
  {
    // The call is deleted, the result kept: the result has no call to belong to.
    // The assistant message keeps its text, so this is not an R4 mutant.
    id: "delete-call-part",
    expect: ["R2"],
    repairs: 0,
    apply(request) {
      for (let index = 0; index < request.length; index += 1) {
        const message = request[index]
        if (message.role !== "assistant" || message.content.length < 2) continue
        const offset = message.content.findIndex(
          (part) => isCallPart(part) && part.providerExecuted !== true,
        )
        if (offset < 0) continue
        const id = String(message.content[offset].id)
        const paired = request.some((other) => other.content.some((part) => isResultPart(part) && part.id === id))
        if (!paired) continue
        const content = message.content.filter((_, at) => at !== offset)
        return request.map((entry, at) => (at === index ? { ...message, content } : entry))
      }
      return null
    },
  },
  {
    // Call and result exchange places. R2 fires because the result now sits before
    // the only call that carries its id; the call keeps no result after it, which
    // is the repair case, so exactly one repair is asserted as well. R1's
    // violation direction is covered by duplicate-result-part.
    id: "swap-call-and-result",
    expect: ["R2"],
    repairs: 1,
    apply(request) {
      for (let index = 0; index + 1 < request.length; index += 1) {
        const message = request[index]
        if (message.role !== "assistant") continue
        const calls = message.content.filter((part) => isCallPart(part) && part.providerExecuted !== true)
        if (calls.length === 0) continue
        const next = request[index + 1]
        if (next.role !== "tool") continue
        const ids = new Set(calls.map((part) => String(part.id)))
        if (!next.content.some((part) => isResultPart(part) && ids.has(String(part.id)))) continue
        const swapped = [...request]
        swapped[index] = next
        swapped[index + 1] = message
        return swapped
      }
      return null
    },
  },
  {
    // A second call part carrying the same id. The result still pairs by id, so
    // R1 stays quiet and R3 is the only rule that speaks.
    id: "duplicate-call-id",
    expect: ["R3"],
    repairs: 0,
    apply(request) {
      for (let index = 0; index < request.length; index += 1) {
        const message = request[index]
        if (message.role !== "assistant") continue
        const offset = message.content.findIndex((part) => isCallPart(part) && part.providerExecuted !== true)
        if (offset < 0) continue
        const content = [...message.content]
        content.splice(offset + 1, 0, { ...message.content[offset] })
        return request.map((entry, at) => (at === index ? { ...message, content } : entry))
      }
      return null
    },
  },
  {
    // A whole assistant message repeated. Its call id repeats with it, so R3 is
    // the rule that speaks; the first copy's results sit after the duplicate, so
    // R1 records the repair the daemon would perform rather than a violation.
    id: "duplicate-assistant-message",
    expect: ["R3"],
    repairs: 1,
    apply(request) {
      // Exactly one call, and not provider-executed: a longer message would repeat
      // several ids and make R3 fire once per id, which the assertion cannot state.
      const index = request.findIndex(
        (message) =>
          message.role === "assistant" &&
          message.content.filter(isCallPart).length === 1 &&
          message.content.every((part) => !isCallPart(part) || part.providerExecuted !== true),
      )
      if (index < 0) return null
      const copy = { ...request[index], content: [...request[index].content] }
      return [...request.slice(0, index + 1), copy, ...request.slice(index + 1)]
    },
  },
  {
    // A text-only assistant message loses every part. Tool-call messages are
    // excluded so the mutant stays an R4 mutant and does not also break pairing.
    id: "empty-assistant-message",
    expect: ["R4"],
    repairs: 0,
    apply(request) {
      const index = request.findIndex(
        (message) => message.role === "assistant" && message.content.length > 0 && !message.content.some(isCallPart),
      )
      if (index < 0) return null
      return request.map((entry, at) => (at === index ? { ...entry, content: [] } : entry))
    },
  },
  {
    // A system message disappears from the request. R5 compares against the
    // pre-projection array, so this mutant is only meaningful when one existed.
    id: "delete-system-message",
    expect: ["R5"],
    repairs: 0,
    apply(request, pre) {
      if (!pre.some((message) => message.role === "system")) return null
      const index = request.findIndex((message) => message.role === "system")
      if (index < 0) return null
      return [...request.slice(0, index), ...request.slice(index + 1)]
    },
  },
  {
    // An image becomes text: the payload and the media type are gone from the
    // request while the row that carried them survives.
    id: "replace-media-with-text",
    expect: ["R6"],
    repairs: 0,
    apply(request) {
      for (let index = 0; index < request.length; index += 1) {
        const message = request[index]
        const offset = message.content.findIndex((part) => part.type === "media")
        if (offset < 0) continue
        const content = message.content.map((part, at) => (at === offset ? { type: "text", text: "[synthetic media]" } : part))
        return request.map((entry, at) => (at === index ? { ...message, content } : entry))
      }
      return null
    },
  },
  {
    // A provider-executed exchange gains a second, separate result. The inline
    // one is the whole exchange; a copy beside it is a request no provider takes.
    id: "duplicate-provider-executed-result",
    expect: ["R7"],
    repairs: 0,
    apply(request) {
      for (let index = 0; index < request.length; index += 1) {
        const message = request[index]
        if (message.role !== "assistant") continue
        const call = message.content.find((part) => isCallPart(part) && part.providerExecuted === true)
        if (!call) continue
        const id = String(call.id)
        const inline = message.content.some((part) => isResultPart(part) && part.id === id)
        if (!inline) continue
        const copy = [...request]
        copy.splice(index + 1, 0, {
          role: "tool",
          content: [{ type: "tool-result", id, name: String(call.name ?? "tool"), result: { ok: true } }],
        })
        return copy
      }
      return null
    },
  },
]

// --- run --------------------------------------------------------------------

interface Tally {
  applied: number
  caught: number
  failures: string[]
}

function summarise(seed: number, count: number) {
  const rng = mulberry32(seed)
  const byRule = new Map<RuleId, number>()
  const tally = new Map<string, Tally>(MUTATIONS.map((mutation) => [mutation.id, { applied: 0, caught: 0, failures: [] }]))
  let invalidRequests = 0
  let invalidPre = 0
  let unchanged = 0
  let projected = 0
  // Repairs the oracle granted on a generated (unmutated) request. Must be 0:
  // the generator emits settled exchanges, so a declared transform firing here
  // would mean the generator produced a shape the host only repairs.
  let hostRepairs = 0
  // Wire comparison coverage: how many generated requests had their T1 wire body
  // accepted, and how many truncated wire bodies were correctly flagged.
  let wireSubstitutions = 0
  let wireDropsFlagged = 0
  const wireFailures: string[] = []
  // Coverage counters, so a green run can be told apart from an empty one.
  const shape = {
    messages: 0,
    user: 0,
    assistant: 0,
    system: 0,
    calls: 0,
    providerExecutedCalls: 0,
    inlineResults: 0,
    separateResultMessages: 0,
    media: 0,
    maxCallsPerAssistant: 0,
  }

  for (let step = 0; step < count; step += 1) {
    const { pre, request, projection } = sample(rng)
    for (const message of pre) {
      shape.messages += 1
      if (message.role === "user") shape.user += 1
      if (message.role === "assistant") shape.assistant += 1
      if (message.role === "system") shape.system += 1
      const calls = message.content.filter(isCallPart)
      shape.maxCallsPerAssistant = Math.max(shape.maxCallsPerAssistant, calls.length)
      shape.calls += calls.length
      shape.providerExecutedCalls += calls.filter((part) => part.providerExecuted === true).length
      shape.inlineResults += message.content.filter(isResultPart).length
      shape.media += message.content.filter((part) => part.type === "media").length
      if (message.role === "tool") shape.separateResultMessages += 1
    }
    if (projection) {
      projected += 1
      if (JSON.stringify(request) === JSON.stringify(pre)) unchanged += 1
    }

    const hostArray = validate(pre)
    if (!hostArray.valid) {
      invalidPre += 1
      for (const violation of hostArray.violations) byRule.set(violation.rule, (byRule.get(violation.rule) ?? 0) + 1)
    }
    const dispatched = validate(request, pre)
    hostRepairs += dispatched.repairs.length
    if (!dispatched.valid) {
      invalidRequests += 1
      for (const violation of dispatched.violations) byRule.set(violation.rule, (byRule.get(violation.rule) ?? 0) + 1)
    }

    // The hook array is not the wire body (CORRECTIONS-OC2-2.2.5.md §2.3). T1
    // substitutes media and nothing else; both directions are asserted here so a
    // widened transform allowance cannot pass while the fixtures stay green.
    const wireBody = substituted(request)
    const wireVerdict = validate(request, pre, wireBody)
    if (wireVerdict.wire === "matched") {
      wireSubstitutions += 1
    } else {
      wireFailures.push(
        `step ${step}: T1 substitution not accepted (${wireVerdict.wire}): ${wireVerdict.wireFindings.map((finding) => `${finding.at} ${finding.detail}`).join("; ")}`,
      )
    }
    if (wireBody.length > 1) {
      const truncated = validate(request, pre, wireBody.slice(0, -1))
      if (truncated.wire === "mismatch") wireDropsFlagged += 1
      else wireFailures.push(`step ${step}: a dropped wire message was not flagged (${truncated.wire})`)
    }

    for (const mutation of MUTATIONS) {
      const mutated = mutation.apply(request, pre)
      const record = tally.get(mutation.id)!
      if (!mutated) continue
      record.applied += 1
      const verdict = validate(mutated, pre)
      const rules = verdict.violations.map((violation) => violation.rule)
      const repairsOk = mutation.repairs === undefined || verdict.repairs.length === mutation.repairs
      if (sameRules(rules, mutation.expect) && repairsOk) {
        record.caught += 1
        continue
      }
      record.failures.push(
        `step ${step}: expected ${mutation.expect.join("+") || "none"} repairs ${mutation.repairs ?? "*"} got ${rules.join("+") || "none"} repairs ${verdict.repairs.length}`,
      )
    }
  }

  const mutations: Record<string, { applied: number; caught: number; expect: string[]; repairs: number | null; failures: string[] }> = {}
  let failed = invalidPre + invalidRequests + hostRepairs + wireFailures.length
  for (const mutation of MUTATIONS) {
    const record = tally.get(mutation.id)!
    // A mutation that never applies proves nothing about the rule it names.
    if (record.applied === 0) record.failures.push("never applied")
    if (record.caught !== record.applied) failed += record.applied - record.caught
    if (record.applied === 0) failed += 1
    mutations[mutation.id] = {
      applied: record.applied,
      caught: record.caught,
      expect: [...mutation.expect],
      repairs: mutation.repairs ?? null,
      failures: record.failures.slice(0, 5),
    }
  }

  return {
    seed,
    count,
    generated: {
      hostArraysInvalid: invalidPre,
      requestsInvalid: invalidRequests,
      hostRepairs,
      wire: { substituted: wireSubstitutions, dropsFlagged: wireDropsFlagged, failures: wireFailures.slice(0, 5) },
      projected,
      unchanged,
      shape,
      violationsByRule: Object.fromEntries([...byRule.entries()].sort()),
    },
    mutations,
    failed,
  }
}

function parse(argv: ReadonlyArray<string>) {
  const read = (flag: string, fallback: number) => {
    const at = argv.indexOf(flag)
    if (at < 0) return fallback
    const value = Number(argv[at + 1])
    if (!Number.isInteger(value) || value < 0) throw new Error(`${flag} needs a non-negative integer`)
    return value
  }
  return { seed: read("--seed", 1), count: read("--count", 200) }
}

const { seed, count } = parse(process.argv.slice(2))
const result = summarise(seed, count)
console.log(JSON.stringify(result, null, 2))
for (const [id, record] of Object.entries(result.mutations)) {
  const repairs = record.repairs === null ? "" : ` repairs=${record.repairs}`
  console.log(
    `${record.caught === record.applied && record.applied > 0 ? "ok  " : "FAIL"} ${id} ${record.caught}/${record.applied} expect ${record.expect.join("+") || "none"}${repairs}`,
  )
  for (const failure of record.failures) console.log(`     ${failure}`)
}
console.log(
  `${result.failed === 0 ? "ok  " : "FAIL"} seed=${seed} count=${count} hostInvalid=${result.generated.hostArraysInvalid} requestInvalid=${result.generated.requestsInvalid} hostRepairs=${result.generated.hostRepairs} rules=${RULES.join(",")}`,
)
process.exit(result.failed === 0 ? 0 : 1)
