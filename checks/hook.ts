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

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
