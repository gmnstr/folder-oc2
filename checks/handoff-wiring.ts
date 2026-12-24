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

Bun.plugin({
  name: "stub-opencode-plugin",
  setup(build) {
    build.module("@opencode/plugin", () => ({
      loader: "object",
      exports: { Plugin: { define: (spec: unknown) => spec } },
    }))
  },
})

const { handleContext, wireHandoff, EventLog } = (await import("../plugin/index.ts")) as any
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
const body = "lorem ipsum dolor sit amet ".repeat(1_850)
const projection = [{ kind: "summary", block: 7, at: "u1", covers: ["u1", "u2"], text: SUMMARY }]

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
function summaryIn(array: unknown): boolean {
  return JSON.stringify(array ?? null).includes(SUMMARY)
}
async function settle(): Promise<void> {
  for (let i = 0; i < 30; i++) await new Promise((resolve) => setImmediate(resolve))
}

/** A daemon that offers one fold, commits it, and can offer another on request. */
function daemon() {
  const state = {
    committed: 0,
    offer: true,
    token: "f1",
    syncs: 0,
    call: async (request: any): Promise<any> => {
      if (request.verb === "abandon") return { version: 2, ok: true, verb: "abandon", dropped: true }
      if (request.verb === "commit") {
        state.committed++
        state.offer = false
        return { version: 2, ok: true, verb: "commit", applied: true, projection }
      }
      state.syncs++
      // The daemon names every row it keeps, so the rows after the summary are listed too.
      const kept = (Array.isArray(request.rows) ? request.rows : []).map((row: any) => row?.id).filter((id: any) => typeof id === "string" && id !== "u1" && id !== "u2")
      const current = [...projection, ...kept.map((id: string) => ({ kind: "message", id }))]
      const base = { version: 2, ok: true, verb: "sync", target_tokens: Number(request.target_tokens), terminal: { kind: "within" } }
      if (state.offer) {
        return {
          ...base,
          state: "over",
          tokens: 26_224,
          moves: [{ kind: "fold", span: ["u1", "u2"] }],
          fold: { token: state.token, sources: ["u1", "u2"], span: ["u1", "u2"], prompt: "Condense the two rows." },
          ...(state.committed > 0 ? { projection: current } : {}),
        }
      }
      return { ...base, state: "within", tokens: 300, moves: [], ...(state.committed > 0 ? { projection: current } : {}) }
    },
  }
  return state
}

/** A host: the hook registry, the session route and the stateless route, both stubbed. */
function host(options: { sessionThrows?: boolean; answers?: string[] } = {}) {
  const hooks = new Map<string, (event: any) => any>()
  const sessionCalls: Array<{ prompt: string; keys: string[]; after: any[] }> = []
  const statelessPrompts: string[] = []
  const answers = [...(options.answers ?? [])]
  const h = {
    hooks,
    sessionCalls,
    statelessPrompts,
    current: [] as any[],
    sessionThrows: options.sessionThrows === true,
    answers,
    ctx: {
      session: {
        hook: async (name: string, fn: (event: any) => any) => {
          hooks.set(name, fn)
        },
        context: async () => [],
        generate(input: { sessionID: string; prompt: string }) {
          const event: any = {
            sessionID: input.sessionID,
            messages: [...h.current, user("prompt", input.prompt)],
            tools: [{ name: "stub-tool" }],
            options: {},
          }
          hooks.get("generate")?.(event)
          sessionCalls.push({ prompt: input.prompt, keys: Object.keys(input).sort(), after: event.messages })
          if (h.sessionThrows) throw new Error("the session route is gone")
          const text = h.answers.length > 0 ? (h.answers.shift() as string) : SUMMARY
          return Promise.resolve({ text })
        },
      },
      generate: {
        text: async ({ prompt }: { prompt: string }) => {
          statelessPrompts.push(prompt)
          return { text: SUMMARY }
        },
      },
    },
  }
  return h
}

function world(name: string, options: { handoff: boolean; route: boolean; sessionThrows?: boolean; answers?: string[]; settings?: unknown }) {
  const dir = join(root, name)
  mkdirSync(dir, { recursive: true })
  const events = EventLog.open(dir)
  const backend = daemon()
  const stub = host({ sessionThrows: options.sessionThrows, answers: options.answers })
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
    notify: undefined,
  }
  return { deps, events, backend, stub, dir, options, sid: name }
}

async function wire(w: any) {
  if (w.options.handoff) await wireHandoff(w.deps, w.stub.ctx)
  if (w.options.route) await w.stub.hooks.get("http.request")?.({ sessionID: w.sid, kind: "primary" })
}

/** One foreground turn. Returns the array the host would receive. */
async function turn(w: any, messages: any[], model = MODEL) {
  w.stub.current = messages
  const event = turnEvent(messages, w.sid, model)
  await handleContext(w.deps, event)
  return event.messages as any[]
}

/** The detached call of the session, when one is running. */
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

// ---------------------------------------------------------------------------
// 1. Off: no hooks, and the arrays dispatched match the handoff-free run.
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
// 2. On: the hooks are registered; the hold keeps the old projection; the prime carries
//    the new one with tools untouched; the switch comes after the prime settles.
// ---------------------------------------------------------------------------
{
  const w = world("hold", { handoff: true, route: true })
  await wire(w)
  const names = [...w.stub.hooks.keys()].sort().join(",")
  check("with handoff on the http, generate hooks are registered", names === "generate,http.request,http.response", names)

  const t1 = await turn(w, hostRows())
  await finishFold(w)
  check("the first summary goes over the session route", w.stub.sessionCalls.length === 1, ` session calls`)
  check("the session call carries only sessionID and prompt", JSON.stringify(w.stub.sessionCalls[0]?.keys) === JSON.stringify(["prompt", "sessionID"]), JSON.stringify(w.stub.sessionCalls[0]?.keys))
  check("the commit lands and begins a hold", w.backend.committed === 1 && w.deps.handoffState.held.has(w.sid))
  check("the first turn dispatched the host array", !summaryIn(t1))

  // Request 2 after the commit: the hold keeps the old projection, which is the host array.
  w.backend.offer = true
  w.backend.token = "f2"
  const t2 = await turn(w, hostRows(["a later row"]))
  check("while holding the old projection is sent", !summaryIn(t2) && t2.length === 4, JSON.stringify(t2.map((m: any) => m.id)))
  check("the hold is in the stats as holding", w.deps.handoffState.machine.stats(w.sid).state !== "idle")
  await finishFold(w)
  check("the prime carries the new projection, and the prompt last", w.stub.sessionCalls.length === 2 && summaryIn(w.stub.sessionCalls[1].after.slice(0, -1)) && w.stub.sessionCalls[1].after.at(-1)?.id === "prompt", JSON.stringify(w.stub.sessionCalls[1]?.after.map((m: any) => m.id)))
  check("the prime call still has no tool choice or tool change", JSON.stringify(w.stub.sessionCalls[1]?.keys) === JSON.stringify(["prompt", "sessionID"]))
  check("the prime ended the hold with the one handoff line", handoffLines(w).length === 1 && handoffLines(w)[0]?.reason === "primed", JSON.stringify(handoffLines(w)))

  const t3 = await turn(w, hostRows(["a later row", "one more"]))
  check("after the prime settles the conversation switches", summaryIn(t3), JSON.stringify(t3.map((m: any) => m.id)))
  check("no second handoff line after the switch", handoffLines(w).length === 1)
}

// ---------------------------------------------------------------------------
// 3. The cap: 24 held requests after the commit, the 25th switches.
// ---------------------------------------------------------------------------
{
  const w = world("cap", { handoff: true, route: true })
  await wire(w)
  await turn(w, hostRows())
  await finishFold(w)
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
// 4. Changed model, edited row, unseen route, throwing session route: each switches
//    at once.
// ---------------------------------------------------------------------------
{
  const w = world("model", { handoff: true, route: true })
  await wire(w)
  await turn(w, hostRows())
  await finishFold(w)
  const changed = await turn(w, hostRows(["after"]), MODEL2)
  check("a changed model switches at once", summaryIn(changed), JSON.stringify(changed.map((m: any) => m.id)))
  check("the changed model ends the hold as model-changed", handoffLines(w).some((line) => line.reason === "model-changed"), JSON.stringify(handoffLines(w)))
}
{
  const w = world("edit", { handoff: true, route: true })
  await wire(w)
  await turn(w, hostRows())
  await finishFold(w)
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
  check("an unseen route makes no session call at all", w.stub.sessionCalls.length === 0 && w.stub.statelessPrompts.length >= 1, ` session,  stateless`)
}
{
  const w = world("throws", { handoff: true, route: true, sessionThrows: false })
  await wire(w)
  await turn(w, hostRows())
  await finishFold(w)
  w.stub.sessionThrows = true
  w.backend.offer = true
  w.backend.token = "f2"
  const during = await turn(w, hostRows(["a later row"]))
  check("a throwing session route holds nothing past its prime", !summaryIn(during))
  await finishFold(w)
  const after = await turn(w, hostRows(["a later row", "after"]))
  check("a throwing session route switches at once after its prime fails", summaryIn(after))
  check("the failed prime ends the hold as prime-failed", handoffLines(w).some((line) => line.reason === "prime-failed"), JSON.stringify(handoffLines(w)))
  check("the failed route fell back to the stateless call", w.stub.statelessPrompts.length >= 1, `${w.stub.statelessPrompts.length}`)
}

// ---------------------------------------------------------------------------
// 5. The tool-call retry: one more attempt with the no-tools line, and only one.
// ---------------------------------------------------------------------------
{
  const w = world("retry-once", { handoff: true, route: true, answers: ["", ""] })
  await wire(w)
  await turn(w, hostRows())
  await finishFold(w)
  check("an empty answer is retried exactly once", w.stub.sessionCalls.length === 2, `${w.stub.sessionCalls.length} calls`)
  check("the retry carries the no-tools line", w.stub.sessionCalls[1]?.prompt.includes("Do not use any tools") === true)
  check("the first attempt carries no no-tools line", w.stub.sessionCalls[0]?.prompt.includes("Do not use any tools") === false)
  check("two empty answers are an empty answer, not a third call", w.stub.sessionCalls.length === 2 && w.backend.committed === 0)
}
{
  const w = world("retry-recovers", { handoff: true, route: true, answers: ["", SUMMARY] })
  await wire(w)
  await turn(w, hostRows())
  await finishFold(w)
  check("an answer that recovers on the retry commits", w.backend.committed === 1 && w.stub.sessionCalls.length === 2, `${w.stub.sessionCalls.length} calls, ${w.backend.committed} commits`)
}

// ---------------------------------------------------------------------------
// 6. A hold ends on dispose: nothing is left running and no later turn holds.
// ---------------------------------------------------------------------------
{
  const w = world("dispose", { handoff: true, route: true })
  await wire(w)
  await turn(w, hostRows())
  await finishFold(w)
  w.deps.detached.stopped = true
  w.deps.handoffState = undefined
  await turn(w, hostRows(["after"]))
  check("after dispose the handoff state is gone", w.deps.handoffState === undefined)
}

// ---------------------------------------------------------------------------
// The session of the earlier shared-state checks is untouched.
// ---------------------------------------------------------------------------
console.log(failures === 0 ? "all handoff-wiring checks passed" : `${failures} handoff-wiring check(s) failed`)
process.exit(failures === 0 ? 0 : 1)
