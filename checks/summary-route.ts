#!/usr/bin/env bun
// The session route for summary calls: what one request carries, what it leaves alone, and when
// the call goes to the stateless route or is not made at all. Bare run; exits non-zero on a fault.
import { throughResponseHook } from "./support/provider-response.ts"

Bun.plugin({
  name: "stub-opencode-plugin",
  setup(build) {
    build.module("@opencode/plugin", () => ({
      loader: "object",
      exports: { Plugin: { define: (spec: unknown) => spec } },
    }))
  },
})

const { wireSummaryRoute, wireHandoff, summaryWork } = (await import("../plugin/index.ts")) as any
const { watchToolCalls } = await import("../plugin/tool-call-watch.ts")

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const SID = "s-route"
const HIGH = { providerID: "p", id: "m", variant: "high" }
const LOW = { providerID: "p", id: "m", variant: "low" }
const PROMPT = "Condense the two rows.\nKeep \"exact\" values."
const TOOLS = { read: { description: "Read a file", input: { type: "object" } }, bash: { description: "Run", input: { type: "object" } } }
const user = (id: string, text: string) => ({ id, role: "user", content: [{ type: "text", text }] })

/** A host that resolves the model and builds the request in the order OpenCode does. */
function host(options: { answers?: string[]; list?: () => Promise<unknown>; noGenerateHook?: boolean; toolCalls?: boolean[]; unseen?: boolean } = {}) {
  const hooks = new Map<string, (event: any) => any>()
  const sent: any[] = []
  const stateless: any[] = []
  const answers = [...(options.answers ?? [])]
  const toolCalls = [...(options.toolCalls ?? [])]
  let watching = 0
  const send = (prompt: string) => {
    const resolved: any = { sessionID: SID, agent: "build", kind: "generate", model: HIGH }
    hooks.get("experimental.model.resolve")?.(resolved)
    const event: any = { sessionID: SID, model: resolved.model, system: ["You are an agent."], tools: { ...TOOLS }, options: {}, messages: [user("u1", "alpha"), user("u2", "beta"), user("prompt", prompt)] }
    hooks.get("generate")?.(event)
    sent.push(event)
    return { text: answers.length > 0 ? answers.shift() : "A summary.", tokens: { input: 900, output: 40, reasoning: 5, cache: { read: 700, write: 0 } }, cost: 0.002 }
  }
  const ctx: any = {
    model: { list: options.list ?? (async () => [{ providerID: "p", id: "m", limit: { output: 64_000 } }]) },
    session: {
      hook: async (name: string, fn: (event: any) => any) => {
        if (name === "generate" && options.noGenerateHook) throw new Error("unknown hook")
        hooks.set(name, fn)
        if (name !== "http.response") return undefined
        watching++
        return { dispose: async () => (watching--, hooks.get(name) === fn && hooks.delete(name)) }
      },
      generate: async (input: { prompt: string }) => respond(send(input.prompt)),
    },
    generate: { text: async (arg: any) => (stateless.push(arg), { text: "A stateless summary." }) },
  }
  /** The provider's response to a request, which the host shows to the hook before it answers. */
  async function respond(answer: any) {
    if (options.unseen !== true) await throughResponseHook(hooks.get("http.response"), SID, answer.text, { toolCall: toolCalls.shift() })
    return answer
  }
  return { ctx, hooks, sent, stateless, send, respond, watching: () => watching }
}

async function world(options: Parameters<typeof host>[0] = {}) {
  const stub = host(options)
  const deps: any = { backend: {}, ctx: stub.ctx, outputs: new Map() }
  await wireSummaryRoute(deps, stub.ctx)
  return { deps, stub }
}
/** A waiting fold that keeps what it is told about each request. */
function waiting() {
  const told: any[] = []
  const settled = (attempt: any, result: any) => told.push({ variant: attempt.model?.variant, limit: attempt.limit, text: result.answer?.text, failed: "error" in result })
  return { told, wanted: { live: true, settled } }
}
const work = (deps: any, wanted: any = { live: true }, model: unknown = LOW) => summaryWork(deps, SID, PROMPT, model, HIGH, wanted, 12_000)
function room(limit: number) {
  return { limit, margin: 0, kind: "validated", framingBytes: 0, calibration: { ratio: 0.33 } }
}

{
  const { deps, stub } = await world()
  const answer = await work(deps)
  const [request] = stub.sent
  check("the summary goes through the session, once", stub.sent.length === 1 && stub.stateless.length === 0)
  check("the request carries the prompt and no row of the conversation", request?.messages.length === 1 && JSON.stringify(request.messages).includes("Condense the two rows"), JSON.stringify(request?.messages))
  check("the session's tools and system prompt are left as they were", JSON.stringify(request?.tools) === JSON.stringify(TOOLS) && request?.system.length === 1)
  check("the output limit is the daemon's allowance", request?.options.maxTokens === 12_000, `maxTokens ${request?.options.maxTokens}`)
  check("the call is served at the session's variant", request?.model.variant === "high", JSON.stringify(request?.model))
  check("the answer comes back with its token counts", (answer as any)?.tokens?.input === 900)
  check("the plugin does not touch how the host resolves a model", !stub.hooks.has("experimental.model.resolve"), [...stub.hooks.keys()].join(" "))
  stub.send("Someone else's question")
  const other = stub.sent[1]
  check("a later call that is not a summary is left alone", other.messages.length === 3 && other.options.maxTokens === undefined && other.model.variant === "high", JSON.stringify({ model: other.model, options: other.options }))
}
{
  const { deps, stub } = await world({ answers: ["", "A summary."] })
  const { told, wanted } = waiting()
  await work(deps, wanted)
  check("each of the two requests is reported, at the variant and limit it had", JSON.stringify(told) === JSON.stringify([
    { variant: "high", limit: 12_000, text: "", failed: false },
    { variant: "high", limit: 12_000, text: "A summary.", failed: false },
  ]), JSON.stringify(told))
  check("an answer without text is asked for once more, in the same shape", stub.sent.length === 2 && stub.sent.every((r) => r.messages.length === 1 && r.options.maxTokens === 12_000 && r.model.variant === "high"))
  check("the second request forbids tools in words and still carries them", JSON.stringify(stub.sent[1]?.messages).includes("Do not use any tools") && Object.keys(stub.sent[1]?.tools).length === 2)
}
{
  const { deps, stub } = await world()
  deps.summaryRoute.rooms.set(SID, room(12_050))
  const { told, wanted } = waiting()
  await work(deps, wanted)
  check("a window short of the full answer keeps the session route at the clamped limit", stub.sent.length === 1 && stub.stateless.length === 0 && stub.sent[0]?.options.maxTokens === 11_946, JSON.stringify(stub.sent[0]?.options))
  check("only the call that was sent is reported, at the clamped limit", told.length === 1 && told[0].limit === 11_946 && !told[0].failed, JSON.stringify(told))
  deps.summaryRoute.rooms.set(SID, room(14_000))
  await work(deps)
  check("a window with room for it uses the session", stub.sent.length === 2 && stub.stateless.length === 0 && stub.sent[1]?.options.maxTokens === 12_000)
}
{
  // The handoff's request is larger: it carries the view as well, and is judged with the same limit.
  const { deps, stub } = await world()
  await wireHandoff(deps, stub.ctx)
  deps.handoffState.routes.add(SID)
  deps.handoffState.last.set(SID, { anchor: {}, entries: [], messages: [user("u1", "alpha"), user("u2", "beta")], fits: () => true })
  deps.summaryRoute.rooms.set(SID, room(12_100))
  await work(deps)
  check("a handoff request short of the full answer is sent at the clamped limit", stub.sent.length === 1 && stub.stateless.length === 0 && stub.sent[0]?.options.maxTokens < 12_000 && stub.sent[0]?.options.maxTokens >= 1024, JSON.stringify(stub.sent[0]?.options))
  deps.summaryRoute.rooms.set(SID, room(20_000))
  const { told, wanted } = waiting()
  await work(deps, wanted)
  check("it is reported at the session's variant, which it kept", told.length === 1 && told[0].variant === "high" && stub.sent[0]?.model.variant === "high", JSON.stringify(told))
  check("with room it carries the view and the limit", stub.sent[1]?.messages.length === 3 && stub.sent[1]?.options.maxTokens === 12_000, JSON.stringify(stub.sent[1]?.options))
}
{
  // The catalogue answers only after the fold has stopped waiting.
  let release: (value: unknown) => void = () => {}
  const { deps, stub } = await world({ list: () => new Promise((resolve) => (release = resolve)) })
  await wireHandoff(deps, stub.ctx)
  deps.handoffState.routes.add(SID)
  let planned = 0
  deps.handoffState.last.set(SID, { anchor: {}, entries: [], messages: [user("u1", "alpha")], fits: () => (planned++, true) })
  const wanted = { live: true }
  const running = work(deps, wanted).then(() => "answered", (error: unknown) => String(error))
  wanted.live = false
  release([])
  const outcome = await running
  check("a lookup that ends after the fold stopped waiting starts no request", stub.sent.length === 0 && stub.stateless.length === 0, outcome)
  check("and reserves nothing", planned === 0 && deps.summaryRoute.armed.size === 0)
}
{
  // The fold stops waiting for a call that never ends: nothing of it is kept, and a host that
  // builds the request only then is stopped, however many calls ended in between.
  const { deps, stub } = await world()
  let sendLate: () => void = () => {}
  stub.ctx.session.generate = (input: any) => new Promise((resolve, reject) => {
    sendLate = () => {
      try {
        resolve(stub.respond(stub.send(input.prompt)))
      } catch (error) {
        reject(error)
      }
    }
  })
  const wanted: any = { live: true }
  const running = work(deps, wanted).then(() => "answered", (error: unknown) => String(error))
  await new Promise((resolve) => setTimeout(resolve, 5))
  check("a running call is armed", deps.summaryRoute.armed.size === 1)
  wanted.live = false
  wanted.release()
  check("a call the fold stopped waiting for holds no projection and no route state", deps.summaryRoute.armed.size === 0)
  const sendFirst = sendLate
  for (let i = 0; i < 1_000; i++) {
    const each: any = { live: true }
    void summaryWork(deps, `s-${i}`, PROMPT, LOW, HIGH, each, 12_000).catch(() => undefined)
    await new Promise((resolve) => setImmediate(resolve))
    each.live = false
    each.release?.()
  }
  await new Promise((resolve) => setTimeout(resolve, 5))
  check("1,000 calls that never end leave nothing behind", deps.summaryRoute.armed.size === 0 && stub.watching() === 0, `${deps.summaryRoute.armed.size} armed, ${stub.watching()} watching`)
  sendFirst()
  const outcome = await running
  check("its request does not leave afterwards with the whole conversation", stub.sent.length === 0 && stub.stateless.length === 0, outcome)
  stub.ctx.session.generate = async (input: any) => stub.respond(stub.send(input.prompt))
  await work(deps)
  check("the same prompt asked again by a new fold is sent", stub.sent.length === 1)
}
// A tool call that comes with text. `session.generate` returns the text alone, so the call shows only
// in the provider's response.
{
  const { deps, stub } = await world({ answers: ["I will read the file first.", "A summary."], toolCalls: [true, false] })
  const { told, wanted } = waiting()
  const answer: any = await work(deps, wanted)
  check("text beside a tool call is not taken for the summary", answer?.text === "A summary.", JSON.stringify(answer))
  check("it is asked for once more, like an empty answer", stub.sent.length === 2 && stub.stateless.length === 0 && JSON.stringify(told.map((t) => t.text)) === JSON.stringify(["", "A summary."]), JSON.stringify(told))
  check("the hook stands only while a summary is asked for", stub.watching() === 0 && !stub.hooks.has("http.response"))
}
{
  const { deps, stub } = await world({ answers: ["One moment.", "Reading."], toolCalls: [true, true] })
  const answer: any = await work(deps)
  check("two such answers are an empty answer, not a third request", answer?.text === "" && stub.sent.length === 2 && stub.stateless.length === 0, JSON.stringify(answer))
}
{
  // With a hold standing, such an answer is not a prime.
  for (const toolCall of [true, false]) {
    const { deps, stub } = await world({ toolCalls: [toolCall, toolCall] })
    const lines: any[] = []
    deps.events = { append: (kind: string, _: string, detail: any) => kind === "handoff" && lines.push(detail) }
    await wireHandoff(deps, stub.ctx)
    const state = deps.handoffState
    state.routes.add(SID)
    const rowIds = (rows: any[]) => rows.map((row) => `${row.id}#${new Bun.CryptoHasher("sha256").update(JSON.stringify(row)).digest("hex").slice(0, 16)}`)
    const messages = [user("u1", "alpha"), user("u2", "beta")]
    const anchor = { rowIds: rowIds(messages), model: "", agent: "", systemDigest: "", toolsDigest: "" }
    const target = messages.map(({ id }) => ({ kind: "message", id }))
    state.last.set(SID, { anchor, entries: target, messages, fits: () => true })
    const begun = state.machine.begin(SID, { anchor, newEntries: target, facts: { ...anchor, forked: false, oldFits: true } })
    state.held.set(SID, { old: target, ticket: begun.ticket })
    await work(deps)
    check(`an answer ${toolCall ? "with a tool call primes nothing" : "without one primes"}`, lines.length === 1 && lines[0].primed === !toolCall, JSON.stringify(lines))
  }
}
{
  // The fold stopped waiting, and the answer comes later. It is still no summary.
  const { deps, stub } = await world({ answers: ["Let me look."], toolCalls: [true] })
  let go: () => void = () => {}
  const take = stub.ctx.session.generate
  const waitFor = new Promise<void>((resolve) => (go = resolve))
  stub.ctx.session.generate = async (input: any) => {
    const answer = await take(input)
    await waitFor
    return answer
  }
  const wanted: any = { live: true }
  const running = work(deps, wanted)
  await new Promise((resolve) => setTimeout(resolve, 20))
  wanted.live = false
  wanted.release()
  go()
  const answer: any = await running
  check("a late answer with a tool call has no text to land", answer?.text === "" && stub.sent.length === 1 && stub.stateless.length === 0, JSON.stringify(answer))
}
{
  // A host that does not show the response of this model: whether a tool was called cannot be known.
  const { deps, stub } = await world({ unseen: true })
  const { told, wanted } = waiting()
  const answer: any = await work(deps, wanted)
  check("an answer whose response the host does not show is not used", answer?.text === "A stateless summary." && stub.sent.length === 1 && stub.stateless.length === 1, JSON.stringify(answer))
  check("both requests are on record", told.length === 2 && !told[0].failed, JSON.stringify(told))
  await work(deps)
  check("the next summary of that model goes to the call without tools at once", stub.sent.length === 1 && stub.stateless.length === 2)
}
{
  // The same when the stateless answer is empty: the retry does not try the session again.
  const { deps, stub } = await world({ unseen: true })
  const answers = ["", "A stateless summary."]
  stub.ctx.generate.text = async (arg: any) => (stub.stateless.push(arg), { text: answers.shift() })
  const answer: any = await work(deps)
  check("the retry of a model whose responses are not shown makes no second session request", answer?.text === "A stateless summary." && stub.sent.length === 1 && stub.stateless.length === 2, JSON.stringify({ session: stub.sent.length, stateless: stub.stateless.length }))
  check("and that request carries the no-tools line", stub.stateless[1]?.prompt.includes("Do not use any tools"))
}
{
  // Every format a provider spells a tool call in, and the same words as text of the summary.
  const body = (value: unknown) => `data: ${JSON.stringify(value)}\n\n`
  for (const [name, text, called] of [
    ["chat completions", body({ choices: [{ delta: { tool_calls: [{ index: 0, function: { name: "read" } }] } }] }), true],
    ["messages", body({ type: "content_block_start", content_block: { type: "tool_use", id: "t", name: "read" } }), true],
    ["responses", body({ type: "response.output_item.added", item: { type: "function_call", name: "read" } }), true],
    ["gemini", body({ candidates: [{ content: { parts: [{ functionCall: { name: "read", args: {} } }] } }] }), true],
    ["converse", body({ contentBlockStart: { start: { toolUse: { name: "read", toolUseId: "t" } } } }), true],
    ["no call", body({ choices: [{ delta: { content: "A summary.", tool_calls: null } }], tools: [{ type: "function", name: "read" }] }), false],
    ["an empty list", body({ choices: [{ message: { content: "A summary.", tool_calls: [] } }] }), false],
    ["the same words as text", body({ choices: [{ delta: { content: JSON.stringify({ tool_calls: [{ type: "tool_use", functionCall: {} }] }) } }] }), false],
  ] as const) {
    const { ctx, hooks } = host()
    const watch = await watchToolCalls(ctx, SID)
    const passed = await throughResponseHook(hooks.get("http.response"), SID, "", { body: "x".repeat(300) + text })
    check(`${name}: ${called ? "the tool call is seen" : "no tool call is seen"}, and the response passes unchanged`, watch.seen && watch.called === called && passed.read === passed.sent, JSON.stringify({ seen: watch.seen, called: watch.called }))
  }
  const { ctx, hooks } = host()
  const watch = await watchToolCalls(ctx, SID)
  await throughResponseHook(hooks.get("http.response"), SID, "x", { toolCall: true, kind: "primary" })
  await throughResponseHook(hooks.get("http.response"), "another", "x", { toolCall: true })
  check("the conversation's own responses and other sessions do not count", !watch.seen && !watch.called)
}
{
  // A request the host took and lost is on record beside its fallback.
  const { deps, stub } = await world()
  const take = stub.ctx.session.generate
  stub.ctx.session.generate = async (input: any) => {
    await take(input)
    throw new Error("the connection was lost")
  }
  const { told, wanted } = waiting()
  await work(deps, wanted)
  check("a failed request and its fallback are both reported", told.length === 2 && told[0].failed && told[0].limit === 12_000 && !told[1].failed && told[1].limit === null, JSON.stringify(told))
}
{
  // The plugin is disposed while the variant is being looked up: the route is gone, and nothing is asked.
  const { deps, stub } = await world()
  let release: (value: unknown) => void = () => {}
  const running = summaryWork(deps, SID, PROMPT, () => new Promise((resolve) => (release = resolve)), HIGH, { live: true }, 12_000).then(() => "answered", (error: unknown) => String(error))
  deps.detached = { stopped: true }
  deps.summaryRoute = undefined
  release(LOW)
  const outcome = await running
  check("a variant lookup that ends after disposal starts no request on either route", stub.sent.length === 0 && stub.stateless.length === 0, outcome)
}
{
  const { deps, stub } = await world({ noGenerateHook: true })
  await work(deps)
  check("a host without the generate hook gets the stateless call with the cheaper variant", stub.sent.length === 0 && stub.stateless[0]?.model?.variant === "low")
}

if (failures > 0) {
  console.log(`FAIL checks/summary-route.ts: ${failures} check(s) failed`)
  process.exit(1)
}
console.log("ok   checks/summary-route.ts: every check passed")
