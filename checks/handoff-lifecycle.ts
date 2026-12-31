// The handoff's per-session state and the summary call's output allowance, checked on a
// stub host with no daemon and no OpenCode runtime.
//
//   bun checks/handoff-lifecycle.ts
//
// Each section is one way the plugin's handoff state could disagree with the machine that
// owns the hold, or one way a summary call could run under a limit the daemon did not ask for.

import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { throughResponseHook } from "./support/provider-response.ts"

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

const { wireHandoff, summaryWork } = (await import("../plugin/index.ts")) as any

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const KEY = "anthropic/claude-opus-4-6"
const MODEL = { providerID: "anthropic", id: "claude-opus-4-6", limit: { context: 200_000, output: 32_000 } }
const SMALL_MODEL = { providerID: "anthropic", id: "claude-opus-4-6", limit: { context: 200_000, output: 8_000 } }
const SID = "s-allow"

function user(id: string, text: string) {
  return { id, role: "user", content: [{ type: "text", text }] }
}

/** A stub host. The session route runs the generate hook on the request it builds, as the
 * host does, and the stateless route records the one argument it is given. */
function stubHost(options: { noOptions?: boolean } = {}) {
  const hooks = new Map<string, (event: any) => any>()
  const sessionEvents: any[] = []
  const statelessArgs: any[] = []
  // Runs before the generate hook sees the request, so a check can read what the plugin holds then.
  const seen: { beforeHook?: (sessionID: string) => void } = {}
  const ctx = {
    session: {
      hook: async (name: string, fn: (event: any) => any) => {
        hooks.set(name, fn)
      },
      context: async () => [],
      async generate(input: { sessionID: string; prompt: string }) {
        const event: any = {
          sessionID: input.sessionID,
          model: MODEL,
          messages: [user("u1", "alpha"), user("prompt", input.prompt)],
          ...(options.noOptions === true ? {} : { options: { maxTokens: 1_024 } }),
        }
        seen.beforeHook?.(input.sessionID)
        hooks.get("generate")?.(event)
        sessionEvents.push(event)
        await throughResponseHook(hooks.get("http.response"), input.sessionID, "Summary of the first row.")
        return { text: "Summary of the first row.", tokens: { cache: { read: 0 } } }
      },
    },
    generate: {
      text: async (arg: any) => {
        statelessArgs.push(arg)
        return { text: "Summary of the first row." }
      },
    },
  }
  return { ctx, hooks, sessionEvents, statelessArgs, seen }
}

/** A plugin instance with handoff on, and the session marked as routed through `http.request`
 * when `routed` is set. The session has one dispatched row and an empty projection, so the
 * summary call's plan is the host's own array. */
async function world(options: { routed: boolean; noOptions?: boolean }) {
  const stub = stubHost(options)
  const deps: any = { backend: { call: async () => ({}) }, ctx: stub.ctx, events: undefined }
  await wireHandoff(deps, stub.ctx)
  const state = deps.handoffState
  if (options.routed) state.routes.add(SID)
  state.last.set(SID, {
    anchor: { rowIds: [], model: KEY, agent: "", systemDigest: "", toolsDigest: "" },
    entries: [],
    messages: [user("u1", "alpha")],
    fits: () => true,
  })
  return { deps, state, stub }
}

// 1. The daemon's output allowance reaches the session route's request as its output limit.
{
  const w = await world({ routed: true })
  await summaryWork(w.deps, SID, "Condense.", MODEL, MODEL, { live: true }, 12_000)
  const sent = w.stub.sessionEvents.at(-1)
  check("the session route carries the allowance as its output limit", sent?.options?.maxTokens === 12_000, `maxTokens ${sent?.options?.maxTokens}`)
}

// 2. The allowance is never above the model's own catalogue limit.
{
  const w = await world({ routed: true })
  await summaryWork(w.deps, SID, "Condense.", SMALL_MODEL, SMALL_MODEL, { live: true }, 12_000)
  const sent = w.stub.sessionEvents.at(-1)
  check("the output limit is clamped to the catalogue limit", sent?.options?.maxTokens === 8_000, `maxTokens ${sent?.options?.maxTokens}`)
}

// 3. With no allowance named, the host's own limit stands.
{
  const w = await world({ routed: true })
  await summaryWork(w.deps, SID, "Condense.", MODEL, MODEL, { live: true })
  const sent = w.stub.sessionEvents.at(-1)
  check("without an allowance the host's limit stands", sent?.options?.maxTokens === 1_024, `maxTokens ${sent?.options?.maxTokens}`)
}

// 4. A host without `session.generate`: the stateless route receives only prompt and model.
{
  const w = await world({ routed: false })
  w.stub.ctx.session.generate = undefined as any
  const limits: unknown[] = []
  await summaryWork(w.deps, SID, "Condense.", MODEL, MODEL, { live: true, settled: (attempt: any) => limits.push(attempt.limit) }, 12_000)
  const arg = w.stub.statelessArgs.at(-1)
  check("the stateless call receives only prompt and model", JSON.stringify(Object.keys(arg ?? {}).sort()) === '["model","prompt"]', JSON.stringify(Object.keys(arg ?? {})))
  check("the stateless call records no applied limit", limits.length === 1 && limits[0] === null, `recorded ${JSON.stringify(limits)}`)
}

// 5. The usage line can name the limit that was applied: the session route records it.
{
  const w = await world({ routed: true })
  const limits: unknown[] = []
  await summaryWork(w.deps, SID, "Condense.", MODEL, MODEL, { live: true, settled: (attempt: any) => limits.push(attempt.limit) }, 12_000)
  check("the session route records the applied limit", limits.length === 1 && limits[0] === 12_000, `recorded ${JSON.stringify(limits)}`)
}

// 6. A session-route request that carries no options object gets no limit, and records null.
{
  const w = await world({ routed: true, noOptions: true })
  const limits: unknown[] = []
  await summaryWork(w.deps, SID, "Condense.", MODEL, MODEL, { live: true, settled: (attempt: any) => limits.push(attempt.limit) }, 12_000)
  check("a request without options records no applied limit", limits.length === 1 && limits[0] === null, `recorded ${JSON.stringify(limits)}`)
}

// ---------------------------------------------------------------------------
// Per-session handoff state has one lifecycle: the machine's record of a session.
// ---------------------------------------------------------------------------

const ANCHOR = { rowIds: [], model: KEY, agent: "", systemDigest: "", toolsDigest: "" }
const SESSION_CAP = 32

/** Hold a session the way the plugin does after a commit: the machine's ticket and the plugin's copy. */
function holdSession(state: any, session: string, newEntries: unknown[]) {
  const begun = state.machine.begin(session, { anchor: ANCHOR, newEntries, facts: { ...ANCHOR, forked: false, oldFits: true } })
  if (!begun.ok) throw new Error(`begin refused: ${begun.code}`)
  state.held.set(session, { old: [], ticket: begun.ticket })
  state.last.set(session, { anchor: ANCHOR, entries: [], messages: [], fits: () => true })
  return begun.ticket
}

// 7. The machine forgets its oldest session past the cap: the plugin's copies go with it.
{
  const w = await world({ routed: false })
  const state = w.state
  holdSession(state, "evict-0", [{ kind: "message", id: "n0" }])
  state.routes.add("evict-0")
  for (let i = 1; i <= SESSION_CAP; i++) state.machine.begin(`evict-${i}`, { anchor: ANCHOR, newEntries: [{ kind: "message", id: `n${i}` }], facts: { ...ANCHOR, forked: false, oldFits: true } })
  check("the machine forgets the oldest session past the cap", state.machine.stats("evict-0").state === "idle")
  check("an evicted session leaves no held copy", !state.held.has("evict-0"), `held ${state.held.has("evict-0")}`)
  check("an evicted session leaves no last-dispatch copy", !state.last.has("evict-0"), `last ${state.last.has("evict-0")}`)
  check("an evicted session leaves no route mark", !state.routes.has("evict-0"), `routes ${state.routes.has("evict-0")}`)
}

// 8. Forgetting a session drops the plugin's copies for it too.
{
  const w = await world({ routed: false })
  const state = w.state
  holdSession(state, "forgotten", [{ kind: "message", id: "f0" }])
  state.primedEnded.add("forgotten")
  state.machine.forget("forgotten")
  check("forget drops the held copy", !state.held.has("forgotten"))
  check("forget drops the last-dispatch copy", !state.last.has("forgotten"))
  check("forget drops the primed-ended mark", !state.primedEnded.has("forgotten"))
}

// 9. A held copy whose ticket the machine no longer holds is refused: the summary call
//    plans the host's own dispatch, never the stale target.
{
  const w = await world({ routed: true })
  const state = w.state
  const stale = { kind: "message", id: "row-a" }
  holdSession(state, SID, [stale])
  state.last.set(SID, {
    anchor: ANCHOR,
    entries: [],
    messages: [user("u1", "alpha"), user("row-a", "the row the stale target names")],
    fits: () => true,
  })
  // A second commit retargets the hold: the copy the plugin kept now names a ticket the machine has voided.
  state.machine.begin(SID, { anchor: ANCHOR, newEntries: [{ kind: "message", id: "row-b" }], facts: { ...ANCHOR, forked: false, oldFits: true } })
  let planned: number | undefined
  w.stub.seen.beforeHook = (sid: string) => {
    planned = w.deps.summaryRoute.armed.get(sid)?.target?.length
  }
  await summaryWork(w.deps, SID, "Condense.", MODEL, MODEL, { live: true }, 12_000)
  check("a stale held target is not sent in the summary call", planned === 0, `planned target length ${planned}`)
}

// 10. A hold ends when the summary request that should carry its new view cannot, or is given up.
{
  for (const reason of ["fit", "extend"] as const) {
    const w = await world({ routed: true })
    const state = w.state
    holdSession(state, SID, [{ kind: "message", id: reason === "extend" ? "a-row-the-host-no-longer-has" : "u1" }])
    state.last.set(SID, { anchor: ANCHOR, entries: [], messages: [user("u1", "alpha"), user("u2", "beta")], fits: () => reason !== "fit" })
    await summaryWork(w.deps, SID, "Condense.", MODEL, MODEL, { live: true }, 12_000)
    check(`${reason}: the hold ends`, state.machine.stats(SID).state === "idle" && !state.held.has(SID), JSON.stringify(state.machine.stats(SID)))
    check(`${reason}: the summary is still asked for, with the prompt alone`, w.stub.sessionEvents.at(-1)?.messages?.length === 1)
    const next = state.machine.project(SID, { ...ANCHOR, forked: false, oldFits: true })
    check(`${reason}: the next request uses the new view`, next.use === "new" && next.reason === "prime-failed", JSON.stringify(next))
  }
}
{
  const w = await world({ routed: true })
  const state = w.state
  holdSession(state, SID, [{ kind: "message", id: "u1" }])
  state.last.set(SID, { anchor: ANCHOR, entries: [], messages: [user("u1", "alpha")], fits: () => true })
  w.stub.ctx.session.generate = (() => new Promise(() => {})) as any
  const wanted: any = { live: true }
  void summaryWork(w.deps, SID, "Condense.", MODEL, MODEL, wanted, 12_000)
  await new Promise((resolve) => setTimeout(resolve, 5))
  check("a running prime keeps the hold", state.machine.stats(SID).state === "priming", state.machine.stats(SID).state)
  wanted.live = false
  wanted.release()
  check("a prime the fold stopped waiting for ends the hold", state.machine.stats(SID).state === "idle" && !state.held.has(SID))
}

// ---------------------------------------------------------------------------
// The size gate kept for background planning does not write to a foreground request.
// ---------------------------------------------------------------------------

const { handleContext, EventLog } = (await import("../plugin/index.ts")) as any
const { readSettings } = await import("../plugin/settings.ts")
const SHIPPED = join(import.meta.dir, "..", "project", "settings-v3.json")
const settings = await readSettings(SHIPPED)
const root = mkdtempSync(join(tmpdir(), "acp-lifecycle-"))

/** A daemon that answers every sync as within the window, with no fold offered. */
function quietDaemon() {
  return {
    call: async (request: any): Promise<any> => ({
      version: 2,
      ok: true,
      verb: request.verb,
      target_tokens: Number(request.target_tokens),
      terminal: { kind: "within" },
      state: "within",
      tokens: 300,
      moves: [],
    }),
  }
}

// 10. A held size gate writes nothing to the foreground request it was retained from.
{
  const dir = mkdtempSync(join(root, "fg-"))
  const events = EventLog.open(dir)
  const stub = {
    hooks: new Map<string, (event: any) => any>(),
    ctx: {
      session: {
        hook: async (name: string, fn: (event: any) => any) => {
          stub.hooks.set(name, fn)
        },
        context: async () => [],
        generate: () => Promise.resolve({ text: "", tokens: { cache: { read: 0 } } }),
      },
      generate: { text: async () => ({ text: "" }) },
    },
  }
  const deps: any = {
    backend: quietDaemon(),
    ctx: stub.ctx,
    options: {},
    windows: new Map([[KEY, 200_000]]),
    settings,
    requests: new Map(),
    calibration: new Map(),
    enabled: true,
    events,
  }
  await wireHandoff(deps, stub.ctx)
  const rows = [user("u1", "first row"), user("u2", "second row"), user("u3", "third row")]
  const event: any = { sessionID: "fg", model: MODEL, messages: rows, options: { maxTokens: 1_024 }, system: null, tools: null }
  await handleContext(deps, event)
  const retained = deps.handoffState.last.get("fg")
  check("the foreground turn retains a size gate for planning", retained !== undefined)
  event.options.maxTokens = 4_321
  retained?.fits(rows)
  check("the size gate leaves the foreground output limit as it was", event.options.maxTokens === 4_321, `maxTokens ${event.options.maxTokens}`)
}

// ---------------------------------------------------------------------------
// The settings doc describes the handoff as an attempt, and tells delivery from measured reuse.
// ---------------------------------------------------------------------------

{
  const doc = await Bun.file(join(import.meta.dir, "..", "docs", "settings.md")).text()
  const start = doc.indexOf("### handoff")
  const end = doc.indexOf("## Validation")
  const section = start >= 0 && end > start ? doc.slice(start, end) : ""
  check("the handoff section is found", section.length > 0)
  check("the handoff section calls the handoff an attempt", /attempt/i.test(section))
  check("the handoff section does not say the miss is avoided", !/avoids (that|the cache) miss/i.test(section))
  check("the handoff section separates delivery from measured reuse", /delivery/i.test(section) && /measured/i.test(section))
  check("the handoff section says the measured cached tokens can be 0", /can be 0/.test(section))
}

console.log(failures === 0 ? "all handoff-lifecycle checks passed" : `${failures} handoff-lifecycle check(s) failed`)
if (failures > 0) process.exit(1)
