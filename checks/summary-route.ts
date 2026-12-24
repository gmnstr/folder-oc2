#!/usr/bin/env bun
// The session route for summary calls: what one request carries, what it leaves alone, and when
// the call goes to the stateless route or is not made at all. Bare run; exits non-zero on a fault.
export {}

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
function host(options: { answers?: string[]; list?: () => Promise<unknown>; noGenerateHook?: boolean; noModelHook?: boolean } = {}) {
  const hooks = new Map<string, (event: any) => any>()
  const sent: any[] = []
  const stateless: any[] = []
  const answers = [...(options.answers ?? [])]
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
        if (name === "experimental.model.resolve" && options.noModelHook) throw new Error("unknown hook")
        hooks.set(name, fn)
      },
      generate: async (input: { prompt: string }) => send(input.prompt),
    },
    generate: { text: async (arg: any) => (stateless.push(arg), { text: "A stateless summary." }) },
  }
  return { ctx, hooks, sent, stateless, send }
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
  check("the call is served at the cheaper variant", request?.model.variant === "low", JSON.stringify(request?.model))
  check("the answer comes back with its token counts", (answer as any)?.tokens?.input === 900)
  stub.send("Someone else's question")
  const other = stub.sent[1]
  check("a later call that is not a summary is left alone", other.messages.length === 3 && other.options.maxTokens === undefined && other.model.variant === "high", JSON.stringify({ model: other.model, options: other.options }))
}
{
  const { deps, stub } = await world({ answers: ["", "A summary."] })
  const { told, wanted } = waiting()
  await work(deps, wanted)
  check("each of the two requests is reported, at the variant and limit it had", JSON.stringify(told) === JSON.stringify([
    { variant: "low", limit: 12_000, text: "", failed: false },
    { variant: "low", limit: 12_000, text: "A summary.", failed: false },
  ]), JSON.stringify(told))
  check("an answer without text is asked for once more, in the same shape", stub.sent.length === 2 && stub.sent.every((r) => r.messages.length === 1 && r.options.maxTokens === 12_000 && r.model.variant === "low"))
  check("the second request forbids tools in words and still carries them", JSON.stringify(stub.sent[1]?.messages).includes("Do not use any tools") && Object.keys(stub.sent[1]?.tools).length === 2)
}
{
  const { deps, stub } = await world()
  deps.summaryRoute.rooms.set(SID, room(12_050))
  const { told, wanted } = waiting()
  await work(deps, wanted)
  check("a window without room for the answer sends the stateless call", stub.sent.length === 0 && stub.stateless.length === 1)
  check("only the call that was sent is reported, without a limit", told.length === 1 && told[0].limit === null && !told[0].failed, JSON.stringify(told))
  deps.summaryRoute.rooms.set(SID, room(14_000))
  await work(deps)
  check("a window with room for it uses the session", stub.sent.length === 1 && stub.stateless.length === 1)
}
{
  // The handoff's request is larger: it carries the view as well, and is judged with the same limit.
  const { deps, stub } = await world()
  await wireHandoff(deps, stub.ctx)
  deps.handoffState.routes.add(SID)
  deps.handoffState.last.set(SID, { anchor: {}, entries: [], messages: [user("u1", "alpha"), user("u2", "beta")], fits: () => true })
  deps.summaryRoute.rooms.set(SID, room(12_100))
  await work(deps)
  check("a handoff request without room for the full answer is not sent", stub.sent.length === 0 && stub.stateless.length === 1)
  deps.summaryRoute.rooms.set(SID, room(20_000))
  const { told, wanted } = waiting()
  await work(deps, wanted)
  check("it is reported at the session's variant, which it kept", told.length === 1 && told[0].variant === "high" && stub.sent[0]?.model.variant === "high", JSON.stringify(told))
  check("with room it carries the view and the limit", stub.sent[0]?.messages.length === 3 && stub.sent[0]?.options.maxTokens === 12_000)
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
  // The fold stops waiting for a call that never ends: nothing of it is kept but the start of its
  // prompt, and a host that builds the request only then is stopped.
  const { deps, stub } = await world()
  let sendLate: () => void = () => {}
  stub.ctx.session.generate = (input: any) => new Promise((resolve, reject) => {
    sendLate = () => {
      try {
        resolve(stub.send(input.prompt))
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
  sendLate()
  const outcome = await running
  check("its request does not leave afterwards with the whole conversation", stub.sent.length === 0 && stub.stateless.length === 0, outcome)
  for (let i = 0; i < 1_000; i++) {
    const each: any = { live: true }
    void summaryWork(deps, `s-${i}`, PROMPT, LOW, HIGH, each, 12_000).catch(() => undefined)
    await new Promise((resolve) => setImmediate(resolve))
    each.live = false
    each.release?.()
  }
  check("1,000 calls that never end leave a bounded record", deps.summaryRoute.armed.size === 0 && deps.summaryRoute.abandoned.size === 256, `${deps.summaryRoute.armed.size} ${deps.summaryRoute.abandoned.size}`)
  stub.ctx.session.generate = async (input: any) => stub.send(input.prompt)
  await work(deps)
  check("the same prompt asked again by a new fold is sent", stub.sent.length === 1)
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
{
  const { deps, stub } = await world({ noModelHook: true })
  const { told, wanted } = waiting()
  await work(deps, wanted)
  check("and is reported at the variant it kept", told.length === 1 && told[0].variant === "high", JSON.stringify(told))
  check("a host that cannot change the variant still gets the limit and the tools", stub.sent[0]?.options.maxTokens === 12_000 && stub.sent[0]?.model.variant === "high")
}

if (failures > 0) {
  console.log(`FAIL checks/summary-route.ts: ${failures} check(s) failed`)
  process.exit(1)
}
console.log("ok   checks/summary-route.ts: every check passed")
