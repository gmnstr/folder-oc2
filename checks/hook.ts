// Context-hook checks for the folder-oc2 plugin.
// Run: bun checks/hook.ts
//
// The plugin's hook body is driven directly with a stub backend, so the summary
// path is exercised without a daemon or an OC2 session. The rules under test:
// a fold the daemon proposes is summarised, committed and applied; a model call
// that fails or never settles leaves the request exactly as OC2 built it; and a
// reply that asks for an unsafe dispatch still applies its drop list.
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

const { handleContext, Refusal } = (await import("../plugin/index.ts")) as typeof import("../plugin/index.ts")
const { checkpointHandle } = await import("../plugin/projection.ts")
const { readSettings } = await import("../plugin/settings.ts")
const shipped = await readSettings(`${import.meta.dir}/../project/settings-v3.json`)
// The shipped policy reserves 8,192 tokens for the answer and 2,048 as margin,
// which no small fixture window can afford; the shipped numbers are exercised in
// checks/settings.ts and checks/admission.ts.
// `max_context_pressure: 1` keeps the wire target at the admission budget: these
// sections are about the reserve and the floor, not the pressure band (see
// checks/pressure-target.ts). Without it a 100 000-token window and the shipped
// 0.75 share would clamp every target to 75 000 and hide the arithmetic here.
const settings = { ...shipped, output_reserve_floor: 0, admission_margin: 0, output_floor_tokens: 1, max_context_pressure: 1 }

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

interface Scripted {
  calls: Array<{ request: any; timeoutMs: number }>
  call(request: unknown, timeoutMs: number): Promise<any>
}

function scripted(replies: any[]): Scripted {
  const calls: Array<{ request: any; timeoutMs: number }> = []
  return {
    calls,
    async call(request: unknown, timeoutMs: number) {
      calls.push({ request: request as any, timeoutMs })
      const next = replies.shift()
      if (next === undefined) throw new Error("no scripted reply left")
      if (next instanceof Error) throw next
      // Every reply states the protocol version: the shim refuses a line that
      // does not, and these fixtures predate that envelope.
      return { version: 2, ok: true, verb: "sync", ...(next as Record<string, unknown>) }
    },
  }
}

function deps(backend: Scripted, generate: (args: any) => unknown, summaryTimeoutMs = 1_000): ContextDeps {
  return {
    backend,
    ctx: {
      session: { context: async () => messages() },
      generate: { text: (args: { prompt: string; model: unknown }) => generate(args) },
    },
    options: { contextLimit: 100_000 },
    windows: new Map(),
    // v2: `foldOnce` bounds the summariser call with the policy it reads, so the
    // knob a fixture wants must be in the settings the hook is handed — not in a
    // deps-level field the plugin no longer consults.
    settings: { ...settings, summariser_timeout_ms: summaryTimeoutMs },
  }
}

const event = () => ({
  sessionID: "ses_hook_checks",
  model: { providerID: "prov", id: "model" },
  messages: messages(),
  system: [] as Array<Record<string, unknown>>,
})

// (a) A fold is summarised, committed with the fold token, and applied.
{
  // The proposal carries a token and *no* `id`: a fixture supplying both would let
  // a commit that read the v1 field pass, because the two names would hold the same
  // value (F14).
  const backend = scripted([
    { ok: true, fold: { token: "tok_7", sources: ["msg_a"], prompt: "PLEASE SUMMARISE" } },
    { ok: true, verb: "commit", applied: true },
    {
      ok: true,
      state: "within",
      tokens: 40,
      target_tokens: 1_000,
      projection: [
        { kind: "summary", block: 1, text: "COMMITTED TEXT", at: "msg_a", covers: ["msg_a"] },
        { kind: "message", id: "msg_b" },
      ],
    },
  ])
  let prompt = ""
  const request = deps(backend, (args) => {
    prompt = args.prompt
    return Promise.resolve({ text: "  the summary  " })
  })
  const ev = event()
  await handleContext(request, ev)
  check("the summary prompt is the one the daemon sent, with the no-tools line", prompt === "PLEASE SUMMARISE\nDo not use any tools; only the summary text is wanted.", prompt)
  check("the commit carries the fold token", backend.calls[1]?.request?.fold === "tok_7", JSON.stringify(backend.calls[1]?.request))
  check("the commit carries the trimmed summary", backend.calls[1]?.request?.summary === "the summary", String(backend.calls[1]?.request?.summary))
  check("the projection is applied", ev.messages.length === 2 && ev.messages[1].id === "msg_b", JSON.stringify(ev.messages.map((m: any) => m.id)))
  check("the summary is not pushed into the system block", ev.system.length === 0, JSON.stringify(ev.system))
  // The plugin wraps every summary in the constant envelope before placing it in
  // the leading summary zone ahead of unfolded rows, omitting the volatile
  // per-turn account line for cache-prefix determinism (Items 1 & 3). Assert the
  // production render as a property rather than as bytes: frame for this handle,
  // operator notice, the daemon's body, no volatile account line, close.
  const placedText = String((ev.messages[0] as any)?.content?.[0]?.text ?? "")
  const placedOk =
    placedText.startsWith(`<conversation-checkpoint source="acp-oc2" handle="${checkpointHandle(1)}">`) &&
    placedText.includes("Condensed record of earlier conversation") &&
    placedText.includes("COMMITTED TEXT") &&
    !placedText.includes("This projection replaced") &&
    placedText.trimEnd().endsWith("</conversation-checkpoint>")
  check(
    "the summary stands in the leading summary zone ahead of unfolded rows",
    ev.messages.length === 2 && placedOk && ev.messages[1].id === "msg_b",
    JSON.stringify(placedText).slice(0, 1600),
  )
}

// (a2) D2: the commit reply carries the post-commit projection, and the turn
// dispatches exactly that array instead of syncing a second time. The daemon
// repeats the projection on the commit reply for this reason
// (project/src/main.rs:777-778).
{
  const committed = [
    { kind: "summary", block: 2, text: "COMMITTED BY THE COMMIT", at: "msg_a", covers: ["msg_a"] },
    { kind: "message", id: "msg_b" },
  ]
  const backend = scripted([
    { ok: true, fold: { token: "tok_c", sources: ["msg_a"], prompt: "PLEASE SUMMARISE" } },
    { ok: true, verb: "commit", applied: true, projection: committed },
    // Only reached if the shim re-syncs; that array is *not* the commit's.
    { ok: true, state: "within", tokens: 40, target_tokens: 1_000, projection: [{ kind: "message", id: "msg_b" }] },
  ])
  const request = deps(backend, () => Promise.resolve({ text: "the commit summary" }))
  const ev = event()
  await handleContext(request, ev)
  check(
    "D2: a commit projection is dispatched without a second sync",
    backend.calls.length === 2,
    `the shim made ${backend.calls.length} backend calls (${backend.calls.map((call) => String(call.request.verb)).join(", ")})`,
  )
  const placedCommitText = String(ev.messages[0]?.content?.[0]?.text ?? "")
  check(
    "D2: the dispatched array is the commit reply's projection",
    ev.messages.length === 2 &&
      placedCommitText.startsWith(`<conversation-checkpoint source="acp-oc2" handle="${checkpointHandle(2)}">`) &&
      placedCommitText.includes("COMMITTED BY THE COMMIT") &&
      placedCommitText.trimEnd().endsWith("</conversation-checkpoint>") &&
      ev.messages[1].id === "msg_b",
    JSON.stringify(ev.messages).slice(0, 300),
  )
}

// (a3) D2 negative control: a commit reply without a projection still re-syncs,
// because the sync reply describes a history the commit has moved past.
{
  const backend = scripted([
    { ok: true, fold: { token: "tok_n", sources: ["msg_a"], prompt: "PLEASE SUMMARISE" } },
    { ok: true, verb: "commit", applied: true },
    { ok: true, state: "within", tokens: 40, target_tokens: 1_000, projection: [{ kind: "message", id: "msg_b" }] },
  ])
  const request = deps(backend, () => Promise.resolve({ text: "the commit summary" }))
  const ev = event()
  await handleContext(request, ev)
  check(
    "D2: a commit reply without a projection still re-syncs",
    backend.calls.length === 3 && backend.calls[2]?.request?.verb === "sync",
    `the shim made ${backend.calls.length} backend calls (${backend.calls.map((call) => String(call.request.verb)).join(", ")})`,
  )
  check(
    "D2: the re-synced array is dispatched",
    ev.messages.length === 1 && ev.messages[0].id === "msg_b",
    JSON.stringify(ev.messages).slice(0, 300),
  )
}

// (a4) D2 negative control: a `projection` that is not an array is treated as
// absent — the reply is malformed, and guessing at its meaning would admit an
// array the daemon never described.
{
  const backend = scripted([
    { ok: true, fold: { token: "tok_m", sources: ["msg_a"], prompt: "PLEASE SUMMARISE" } },
    { ok: true, verb: "commit", applied: true, projection: { kind: "message", id: "msg_b" } },
    { ok: true, state: "within", tokens: 40, target_tokens: 1_000, projection: [{ kind: "message", id: "msg_b" }] },
  ])
  const request = deps(backend, () => Promise.resolve({ text: "the commit summary" }))
  const ev = event()
  await handleContext(request, ev)
  check(
    "D2: a non-array commit projection is treated as absent",
    backend.calls.length === 3 && backend.calls[2]?.request?.verb === "sync",
    `the shim made ${backend.calls.length} backend calls (${backend.calls.map((call) => String(call.request.verb)).join(", ")})`,
  )
}

// (b) A model call that rejects leaves the request untouched and does not throw.
{
  const backend = scripted([{ ok: true, fold: { token: "one", sources: ["msg_a"], id: "one", prompt: "P" } }, { ok: true }])
  const request = deps(backend, () => Promise.reject(new Error("model unavailable")))
  const ev = event()
  let threw = false
  try {
    await handleContext(request, ev)
  } catch {
    threw = true
  }
  check("a rejected model call does not throw", threw === false)
  check("a rejected model call leaves the messages untouched", ev.messages.length === 2 && ev.messages[0].id === "msg_a")
  check("a rejected model call leaves the system block untouched", ev.system.length === 0)
  check("a rejected model call abandons its fold", backend.calls[1]?.request?.verb === "abandon" && backend.calls[1]?.request?.fold === "one")
}

// (c) A model call that never settles is cut off by the summary timeout — and the
// proposal is left standing, because a silence says nothing about these rows and the
// answer may still arrive inside the lease.
{
  const backend = scripted([{ ok: true, fold: { token: "two", sources: ["msg_a"], id: "two", prompt: "P" } }, { ok: true }])
  const request = deps(backend, () => new Promise(() => {}), 25)
  const ev = event()
  const started = Date.now()
  await handleContext(request, ev)
  const elapsed = Date.now() - started
  check("a hung model call is cut off", elapsed < 2_000, `${elapsed}ms`)
  check("a hung model call leaves the messages untouched", ev.messages.length === 2 && ev.messages[0].id === "msg_a")
  check(
    "a hung model call abandons nothing: the proposal stands for its lease",
    backend.calls.every((call: any) => call.request?.verb !== "abandon"),
    JSON.stringify(backend.calls.map((call: any) => call.request?.verb)),
  )
}

// Empty output is also an abandoned proposal, not a commit.
{
  const backend = scripted([{ ok: true, fold: { token: "empty", sources: ["msg_a"], id: "empty", prompt: "P" } }, { ok: true }])
  await handleContext(deps(backend, () => Promise.resolve({ text: "  " })), event())
  check("an empty summary abandons its fold", backend.calls[1]?.request?.verb === "abandon" && backend.calls[1]?.request?.fold === "empty")
}

// An abandon the daemon refuses must not turn "the model returned nothing" into
// a thrown hook: the proposal lapses on its own lease, and the request is still
// the one the host built.
{
  const backend = scripted([{ ok: true, fold: { token: "lapsed", sources: ["msg_a"], id: "lapsed", prompt: "P" } }, new Error("abandon refused")])
  const ev = event()
  let threw = false
  try {
    await handleContext(deps(backend, () => Promise.resolve({ text: "" })), ev)
  } catch {
    threw = true
  }
  check("a refused abandon does not throw", threw === false)
  check("a refused abandon leaves the messages untouched", ev.messages.length === 2 && ev.messages[0].id === "msg_a")
  check(
    "a refused abandon was attempted before giving up",
    backend.calls[1]?.request?.verb === "abandon" && backend.calls[1]?.request?.fold === "lapsed",
  )
  check("a refused abandon does not commit", backend.calls.every((call) => call.request?.verb !== "commit"))
}

{
  const backend = scripted([
    {
      ok: true,
      fold: null,
      budget: { dispatch: "unsafe", tokens: 900, limit: 500, note: "over", fold: null },
    },
  ])
  const request = deps(backend, () => Promise.resolve({ text: "unused" }))
  const ev = event()
  await handleContext(request, ev)
  // Dropping every message would hand the provider an empty conversation, and
  // there is no summary to stand in for the rows, so the request is left as it
  // came: the alternative is dispatching nothing at all.
  check("an unsafe dispatch replies through the drop list", backend.calls.length === 1)
  check("an unsafe dispatch with no summary keeps the whole request", ev.messages.length === 2, String(ev.messages.length))
}

{
  const backend = scripted([
    {
      ok: true,
      fold: null,
      projection: [{ kind: "message", id: "msg_b" }],
      budget: { dispatch: "unsafe", tokens: 900, limit: 500, note: "over", fold: null },
    },
  ])
  const request = deps(backend, () => Promise.resolve({ text: "unused" }))
  const ev = event()
  await handleContext(request, ev)
  check("an unsafe dispatch applies the projection it was given", ev.messages.length === 1 && ev.messages[0].id === "msg_b", JSON.stringify(ev.messages.map((m: any) => m.id)))
}

// (f) Budget enforcement: the hook measures the array it is about to dispatch and
// refuses, with the size attached, when that array is over the window. Before this
// the verdict was logged and the request sent anyway, so a turn the provider could
// only reject still cost a round trip and a retry.
{
  const big = "x".repeat(4_000) // ~1_000 tokens a row
  const bigMessages = () => [
    { id: "msg_big_a", role: "user", content: [{ type: "text", text: big }] },
    { id: "msg_big_b", role: "assistant", content: [{ type: "text", text: big }] },
  ]
  const bigDeps = (backend: Scripted, rows = bigMessages()): ContextDeps => ({
    ...deps(backend, () => Promise.resolve({ text: "" })),
    ctx: { session: { context: async () => rows }, generate: { text: () => ({ text: "" }) } } as any,
    // The window is the host's. In v2 the daemon no longer states a budget, so a
    // fixture that wants an over-window request has to state the window itself.
    options: { contextLimit: 500 },
  })

  const backend = scripted([{ ok: true, fold: null, projection: null }])
  const ev: any = { ...event(), messages: bigMessages() }
  let refused: Error | null = null
  try {
    await handleContext(bigDeps(backend), ev)
  } catch (error) {
    refused = error as Error
  }
  check("a request measured over the window is refused", refused instanceof Error, String(refused))
  check(
    "the refusal names the measured size and the window",
    Boolean(refused && /against a 500-token window/.test(refused.message) && /\d+ in messages/.test(refused.message)),
    refused?.message ?? "",
  )
  check("the refusal explains daemon unavailability without exposing its error", Boolean(refused && /daemon could not be asked/.test(refused.message) && !/no scripted reply left/.test(refused.message)), refused?.message ?? "")
  check(
    "the refused turn made no further backend call",
    backend.calls.length === 2 && backend.calls.every((call) => call.request?.verb === "sync") && ev.messages.length === 2,
    JSON.stringify(backend.calls.map((call) => call.request?.verb)),
  )

  // The same request after a projection that fits: nothing is refused, and what is
  // dispatched is the shrunken array the measurement saw.
  const shrinking = scripted([
    {
      ok: true,
      fold: null,
      state: "over",
      tokens: 2_000,
      target_tokens: 499,
      projection: [
        { kind: "summary", block: 1, text: "S", at: "msg_big_a", covers: ["msg_big_a", "msg_big_b"] },
      ],
    },
  ])
  const shrunk: any = { ...event(), messages: bigMessages() }
  let shrinkRefused: Error | null = null
  try {
    await handleContext(bigDeps(shrinking), shrunk)
  } catch (error) {
    shrinkRefused = error as Error
  }
  check("a projection that fits the window is not refused", shrinkRefused === null, String(shrinkRefused))
  check("the shrunken request is what would be dispatched", shrunk.messages.length === 1 && shrunk.messages[0].role === "user", JSON.stringify(shrunk.messages.length))

  // Unknown window: no refusal, because an estimate without a limit is not
  // evidence of anything. The host states none here either, so the fallback in
  // the hook has nothing to fall back to.
  const unknown = scripted([{ ok: true, fold: null, projection: null }])
  const loose: any = { ...event(), messages: bigMessages() }
  let unknownRefused: Error | null = null
  try {
    await handleContext({ ...bigDeps(unknown), options: { contextLimit: 0 } }, loose)
  } catch (error) {
    unknownRefused = error as Error
  }
  check("an unknown window never refuses", unknownRefused === null, String(unknownRefused))
  check("an unknown window leaves the request as the host built it", loose.messages.length === 2, String(loose.messages.length))
}

// (g) The window the hook already knows, and the parts of the request that are
// not messages. A reply may carry no budget at all — an error reply, or a daemon
// that reports a projection without one — and the hook must not treat that as
// licence to dispatch: it told the daemon the window itself at the top of the
// turn, so the same number is available here without guessing at anything the
// provider has not stated. The prompt and the tool schemas are sized from this
// same turn and travel in the same request, so they count towards the window too.
{
  const oneBigRow = () => [
    { id: "msg_solo", role: "user", content: [{ type: "text", text: "y".repeat(4_000) }] },
  ]
  const withLimit = (contextLimit: number, backend: Scripted, rows = oneBigRow()): ContextDeps => ({
    ...deps(backend, () => Promise.resolve({ text: "" })),
    ctx: { session: { context: async () => rows }, generate: { text: () => ({ text: "" }) } } as any,
    options: { contextLimit },
  })

  // No budget in the reply at all, but the host stated a 500-token window.
  const bare = scripted([{ ok: true, fold: null, projection: null }])
  const bareEvent: any = { ...event(), messages: oneBigRow() }
  let bareRefused: Error | null = null
  try {
    await handleContext(withLimit(500, bare), bareEvent)
  } catch (error) {
    bareRefused = error as Error
  }
  check("a reply without a budget still faces the window this hook told the daemon", bareRefused instanceof Error, String(bareRefused))
  check(
    "the fallback window is the host's number, not a guess",
    Boolean(bareRefused && /against a 500-token window/.test(bareRefused.message)),
    bareRefused?.message ?? "",
  )
  check(
    "the refusal says the daemon offered no further move when it said nothing",
    Boolean(bareRefused && /no further move/.test(bareRefused.message)),
    bareRefused?.message ?? "",
  )

  // Messages alone fit a 1 500-token window; the system prompt does not.
  const prompt = "s".repeat(4_000) // ~1 000 tokens of prompt
  const heave = scripted([{ ok: true, fold: null, projection: null }])
  const overheadEvent: any = { ...event(), messages: oneBigRow(), system: [{ type: "text", text: prompt }] }
  let overheadRefused: Error | null = null
  try {
    await handleContext(withLimit(1_500, heave), overheadEvent)
  } catch (error) {
    overheadRefused = error as Error
  }
  check("a request over the window only once its prompt is counted is refused", overheadRefused instanceof Error, String(overheadRefused))
  check(
    "the refusal separates the message size from the prompt size",
    Boolean(overheadRefused && /in messages/.test(overheadRefused.message) && /in the prompt and tool schemas/.test(overheadRefused.message)),
    overheadRefused?.message ?? "",
  )
  check(
    "the two parts are added, not compared separately",
    Boolean(overheadRefused && overheadRefused.message.includes("against a 1500-token window")) &&
      Number((overheadRefused?.message ?? "").match(/^the request is (\d+) tokens/)?.[1] ?? 0) > 1_500,
    overheadRefused?.message ?? "",
  )

  // The same messages with no prompt at all stay under the same window: the
  // refusal is not "any large row", it is the summed request.
  const light = scripted([{ ok: true, fold: null, projection: null }])
  const lightEvent: any = { ...event(), messages: oneBigRow(), system: [] }
  let lightRefused: Error | null = null
  try {
    await handleContext(withLimit(1_500, light), lightEvent)
  } catch (error) {
    lightRefused = error as Error
  }
  check("a request under the window is still dispatched", lightRefused === null, String(lightRefused))

  // Neither the reply nor the host names a window: nothing is claimed about the
  // provider, and the request goes out as the host built it — while the size this
  // turn measured still travels back, because that is what the daemon learns from.
  const unnamed = scripted([{ ok: true, fold: null, projection: null }])
  const unnamedEvent: any = { ...event(), messages: oneBigRow() }
  const seen = new Map()
  let unnamedRefused: Error | null = null
  try {
    await handleContext({ ...withLimit(0, unnamed), measured: seen as any }, unnamedEvent)
  } catch (error) {
    unnamedRefused = error as Error
  }
  check("no window anywhere means no refusal", unnamedRefused === null, String(unnamedRefused))
  check(
    "the size is still reported to the daemon for the next turn",
    seen.get("ses_hook_checks")?.tokens > 0,
    JSON.stringify(seen.get("ses_hook_checks") ?? null),
  )
}

// (h) F5: an empty message array never leaves the hook.
//
// The host builds `[]` when a session is opened and immediately submitted, and the
// provider answers it with an error that names neither this adapter nor the shape.
// The validator already knows the shape, so the hook asks it and refuses with the
// reserved sentence instead of dispatching nothing at all.
{
  const backend = scripted([])
  const ev: any = { ...event(), messages: [] }
  let refused: any = null
  try {
    await handleContext(deps(backend, () => Promise.resolve({ text: "" })), ev)
  } catch (error) {
    refused = error
  }
  check("F5: an empty message array is refused", refused?.code === "host_invalid", String(refused?.code))
  check("F5: the refusal carries the reserved sentence", String(refused?.message ?? "").includes("empty message array"), String(refused?.message ?? ""))
  check("F5: nothing was dispatched", backend.calls.length === 0, String(backend.calls.length))
  check("F5: the array is left as it arrived", ev.messages.length === 0, String(ev.messages.length))
}

// (i) R10: an unknown window is a size question, never a structural one.
//
// The size gate cannot run without a window, so a valid array goes out — but an
// array that fails the validator is refused whatever is known about the window.
// This is the case a future edit that returns early before `validateStructure`
// would pass every other assertion and fail.
{
  const backend = scripted([])
  const broken: any = {
    ...event(),
    messages: [{ id: "msg_t", role: "tool", content: [{ type: "tool-result", id: "call_gone", result: { output: "x" } }] }],
  }
  let refused: any = null
  try {
    await handleContext({ ...deps(backend, () => Promise.resolve({ text: "" })), options: { contextLimit: 0 } }, broken)
  } catch (error) {
    refused = error
  }
  check("R10: an unknown window does not excuse a structural violation", refused?.code === "host_invalid", String(refused?.code))
  check("R10: the unknown-window refusal names the rule", String(refused?.message ?? "").includes("result_without_call"), String(refused?.message ?? ""))
  check("R10: nothing was dispatched", backend.calls.length === 0, String(backend.calls.length))
}

// (j) R10, second half: the skipped gate is recorded, and only on that path.
{
  const { EventLog } = await import("../plugin/events.ts")
  const { mkdtempSync, readFileSync, rmSync } = await import("node:fs")
  const { tmpdir } = await import("node:os")
  const { join } = await import("node:path")
  const dir = mkdtempSync(join(tmpdir(), "acp-hook-gate-"))
  const lines = (path: string): any[] =>
    readFileSync(path, "utf8")
      .split("\n")
      .filter((line) => line.trim().length > 0)
      .map((line) => JSON.parse(line))

  // Unknown window: exactly one size_gate event, naming the session and the reason.
  {
    const log = EventLog.open(dir)
    const backend = scripted([{ ok: true, fold: null, projection: null }])
    await handleContext(
      { ...deps(backend, () => Promise.resolve({ text: "" })), options: { contextLimit: 0 }, events: log },
      { ...event(), messages: [{ id: "msg_u", role: "user", content: [{ type: "text", text: "hello" }] }] } as any,
    )
    const written = lines(log.status().path)
    const gates = written.filter((line) => line.kind === "size_gate")
    check("R10: the skipped size gate is recorded", gates.length === 1, JSON.stringify(written.map((line) => line.kind)))
    check("R10: the record names the session", gates[0]?.session === "ses_hook_checks", String(gates[0]?.session))
    check("R10: the record names the reason", gates[0]?.detail?.reason === "no context window known", JSON.stringify(gates[0]?.detail))
  }

  // Known window: the gate runs, so nothing of that kind is written. A separate
  // state directory, because the record is append-only and the first run's line
  // would otherwise be read back here as if this path had written it.
  {
    const other = mkdtempSync(join(tmpdir(), "acp-hook-gate-known-"))
    const log = EventLog.open(other)
    const backend = scripted([{ ok: true, fold: null, projection: null }])
    await handleContext(
      { ...deps(backend, () => Promise.resolve({ text: "" })), events: log },
      { ...event(), messages: [{ id: "msg_u", role: "user", content: [{ type: "text", text: "hello" }] }] } as any,
    )
    const after = lines(log.status().path)
    check(
      "R10: a known window writes no skipped-gate record",
      after.length > 0 && after.every((line) => line.kind !== "size_gate"),
      JSON.stringify(after.map((line) => line.kind)),
    )
    rmSync(other, { recursive: true, force: true })
  }
  rmSync(dir, { recursive: true, force: true })
}

// (k) F10: a floor the window can never reach is refused, not chased.
//
// `outputLimit` answers "over budget" when the room cannot reach the floor. When
// the catalogue cap is itself under the floor, no fold can fix it: asking the
// daemon for a move every iteration spent the whole move budget and turned a
// certain refusal into `not_converged`.
{
  const tight = { ...settings, output_floor_tokens: 5_000, admission_margin: 0, output_reserve_floor: 0, max_folds_per_turn: 8 }
  const backend = scripted([
    { ok: true, fold: { token: "f1", sources: ["msg_a"], prompt: "PLEASE SUMMARISE" }, projection: null },
    { ok: true, fold: { token: "f2", sources: ["msg_a"], prompt: "PLEASE SUMMARISE" }, projection: null },
  ])
  const request: ContextDeps = {
    ...deps(backend, () => Promise.resolve({ text: "the summary" })),
    options: { contextLimit: 20_000 },
    settings: { ...tight, summariser_timeout_ms: 1_000 },
  }
  const ev: any = {
    ...event(),
    model: { providerID: "prov", id: "model", limit: { output: 4_000 } },
    messages: [
      { id: "msg_a", role: "user", content: [{ type: "text", text: "hello" }] },
      { id: "msg_b", role: "assistant", content: [{ type: "text", text: "hi" }] },
    ],
  }
  let refused: any = null
  try {
    await handleContext(request, ev)
  } catch (error) {
    refused = error
  }
  check("F10: an unreachable answer floor is refused", refused?.code === "over_budget", String(refused?.code))
  check(
    "F10: the refusal names cap, room and floor",
    Boolean(refused && /4,?000|4000/.test(String(refused.message)) && /5,?000|5000/.test(String(refused.message))),
    String(refused?.message ?? ""),
  )
  check(
    "F10: the refusal costs at most one sync and never the move budget",
    backend.calls.length <= 1 && backend.calls.length < 8,
    `calls=${backend.calls.length}`,
  )
}

// (l) F11: one reserve, used by both the size gate and the answer.
//
// The budget subtracts `max(catalogue output limit, output_reserve_floor)`; the
// request the daemon is asked to fit must be that same number away from the
// window, whether or not the host supplied an `options` object. Without this the
// two can drift and a request is admitted against a reserve the answer never gets.
{
  const run = async (catalog: number | null, withOptions: boolean, overrides: Record<string, unknown> = {}) => {
    const backend = scripted([{ ok: true, fold: null, projection: null }])
    const model: any = { providerID: "prov", id: "model" }
    if (catalog !== null) model.limit = { output: catalog }
    const request: ContextDeps = {
      ...deps(backend, () => Promise.resolve({ text: "" })),
      options: { contextLimit: 100_000 },
      settings: { ...settings, ...overrides, summariser_timeout_ms: 1_000 },
    }
    const ev: any = {
      ...event(),
      model,
      messages: [
        { id: "msg_a", role: "user", content: [{ type: "text", text: "hello" }] },
        { id: "msg_b", role: "assistant", content: [{ type: "text", text: "hi" }] },
      ],
    }
    if (withOptions) ev.options = { maxTokens: 1_024 }
    await handleContext(request, ev)
    return { target: Number(backend.calls[0]?.request?.target_tokens ?? -1), maxTokens: ev.options?.maxTokens }
  }

  const reserve = Math.max(32_000, settings.output_reserve_floor)
  const catalogued = await run(32_000, true)
  check(
    "F11: the target leaves room for the reserve and the margin",
    catalogued.target > 0 && catalogued.target + reserve + settings.admission_margin <= 100_000,
    `target=${catalogued.target} reserve=${reserve}`,
  )
  const floorOnly = await run(null, true)
  check(
    "F11: without a catalogue limit the reserve is the configured floor",
    floorOnly.target > 0 &&
      floorOnly.target + settings.output_reserve_floor + settings.admission_margin <= 100_000 &&
      floorOnly.target > catalogued.target,
    `target=${floorOnly.target} floor=${settings.output_reserve_floor} catalogued=${catalogued.target}`,
  )
  const noOptions = await run(32_000, false)
  check(
    "F11: a host with no options object gets the same budget, not a larger one",
    noOptions.target === catalogued.target,
    `no-options=${noOptions.target} options=${catalogued.target}`,
  )
  // The discriminating case: a catalogue that states *less* than the configured
  // reserve. The reserve is the larger of the two, so the target must be the
  // floor-sized one; a gate that used the catalogue alone would admit a request the
  // answer then pushes over the window.
  const small = await run(4_000, true, { output_reserve_floor: 8_192, admission_margin: 2_048 })
  // The target must leave the *floor* (8,192), not the smaller catalogue (4,000):
  // a gate that used the catalogue alone would be ~4,200 tokens more generous, and
  // the mutant's 93,950 is exactly that. The 64-token band allows for overhead.
  check(
    "F11: a catalogue below the floor reserve does not shrink the reserve",
    small.target > 0 && small.target + 8_192 + 2_048 <= 100_000 && small.target >= 100_000 - 8_192 - 2_048 - 64,
    `target=${small.target} expected≈${100_000 - 8_192 - 2_048} catalogued=${catalogued.target}`,
  )

  // F13: the answer limit for a model the catalogue does not describe.
  //
  // `outputLimit` reads `catalogOutputLimit: 0` as "the catalogue caps nothing", so
  // handing it the window makes the cap the room and `holder.maxTokens` becomes the
  // whole context: 1,048,576 against a 1M window, which a provider refuses outright
  // ("Invalid max_tokens value, the valid range of max_tokens is [1, 393216]"). The
  // fallback must be the number this hook already charges the answer at — the
  // configured reserve floor — so both sides keep one policy. The shared fixture
  // above runs `output_reserve_floor: 0` for its small windows, so this arm states a
  // floor the way a real settings file does.
  const safe = await run(null, true, { output_reserve_floor: 8_192 })
  check(
    "F13: a model with no stated output limit gets the reserve floor, not the window",
    safe.maxTokens === 8_192 && safe.maxTokens < 100_000,
    `maxTokens=${safe.maxTokens} floor=8192 window=100000`,
  )
  const stated = await run(32_000, true, { output_reserve_floor: 8_192 })
  check(
    "F13: a model that states an output limit still gets exactly it",
    stated.maxTokens === 32_000,
    `maxTokens=${stated.maxTokens}`,
  )
  // The pre-repair line passed the window as the catalogue cap; the first check
  // above is the regression that discriminates it. The true red control is the
  // two-tree run in the evidence transcript (git archive HEAD + this check); this
  // function cannot observe which fallback its caller used.
}

// (m) L2: a replayed decision is recorded as an admission, not only as a log line.
//
// P6: a transport retry asks again with the same body, and the shim answers it from
// the array it remembered instead of taking a second move. That arm dispatched the
// remembered array without writing the admission event every other dispatch arm
// writes, so the record showed no admission for a turn the host did dispatch — and
// the measurement cache was left describing an array that never went out.
{
  const { EventLog } = await import("../plugin/events.ts")
  const { mkdtempSync, readFileSync, rmSync } = await import("node:fs")
  const { tmpdir } = await import("node:os")
  const { join } = await import("node:path")
  const dir = mkdtempSync(join(tmpdir(), "acp-hook-replay-"))
  // A log that was never written has no file: that is the absence under test, not
  // an error to crash on.
  const lines = (path: string): any[] => {
    let body = ""
    try {
      body = readFileSync(path, "utf8")
    } catch {
      return []
    }
    return body
      .split("\n")
      .filter((line) => line.trim().length > 0)
      .map((line) => JSON.parse(line))
  }
  // A fresh array with the same bytes each time: the memo is keyed by the prepared
  // body, so a second call with this content is exactly the retry P6 is about.
  const retried = () => [
    { id: "msg_a", role: "user", content: [{ type: "text", text: "hello" }] },
    { id: "msg_b", role: "assistant", content: [{ type: "text", text: "hi" }] },
  ]
  const projectionReplies = () => [
    { ok: true, fold: { token: "tok_r", sources: ["msg_a"], prompt: "PLEASE SUMMARISE" } },
    { ok: true, verb: "commit", applied: true },
    {
      ok: true,
      state: "within",
      tokens: 40,
      target_tokens: 1_000,
      projection: [
        { kind: "summary", block: 1, text: "REPLAYED TEXT", at: "msg_a", covers: ["msg_a"] },
        { kind: "message", id: "msg_b" },
      ],
    },
  ]
  const requests = new Map<string, ReadonlyArray<any>>()
  // A private journal: an unconfirmed commit from another case disables the memo,
  // and this case is about the memo, not about that.
  const unresolved = new Map<string, any>()
  const first = scripted(projectionReplies())
  const firstEvent: any = { ...event(), messages: retried() }
  await handleContext({ ...deps(first, () => Promise.resolve({ text: "the summary" })), requests, unresolved } as any, firstEvent)
  const dispatched = JSON.stringify(firstEvent.messages)
  const replayLog = EventLog.open(dir)
  const second = scripted([])
  const secondEvent: any = { ...event(), messages: retried() }
  await handleContext({ ...deps(second, () => Promise.resolve({ text: "" })), requests, events: replayLog } as any, secondEvent)
  check("L2: the identical request is replayed without asking the daemon", second.calls.length === 0, JSON.stringify(second.calls.map((call) => call.request?.verb)))
  check("L2: the replay dispatches the array it remembered", JSON.stringify(secondEvent.messages) === dispatched, String(JSON.stringify(secondEvent.messages)).slice(0, 200))
  const admissions = lines(replayLog.status().path).filter((line) => line.kind === "admission")
  check("L2: the replay writes an admission event", admissions.length === 1, JSON.stringify(lines(replayLog.status().path).map((line) => line.kind)))
  check(
    "L2: the replay event is marked as a replay",
    admissions[0]?.detail?.dispatch === "replay" && admissions[0]?.detail?.replay === true,
    JSON.stringify(admissions[0]?.detail ?? {}),
  )
  check(
    "L2: the replay event carries the verdict the dispatch rested on",
    typeof admissions[0]?.detail?.est === "number" && typeof admissions[0]?.detail?.budget === "number" && typeof admissions[0]?.detail?.upper === "number",
    JSON.stringify(admissions[0]?.detail ?? {}),
  )
  check(
    "L2: the replay event counts the array that went out",
    admissions[0]?.detail?.messages === secondEvent.messages.length && admissions[0]?.detail?.session === undefined && admissions[0]?.session === "ses_hook_checks",
    JSON.stringify(admissions[0] ?? {}),
  )
  rmSync(dir, { recursive: true, force: true })
}

// (n) L3: the two paths that dispatch without folding record the admission too.
//
// Both arms hand the host's own array back untouched — one because no window is
// known, one because there are no rows to fold — and neither wrote an admission
// event, so those turns were invisible in the record while every folding arm was
// visible. The event says which path it was: the reason differs, the shape does not.
{
  const { EventLog } = await import("../plugin/events.ts")
  const { mkdtempSync, readFileSync, rmSync } = await import("node:fs")
  const { tmpdir } = await import("node:os")
  const { join } = await import("node:path")
  const dir = mkdtempSync(join(tmpdir(), "acp-hook-l3-"))
  // A log that was never written has no file: that is the absence under test, not
  // an error to crash on.
  const lines = (path: string): any[] => {
    let body = ""
    try {
      body = readFileSync(path, "utf8")
    } catch {
      return []
    }
    return body
      .split("\n")
      .filter((line) => line.trim().length > 0)
      .map((line) => JSON.parse(line))
  }
  const untouched = () => [
    { id: "msg_a", role: "user", content: [{ type: "text", text: "hello" }] },
    { id: "msg_b", role: "assistant", content: [{ type: "text", text: "hi" }] },
  ]

  // No window known: the request is left alone and the size gate is skipped.
  {
    const log = EventLog.open(dir)
    const backend = scripted([{ ok: true, fold: null, projection: null }])
    const ev: any = { ...event(), messages: untouched() }
    await handleContext({ ...deps(backend, () => Promise.resolve({ text: "" })), options: { contextLimit: 0 }, events: log } as any, ev)
    const admissions = lines(log.status().path).filter((line) => line.kind === "admission")
    check("L3: an unknown window still records an admission", admissions.length === 1, JSON.stringify(lines(log.status().path).map((line) => line.kind)))
    check(
      "L3: the unknown-window admission names the path it took",
      admissions[0]?.detail?.reason === "no context window known",
      JSON.stringify(admissions[0]?.detail ?? {}),
    )
    check(
      "L3: the unknown-window admission says the host's array went out",
      admissions[0]?.detail?.dispatch === "host" && admissions[0]?.detail?.messages === 2,
      JSON.stringify(admissions[0]?.detail ?? {}),
    )
  }

  // No rows to fold: the request fits, and it is dispatched exactly as it arrived.
  //
  // The rows the daemon plans over are the host's own array (plugin/index.ts:1795),
  // so an empty history is an empty `event.messages` — and that array is refused as
  // structurally invalid before the row source is consulted, so the "no rows to fold"
  // dispatch cannot be reached from the host's side at all. This arm used to empty
  // `session.context` instead and leave two host rows in place: the old row source
  // read the context, saw nothing and dispatched unfolded. The next arm asserts what
  // the same request does now.
  {
    const other = mkdtempSync(join(tmpdir(), "acp-hook-l3-empty-"))
    const log = EventLog.open(other)
    const backend = scripted([{ ok: true, fold: null, projection: null }])
    const base = deps(backend, () => Promise.resolve({ text: "" }))
    const ev: any = { ...event(), messages: [] }
    let refused: Error | null = null
    try {
      await handleContext({ ...base, events: log } as any, ev)
    } catch (error) {
      refused = error as Error
    }
    const written = lines(log.status().path)
    check("L3: an empty host array is refused before anything is dispatched", refused instanceof Error, String(refused))
    check(
      "L3: and the refusal names the structural cause",
      Boolean(refused && /empty_messages/.test(refused.message)),
      refused?.message ?? "",
    )
    check("L3: no sync is sent for an empty history", backend.calls.length === 0, String(backend.calls.length))
    check(
      "L3: and no admission is recorded for it",
      written.every((line) => line.kind !== "admission"),
      JSON.stringify(written.map((line) => line.kind)),
    )
    rmSync(other, { recursive: true, force: true })
  }

  // The row source does not decide that path: an empty session context beside a
  // non-empty host array is an ordinary turn, and the rows it sends are the host's.
  {
    const other = mkdtempSync(join(tmpdir(), "acp-hook-l3-context-"))
    const log = EventLog.open(other)
    const backend = scripted([{ ok: true, state: "within", tokens: 50, target_tokens: 5_000, fold: null, projection: null }])
    const base = deps(backend, () => Promise.resolve({ text: "" }))
    const ev: any = { ...event(), messages: untouched() }
    await handleContext(
      { ...base, ctx: { ...base.ctx, session: { context: async () => [] } }, events: log } as any,
      ev,
    )
    check("L3: an empty session context beside a non-empty host array still asks the daemon", backend.calls.length === 1, String(backend.calls.length))
    const sent = (backend.calls[0]?.request?.rows ?? []).map((row: any) => row.id)
    check("L3: and the rows it sends are the host's array", JSON.stringify(sent) === JSON.stringify(["msg_a", "msg_b"]), JSON.stringify(sent))
    rmSync(other, { recursive: true, force: true })
  }
  rmSync(dir, { recursive: true, force: true })
}

// (n) F-a2-2: the fold a reply offers is bought when the answer misses its floor.
//
// The input fits the message budget but leaves the answer under
// `output_floor_tokens`, so dispatching it would truncate the answer. That arm
// re-synced and dropped the reply's fold on the floor, so the daemon re-offered
// the same span on the next sync and the turn ended at `maxMoves` — `over_budget`
// reached by spending every move instead of refusing. A fold lowers the input,
// which is the only thing that raises the answer's room, so it is the move the
// floor is waiting for; the refusal is right only when no fold is offered.
{
  const { calibrationOf, countRequest } = await import("../plugin/admission.ts")
  const calibration = calibrationOf({
    kind: "unbounded",
    prior: shipped.estimator_prior_tokens_per_char,
    safetyFactor: shipped.estimator_safety_factor,
    overflowStep: shipped.overflow_step,
    maxOverflows: shipped.max_consecutive_overflows,
  })
  const bulky = () => [
    { id: "msg_a", role: "user", content: [{ type: "text", text: "x".repeat(3_000) }] },
    { id: "msg_b", role: "assistant", content: [{ type: "text", text: "y".repeat(1_000) }] },
  ]
  const est = countRequest(bulky(), { kind: "unbounded", ratio: calibration.ratio, framingBytes: 0 }).est
  // The answer's floor is just over half the request and the room is 100 tokens
  // under it: `est` fits the budget, `budget − est` misses the floor, and nothing
  // caps the answer under the floor (the host states no output limit here), so this
  // is the under-floor arm and not the F10 ceiling refusal above it.
  const floor = Math.max(200, Math.floor(est / 2))
  const contextLimit = est + floor - 100
  const floored = { ...settings, output_floor_tokens: floor, admission_margin: 0, output_reserve_floor: 0, max_folds_per_turn: 8 }
  const twice = 2

  const prompts: any[] = []
  const summarise = (args: any) => {
    prompts.push(args)
    return Promise.resolve({ text: "the summary" })
  }

  // A daemon that offers the move the floor needs: the fold covers both rows, and
  // the sync after the commit answers with the shrunken projection.
  const folding = scripted([
    { ok: true, fold: { token: "f_floor", sources: ["msg_a", "msg_b"], prompt: "PLEASE SUMMARISE" }, projection: null },
    { ok: true, verb: "commit", applied: true },
    {
      ok: true,
      fold: null,
      state: "within",
      tokens: 40,
      target_tokens: 100,
      projection: [{ kind: "summary", block: 1, text: "the summary", at: "msg_a", covers: ["msg_a", "msg_b"] }],
    },
  ])
  const offered: any = { ...event(), messages: bulky() }
  let refused: Error | null = null
  try {
    await handleContext(
      { ...deps(folding, summarise), options: { contextLimit }, settings: { ...floored, summariser_timeout_ms: 1_000 } },
      offered,
    )
  } catch (error) {
    refused = error as Error
  }
  const verbs = folding.calls.map((call) => call.request?.verb)
  check("F-a2-2: a fold offered under the floor is run", prompts.length === 1, JSON.stringify(verbs))
  check("F-a2-2: the fold is committed before the turn is settled", verbs.join(",") === "sync,commit,sync", JSON.stringify(verbs))
  check(
    "F-a2-2: the commit names the offered fold and the summary it produced",
    folding.calls[1]?.request?.fold === "f_floor" && folding.calls[1]?.request?.summary === "the summary",
    JSON.stringify(folding.calls[1]?.request ?? {}),
  )
  check("F-a2-2: the turn is admitted once the fold has made room", refused === null, String(refused))
  check(
    "F-a2-2: what is dispatched is the projection the fold produced",
    offered.messages.length === 1,
    JSON.stringify(offered.messages.length),
  )

  // The negative control: the same under-floor request with no fold on offer is
  // still refused, and the refusal says what it is short of instead of spending
  // moves on the same answer. `twice` is the number of replies a loop that drops
  // the floor on the reply would need before the daemon runs out of them.
  const silent = scripted(Array.from({ length: twice }, () => ({ ok: true, fold: null, projection: null })))
  const bare: any = { ...event(), messages: bulky() }
  let bareRefused: Error | null = null
  try {
    await handleContext(
      { ...deps(silent, summarise), options: { contextLimit }, settings: { ...floored, summariser_timeout_ms: 1_000 } },
      bare,
    )
  } catch (error) {
    bareRefused = error as Error
  }
  check("F-a2-2: an under-floor answer with no fold is still refused", (bareRefused as any)?.code === "over_budget", String(bareRefused))
  check(
    "F-a2-2: the refusal names the floor and the room it is short of",
    Boolean(bareRefused && bareRefused.message.includes(`${floor}-token floor`) && /no fold/.test(bareRefused.message)),
    bareRefused?.message ?? "",
  )
  check(
    "F-a2-2: the refusal costs one sync and no movement",
    silent.calls.length === 1 && silent.calls.every((call) => call.request?.verb === "sync") && bare.messages.length === 2,
    JSON.stringify(silent.calls.map((call) => call.request?.verb)),
  )
}

// (o) F-a2-1, narrowed by R44: the production path has no calibration writer.
//
// PLAN.md C6.2 wants the ratio learned by pairing the provider's reported input
// count (uncached + cache-read + cache-write) with the characters measured for
// *that* request, kept as a running maximum never lowered within a process.
// `observeUsage` (plugin/admission.ts:812) and `observeOverflow` (:843) implement
// exactly that pairing and stay exported and tested — they are a seam, not dead
// code — but nothing the shim is handed carries a provider count: `ContextDeps.ctx`
// types `session.context` and `generate.text` only (plugin/index.ts:279-284), the
// single hook it registers is `ctx.session.hook("context", …)`, whose event carries
// messages, system, tools and options and no usage, and `PluginSpec.setup(context:
// any)` (plugin/opencode-plugin.d.ts:13-22) declares nothing more — that file is
// this tree's whole claim about the host. So the ratio cannot leave its seeded
// prior (`estimator_prior_tokens_per_char * estimator_safety_factor`), and the
// honest surface is the narrower one this block pins: the plugin carries no
// calibration writer, and the `calibration` event says the ratio was not learned
// and why, so a consumer cannot read a constant for a measurement.
//
// The seam's own behaviour is asserted in checks/admission.ts; this file only
// pins what the production path claims.
{
  const { EventLog } = await import("../plugin/events.ts")
  const { mkdtempSync, readFileSync, rmSync } = await import("node:fs")
  const { tmpdir } = await import("node:os")
  const { join } = await import("node:path")

  const source = readFileSync(join(import.meta.dir, "..", "plugin", "index.ts"), "utf8")
  // Comments are prose, not surface: strip them, then ask whether the plugin names
  // a calibration writer anywhere in code (an import it never calls, or a call).
  const code = source.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:])\/\/[^\n]*/g, "$1 ")
  const writers = ["observeUsage", "observeOverflow"].filter((name) => new RegExp(`\\b${name}\\b`).test(code))
  check(
    "F-a2-1: the plugin carries no calibration writer",
    writers.length === 0,
    `plugin/index.ts still names ${writers.join(", ")}, so the import surface claims a learning path this hook has no input for`,
  )

  const dir = mkdtempSync(join(tmpdir(), "acp-hook-a2-1-"))
  const lines = (path: string): any[] => {
    let body = ""
    try {
      body = readFileSync(path, "utf8")
    } catch {
      return []
    }
    return body
      .split("\n")
      .filter((line) => line.trim().length > 0)
      .map((line) => JSON.parse(line))
  }
  const speak = scripted([{ ok: true, fold: null, state: "within", tokens: 40, target_tokens: 100 }])
  const log = EventLog.open(dir)
  const quiet = { ...deps(speak, async () => ({ ok: true, text: "summary" })), calibration: new Map(), events: log }
  await handleContext(quiet, event()).catch(() => undefined)
  const emitted = lines(log.status().path).filter((line) => line.kind === "calibration")
  const detail = emitted.at(-1)?.detail ?? {}
  check(
    "F-a2-1: the calibration event says the ratio was not learned",
    detail.learned === false,
    `${emitted.length} calibration event(s); the last one carries ${JSON.stringify(detail)}`,
  )
  check(
    "F-a2-1: the calibration event states why the ratio was not learned",
    typeof detail.reason === "string" && /usage/.test(detail.reason),
    `reason ${JSON.stringify(detail.reason ?? null)} does not name the missing usage`,
  )
  rmSync(dir, { recursive: true, force: true })
}

// (D1) `serveFresh` compares the overhead and the id-less characters of a turn.
// Both are blind to the rows a projection can name, so two turns whose ids changed
// but whose id-less body and overhead match shared one entry, and the second turn
// was handed the first turn's `measured` triple — a description of a different
// array. The daemon currently discards `measured` (`project/src/main.rs:1700-1704`),
// which is why this is a truthfulness fix rather than a size regression; the field
// is still sent, so it must describe the array it was sent with.
{
  const firstRows = [
    { id: "m1", role: "user", content: [{ type: "text", text: "alpha" }] },
    { id: "m2", role: "assistant", content: [{ type: "text", text: "omega" }] },
  ]
  const secondRows = [
    { id: "message_identifier_1", role: "user", content: [{ type: "text", text: "alpha" }] },
    { id: "message_identifier_2", role: "assistant", content: [{ type: "text", text: "omega" }] },
  ]
  const backend = scripted([
    { ok: true, fold: null, state: "within", tokens: 40, target_tokens: 1_000 },
    { ok: true, fold: null, state: "within", tokens: 40, target_tokens: 1_000 },
  ])
  const shared: ContextDeps = { ...deps(backend, () => Promise.resolve({ text: "unused" })), measured: new Map() }
  await handleContext(shared, { ...event(), messages: firstRows })
  await handleContext(shared, { ...event(), messages: secondRows })
  const first = backend.calls[0]?.request?.measured
  const second = backend.calls[1]?.request?.measured
  const actual = Array.from(JSON.stringify(secondRows)).length
  check(
    "D1: a turn whose id-bearing rows changed is not served the earlier measurement",
    second === undefined || second.chars === actual,
    `${JSON.stringify(second ?? null)} was served for an array of ${actual} chars (the first turn's was ${JSON.stringify(first ?? null)})`,
  )
}

// (D1b) The same array is served again — that is what the entry is for — but only
// the same array. An identity built from the row ids alone called the edited array
// below identical to the measured one: its ids are unchanged, it carries no id-less
// rows, its overhead is the same and its serialisation is the same length, so only
// the content differs. The field is still sent, so it must describe the array it is
// sent with, and the identity now hashes that content.
{
  const measuredRows = [
    { id: "m1", role: "user", content: [{ type: "text", text: "alpha" }] },
    { id: "m2", role: "assistant", content: [{ type: "text", text: "omega" }] },
  ]
  const editedRows = [
    { id: "m1", role: "user", content: [{ type: "text", text: "alpha" }] },
    { id: "m2", role: "assistant", content: [{ type: "text", text: "omegA" }] },
  ]
  const backend = scripted([
    { ok: true, fold: null, state: "within", tokens: 40, target_tokens: 1_000 },
    { ok: true, fold: null, state: "within", tokens: 40, target_tokens: 1_000 },
    { ok: true, fold: null, state: "within", tokens: 40, target_tokens: 1_000 },
  ])
  const shared: ContextDeps = { ...deps(backend, () => Promise.resolve({ text: "unused" })), measured: new Map() }
  await handleContext(shared, { ...event(), messages: measuredRows })
  await handleContext(shared, { ...event(), messages: measuredRows })
  await handleContext(shared, { ...event(), messages: editedRows })
  const again = backend.calls[1]?.request?.measured
  const edited = backend.calls[2]?.request?.measured
  const measuredChars = Array.from(JSON.stringify(measuredRows)).length
  const editedChars = Array.from(JSON.stringify(editedRows)).length
  check(
    "D1b: an unchanged array is still served the earlier measurement",
    again !== undefined && again.chars === measuredChars,
    `${JSON.stringify(again ?? null)} was served for an unchanged array of ${measuredChars} chars`,
  )
  check(
    "D1b: the edited array keeps the ids and the serialised length of the measured one",
    editedChars === measuredChars,
    `${measuredChars} chars became ${editedChars} chars, so this leg no longer isolates content`,
  )
  check(
    "D1b: a turn whose row text changed under the same ids is not served the earlier measurement",
    edited === undefined,
    `${JSON.stringify(edited ?? null)} was served for an array whose text differs from the measured one`,
  )
}

// (D4) The admission event names the operation that produced the dispatched array.
// The append is also reached with no projection applied — the daemon offered no
// fold, the fold budget was spent, the span was already tried, the fold was
// abandoned — and there `final` is the host's own array. Labelling that with
// "projection" reports a move the turn did not make.
{
  const { EventLog } = await import("../plugin/events.ts")
  const { mkdtempSync, readFileSync, rmSync } = await import("node:fs")
  const { tmpdir } = await import("node:os")
  const { join } = await import("node:path")
  const lines = (path: string): unknown[] => {
    let body = ""
    try {
      body = readFileSync(path, "utf8")
    } catch {
      return []
    }
    return body
      .split("\n")
      .filter((line) => line.trim().length > 0)
      .map((line) => JSON.parse(line))
  }
  const detailOf = (path: string): Record<string, unknown> => {
    const admissions = lines(path).filter(
      (line): line is { kind?: string; detail?: Record<string, unknown> } =>
        typeof line === "object" && line !== null,
    )
    const found = admissions.find((line) => line.kind === "admission")
    return found?.detail ?? {}
  }

  // (i) The commit reply carries no projection, so the turn re-syncs and the second
  // sync names nothing either: the host's own array goes out.
  {
    const dir = mkdtempSync(join(tmpdir(), "acp-hook-dispatch-host-"))
    const log = EventLog.open(dir)
    const backend = scripted([
      { ok: true, fold: { token: "tok_host", sources: ["msg_a"], prompt: "PLEASE SUMMARISE" } },
      { ok: true, verb: "commit", applied: true },
      { ok: true, state: "within", tokens: 40, target_tokens: 1_000 },
    ])
    const ev = event()
    await handleContext(
      { ...deps(backend, () => Promise.resolve({ text: "the commit summary" })), events: log },
      ev,
    )
    const detail = detailOf(log.status().path)
    const verbs = backend.calls.map((call) => call.request?.verb).join(",")
    check(
      "D4: a commit with no projection dispatches the host's own array",
      JSON.stringify(ev.messages) === JSON.stringify(messages()),
      `${verbs} dispatched ${JSON.stringify(ev.messages)}`,
    )
    check(
      "D4: and the admission event says the host's array was dispatched",
      detail.dispatch === "host",
      `${JSON.stringify(detail)} after ${verbs}`,
    )
    check(
      "D4: and it records that nothing was removed",
      detail.removed === 0,
      `${JSON.stringify(detail)} after ${verbs}`,
    )
    rmSync(dir, { recursive: true, force: true })
  }

  // (ii) The same arm on a turn a projection really did shorten keeps that name.
  {
    const dir = mkdtempSync(join(tmpdir(), "acp-hook-dispatch-projection-"))
    const log = EventLog.open(dir)
    const backend = scripted([
      { ok: true, fold: { token: "tok_proj", sources: ["msg_a"], prompt: "PLEASE SUMMARISE" } },
      { ok: true, verb: "commit", applied: true },
      { ok: true, state: "within", tokens: 40, target_tokens: 1_000, projection: [{ kind: "message", id: "msg_b" }] },
    ])
    const ev = event()
    await handleContext(
      { ...deps(backend, () => Promise.resolve({ text: "the commit summary" })), events: log },
      ev,
    )
    const detail = detailOf(log.status().path)
    const verbs = backend.calls.map((call) => call.request?.verb).join(",")
    check(
      "D4: and a projection path keeps the name it earns",
      detail.dispatch === "projection",
      `${JSON.stringify(detail)} after ${verbs}`,
    )
    check(
      "D4: and it reports the row the projection removed",
      detail.removed === 1 && ev.messages.length === 1,
      `${JSON.stringify(detail)} with ${JSON.stringify(ev.messages)} after ${verbs}`,
    )
    rmSync(dir, { recursive: true, force: true })
  }
}

// (R50) A fold's identity is the ordered row ids it consumes, and the daemon always
// sends them: `project/src/main.rs:3612-3625` builds `"sources": shown.clone()`,
// while `span` is a display descriptor the producer calls never authoritative. A
// reply whose `sources` are absent or empty therefore proposes a fold with no
// identity, and the shim refuses that proposal by name rather than inventing a key
// from the span — an invented key would also let two such folds collide.
{
  let generated = 0
  const backend = scripted([
    { ok: true, fold: { token: "tok_nosrc", sources: [], span: ["msg_a"], prompt: "PLEASE SUMMARISE" } },
  ])
  const ev = event()
  let refused: unknown = null
  try {
    await handleContext(
      deps(backend, () => {
        generated += 1
        return Promise.resolve({ text: "never used" })
      }),
      ev,
    )
  } catch (error) {
    refused = error
  }
  const code = refused instanceof Refusal ? refused.code : null
  const said = refused instanceof Error ? refused.message : String(refused)
  check("R50: a fold that names no sources is refused", refused !== null, said)
  check("R50: the refusal reports the proposal as malformed", code === "fold_malformed", `code ${JSON.stringify(code)}: ${said}`)
  check("R50: the refusal names the proposal it refused", /tok_nosrc/.test(said), said)
  check("R50: no summariser call is made for the refused fold", generated === 0, `${generated} call(s)`)
  check(
    "R50: the refused fold is never committed",
    backend.calls.length === 1 && backend.calls[0]?.request?.verb === "sync",
    `${backend.calls.length} daemon call(s): ${backend.calls.map((call) => call.request?.verb).join(",")}`,
  )
  check(
    "R50: the request is left as the host built it",
    JSON.stringify(ev.messages) === JSON.stringify(messages()),
    JSON.stringify(ev.messages),
  )
}

// (D3) Four ways the commit reply's projection can fail the re-gate: it cannot be
// materialised at all, it materialises over the size gate, or it introduces a
// structural violation the host array did not have — either a new shape (case iv:
// a kept tool result whose call the projection dropped) or any other violation the
// validator names. Each time the turn must throw the projection away, re-sync
// against the history the commit wrote, and dispatch the host's own array rather
// than the bad one. The positive path is (a2) above.
{
  const verbsOf = (backend: Scripted): string => backend.calls.map((call) => call.request?.verb).join(",")

  // (i) the projection names a row the history no longer has, so `applyProjection`
  // hands back the host array itself and there is nothing to dispatch.
  {
    const backend = scripted([
      { ok: true, fold: { token: "tok_gone", sources: ["msg_a"], prompt: "PLEASE SUMMARISE" } },
      { ok: true, verb: "commit", applied: true, projection: [{ kind: "message", id: "msg_gone" }] },
      { ok: true, state: "within", tokens: 40, target_tokens: 1_000 },
    ])
    const ev = event()
    await handleContext(deps(backend, () => Promise.resolve({ text: "gone" })), ev)
    const verbs = verbsOf(backend)
    check("D3: a commit projection that cannot be materialised re-syncs", verbs === "sync,commit,sync", verbs)
    check(
      "D3: and the unmaterialisable array is not dispatched",
      JSON.stringify(ev.messages) === JSON.stringify(messages()),
      `${verbs} dispatched ${JSON.stringify(ev.messages)}`,
    )
  }

  // (ii) the projection materialises into an array that blows the window.
  {
    const huge = "z".repeat(4_000)
    const backend = scripted([
      { ok: true, fold: { token: "tok_big", sources: ["msg_a"], prompt: "PLEASE SUMMARISE" } },
      {
        ok: true,
        verb: "commit",
        applied: true,
        projection: [{ kind: "summary", block: 1, text: huge, at: "msg_a", covers: ["msg_a"] }],
      },
      { ok: true, state: "within", tokens: 40, target_tokens: 1_000 },
    ])
    const ev = event()
    await handleContext(
      { ...deps(backend, () => Promise.resolve({ text: "big" })), options: { contextLimit: 500 } },
      ev,
    )
    const verbs = verbsOf(backend)
    check("D3: a commit projection over the size gate re-syncs", verbs === "sync,commit,sync", verbs)
    check(
      "D3: and the oversized array is not dispatched",
      JSON.stringify(ev.messages) === JSON.stringify(messages()),
      `${verbs} dispatched ${JSON.stringify(ev.messages).slice(0, 120)}`,
    )
    check(
      "D3: the dispatched array carries no part of the summary",
      !JSON.stringify(ev.messages).includes("zzzz"),
      JSON.stringify(ev.messages).slice(0, 120),
    )
  }

  // (iii) a projection that leaves two assistant rows adjacent is DISPATCHED.
  //
  // This case used to assert the opposite, because `validateStructure` refused
  // consecutive assistant rows with a blanket `duplicate_assistant` rule. That rule
  // is retired (O4/N7, plugin/admission.ts:474-490): the investigation found three
  // reachable host shapes that lower into exactly this array — a provider-executed
  // tool row followed by an assistant row, two text-only assistant rows, and a
  // running tool part followed by a later assistant row — and no provider rejection
  // was established. So the array below is a legal request, the settled-projection
  // guard has nothing to object to, and the turn dispatches what the commit wrote.
  //
  // The guard itself is not untested: case (i) above still requires
  // `sync,commit,sync` for a commit projection that cannot be materialised, and
  // case (ii) for one that misses the size gate. What this case holds now is that a
  // structurally legal settled projection is applied rather than silently replaced
  // by the host's array — the shim must not "re-sync" its way out of a projection
  // merely because it removes a row.
  {
    const hostRows = [
      { id: "u1", role: "user", content: [{ type: "text", text: "one" }] },
      { id: "a1", role: "assistant", content: [{ type: "text", text: "first" }] },
      { id: "u2", role: "user", content: [{ type: "text", text: "two" }] },
      { id: "a2", role: "assistant", content: [{ type: "text", text: "second" }] },
    ]
    const backend = scripted([
      { ok: true, fold: { token: "tok_dup", sources: ["u2"], prompt: "PLEASE SUMMARISE" } },
      {
        ok: true,
        verb: "commit",
        applied: true,
        projection: [
          { kind: "message", id: "a1" },
          { kind: "message", id: "a2" },
        ],
      },
      { ok: true, state: "within", tokens: 40, target_tokens: 1_000 },
    ])
    const ev = { ...event(), messages: hostRows }
    await handleContext(deps(backend, () => Promise.resolve({ text: "dup" })), ev)
    const verbs = verbsOf(backend)
    check("D3: a conversion of two assistant rows into adjacent rows is dispatched", verbs === "sync,commit", verbs)
    check(
      "D3: the array dispatched is the projection, not the host's array",
      JSON.stringify(ev.messages) ===
        JSON.stringify([
          { id: "a1", role: "assistant", content: [{ type: "text", text: "first" }] },
          { id: "a2", role: "assistant", content: [{ type: "text", text: "second" }] },
        ]),
      `${verbs} dispatched ${JSON.stringify(ev.messages)}`,
    )
    check(
      "D3: the row the projection removed is the one that is gone",
      !JSON.stringify(ev.messages).includes("u2") && !JSON.stringify(ev.messages).includes("two"),
      JSON.stringify(ev.messages).slice(0, 120),
    )
  }

  // (iv) a projection that keeps a tool-call row while dropping the tool-result
  // row that answers it. The host array below is clean — one call, one result — so
  // the settled array is the first to carry a settled call with no result, which
  // `validateStructure` records as the repair `host_repaired_unpaired_call`
  // (plugin/admission.ts:534-560) and `attribution` reports as origin "projection"
  // (plugin/admission.ts:585-600). The guard's structural leg is the only thing
  // that refuses it: `applyProjection` permits this projection (the dropped row is
  // a result, not a call), so without the leg the turn dispatches an array whose
  // request the host would have to repair with "Tool result missing".
  //
  // The mirrored shape — keeping the result and dropping the call — does NOT
  // discriminate this leg: `applyProjection` refuses it outright and hands back the
  // host array (plugin/projection.ts:313-380, `stranded`), so the turn re-syncs on
  // the identity check instead. Verified by probe before writing this case.
  {
    const hostRows = [
      { id: "u1", role: "user", content: [{ type: "text", text: "read x" }] },
      {
        id: "a1",
        role: "assistant",
        content: [{ type: "tool-call", id: "call_1", name: "read", input: { path: "x" } }],
      },
      { id: "t1", role: "tool", content: [{ type: "tool-result", id: "call_1", result: { output: "x" } }] },
    ]
    const backend = scripted([
      { ok: true, fold: { token: "tok_call", sources: ["t1", "a1"], prompt: "PLEASE SUMMARISE" } },
      {
        ok: true,
        verb: "commit",
        applied: true,
        projection: [
          { kind: "message", id: "u1" },
          { kind: "message", id: "a1" },
        ],
      },
      { ok: true, state: "within", tokens: 40, target_tokens: 1_000 },
    ])
    const ev = { ...event(), messages: hostRows }
    await handleContext(deps(backend, () => Promise.resolve({ text: "call" })), ev)
    const verbs = verbsOf(backend)
    check("D3: a projection that strands a settled call re-syncs", verbs === "sync,commit,sync", verbs)
    check(
      "D3: and the array with the unpaired call is dispatched over the host's own array",
      JSON.stringify(ev.messages) === JSON.stringify(hostRows),
      `${verbs} dispatched ${JSON.stringify(ev.messages)}`,
    )
    check(
      "D3: the dispatched array still carries both halves of the exchange",
      JSON.stringify(ev.messages).includes("call_1") &&
        JSON.stringify(ev.messages).includes("tool-result"),
      JSON.stringify(ev.messages).slice(0, 160),
    )
  }
}

// (D5) A commit moves the history under the loop, so the post-commit re-sync clears
// `previousSignature` (plugin/index.ts:1789-1793): the guard catches a daemon that
// repeats an answer to the same history, and a commit is a new history. This leg
// holds the reset and what it buys: after two commits the daemon repeats its answer
// and the turn ends on the repeat refusal, by name, well inside `maxMoves`. The
// backstop itself is covered by S10 in checks/convergence.ts.
{
  const bulk = "x".repeat(4_000)
  const rows = [
    { id: "msg_big_a", role: "user", content: [{ type: "text", text: bulk }] },
    { id: "msg_big_b", role: "assistant", content: [{ type: "text", text: "y".repeat(1_000) }] },
  ]
  const over = { ok: true, state: "over", tokens: 20_000, target_tokens: 32 }
  const backend = scripted([
    { ...over, fold: { token: "tok_r1", sources: ["msg_big_a"], prompt: "ONE" } },
    { ok: true, verb: "commit", applied: true },
    { ...over, fold: { token: "tok_r2", sources: ["msg_big_b"], prompt: "TWO" } },
    { ok: true, verb: "commit", applied: true },
    over,
    over,
  ])
  const ev = { ...event(), messages: rows }
  let refused: unknown = null
  try {
    await handleContext({ ...deps(backend, () => Promise.resolve({ text: "unused" })), options: { contextLimit: 500 } }, ev)
  } catch (error) {
    refused = error
  }
  const code = refused instanceof Refusal ? refused.code : null
  const said = refused instanceof Error ? refused.message : String(refused)
  const verbs = backend.calls.map((call) => call.request?.verb).join(",")
  const commits = backend.calls.filter((call) => call.request?.verb === "commit").length
  check("D5: two commits then a repeated answer still end the turn", refused !== null, `${verbs} produced ${JSON.stringify(said)}`)
  check(
    "D5: the terminal reason is the repeated-answer refusal",
    code === "over_budget" && /repeated the same answer/.test(said),
    `code ${JSON.stringify(code)}: ${said}`,
  )
  check(
    "D5: the turn stops inside maxMoves rather than spinning",
    backend.calls.length < settings.max_folds_per_turn + rows.length + 8,
    `${backend.calls.length} daemon call(s): ${verbs}`,
  )
  check("D5: both folds were committed before the guard stopped the turn", commits === 2, verbs)
  check("D5: nothing was dispatched", JSON.stringify(ev.messages) === JSON.stringify(rows), JSON.stringify(ev.messages).slice(0, 120))
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
