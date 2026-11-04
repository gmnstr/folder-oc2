// Context-hook checks for the ACP for OpenCode plugin.
// Run: bun checks/hook.ts
//
// The plugin's hook body is driven directly with a stub backend, so the summary
// path is exercised without a daemon or an OC2 session. The rules under test:
// a fold the daemon proposes is summarised, committed and applied; a model call
// that fails or never settles leaves the request exactly as OC2 built it; and a
// reply that asks for an unsafe dispatch still applies its drop list.
import { Plugin } from "@opencode/plugin"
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
      return next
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
    callTimeoutMs: 1_000,
    summaryTimeoutMs,
  }
}

const event = () => ({
  sessionID: "ses_hook_checks",
  model: { providerID: "prov", id: "model" },
  messages: messages(),
  system: [] as Array<Record<string, unknown>>,
})

// (a) A fold is summarised, committed with the fold id, and applied.
{
  const backend = scripted([
    { op: "ok", fold: { id: 7, prompt: "PLEASE SUMMARISE" } },
    {
      op: "ok",
      accept: "committed",
      fold: null,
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
  check("the summary prompt is the one the daemon sent", prompt === "PLEASE SUMMARISE", prompt)
  check("the commit carries the fold id", backend.calls[1]?.request?.fold === 7, JSON.stringify(backend.calls[1]?.request))
  check("the commit carries the trimmed summary", backend.calls[1]?.request?.summary === "the summary", String(backend.calls[1]?.request?.summary))
  check("the projection is applied", ev.messages.length === 2 && ev.messages[1].id === "msg_b", JSON.stringify(ev.messages.map((m: any) => m.id)))
  check("the summary is not pushed into the system block", ev.system.length === 0, JSON.stringify(ev.system))
  check(
    "the summary takes the position the dropped rows had",
    ev.messages.length === 2 && (ev.messages[0] as any).content?.[0]?.text === "COMMITTED TEXT" && (ev.messages[1] as any).id === "msg_b",
    JSON.stringify(ev.messages).slice(0, 300),
  )
}

// (b) A model call that rejects leaves the request untouched and does not throw.
{
  const backend = scripted([{ op: "ok", fold: { id: "one", prompt: "P" } }, { op: "ok" }])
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
  check("a rejected model call abandons its fold", backend.calls[1]?.request?.op === "abandon" && backend.calls[1]?.request?.fold === "one")
}

// (c) A model call that never settles is cut off by the summary timeout.
{
  const backend = scripted([{ op: "ok", fold: { id: "two", prompt: "P" } }, { op: "ok" }])
  const request = deps(backend, () => new Promise(() => {}), 25)
  const ev = event()
  const started = Date.now()
  await handleContext(request, ev)
  const elapsed = Date.now() - started
  check("a hung model call is cut off", elapsed < 2_000, `${elapsed}ms`)
  check("a hung model call leaves the messages untouched", ev.messages.length === 2 && ev.messages[0].id === "msg_a")
  check("a hung model call abandons its fold", backend.calls[1]?.request?.op === "abandon" && backend.calls[1]?.request?.fold === "two")
}

// Empty output is also an abandoned proposal, not a commit.
{
  const backend = scripted([{ op: "ok", fold: { id: "empty", prompt: "P" } }, { op: "ok" }])
  await handleContext(deps(backend, () => Promise.resolve({ text: "  " })), event())
  check("an empty summary abandons its fold", backend.calls[1]?.request?.op === "abandon" && backend.calls[1]?.request?.fold === "empty")
}

// An abandon the daemon refuses must not turn "the model returned nothing" into
// a thrown hook: the proposal lapses on its own lease, and the request is still
// the one the host built.
{
  const backend = scripted([{ op: "ok", fold: { id: "lapsed", prompt: "P" } }, new Error("abandon refused")])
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
    backend.calls[1]?.request?.op === "abandon" && backend.calls[1]?.request?.fold === "lapsed",
  )
  check("a refused abandon does not commit", backend.calls.every((call) => call.request?.op !== "commit"))
}

{
  const backend = scripted([
    {
      op: "ok",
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
      op: "ok",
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
  })

  const backend = scripted([
    {
      op: "ok",
      fold: null,
      projection: null,
      budget: { dispatch: "unsafe", tokens: 2_000, limit: 500, note: "a single message fills the window", fold: "none" },
    },
  ])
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
    Boolean(refused && /against a 500-token window/.test(refused.message) && /after every move/.test(refused.message)),
    refused?.message ?? "",
  )
  check("the refusal carries the daemon's reason", Boolean(refused && /a single message fills the window/.test(refused.message)), refused?.message ?? "")
  check("the refused turn made no further backend call", backend.calls.length === 1 && backend.calls[0]?.request?.op === "sync", JSON.stringify(backend.calls.map((call) => call.request?.op)))

  // The same request after a projection that fits: nothing is refused, and what is
  // dispatched is the shrunken array the measurement saw.
  const shrinking = scripted([
    {
      op: "ok",
      fold: null,
      projection: [
        { kind: "summary", block: 1, text: "S", at: "msg_big_a", covers: ["msg_big_a", "msg_big_b"] },
      ],
      budget: { dispatch: "unsafe", tokens: 2_000, limit: 500, note: "over", fold: "none" },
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
  const unknown = scripted([
    {
      op: "ok",
      fold: null,
      projection: null,
      budget: { dispatch: "unknown", tokens: 2_000, note: "no window was given", fold: "none" },
    },
  ])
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
  const bare = scripted([{ op: "ok", fold: null, projection: null }])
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
  const heave = scripted([{ op: "ok", fold: null, projection: null }])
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
  const light = scripted([{ op: "ok", fold: null, projection: null }])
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
  const unnamed = scripted([{ op: "ok", fold: null, projection: null }])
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

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
