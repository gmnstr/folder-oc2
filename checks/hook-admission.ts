// Admission checks for the ACP for OpenCode plugin's context hook.
// Run: bun checks/hook-admission.ts
//
// The hook body is driven directly with a stub backend, so the admission arms run
// without a daemon: a body the counters cannot measure, a session.context or
// event.messages of the wrong shape, and the daemon timeout the fold path honours.
// The rules under test: one cause gets one refusal whatever is known about the
// window; a value that will not serialise is refused rather than priced by a
// fallback; a field of the wrong shape is refused by its shape and not as
// something the host did not send; and every daemon call in a turn uses the same
// timeout.
import type { ContextDeps } from "../plugin/index.ts"

Bun.plugin({
  name: "stub-opencode-plugin",
  setup(build) {
    build.module("@opencode/plugin", () => ({
      loader: "object",
      exports: { Plugin: { define: (spec: unknown) => spec } },
    }))
  },
})

const { handleContext } = (await import("../plugin/index.ts")) as typeof import("../plugin/index.ts")
const { readSettings } = await import("../plugin/settings.ts")
const shipped = await readSettings(`${import.meta.dir}/../project/settings-v2.json`)
// The shipped policy reserves 8,192 tokens for the answer and 2,048 as margin; the
// shipped numbers are exercised in checks/settings.ts and checks/admission.ts.
const settings = { ...shipped, output_reserve_floor: 0, admission_margin: 0, output_floor_tokens: 1 }

let failures = 0

function check(name: string, ok: boolean, detail = "") {
  if (ok) console.log(`ok   ${name}`)
  else {
    console.log(`FAIL ${name}${detail ? ` ${detail}` : ""}`)
    failures += 1
  }
}

const messages = () => [
  { id: "msg_a", role: "user", content: [{ type: "text", text: "hello" }] },
  { id: "msg_b", role: "assistant", content: [{ type: "text", text: "hi" }] },
]

interface Call {
  request: Record<string, unknown>
  timeoutMs: number
}

interface Scripted {
  calls: Call[]
  call(request: unknown, timeoutMs: number): Promise<any>
}

function scripted(replies: any[]): Scripted {
  const calls: Call[] = []
  return {
    calls,
    async call(request: unknown, timeoutMs: number) {
      calls.push({ request: request as Record<string, unknown>, timeoutMs })
      const next = replies.shift()
      if (next === undefined) throw new Error("no scripted reply left")
      if (next instanceof Error) throw next
      return { version: 2, ok: true, verb: "sync", ...(next as Record<string, unknown>) }
    },
  }
}

function deps(backend: Scripted, generate: (args: any) => unknown = async () => ({ text: "the summary" })): ContextDeps {
  return {
    backend,
    ctx: {
      session: { context: async () => messages() },
      generate: { text: (args: { prompt: string; model: unknown }) => generate(args) },
    },
    options: { contextLimit: 100_000 },
    windows: new Map(),
    settings: { ...settings, summariser_timeout_ms: 1_000 },
  }
}

const event = () => ({
  sessionID: "ses_hook_admission",
  model: { providerID: "prov", id: "model" },
  messages: messages(),
  system: [] as Array<Record<string, unknown>>,
})

/** A body the serialiser rejects: `JSON.stringify` has no form for a BigInt, and
 * the counters say so with `Unmeasurable` (`plugin/admission.ts:170-179`). Nothing
 * about the message shapes is wrong, so the validator passes it and the size arms
 * are the only thing that can refuse it. */
const unmeasurable = () => [
  { id: "msg_a", role: "user", content: [{ type: "text", text: "hello" }], stamp: 10n },
  { id: "msg_b", role: "assistant", content: [{ type: "text", text: "hi" }] },
]

// (1) F2: one cause, one refusal, in both window paths.
//
// `measure` (plugin/index.ts:240-243) is `JSON.stringify` and the known-window arm
// refuses through `count`/`Unmeasurable` (plugin/index.ts:988-1005). The
// unknown-window arm called `measure` bare (plugin/index.ts:942), so the same body
// was a raw `TypeError` out of the hook there and a stated `over_budget` refusal
// here — the host deciding the price of a body nobody could measure.
{
  const blind = scripted([])
  const unknownEvent: any = { ...event(), messages: unmeasurable() }
  const unknownDeps: ContextDeps = { ...deps(blind), options: { contextLimit: 0 } }
  let unknownRefusal: any
  try {
    await handleContext(unknownDeps, unknownEvent)
  } catch (error) {
    unknownRefusal = error
  }
  check(
    "F2: a body that cannot be measured is refused when no window is known",
    unknownRefusal?.code === "over_budget",
    `${unknownRefusal?.name ?? typeof unknownRefusal}: ${unknownRefusal?.message ?? String(unknownRefusal)}`,
  )
  check(
    "F2: the unknown-window refusal says the list cannot be measured",
    /cannot be measured \(the message list cannot be serialised:/.test(String(unknownRefusal?.message)),
    String(unknownRefusal?.message),
  )
  check(
    "F2: the unknown-window refusal says what it is short of",
    /nothing here can be shown to fit the host's window, which is unknown; this turn is refused rather than admitted on a zero measurement/.test(
      String(unknownRefusal?.message),
    ),
    String(unknownRefusal?.message),
  )
  check("F2: nothing was dispatched for it", blind.calls.length === 0, JSON.stringify(blind.calls.length))

  const sighted = scripted([])
  const knownEvent: any = { ...event(), messages: unmeasurable() }
  let knownRefusal: any
  try {
    await handleContext(deps(sighted), knownEvent)
  } catch (error) {
    knownRefusal = error
  }
  check(
    "F2: the same body is refused when the window is known",
    knownRefusal?.code === "over_budget",
    `${knownRefusal?.name ?? typeof knownRefusal}: ${knownRefusal?.message ?? String(knownRefusal)}`,
  )
  check(
    "F2: both paths refuse with one reason code",
    unknownRefusal?.code === knownRefusal?.code,
    `${String(unknownRefusal?.code)} vs ${String(knownRefusal?.code)}`,
  )
  check(
    "F2: both paths state the same cause",
    /cannot be measured \(the message list cannot be serialised:/.test(String(knownRefusal?.message)),
    String(knownRefusal?.message),
  )
  check(
    "F2: the known-window refusal names the window it cannot fill",
    /nothing here can be shown to fit a 100000-token window; this turn is refused rather than admitted on a zero measurement/.test(
      String(knownRefusal?.message),
    ),
    String(knownRefusal?.message),
  )
  check(
    "F2: the refusal carries the cause as evidence",
    /the message list cannot be serialised:/.test(String(unknownRefusal?.evidence?.unmeasurable ?? "")) &&
      unknownRefusal?.evidence?.contextLimit === null &&
      unknownRefusal?.evidence?.messages === 2,
    JSON.stringify(unknownRefusal?.evidence ?? {}),
  )
}

// (2) F3: the carried remainder is never counted as zero.
//
// `carriedChars` (plugin/index.ts:632-641) measures the id-less messages, and the
// target is `budget - carried` (plugin/index.ts:1105): a zero in place of an
// unmeasurable remainder would inflate the target the daemon is given. The guard
// at plugin/index.ts:1097-1104 was dead because that helper returned 0 instead of
// throwing, so this pins the invariant — the same unmeasurable value that the arm
// would have caught is already refused by the whole-array count above it, and the
// id-less subset is measured only after that count has passed.
{
  const backend = scripted([])
  const carried: any = {
    ...event(),
    messages: [
      { id: "msg_a", role: "user", content: [{ type: "text", text: "hello" }] },
      { role: "system", content: [{ type: "text", text: "a notice the projection cannot name" }], stamp: 10n },
    ],
  }
  let refusal: any
  try {
    await handleContext(deps(backend), carried)
  } catch (error) {
    refusal = error
  }
  check(
    "F3: an unmeasurable carried remainder is refused, not counted as zero",
    refusal?.code === "over_budget" && /cannot be measured \(the message list cannot be serialised:/.test(String(refusal?.message)),
    `${refusal?.code}: ${refusal?.message}`,
  )
  check("F3: no target was sent to the daemon", backend.calls.length === 0, JSON.stringify(backend.calls.length))

  // The same body with no window known takes the other arm and must refuse too,
  // instead of recording an id-less size of zero for it.
  const blind = scripted([])
  let unknownRefusal: any
  try {
    await handleContext({ ...deps(blind), options: { contextLimit: 0 } }, carried)
  } catch (error) {
    unknownRefusal = error
  }
  check(
    "F3: the unknown-window arm refuses the same body",
    unknownRefusal?.code === "over_budget",
    `${unknownRefusal?.name ?? typeof unknownRefusal}: ${unknownRefusal?.message ?? String(unknownRefusal)}`,
  )
}

// (3) F4: a message list of the wrong shape is refused by its shape.
//
// `event.messages` is `unknown` at the boundary, like `session.context`, and
// `contextOf` (plugin/index.ts:562-578) names a wrong shape precisely. The hook
// coerced a non-array to `[]` (plugin/index.ts:906), so the host was told its
// message array was empty — a thing it never sent — instead of what it did send.
{
  const backend = scripted([])
  const wrongShape: any = { ...event(), messages: { 0: { id: "msg_a", role: "user" } } }
  let refusal: any
  try {
    await handleContext(deps(backend), wrongShape)
  } catch (error) {
    refusal = error
  }
  check(
    "F4: a message list that is not an array is refused by its shape",
    refusal?.code === "host_invalid" &&
      /the host's message list is object, not an array of messages \(field: event\.messages\)/.test(String(refusal?.message)),
    `${refusal?.code}: ${refusal?.message}`,
  )
  check(
    "F4: it is not reported as a message array the host did not send",
    !/empty message array/.test(String(refusal?.message)),
    String(refusal?.message),
  )
  check("F4: nothing was dispatched for it", backend.calls.length === 0, JSON.stringify(backend.calls.length))

  // A genuinely empty array keeps its own refusal: that one is the host sending no
  // messages, and the validator's `empty_messages` rule is the right answer.
  const empty = scripted([])
  let emptyRefusal: any
  try {
    await handleContext(deps(empty), { ...event(), messages: [] })
  } catch (error) {
    emptyRefusal = error
  }
  check(
    "F4: an empty array still gets the validator's empty-messages refusal",
    emptyRefusal?.code === "host_invalid" && /empty message array/.test(String(emptyRefusal?.message)),
    `${emptyRefusal?.code}: ${emptyRefusal?.message}`,
  )
}

// (4) F5: one timeout for every daemon call in a turn.
//
// `deps.daemonTimeoutMs` overrides `settings.daemon_request_timeout_ms` for the
// sync calls (plugin/index.ts:1344, :1364) but the fold path used the setting
// directly (plugin/index.ts:780-783 for the commit, :803 for the abandon), so a
// caller that bounds a turn got one unbounded call in the middle of it.
{
  const backend = scripted([
    { ok: true, fold: { token: "tok_timeout", sources: ["msg_a"], prompt: "PLEASE SUMMARISE" } },
    { ok: true, verb: "commit", applied: true },
    { ok: true, state: "within", tokens: 40, target_tokens: 1_000, projection: [] },
  ])
  const bounded: ContextDeps = { ...deps(backend), daemonTimeoutMs: 7 }
  await handleContext(bounded, event())
  const verbs = backend.calls.map((call) => call.request?.verb)
  check(
    "F5: the fold commit honours deps.daemonTimeoutMs",
    backend.calls[1]?.request?.verb === "commit" && backend.calls[1]?.timeoutMs === 7,
    `${String(backend.calls[1]?.timeoutMs)} on ${JSON.stringify(verbs)}`,
  )
  check(
    "F5: the syncs honour deps.daemonTimeoutMs",
    backend.calls.length > 0 && backend.calls.every((call) => call.timeoutMs === 7),
    JSON.stringify(backend.calls.map((call) => `${call.request?.verb}:${call.timeoutMs}`)),
  )

  // The abandon is the other daemon call in the fold path: a model that returns
  // nothing abandons the fold, and that call is in the same turn as the syncs.
  const silent = scripted([
    { ok: true, fold: { token: "tok_timeout2", sources: ["msg_a"], prompt: "PLEASE SUMMARISE" } },
    { ok: true, verb: "abandon", applied: true },
    { ok: true, state: "within", tokens: 40, target_tokens: 1_000, projection: [] },
  ])
  const quiet: ContextDeps = { ...deps(silent, async () => ({ text: "   " })), daemonTimeoutMs: 7 }
  await handleContext(quiet, event())
  const abandoned = silent.calls.find((call) => call.request?.verb === "abandon")
  check(
    "F5: the fold abandon honours deps.daemonTimeoutMs",
    abandoned !== undefined && abandoned.timeoutMs === 7,
    JSON.stringify(silent.calls.map((call) => `${call.request?.verb}:${call.timeoutMs}`)),
  )
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
