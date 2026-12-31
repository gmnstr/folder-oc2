#!/usr/bin/env bun
// The summary call's limits: an answer is asked for only what fits beside the request
// that carries it, and no stated or catalogued output limit is trusted above the
// looked-up cap. Bare run; exits non-zero on a fault.
//
// Safety: read-only checks against an in-process stub host. No network, no daemon,
// no writes outside the process.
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

const { wireSummaryRoute, summaryWork, catalogOutputOf } = (await import("../plugin/index.ts")) as any

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const SID = "s-limits"
const HIGH = { providerID: "p", id: "m", variant: "high" }
const LOW = { providerID: "p", id: "m", variant: "low" }
const PROMPT = "Condense the two rows.\nKeep \"exact\" values."
const TOOLS = { read: { description: "Read a file", input: { type: "object" } }, bash: { description: "Run", input: { type: "object" } } }
const user = (id: string, text: string) => ({ id, role: "user", content: [{ type: "text", text }] })

/** A host that resolves the model and builds the request in the order OpenCode does. */
function host(options: { answers?: string[] } = {}) {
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
    model: { list: async () => [{ providerID: "p", id: "m", limit: { output: 64_000 } }] },
    session: {
      hook: async (name: string, fn: (event: any) => any) => {
        hooks.set(name, fn)
        if (name !== "http.response") return undefined
        return { dispose: async () => (hooks.get(name) === fn && hooks.delete(name)) }
      },
      generate: async (input: { prompt: string }) => respond(send(input.prompt)),
    },
    generate: { text: async (arg: any) => (stateless.push(arg), { text: "A stateless summary." }) },
  }
  async function respond(answer: any) {
    await throughResponseHook(hooks.get("http.response"), SID, answer.text, {})
    return answer
  }
  return { ctx, hooks, sent, stateless }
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

// Room short of the allowance but at or above the 1,024-token floor: the call stays on
// the session route and asks for only what fits. (room(12_050) is the shape
// checks/summary-route.ts proved short of 12,000 and room(14_000) proved enough.)
{
  const { deps, stub } = await world()
  deps.summaryRoute.rooms.set(SID, room(12_050))
  const { told, wanted } = waiting()
  await work(deps, wanted)
  const asked = stub.sent[0]?.options.maxTokens
  check("room between the floor and the allowance keeps the call on the session route", stub.sent.length === 1 && stub.stateless.length === 0, `sent ${stub.sent.length}, stateless ${stub.stateless.length}`)
  check("the answer is asked for no more than the room and no less than the floor", typeof asked === "number" && asked < 12_000 && asked >= 1024, `maxTokens ${asked}`)
  check("the call is reported at the clamped limit", told.length === 1 && told[0].limit === asked, JSON.stringify(told))
}

// Room below the floor: refused here, and the stateless call takes it.
{
  const { deps, stub } = await world()
  deps.summaryRoute.rooms.set(SID, room(400))
  const { told, wanted } = waiting()
  await work(deps, wanted)
  check("room below the floor sends no session request", stub.sent.length === 0 && stub.stateless.length === 1)
  check("only the stateless call is reported, without a limit", told.length === 1 && told[0].limit === null && !told[0].failed, JSON.stringify(told))
}

// Room enough for the whole allowance: asked for in full, as before.
{
  const { deps, stub } = await world()
  deps.summaryRoute.rooms.set(SID, room(20_000))
  await work(deps)
  check("ample room asks for the full allowance", stub.sent.length === 1 && stub.sent[0]?.options.maxTokens === 12_000, `maxTokens ${stub.sent[0]?.options.maxTokens}`)
}

// No output limit is trusted above the looked-up cap, from any source.
{
  const deps: any = { ctx: { model: { list: async () => [{ providerID: "p", id: "m", limit: { output: 999_000 } }] } }, outputs: new Map() }
  check("a stated limit above the cap is capped", (await catalogOutputOf(deps, { providerID: "p", id: "m", limit: { output: 131_072 } })) === 32_000)
  check("a stated limit under the cap stands", (await catalogOutputOf(deps, { providerID: "p", id: "m", limit: { output: 4_096 } })) === 4_096)
  check("a catalogued limit above the cap is capped", (await catalogOutputOf(deps, { providerID: "p", id: "m" })) === 32_000)
  check("the remembered limit is the capped one", deps.outputs.get("p/m") === 32_000, `${deps.outputs.get("p/m")}`)
  const remembered: any = { ctx: deps.ctx, outputs: new Map([["p/m", 64_000]]) }
  check("a remembered limit above the cap is capped on the way out", (await catalogOutputOf(remembered, { providerID: "p", id: "m" })) === 32_000)
}

if (failures > 0) {
  console.log(`FAIL checks/summary-limits.ts: ${failures} check(s) failed`)
  process.exit(1)
}
console.log("ok   checks/summary-limits.ts: every check passed")
