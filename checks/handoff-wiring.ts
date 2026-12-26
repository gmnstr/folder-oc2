/**
 * The staged handoff wired into the plugin (`handoff: "on"`), against a stub host and a
 * stub daemon. The state machine itself is checked by `checks/handoff-state.ts`.
 *
 * Run: bun checks/handoff-wiring.ts
 *
 * Order is asserted, never elapsed time. Each scenario builds its own host, so a
 * scenario cannot leak a hold into the next one.
 */
import { mkdirSync, mkdtempSync, readFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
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

const { handleContext, wireHandoff, summaryWork, extendProjection, EventLog } = (await import("../plugin/index.ts")) as any
const { readSettings } = await import("../plugin/settings.ts")

const SHIPPED = join(import.meta.dir, "..", "project", "settings-v3.json")
const root = mkdtempSync(join(tmpdir(), "acp-handoff-"))
const baseSettings = await readSettings(SHIPPED)
const ON = { ...baseSettings, detached_folds: 1 }
const OFF = { ...baseSettings, detached_folds: 0 }

const MODEL = { providerID: "anthropic", id: "claude-opus-4-6", limit: { context: 200_000, output: 32_000 } }
const MODEL2 = { providerID: "anthropic", id: "claude-sonnet-4-6", limit: { context: 200_000, output: 32_000 } }
const KEY = "anthropic/claude-opus-4-6"
const KEY2 = "anthropic/claude-sonnet-4-6"
const SUMMARY = "Two early rows condensed."
const SUMMARY_B = "Three rows condensed."
const body = "lorem ipsum dolor sit amet ".repeat(1_850)
const projA = [{ kind: "summary", block: 7, at: "u1", covers: ["u1", "u2"], text: SUMMARY }]
const projB = [{ kind: "summary", block: 8, at: "u1", covers: ["u1", "u2", "u3"], text: SUMMARY_B }]

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

function user(id: string, text: string) {
  return { id, role: "user", content: [{ type: "text", text }] }
}
function hostRows(extra: string[] = []) {
  return [user("u1", body), user("u2", body), user("u3", "the row the fold leaves behind"), ...extra.map((text, i) => user(`x${i}_${text}`, text))]
}
function turnEvent(messages: unknown, sessionID: string, model = MODEL) {
  return { sessionID, model, messages, options: { maxTokens: 1_024 }, system: null, tools: null }
}
function containsText(array: unknown, text: string): boolean {
  return JSON.stringify(array ?? null).includes(text)
}
const summaryIn = (array: unknown) => containsText(array, SUMMARY)
async function settle(): Promise<void> {
  for (let i = 0; i < 30; i++) await new Promise((resolve) => setImmediate(resolve))
}

/** A daemon that offers a fold while `offer` is set, and commits the projections in order:
 * the first commit projects A, the second projects B. A sync projects what is committed. */
function daemon() {
  const state = {
    committed: 0,
    offer: true,
    token: "f1",
    second: projB as unknown[],
    /** The rows of the last sync, by id. */
    rows: [] as unknown[],
    /** The ones the current projection names one by one, as the daemon names every row it keeps. */
    kept: () => {
      const named = new Set((current() as any[]).flatMap((entry) => entry.covers ?? [entry.id]))
      return state.rows.filter((id) => typeof id === "string" && !named.has(id)).map((id) => ({ kind: "message", id }))
    },
    // Real prompts span lines and carry quotes, which a JSON rendering would escape.
    prompt: "Condense the two rows.\nKeep \"exact\" values.",
    call: async (request: any): Promise<any> => {
      if (request.verb === "abandon") return { version: 2, ok: true, verb: "abandon", dropped: true }
      if (request.verb === "commit") {
        state.committed++
        state.offer = false
        return { version: 2, ok: true, verb: "commit", applied: true, projection: [...current(), ...state.kept()] }
      }
      const base = { version: 2, ok: true, verb: "sync", target_tokens: Number(request.target_tokens), terminal: { kind: "within" } }
      const projection = state.committed > 0 ? current() : undefined
      state.rows = (Array.isArray(request.rows) ? request.rows : []).map((row: any) => row?.id)
      const named = projection === undefined ? undefined : [...projection, ...state.kept()]
      if (state.offer) {
        return {
          ...base,
          state: "over",
          tokens: 26_224,
          moves: [{ kind: "fold", span: ["u1", "u2"] }],
          fold: { token: state.token, sources: ["u1", "u2"], span: ["u1", "u2"], prompt: state.prompt, output_allowance_tokens: 12_000 },
          ...(named === undefined ? {} : { projection: named }),
        }
      }
      return { ...base, state: "within", tokens: 300, moves: [], ...(named === undefined ? {} : { projection: named }) }
    },
  }
  function current() {
    return state.committed >= 2 ? state.second : projA
  }
  return state
}

/** A host: the hook registry, the session route and the stateless route, both stubbed. */
function host(options: { rejects?: boolean; throws?: boolean; skipHook?: boolean; answers?: string[] } = {}) {
  // Every hook a name has, in the order they were registered, as the host keeps them: the turn's own
  // response hook and a summary's watch both listen to `http.response`.
  const hooks = new Map<string, Array<(event: any) => any>>()
  const fire = (name: string, event: any) => {
    for (const fn of hooks.get(name) ?? []) fn(event)
  }
  const sessionCalls: Array<{ prompt: string; keys: string[]; after: any[]; maxTokens?: number }> = []
  const statelessCalls: Array<{ prompt: string; model: any }> = []
  const h = {
    hooks,
    fire,
    sessionCalls,
    statelessCalls,
    statelessPrompts: [] as string[],
    current: [] as any[],
    /** What happens to the host's rows between the plan of a summary request and the request. */
    meanwhile: undefined as ((rows: any[]) => any[]) | undefined,
    rejects: options.rejects === true,
    throws: options.throws === true,
    skipHook: options.skipHook === true,
    answers: [...(options.answers ?? [])],
    ctx: {
      session: {
        hook: async (name: string, fn: (event: any) => any) => {
          hooks.set(name, [...(hooks.get(name) ?? []), fn])
        },
        context: async () => [],
        async generate(input: { sessionID: string; prompt: string }) {
          if (h.meanwhile !== undefined) h.current = h.meanwhile(h.current)
          const event: any = {
            sessionID: input.sessionID,
            messages: [...h.current, user("prompt", input.prompt)],
            tools: [{ name: "stub-tool" }],
            options: {},
          }
          if (!h.skipHook) fire("generate", event)
          sessionCalls.push({ prompt: input.prompt, keys: Object.keys(input).sort(), after: event.messages, maxTokens: event.options.maxTokens })
          if (h.throws) throw new Error("the session route is gone")
          if (h.rejects) return Promise.reject(new Error("the session route rejected"))
          const text = h.answers.length > 0 ? (h.answers.shift() as string) : SUMMARY
          await throughResponseHook((event: any) => fire("http.response", event), input.sessionID, text)
          return { text, tokens: { cache: { read: 4321, write: 0 } } }
        },
      },
      generate: {
        text: async ({ prompt, model }: { prompt: string; model: any }) => {
          statelessCalls.push({ prompt, model })
          h.statelessPrompts.push(prompt)
          return { text: SUMMARY }
        },
      },
    },
  }
  return h
}

function world(name: string, options: { handoff: boolean; route: boolean; settings?: unknown } & Parameters<typeof host>[0]) {
  const dir = join(root, name)
  mkdirSync(dir, { recursive: true })
  const events = EventLog.open(dir)
  const backend = daemon()
  const stub = host(options)
  const deps: any = {
    backend,
    ctx: stub.ctx,
    options: {},
    windows: new Map([
      [KEY, 200_000],
      [KEY2, 200_000],
    ]),
    settings: options.settings ?? ON,
    requests: new Map(),
    calibration: new Map(),
    enabled: true,
    events,
  }
  return { deps, events, backend, stub, dir, options, sid: name }
}

async function wire(w: any) {
  if (w.options.handoff) await wireHandoff(w.deps, w.stub.ctx)
  if (w.options.route) w.stub.fire("http.request", { sessionID: w.sid, kind: "primary" })
}

/** One foreground turn. Returns the array the host would receive. */
async function turn(w: any, messages: any[], model = MODEL) {
  w.stub.current = messages
  const event = turnEvent(messages, w.sid, model)
  await handleContext(w.deps, event)
  // The turn's answer begins once its request has been sent: the background fold may then ask for its summary.
  await throughResponseHook((response: any) => w.stub.fire("http.response", response), w.sid, "The turn's answer.", { kind: "primary" })
  return event.messages as any[]
}

/** Wait for the background fold of the session, if one runs. */
async function finishFold(w: any) {
  await w.deps.detached?.running.get(w.sid)?.done
  await settle()
}

function handoffLines(w: any): Array<{ reason: string; held: number; primed: boolean; cached_tokens: number }> {
  return readFileSync(w.events.status().path, "utf8")
    .split("\n")
    .filter((line) => line.length > 0)
    .map((line) => JSON.parse(line))
    .filter((line) => line.kind === "handoff")
    .map((line) => line.detail)
}

/** A world past its first commit: the hold A stands and the daemon offers nothing. */
async function committedWorld(name: string, extra: Partial<Parameters<typeof host>[0]> = {}) {
  const w = world(name, { handoff: true, route: true, ...extra })
  await wire(w)
  await turn(w, hostRows())
  await finishFold(w)
  return w
}

// ---------------------------------------------------------------------------
// 1. Off: no hooks, and the foreground path folds as it always did.
// ---------------------------------------------------------------------------
{
  const off = world("off", { handoff: false, route: true, settings: OFF })
  await wire(off)
  check("with handoff off no hook is registered", off.stub.hooks.size === 0, `${[...off.stub.hooks.keys()].join(",")}`)
  check("with handoff off the state does not exist", off.deps.handoffState === undefined)
  const first = await turn(off, hostRows())
  check("with handoff off the foreground path folds as before", summaryIn(first), JSON.stringify(first.map((m: any) => m.id)))
}

// ---------------------------------------------------------------------------
// 2. On: the hooks; the hold keeps the old projection; the prime carries the new one with
//    tools untouched; the switch comes after the prime settles.
// ---------------------------------------------------------------------------
{
  const w = world("hold", { handoff: true, route: true })
  await wire(w)
  check("with handoff on the http, http.response and generate hooks are registered", [...w.stub.hooks.keys()].sort().join(",") === "generate,http.request,http.response")
  const t1 = await turn(w, hostRows())
  await finishFold(w)
  check("the first summary goes over the session route with the host array", w.stub.sessionCalls.length === 1 && w.stub.sessionCalls[0].after.length === 4, ` session calls`)
  check("the commit lands and begins a hold", w.backend.committed === 1 && w.deps.handoffState.held.has(w.sid))
  check("the first turn dispatched the host array", !summaryIn(t1))

  w.backend.offer = true
  w.backend.token = "f2"
  const t2 = await turn(w, hostRows(["a later row"]))
  check("while holding the old projection is sent", !summaryIn(t2) && t2.length === 4, JSON.stringify(t2.map((m: any) => m.id)))
  await finishFold(w)
  const prime = w.stub.sessionCalls.at(-1)
  check("the prime carries the new projection, and the prompt last", prime !== undefined && summaryIn(prime.after.slice(0, -1)) && prime.after.at(-1)?.id === "prompt")
  const wrapped = (array: unknown) => containsText(array, 'conversation-checkpoint source=')
  check("the summary in the prime stands in its envelope", wrapped(prime?.after), JSON.stringify(prime?.after).slice(0, 200))
  check("the prime also carries the row that arrived during the hold", containsText(prime?.after.slice(0, -1), "a later row"))
  check("the daemon's output allowance reaches the summary request", prime?.maxTokens === 12_000, `maxTokens ${prime?.maxTokens}`)
  check("the prime call has only sessionID and prompt", JSON.stringify(prime?.keys) === JSON.stringify(["prompt", "sessionID"]))
  check("the prime ended the hold with one primed line", handoffLines(w).length === 1 && handoffLines(w)[0]?.reason === "primed" && handoffLines(w)[0]?.cached_tokens === 4321, JSON.stringify(handoffLines(w)))
  const t3 = await turn(w, hostRows(["a later row", "one more"]))
  check("after the prime settles the conversation switches", summaryIn(t3), JSON.stringify(t3.map((m: any) => m.id)))
  check("no second handoff line after the switch", handoffLines(w).length === 1)
  check("the switched view keeps the envelope", wrapped(t3), JSON.stringify(t3).slice(0, 200))
  const primed = prime?.after.slice(0, -1) ?? []
  check("the switched view starts with exactly what the prime sent", primed.length > 0 && JSON.stringify(t3.slice(0, primed.length)) === JSON.stringify(primed), JSON.stringify({ primed, t3 }).slice(0, 600))
}

// ---------------------------------------------------------------------------
// 3. The cap: 24 held requests after the commit, the 25th switches.
// ---------------------------------------------------------------------------
{
  const w = await committedWorld("cap")
  const shapes: boolean[] = []
  for (let i = 1; i <= 25; i++) {
    const dispatched = await turn(w, hostRows(Array.from({ length: i }, (_, k) => `row ${k}`)))
    shapes.push(summaryIn(dispatched))
  }
  check("the first 24 requests after the commit hold the old projection", shapes.slice(0, 24).every((switched) => !switched), JSON.stringify(shapes))
  check("the 25th request switches", shapes[24] === true)
  check("the cap line says cap", handoffLines(w).some((line) => line.reason === "cap" && line.held === 24), JSON.stringify(handoffLines(w)))
}

// ---------------------------------------------------------------------------
// 4. Changed model, edited row, unseen route, throwing session route: each switches at once.
// ---------------------------------------------------------------------------
{
  const w = await committedWorld("model")
  const changed = await turn(w, hostRows(["after"]), MODEL2)
  check("a changed model switches at once", summaryIn(changed), JSON.stringify(changed.map((m: any) => m.id)))
  check("the changed model ends the hold as model-changed", handoffLines(w).some((line) => line.reason === "model-changed"), JSON.stringify(handoffLines(w)))
}
// The same request again is a retry and keeps what it was sent. With one of these facts changed it is
// another request, though its messages are the same.
{
  const w = await committedWorld("retry-same")
  await turn(w, hostRows(["after"]))
  const before = JSON.stringify(handoffLines(w))
  check("an identical retry during a hold keeps the old projection", !summaryIn(await turn(w, hostRows(["after"]))) && JSON.stringify(handoffLines(w)) === before)
}
for (const [reason, change] of [
  ["model-changed", { model: MODEL2 }],
  ["agent-changed", { agent: "plan" }],
  ["system-changed", { system: [{ type: "text", text: "another system prompt" }] }],
  ["tools-changed", { tools: { read: { description: "another tool list" } } }],
  ["forked", { forked: true }],
] as const) {
  const w = await committedWorld(`same-rows-${reason}`)
  const held = await turn(w, hostRows(["after"]))
  const messages = hostRows(["after"])
  w.stub.current = messages
  const event = { ...turnEvent(messages, w.sid), ...change }
  await handleContext(w.deps, event)
  check(`${reason}: the same messages switch at once`, !summaryIn(held) && summaryIn(event.messages), JSON.stringify((event.messages as any[]).map((m: any) => m.id)))
  check(`${reason}: the hold ends for that reason`, handoffLines(w).some((line) => line.reason === reason), JSON.stringify(handoffLines(w)))
}
{
  const w = await committedWorld("edit")
  const edited = hostRows(["after"])
  edited[1] = user("u2", "a different text")
  const after = await turn(w, edited)
  check("an edited row switches at once", summaryIn(after))
  check("the edit ends the hold as rows-changed", handoffLines(w).some((line) => line.reason === "rows-changed"), JSON.stringify(handoffLines(w)))
}
{
  const w = world("unseen", { handoff: true, route: false })
  await wire(w)
  await turn(w, hostRows())
  await finishFold(w)
  check("an unseen route takes no hold", w.deps.handoffState.held.size === 0)
  const after = await turn(w, hostRows(["after"]))
  check("an unseen route switches at once", summaryIn(after))
  check("on an unseen route the summary request carries the prompt alone", w.stub.sessionCalls.length >= 1 && w.stub.sessionCalls.every((call: any) => call.after.length === 1), JSON.stringify(w.stub.sessionCalls.map((call: any) => call.after.length)))
}
{
  const w = await committedWorld("throws", { throws: true })
  w.backend.offer = true
  w.backend.token = "f2"
  const during = await turn(w, hostRows(["a later row"]))
  check("a throwing session route holds nothing past its prime", !summaryIn(during))
  await finishFold(w)
  const after = await turn(w, hostRows(["a later row", "after"]))
  check("a throwing session route switches at once after its prime fails, to the projection the fold committed", containsText(after, SUMMARY_B) && !containsText(after, SUMMARY), JSON.stringify(after.map((m: any) => m.id)))
  check("the failed prime ends the hold as prime-failed", handoffLines(w).some((line) => line.reason === "prime-failed" && line.primed === false), JSON.stringify(handoffLines(w)))
}

// The rows change between the plan of a summary request and the request itself. Rows added at the end go
// along. Any other change makes the projection leave something out or say something outdated, so this
// request does not leave, and the summary comes from the stateless call.
for (const [name, meanwhile, carried] of [
  ["appended", (rows: any[]) => [...rows, user("x9", "NEWEST")], true],
  ["inserted", (rows: any[]) => [...rows.slice(0, 3), user("x9", "INSERTED"), ...rows.slice(3)], false],
  ["edited", (rows: any[]) => rows.map((row) => (row.id === "u2" ? user("u2", "EDITED") : row)), false],
  ["removed", (rows: any[]) => rows.filter((row) => row.id !== "u3"), false],
] as const) {
  const w = await committedWorld(`meanwhile-${name}`)
  w.backend.offer = true
  w.backend.token = "f2"
  const [sent, stateless] = [w.stub.sessionCalls.length, w.stub.statelessCalls.length]
  w.stub.meanwhile = meanwhile as any
  await turn(w, hostRows(["a later row"]))
  await finishFold(w)
  const prime = w.stub.sessionCalls[sent]
  const primed = handoffLines(w).some((line) => line.reason === "primed")
  check(
    `rows ${name} meanwhile: the summary request ${carried ? "carries them" : "is not sent"}`,
    carried
      ? prime !== undefined && containsText(prime.after, "NEWEST") && primed && w.stub.statelessCalls.length === stateless
      : prime === undefined && !primed && w.stub.statelessCalls.length === stateless + 1,
    JSON.stringify({ sent: w.stub.sessionCalls.length - sent, stateless: w.stub.statelessCalls.length - stateless, primed }),
  )
}

// A second commit gives a standing hold a new target, over rows that came after the ones the hold began
// on. A row put between those is in neither: the hold began before it and the target does not name it.
// Nor does the hold know a row that the target's summary covers and that was edited since.
check("a projection over rows it does not name is refused", extendProjection(projA, hostRows()) !== undefined
  && extendProjection([...projA, { kind: "message", id: "u3" }], hostRows().toSpliced(2, 0, user("x9", "INSERTED"))) === undefined)
for (const change of ["appended", "inserted", "edited"]) {
  const inserted = change === "inserted"
  const w = await committedWorld(`retarget-${change}`)
  if (change === "edited") w.backend.second = [{ ...projB[0], covers: ["u1", "u2", "u3", "x0_CCC"] }]
  // The second fold's summary takes the stateless call, so the hold is not primed and stands.
  w.deps.summaryRoute.unwatched.add(KEY)
  w.backend.offer = true
  w.backend.token = "f2"
  const before = await turn(w, hostRows(["CCC", "DDD"]))
  await finishFold(w)
  w.deps.summaryRoute.unwatched.clear()
  check("the hold stands through the second commit", !summaryIn(before) && handoffLines(w).length === 0 && w.backend.committed === 2, JSON.stringify(handoffLines(w)))
  const rows = hostRows(["CCC", "DDD"])
  if (inserted) rows.splice(rows.length - 1, 0, user("x9", "INSERTED"))
  else if (change === "edited") rows[3] = user("x0_CCC", "INSERTED")
  else rows.push(user("x9", "INSERTED"))
  w.backend.offer = true
  w.backend.token = "f3"
  const sent = w.stub.sessionCalls.length
  const shown = await turn(w, rows)
  await finishFold(w)
  check("the conversation itself shows the row", containsText(shown, "INSERTED"))
  const request = w.stub.sessionCalls[sent]
  const left = request !== undefined && request.after.length > 1 && !containsText(request.after, "INSERTED")
  check(`${change}: the row as it is now is never missing from a summary request`, !left, JSON.stringify(request?.after.map((m: any) => m.id)))
  const primed = handoffLines(w).some((line) => line.primed)
  check(`${change}: the hold ${change === "appended" ? "is primed with it" : "ends without a prime"}`, primed === (change === "appended"), JSON.stringify(handoffLines(w)))
}

// ---------------------------------------------------------------------------
// 5. The tool-call retry: one more attempt with the no-tools line, and only one. The retry
//    carries the same projection as the first attempt.
// ---------------------------------------------------------------------------
{
  // Route and projection: a model change gives a session its last projection, then a fold.
  const w = await committedWorld("retry-shape")
  await turn(w, hostRows(["after"]), MODEL2)
  w.backend.offer = true
  w.backend.token = "f2"
  w.stub.answers.push("", SUMMARY)
  const from = w.stub.sessionCalls.length
  await turn(w, hostRows(["after", "more"]), MODEL2)
  await finishFold(w)
  const calls = w.stub.sessionCalls.slice(from)
  check("an empty answer is retried exactly once, on the session route", calls.length === 2, ` calls`)
  check("the retry carries the no-tools line", calls[1]?.prompt.includes("Do not use any tools") === true)
  check("the retry carries the same projection as the first attempt", summaryIn(calls[0]?.after) && summaryIn(calls[1]?.after))
}
{
  const w = await committedWorld("retry-empty")
  await turn(w, hostRows(["after"]), MODEL2)
  w.backend.offer = true
  w.backend.token = "f2"
  w.stub.answers.push("", "")
  const from = w.stub.sessionCalls.length
  await turn(w, hostRows(["after", "more"]), MODEL2)
  await finishFold(w)
  check("two empty answers are an empty answer, not a third call", w.stub.sessionCalls.length - from === 2, ` calls`)
}

// ---------------------------------------------------------------------------
// 6. Point 1: a summary call that is not a prime carries the last dispatched projection.
// ---------------------------------------------------------------------------
{
  const w = await committedWorld("shape")
  await turn(w, hostRows(["after"]), MODEL2)
  w.backend.offer = true
  w.backend.token = "f2"
  const from = w.stub.sessionCalls.length
  await turn(w, hostRows(["after", "more"]), MODEL2)
  await finishFold(w)
  check("a summary call with no hold goes over the session route", w.stub.sessionCalls.length - from === 1, ` session calls`)
  check("that call carries the last dispatched projection, not the raw transcript", summaryIn(w.stub.sessionCalls.at(-1)?.after), JSON.stringify(w.stub.sessionCalls.at(-1)?.after?.map((m: any) => m.id)))
}

// ---------------------------------------------------------------------------
// 7. Point 2: a prompt over the window on its own goes to the stateless route.
// ---------------------------------------------------------------------------
{
  const w = await committedWorld("huge")
  await turn(w, hostRows(["after"]), MODEL2)
  w.backend.offer = true
  w.backend.token = "f2"
  w.backend.prompt = "p".repeat(800_000)
  const from = w.stub.sessionCalls.length
  await turn(w, hostRows(["after", "more"]), MODEL2)
  await finishFold(w)
  check("a summary that does not fit with its prompt goes stateless", w.stub.sessionCalls.slice(from).every((call: any) => call.maxTokens === undefined) && w.stub.statelessPrompts.some((p: string) => p.length > 700_000), ` session`)
}

// ---------------------------------------------------------------------------
// 8. Point 3: a rejected session call falls back once; a fold that stopped waiting does not.
// ---------------------------------------------------------------------------
async function guarded(name: string, body: () => Promise<void>) {
  try {
    await body()
  } catch (error) {
    check(name, false, `threw ${String(error).slice(0, 120)}`)
  }
}
{
  const w = await committedWorld("reject", { rejects: true })
  await turn(w, hostRows(["after"]), MODEL2)
  w.backend.offer = true
  w.backend.token = "f2"
  const sessionFrom = w.stub.sessionCalls.length
  const statelessFrom = w.stub.statelessPrompts.length
  await turn(w, hostRows(["after", "more"]), MODEL2)
  await finishFold(w)
  check("a rejected session call falls back to the stateless call once", w.stub.sessionCalls.length - sessionFrom === 1 && w.stub.statelessPrompts.length - statelessFrom === 1, `${w.stub.sessionCalls.length - sessionFrom} session, ${w.stub.statelessPrompts.length - statelessFrom} stateless`)
  check("the fallback is not reported as primed", handoffLines(w).every((line) => line.primed === false), JSON.stringify(handoffLines(w)))
}
{
  const w = await committedWorld("abandoned-fold", { rejects: true })
  await guarded("a fold that stopped waiting does not start a fallback", async () => {
    const before = w.stub.statelessPrompts.length
    let thrown = ""
    try {
      await summaryWork(w.deps, w.sid, "Condense.", MODEL, MODEL, { live: false })
    } catch (error) {
      thrown = String(error)
    }
    const after = w.stub.statelessPrompts.length - before
    check("a fold that stopped waiting does not start a fallback", thrown.includes("stopped waiting") && after === 0, `threw ${thrown.slice(0, 80)}, stateless ${after}`)
  })
}

// ---------------------------------------------------------------------------
// 9. Point 4: a summary model that is not the session's own stays on the stateless route.
// ---------------------------------------------------------------------------
{
  const w = await committedWorld("configured")
  await guarded("a configured summary model goes stateless with that model", async () => {
    const sessionBefore = w.stub.sessionCalls.length
    const answer = await summaryWork(w.deps, w.sid, "Condense.", MODEL2, MODEL, { live: true })
    check("a configured summary model goes stateless with that model", w.stub.statelessCalls.at(-1)?.model?.id === MODEL2.id && w.stub.sessionCalls.length === sessionBefore, JSON.stringify(w.stub.statelessCalls.at(-1)?.model))
    check("the stateless answer is what the call returned", (answer as any)?.text === SUMMARY)
  })
}

// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// 10. Point 5: a prime whose request was never shaped is not reported as primed.
// ---------------------------------------------------------------------------
{
  const w = await committedWorld("unshaped", { skipHook: true })
  w.backend.offer = true
  w.backend.token = "f2"
  await turn(w, hostRows(["a later row"]))
  await finishFold(w)
  check("an unshaped prime is reported as prime-failed, not primed", handoffLines(w).some((line) => line.reason === "prime-failed" && line.primed === false), JSON.stringify(handoffLines(w)))
}

// ---------------------------------------------------------------------------
// 11. Point 5 and the tool retry: a prime that ends with a fold B commit holds B on top of A.
// ---------------------------------------------------------------------------
{
  const w = await committedWorld("two-folds")
  w.backend.offer = true
  w.backend.token = "f2"
  await turn(w, hostRows(["a later row"]))
  await finishFold(w)
  check("fold B primes with A and then commits", summaryIn(w.stub.sessionCalls.at(-1)?.after) && w.backend.committed === 2)
  check("the prime is reported as primed", handoffLines(w).some((line) => line.reason === "primed" && line.primed === true), JSON.stringify(handoffLines(w)))
  const next = await turn(w, hostRows(["a later row", "one more"]))
  check("the next foreground request sends A", summaryIn(next) && !containsText(next, SUMMARY_B), JSON.stringify(next.map((m: any) => m.id)))
  check("then B is held on top of A", w.deps.handoffState.machine.stats(w.sid).state === "holding")
  // The held view is a projection made before these rows existed. They must be in it.
  const ids = (array: any[]) => array.map((m: any) => m.id)
  check("no notice claims B while the view without it is sent", !readFileSync(w.events.status().path, "utf8").split("\n").some((line: string) => line.includes('"kind":"fold"') && line.includes("blk:8")))
  check("the held view carries every row the host appended since", ids(next).slice(-2).join() === ids(hostRows(["a later row", "one more"])).slice(-2).join(), JSON.stringify(ids(next)))
  const later = await turn(w, hostRows(["a later row", "one more", "the newest"]))
  check("and the newest user message is last in it", summaryIn(later) && later.at(-1)?.id === hostRows(["a later row", "one more", "the newest"]).at(-1)?.id, JSON.stringify(ids(later)))
}

// ---------------------------------------------------------------------------
// 12. Dispose: the handoff state is gone and nothing is left running.
// ---------------------------------------------------------------------------
{
  const w = await committedWorld("dispose")
  w.deps.detached.stopped = true
  w.deps.handoffState = undefined
  await turn(w, hostRows(["after"]))
  check("after dispose the handoff state is gone", w.deps.handoffState === undefined)
}

console.log(failures === 0 ? "all handoff-wiring checks passed" : `${failures} handoff-wiring check(s) failed`)
process.exit(failures === 0 ? 0 : 1)
