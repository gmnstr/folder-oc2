#!/usr/bin/env bun
// A fold's summary request reuses the prompt cache. With `handoff: "view"` (opt-in experimental; default is `"off"`) a background
// fold asks for its summary only after the turn that started it has been sent and has begun its answer,
// unless the view last sent already holds every covered row: then it asks at once. Either way the summary
// request starts with exactly the rows that were sent, and the in-view prompt names the covered rows
// instead of quoting them. A blocking fold whose current turn does not fit plans over the
// view the conversation last actually sent. A row edited since then falls back to the full prompt.
//
// Tool results without ids (OpenCode 2.5.1) are carried through the projection, not dropped (issue 112).
//
// The daemon is a stub that offers one fold. The plugin runs against a stub host that records every
// session request. `off` keeps today's bytes, and an absent option means `view`.
//
// Run: bun checks/summary-cached-view.ts        Exits non-zero on a fault.

import { mkdirSync, mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createHash } from "node:crypto"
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

const mod = (await import("../plugin/index.ts")) as any
const { handleContext, wireHandoff, EventLog, FolderOpenCode, handoffModeOf, extendProjection, applyProjection, stopDetached } = mod
/** The request bytes of `off` before the change: the digest is printed by `info (e)` on the code it was taken from. */
const OFF_DIGEST = "841f9643f5955493"
const { readSettings } = await import("../plugin/settings.ts")

const SHIPPED = join(import.meta.dir, "..", "project", "settings-v3.json")
const root = mkdtempSync(join(tmpdir(), "acp-summary-cached-view-"))
const baseSettings = await readSettings(SHIPPED)
const ON = { ...baseSettings, detached_folds: 1 }
const OFF = { ...baseSettings, detached_folds: 0 }

const MODEL = { providerID: "anthropic", id: "claude-opus-4-6", limit: { context: 200_000, output: 32_000 } }
const KEY = "anthropic/claude-opus-4-6"
const SUMMARY = "Two early rows condensed."
const NO_TOOLS = "\nDo not use any tools; only the summary text is wanted."
const SID = "ses_cached_view"

/** Runs one scenario. An exception fails that scenario's own check, and the rest still run. */
async function scenario(label: string, run: () => Promise<void>): Promise<void> {
  try {
    await run()
  } catch (error) {
    check(`${label} runs to the end`, false, String((error as Error)?.message ?? error).slice(0, 160))
  }
}

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}
const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 16)

// The rows. `body` is long enough that two of them make a fold worth offering.
const bodyOf = (id: string) => `row ${id} lorem ipsum dolor sit amet `.repeat(1_850).trimEnd()
const user = (id: string, text: string) => ({ id, role: "user", content: [{ type: "text", text }] })
/** Tool results carry no id, as in OpenCode 2.5.1. */
const idless = (text: string) => ({ role: "tool", content: [{ type: "tool-result", output: text }] })
const FITS = () => [user("u1", bodyOf("u1")), user("u2", bodyOf("u2")), user("u3", "the row the fold leaves behind")]
const FULL_PROMPT = `Condense the rows u1 and u2.\nu1: ${bodyOf("u1")}\nu2: ${bodyOf("u2")}`.trim()
const VIEW_PROMPT = "Condense the rows u1 and u2 shown above."
/** The projection the daemon sends once the fold is committed. */
const PROJ = [{ kind: "summary", block: 7, at: "u1", covers: ["u1", "u2"], text: "Two early rows condensed." }]

/** A daemon that offers a fold when `offerWhen` says so for the rows sent, and projects it once committed. */
function daemon(offerWhen: (rows: string[]) => boolean, viewPrompt = VIEW_PROMPT) {
  const offering = new Map<string, boolean>()
  const state = {
    commits: 0,
    abandons: 0,
    /** Every request the plugin sent, as the daemon received it. */
    requests: [] as any[],
    call: async (request: any): Promise<any> => {
      state.requests.push(request)
      if (request.verb === "abandon") {
        state.abandons++
        offering.set(request.session, false)
        return { version: 2, ok: true, verb: "abandon", dropped: true }
      }
      if (request.verb === "commit") {
        state.commits++
        offering.set(request.session, false)
        return { version: 2, ok: true, verb: "commit", applied: true, projection: PROJ }
      }
      const rows = (Array.isArray(request.rows) ? request.rows : []).map((row: any) => row?.id)
      const base = { version: 2, ok: true, verb: "sync", target_tokens: Number(request.target_tokens), terminal: { kind: "within" } }
      const committed = state.commits > 0 && offering.get(request.session) !== true
      if (!committed && offerWhen(rows) && offering.get(request.session) !== false) {
        offering.set(request.session, true)
        return {
          ...base,
          state: "over",
          tokens: 26_224,
          moves: [{ kind: "fold", span: ["u1", "u2"] }],
          fold: { token: "f1", sources: ["u1", "u2"], span: ["u1", "u2"], prompt: FULL_PROMPT, prompt_in_view: viewPrompt, output_allowance_tokens: 12_000 },
        }
      }
      return { ...base, state: "within", tokens: 300, moves: [], ...(committed ? { projection: PROJ } : {}) }
    },
  }
  return state
}

/** A host: hooks (several per name, as the host keeps them), the session route and the stateless route. */
function host() {
  const hooks = new Map<string, Array<(event: any) => any>>()
  const fire = (name: string, event: any) => {
    for (const fn of hooks.get(name) ?? []) fn(event)
  }
  const fan = (name: string) => (event: any) => {
    for (const fn of hooks.get(name) ?? []) fn(event)
  }
  const h = {
    hooks,
    /** The session's conversation, which the next session request carries before its prompt. */
    current: [] as any[],
    sessionCalls: [] as Array<{ prompt: string; after: any[] }>,
    statelessPrompts: [] as string[],
    ctx: {
      session: {
        hook: async (name: string, fn: (event: any) => any) => {
          hooks.set(name, [...(hooks.get(name) ?? []), fn])
          return { dispose: async () => undefined }
        },
        context: async () => [],
        async generate(input: { sessionID: string; prompt: string }) {
          const event: any = { sessionID: input.sessionID, messages: [...h.current, user("prompt", input.prompt)], tools: [{ name: "stub-tool" }], options: {} }
          fire("generate", event)
          h.sessionCalls.push({ prompt: input.prompt, after: event.messages })
          await throughResponseHook(fan("http.response"), input.sessionID, SUMMARY)
          return { text: SUMMARY, tokens: { cache: { read: 4321, write: 0 } } }
        },
      },
      generate: {
        text: async ({ prompt }: { prompt: string }) => {
          h.statelessPrompts.push(prompt)
          return { text: SUMMARY }
        },
      },
    },
    /** Sends the turn's own response, as the provider's answer to the request the host sent. */
    async answerTurn(sessionID: string) {
      await throughResponseHook(fan("http.response"), sessionID, "The turn's answer.", { kind: "primary" })
    },
    /** Marks the session's route, as the first request of a session does. */
    async route(sessionID: string) {
      await Promise.all((hooks.get("http.request") ?? []).map((fn) => fn({ sessionID, kind: "primary" })))
    },
  }
  return h
}

function world(name: string, options: { handoff: "view" | "on" | "off" | null; settings?: unknown; windowTokens?: number; offerWhen?: (rows: string[]) => boolean; viewPrompt?: string }) {
  const dir = join(root, name)
  mkdirSync(dir, { recursive: true })
  const events = EventLog.open(dir)
  const backend = daemon(options.offerWhen ?? ((rows) => rows.length >= 3), options.viewPrompt)
  const stub = host()
  const deps: any = {
    backend,
    ctx: stub.ctx,
    options: {},
    windows: new Map([[KEY, options.windowTokens ?? 200_000]]),
    settings: options.settings ?? ON,
    requests: new Map(),
    calibration: new Map(),
    enabled: true,
    events,
  }
  return { deps, events, backend, stub, sid: `${SID}_${name}` }
}

async function wire(w: any, mode: "view" | "on" | "off" | null) {
  // The summary route is wired whatever the handoff says, as the plugin does at setup.
  await mod.wireSummaryRoute(w.deps, w.stub.ctx)
  if (mode !== null && mode !== "off") await wireHandoff(w.deps, w.stub.ctx, { holds: mode === "on" })
  await w.stub.route(w.sid)
}

function event(w: any, messages: any[], model: any = MODEL) {
  w.stub.current = messages
  return { sessionID: w.sid, model, messages, options: { maxTokens: 1_024 }, system: null, tools: null }
}
async function turn(w: any, messages: any[], model: any = MODEL) {
  const ev = event(w, messages, model)
  await handleContext(w.deps, ev)
  return ev.messages as any[]
}
async function settle(): Promise<void> {
  for (let i = 0; i < 30; i++) await new Promise((resolve) => setImmediate(resolve))
}
/** The request a summary call sent, without its no-tools line and without its prompt. */
const countOf = (text: string, needle: string) => text.split(needle).length - 1

// ---- (a) background fold: the summary waits for the turn's response ---------------------------

await scenario("(a)", async () => {
  const w = world("a", { handoff: "view" })
  await wire(w, "view")
  const sent = await turn(w, FITS())
  await settle()
  check("(a) no summary request before the turn's response is seen", w.stub.sessionCalls.length === 0, `calls ${w.stub.sessionCalls.length}`)
  await w.stub.answerTurn(w.sid)
  await w.deps.detached?.running.get(w.sid)?.done
  await settle()
  const [request] = w.stub.sessionCalls
  check("(a) the summary request is made once the response is seen", w.stub.sessionCalls.length === 1)
  const head = request?.after.slice(0, -1) ?? []
  check("(a) its messages start with exactly the array the turn sent", JSON.stringify(head) === JSON.stringify(sent), `head ${head.length} sent ${sent.length}`)
  const last = request?.after.at(-1)?.content?.[0]?.text ?? ""
  check("(a) the last message is the in-view prompt", last === VIEW_PROMPT + NO_TOOLS, JSON.stringify(last).slice(0, 80))
  check("(a) the daemon was asked for the in-view prompt", w.backend.requests.some((r: any) => r.verb === "sync" && r.prompt_in_view === true))
})

// The turn is still answering when the summary is asked: its unfinished answer is not in the request.
await scenario("(a)", async () => {
  const w = world("a-live", { handoff: "view" })
  await wire(w, "view")
  const sent = await turn(w, FITS())
  w.stub.current = [...FITS(), { id: "live", role: "assistant", content: [{ type: "tool-call", id: "call_live", name: "read", input: {} }] }]
  await w.stub.answerTurn(w.sid)
  await w.deps.detached?.running.get(w.sid)?.done
  await settle()
  const [request] = w.stub.sessionCalls
  check("(a) an unfinished answer is left out of the summary request", request !== undefined && JSON.stringify(request.after.slice(0, -1)) === JSON.stringify(sent), `rows ${request?.after.map((m: any) => m.id).join(",")}`)
  check("(a) and the prompt is still the in-view prompt", request?.after.at(-1)?.content?.[0]?.text === VIEW_PROMPT + NO_TOOLS)
})

// ---- (b) the wait ends on the next context call, and on dispose --------------------------------

await scenario("(b)", async () => {
  const w = world("b", { handoff: "view" })
  await wire(w, "view")
  await turn(w, FITS())
  await settle()
  check("(b) no summary is asked while the response is not shown", w.stub.sessionCalls.length === 0)
  const next = [...FITS(), user("u4", "a later row")]
  await turn(w, next)
  await w.deps.detached?.running.get(w.sid)?.done
  await settle()
  check("(b) the next context call ends the wait, and the summary is asked", w.stub.sessionCalls.length === 1, `calls ${w.stub.sessionCalls.length}`)
  const head = w.stub.sessionCalls[0]?.after.slice(0, -1) ?? []
  check("(b) the request carries the rows sent before the later row", head.length >= 3 && head[0]?.id === "u1" && head[2]?.id === "u3")
})
await scenario("(b)", async () => {
  const w = world("b-dispose", { handoff: "view" })
  await wire(w, "view")
  await turn(w, FITS())
  await settle()
  stopDetached(w.deps)
  const outcome = await Promise.race([
    w.deps.detached?.running.get(w.sid)?.done.then(() => "done"),
    new Promise((resolve) => setTimeout(() => resolve("waiting"), 2_000)),
  ])
  check("(b) dispose releases the wait", outcome === "done", String(outcome))
  check("(b) no summary is asked after dispose", w.stub.sessionCalls.length === 0)
})

// ---- (c) a blocking fold whose current turn does not fit plans over the view sent -------------

await scenario("(c)", async () => {
  // Turn 1 fits and carries no fold. Turn 2 adds a row too large for the window, so its fold is blocking.
  const big = "x".repeat(400_000)
  const w = world("c", { handoff: "view", settings: OFF, windowTokens: 100_000, offerWhen: (rows) => rows.includes("x1") })
  await wire(w, "view")
  const first = await turn(w, FITS())
  const second = [...FITS(), user("x1", big)]
  await turn(w, second)
  await settle()
  const [request] = w.stub.sessionCalls
  check("(c) the blocking fold asked for a summary", w.stub.sessionCalls.length === 1 && request !== undefined, `calls ${w.stub.sessionCalls.length}`)
  const head = request?.after.slice(0, -1) ?? []
  check("(c) the summary request starts with exactly the array the previous turn sent", JSON.stringify(head) === JSON.stringify(first), `head ${head.map((m: any) => m.id).join(",")}`)
  const prompt = JSON.stringify(request?.after.at(-1) ?? null)
  check("(c) the new row is not in the request", !JSON.stringify(request?.after ?? null).includes(big.slice(0, 200)))
  check("(c) the prompt quotes no covered row", countOf(prompt, bodyOf("u1")) === 0 && countOf(prompt, bodyOf("u2")) === 0)
})

// The view sent nearly fills the window: with the prompt it no longer fits, its start to the covered rows does.
await scenario("(c)", async () => {
  const viewPrompt = `${VIEW_PROMPT}${" Keep every decision.".repeat(1_000)}`
  const w = world("c-full", { handoff: "view", settings: OFF, windowTokens: 100_000, offerWhen: (rows) => rows.includes("x1"), viewPrompt })
  await wire(w, "view")
  const rows = [user("u1", bodyOf("u1")), user("u2", bodyOf("u2")), idless("a result of u2"), user("u3", "z".repeat(60_000))]
  const first = await turn(w, rows)
  check("(c) the nearly full turn was sent whole", first.length === 4)
  await turn(w, [...rows, user("x1", "x".repeat(400_000))])
  await settle()
  const [request] = w.stub.sessionCalls
  const head = request?.after.slice(0, -1) ?? []
  check("(c) a view too full for the prompt is carried to the end of the covered rows", JSON.stringify(head) === JSON.stringify(first.slice(0, 3)), `rows ${head.length} stateless ${w.stub.statelessPrompts.length}`)
  check("(c) and the prompt is the in-view prompt", request?.after.at(-1)?.content?.[0]?.text === viewPrompt + NO_TOOLS)
})

// ---- (d) a row edited since the view was sent: the full prompt, and no wrong view ---------------

await scenario("(d)", async () => {
  const big = "x".repeat(400_000)
  const w = world("d", { handoff: "view", settings: OFF, windowTokens: 100_000, offerWhen: (rows) => rows.includes("x1") })
  await wire(w, "view")
  await turn(w, FITS())
  const edited = [user("u1", bodyOf("u1")), user("u2", `${bodyOf("u2")} edited`), user("u3", "the row the fold leaves behind"), user("x1", big)]
  await turn(w, edited)
  await settle()
  const inView = w.stub.sessionCalls.filter((call: any) => call.prompt.startsWith(VIEW_PROMPT))
  check("(d) no session request carries the in-view prompt", inView.length === 0, `session calls ${w.stub.sessionCalls.length}`)
  // The prompt of the request that was made: the session's last message, or the stateless prompt.
  const made = w.stub.sessionCalls.at(-1)?.after.at(-1)?.content?.[0]?.text ?? w.stub.statelessPrompts.at(-1) ?? ""
  check("(d) the request made carries the full prompt", made.startsWith(FULL_PROMPT), made.slice(0, 60))
  check("(d) each covered row is in that prompt once", countOf(made, bodyOf("u1")) === 1 && countOf(made, bodyOf("u2")) === 1)
})

// ---- (e) off: the bytes are what they were -------------------------------------------------------

await scenario("(e)", async () => {
  const w = world("e", { handoff: "off", settings: ON })
  await wire(w, "off")
  await turn(w, FITS())
  await settle()
  check("(e) off: no summary waits for a response", w.stub.sessionCalls.length === 1, `calls ${w.stub.sessionCalls.length}`)
  const [request] = w.stub.sessionCalls
  const offPrompt = request?.after.at(-1)?.content?.[0]?.text ?? ""
  check("(e) off: the request is the full prompt alone", request?.after.length === 1 && offPrompt === FULL_PROMPT + NO_TOOLS, `messages ${request?.after.length}`)
  check("(e) off: the daemon was not asked for an in-view prompt", w.backend.requests.every((r: any) => r.prompt_in_view === undefined))
  console.log(`info (e) request digest ${digest(request?.after)}`)
  check("(e) off: the request matches the bytes sent before this change", digest(request?.after) === OFF_DIGEST, digest(request?.after))
})

// ---- (f) the option: absent means view; any other value is refused -------------------------------

await scenario("(f)", async () => {
  check("(f) an absent option means off", handoffModeOf({}) === "off")
  check("(f) off means off", handoffModeOf({ handoff: "off" }) === "off")
  check("(f) on means on", handoffModeOf({ handoff: "on" }) === "on")
  check("(f) view means view", handoffModeOf({ handoff: "view" }) === "view")
})
await scenario("(f)", async () => {
  let message = ""
  try {
    handoffModeOf({ handoff: "sometimes" })
  } catch (error) {
    message = String((error as Error).message)
  }
  check("(f) a wrong value is refused, naming the three", ["\"on\"", "\"off\"", "\"view\""].every((word) => message.includes(word)), message)
  let setupRefused = ""
  try {
    await FolderOpenCode.setup({ options: { handoff: "sometimes" } })
  } catch (error) {
    setupRefused = String((error as Error).message)
  }
  check("(f) the plugin refuses a wrong value before it starts anything", ["\"on\"", "\"off\"", "\"view\""].every((word) => setupRefused.includes(word)), setupRefused.slice(0, 120))
})

// ---- (g) tool results without ids: carried through the projection (issue 112) -------------------

await scenario("(g)", async () => {
  const rows = [user("u1", bodyOf("u1")), user("u2", bodyOf("u2")), idless("a tool result with no id"), user("u3", "a later row")]
  const entries = [{ kind: "summary", block: 7, at: "u1", covers: ["u1", "u2"], text: SUMMARY }]
  const extended = extendProjection(entries, rows)
  check("(g) an id-less row does not make the projection undefined", extended !== undefined)
  const shaped = extended === undefined ? [] : applyProjection(rows, extended)
  check("(g) the id-less row is placed, after the summary", JSON.stringify(shaped).includes("a tool result with no id") && shaped.length === 3, `length ${shaped.length}`)
})

// ---- (h) a background fold over rows the provider already holds does not wait for the turn ------

const SECOND_MODEL = { providerID: "anthropic", id: "claude-sonnet-4-6", limit: { context: 200_000, output: 32_000 } }
const SECOND_KEY = "anthropic/claude-sonnet-4-6"
/** Summary calls made so far, on either route. */
const callsOf = (w: any) => w.stub.sessionCalls.length + w.stub.statelessPrompts.length
const LATER = () => user("u4", "a later row")

/** Turn 1 sends the rows and offers no fold. Turn 2 adds u4, and the daemon offers the fold over u1 and u2. */
async function previousTurnFold(name: string, mode: "view" | "on", model: any = MODEL) {
  const w = world(name, { handoff: mode, offerWhen: (rows) => rows.includes("u4") })
  w.deps.windows.set(`${model.providerID}/${model.id}`, 200_000)
  await wire(w, mode)
  const sent = await turn(w, FITS())
  await settle()
  await turn(w, [...FITS(), LATER()], model)
  await settle()
  return { w, sent }
}

await scenario("(h)", async () => {
  // The covered rows were in the request before: the summary is asked now, over exactly that request.
  const { w, sent } = await previousTurnFold("h-previous", "view")
  check("(h) covered rows sent before: the summary is asked before the turn's response", callsOf(w) === 1 && w.stub.sessionCalls.length === 1, `calls ${callsOf(w)}`)
  const [request] = w.stub.sessionCalls
  const head = request?.after.slice(0, -1) ?? []
  check("(h) its messages start with exactly the array the previous turn sent", JSON.stringify(head) === JSON.stringify(sent), `head ${head.map((m: any) => m.id).join(",")}`)
  check("(h) none of the new rows is in the request", !head.some((m: any) => m.id === "u4"))
  check("(h) it ends with the in-view prompt", request?.after.at(-1)?.content?.[0]?.text === VIEW_PROMPT + NO_TOOLS)
  await w.deps.detached?.running.get(w.sid)?.done
})

await scenario("(h)", async () => {
  // The covered rows are only in the current turn: the summary waits for its response, as before.
  const w = world("h-current", { handoff: "view", offerWhen: (rows) => rows.includes("u4") })
  await wire(w, "view")
  await turn(w, [user("u0", "an earlier row that the fold does not cover")])
  await settle()
  await turn(w, [...FITS(), LATER()])
  await settle()
  check("(h) covered rows only in this turn: no summary before the response", callsOf(w) === 0, `calls ${callsOf(w)}`)
  await w.stub.answerTurn(w.sid)
  await w.deps.detached?.running.get(w.sid)?.done
  await settle()
  check("(h) and the summary is asked once the response is seen", callsOf(w) === 1)
})

await scenario("(h)", async () => {
  // The model changed since the view was sent: the summary waits for the response.
  const { w } = await previousTurnFold("h-model", "view", SECOND_MODEL)
  check("(h) model changed since the sent view: no summary before the response", callsOf(w) === 0, `calls ${callsOf(w)} key ${SECOND_KEY}`)
  await w.stub.answerTurn(w.sid)
  await w.deps.detached?.running.get(w.sid)?.done
  await settle()
  check("(h) and the summary is asked once the response is seen", callsOf(w) === 1)
})

await scenario("(h)", async () => {
  // A forced turn that arrives while the early summary runs waits for it and asks no second one.
  const w = world("h-forced", { handoff: "view", offerWhen: (rows) => rows.includes("u4") })
  await wire(w, "view")
  await turn(w, FITS())
  await settle()
  let release: () => void = () => undefined
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  let attempts = 0
  const generate = w.stub.ctx.session.generate
  w.stub.ctx.session.generate = async (input: any) => {
    attempts++
    await held
    return generate(input)
  }
  await turn(w, [...FITS(), LATER()])
  await settle()
  check("(h) the early summary is asked while the fold runs", attempts === 1, `attempts ${attempts}`)
  // A row too large for the window makes this turn a forced one. The window itself is left alone, so the
  // summary already in flight still fits.
  const forced = handleContext(w.deps, event(w, [...FITS(), LATER(), user("x1", "x".repeat(600_000))])).catch((error: unknown) => error)
  await settle()
  release()
  await forced
  await w.deps.detached?.running.get(w.sid)?.done
  await settle()
  check("(h) the forced turn asks no second summary", attempts === 1 && w.stub.statelessPrompts.length === 0, `session ${attempts} stateless ${w.stub.statelessPrompts.length}`)
})

await scenario("(h)", async () => {
  // handoff "on" keeps its hold: the summary waits for the response even when the rows were sent before.
  const { w } = await previousTurnFold("h-on", "on")
  check("(h) on: no summary before the turn's response", callsOf(w) === 0, `calls ${callsOf(w)}`)
  await w.stub.answerTurn(w.sid)
  await w.deps.detached?.running.get(w.sid)?.done
  await settle()
  check("(h) on: the summary is asked once the response is seen", callsOf(w) === 1)
})

console.log(failures === 0 ? "all summary-cached-view checks passed" : `${failures} summary-cached-view check(s) failed`)
process.exit(failures === 0 ? 0 : 1)
