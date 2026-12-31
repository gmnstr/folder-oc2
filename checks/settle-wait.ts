/**
 * The settle wait (`settle_wait`, `settle_wait_step_tokens`): a fitting turn that
 * finds a background summary already running waits briefly for it to settle when
 * the arriving step is large, then re-syncs against what it wrote. The wait shares
 * the turn's `waitLimitMs` budget through the same `withinLimit` every other wait
 * uses: past the limit the turn proceeds as it would have without the wait, and
 * with the limit off there is no settle wait at all.
 *
 * Run: bun checks/settle-wait.ts
 *
 * Order is asserted, never elapsed time: the summary model call is held by the
 * check and released when the check says so, except in the limit case, where the
 * turn's own return while the call is still pending is the proof. The stub daemon
 * offers one fold, commits it when asked, and projects it once committed.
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

const { handleContext, EventLog } = (await import("../plugin/index.ts")) as any
const { readSettings } = await import("../plugin/settings.ts")

const SHIPPED = join(import.meta.dir, "..", "project", "settings-v3.json")
const root = mkdtempSync(join(tmpdir(), "acp-settle-"))
const baseSettings = await readSettings(SHIPPED)
// A threshold the arriving step (one full `body` row) clears by orders of
// magnitude, so the gate under test is the switch and the limit, not the estimate.
const ON = { ...baseSettings, detached_folds: 1, settle_wait: 1, settle_wait_step_tokens: 100 }
const OFF = { ...baseSettings, detached_folds: 1, settle_wait: 0, settle_wait_step_tokens: 100 }
const HIGH = { ...baseSettings, detached_folds: 1, settle_wait: 1, settle_wait_step_tokens: 1_000_000_000 }

const MODEL = { providerID: "anthropic", id: "claude-opus-4-6", limit: { context: 200_000, output: 32_000 } }
const KEY = "anthropic/claude-opus-4-6"
const FOLD_OK = { version: 2, ok: true, verb: "commit", applied: true }
const body = "lorem ipsum dolor sit amet ".repeat(1_850)
const projection = [{ kind: "summary", block: 7, at: "u1", covers: ["u1", "u2"], text: "Two early rows condensed." }]

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

// Unhandled rejections are a failure of their own, whichever scenario caused them.
let unhandled = 0
process.on("unhandledRejection", () => {
  unhandled++
})

function user(id: string, text: string) {
  return { id, role: "user", content: [{ type: "text", text }] }
}
function event(messages: unknown, sessionID: string) {
  return { sessionID, model: MODEL, messages, options: { maxTokens: 1_024 }, system: null, tools: null }
}

/** A model whose calls wait until the check answers or fails them. */
function scriptedModel() {
  const pending: Array<{ resolve(v: unknown): void; reject(e: unknown): void }> = []
  const model = {
    calls: 0,
    pendingCount: () => pending.length,
    generate(): Promise<unknown> {
      model.calls++
      return new Promise((resolve, reject) => pending.push({ resolve, reject }))
    },
    answer(text: string) {
      pending.shift()?.resolve({ text })
    },
    fail(error: unknown) {
      pending.shift()?.reject(error)
    },
  }
  return model
}

/** A daemon that offers one fold while it stands and projects it once committed. */
function daemon() {
  const state = {
    committed: false,
    offering: true,
    commits: 0,
    abandons: [] as string[],
    call: async (request: any): Promise<any> => {
      if (request.verb === "abandon") {
        state.abandons.push(request.fold)
        state.offering = false
        return { version: 2, ok: true, verb: "abandon", dropped: true }
      }
      if (request.verb === "commit") {
        state.commits++
        state.committed = true
        return { ...FOLD_OK, projection }
      }
      const base = { version: 2, ok: true, verb: "sync", target_tokens: Number(request.target_tokens), terminal: { kind: "within" } }
      if (request.fold_token !== undefined) {
        return { ...base, state: "within", tokens: 300, moves: [], reconciliation: { applied: state.committed } }
      }
      if (state.committed) return { ...base, state: "within", tokens: 300, moves: [], projection }
      if (!state.offering) return { ...base, state: "within", tokens: 300, moves: [] }
      return {
        ...base,
        state: "over",
        tokens: 26_224,
        moves: [{ kind: "fold", span: ["u1", "u2"] }],
        fold: { token: "f1", sources: ["u1", "u2"], span: ["u1", "u2"], prompt: "Condense the two rows." },
      }
    },
  }
  return state
}

function harness(name: string, settings: unknown, backend: any, model: any, waitLimitMs: number) {
  const dir = join(root, name)
  mkdirSync(dir, { recursive: true })
  const events = EventLog.open(dir)
  const notices: string[] = []
  const deps: any = {
    backend,
    ctx: { session: { context: async () => [] }, generate: { text: (input: any) => model.generate(input) } },
    options: {},
    windows: new Map([[KEY, 200_000]]),
    settings,
    requests: new Map(),
    calibration: new Map(),
    enabled: true,
    events,
    waitLimitMs,
    notify: { show: (text: string) => notices.push(text) },
  }
  return { deps, events, notices, dir }
}

function lines(path: string): Array<{ kind: string; session: string; detail: any }> {
  return readFileSync(path, "utf8")
    .split("\n")
    .filter((line) => line.length > 0)
    .map((line) => JSON.parse(line))
}
function settleWaits(events: any): Array<{ settled: boolean }> {
  return lines(events.status().path).filter((line) => line.kind === "settle_wait").map((line) => line.detail)
}

const FITS = () => [user("u1", body), user("u2", body), user("u3", "the row the fold leaves behind")]
// The next turn arrives with one more full-size row: the arriving step is that row.
const NEXT = () => [...FITS(), user("u4", body)]

/** Let every already-queued microtask and one macrotask run. Order only, no time. */
async function settle(): Promise<void> {
  for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve))
}

/** A first turn that starts the background fold, then a second turn observed
 * against the held model call. Returns whether the second turn waited. */
async function secondTurn(settings: unknown, label: string, waitLimitMs: number) {
  const model = scriptedModel()
  const backend = daemon()
  const { deps, events } = harness(label, settings, backend, model, waitLimitMs)
  await handleContext(deps, event(FITS(), "ses_settle"))
  await settle()
  const running = deps.detached?.running.get("ses_settle") !== undefined && model.calls === 1 && model.pendingCount() === 1
  let returned = false
  const arriving = event(NEXT(), "ses_settle")
  const turn = handleContext(deps, arriving).then(() => {
    returned = true
  })
  await settle()
  const waitedBeforeAnswer = !returned
  return { model, backend, deps, events, turn, arriving, running, waitedBeforeAnswer, wasReturned: () => returned }
}

// ---------------------------------------------------------------------------
// 1. On: a large arriving step waits for the running summary, then re-syncs.
// ---------------------------------------------------------------------------
{
  const s = await secondTurn(ON, "on", 60_000)
  check("settle_wait 1: a background fold is running before the arriving turn", s.running === true)
  check("settle_wait 1: the arriving turn waits while the summary call is pending", s.waitedBeforeAnswer === true)
  s.model.answer("Two early rows condensed.")
  await s.turn
  await s.deps.detached?.running.get("ses_settle")?.done
  check("settle_wait 1: the waited-for commit lands once, from the one running call", s.backend.commits === 1 && s.model.calls === 1, `commits ${s.backend.commits}, calls ${s.model.calls}`)
  check("settle_wait 1: the arriving turn dispatches the settled projection", JSON.stringify(s.arriving.messages).includes("Two early rows condensed."), JSON.stringify(s.arriving.messages).slice(0, 160))
  const waits = settleWaits(s.events)
  check("settle_wait 1: the settled wait is logged once", waits.length === 1 && waits[0]?.settled === true, JSON.stringify(waits))
}

// ---------------------------------------------------------------------------
// 2. Off: the same arriving turn proceeds beside the running summary.
// ---------------------------------------------------------------------------
{
  const s = await secondTurn(OFF, "off", 60_000)
  check("settle_wait 0: a background fold is running before the arriving turn", s.running === true)
  check("settle_wait 0: the arriving turn does not wait for it", s.waitedBeforeAnswer === false)
  s.model.answer("Two early rows condensed.")
  await s.turn
  await s.deps.detached?.running.get("ses_settle")?.done
  check("settle_wait 0: no settle wait is logged", settleWaits(s.events).length === 0)
}

// ---------------------------------------------------------------------------
// 3. On, but the arriving step is below the threshold: no wait.
// ---------------------------------------------------------------------------
{
  const s = await secondTurn(HIGH, "high-threshold", 60_000)
  check("below the step threshold: the arriving turn does not wait", s.waitedBeforeAnswer === false)
  s.model.answer("Two early rows condensed.")
  await s.turn
  await s.deps.detached?.running.get("ses_settle")?.done
}

// ---------------------------------------------------------------------------
// 4. The wait limit caps the settle wait, as it caps every other wait.
// ---------------------------------------------------------------------------
{
  const s = await secondTurn(ON, "capped", 250)
  check("wait limit: the arriving turn is in its settle wait", s.waitedBeforeAnswer === true)
  // Never answered here: the turn's own return is the limit doing its work.
  await s.turn
  // The pending count is at least one, not exactly one call: at the same limit the
  // worker's own duplicate request fires beside its unsettled first (`askWithDuplicate`
  // in plugin/index.ts) — shipped behaviour the settle wait neither starts nor stops.
  // What the limit must guarantee is the turn's return and the single commit below.
  check("wait limit: the turn returns while the summary call is still pending", s.model.pendingCount() >= 1, `calls ${s.model.calls}, pending ${s.model.pendingCount()}`)
  const waits = settleWaits(s.events)
  check("wait limit: the capped wait is logged unsettled", waits.length === 1 && waits[0]?.settled === false, JSON.stringify(waits))
  s.model.answer("Two early rows condensed.")
  await s.deps.detached?.running.get("ses_settle")?.done
  check("wait limit: the running call still commits once afterwards", s.backend.commits === 1, `commits ${s.backend.commits}`)
}

// ---------------------------------------------------------------------------
// 5. Limit off: no settle wait at all — never an unbounded wait for a settle.
// ---------------------------------------------------------------------------
{
  const s = await secondTurn(ON, "limit-off", 0)
  check("wait limit off: the arriving turn does not wait to settle", s.waitedBeforeAnswer === false)
  s.model.answer("Two early rows condensed.")
  await s.turn
  await s.deps.detached?.running.get("ses_settle")?.done
  check("wait limit off: no settle wait is logged", settleWaits(s.events).length === 0)
}

// ---------------------------------------------------------------------------
// 6. Agentic tool loop: earlier non-user turns do not inflate the arriving step.
// ---------------------------------------------------------------------------
{
  const toolLoop = (lastText: string) => [
    user("u1", "start"),
    { id: "a1", role: "assistant", content: [{ type: "text", text: body }] },
    { id: "t1", role: "tool", content: [{ type: "text", text: body }] },
    { id: "a2", role: "assistant", content: [{ type: "text", text: "ok" }] },
    { id: "t2", role: "tool", content: [{ type: "text", text: lastText }] },
  ]
  const runLoop = async (label: string, lastText: string) => {
    const model = scriptedModel()
    const backend = daemon()
    const { deps, events } = harness(label, ON, backend, model, 60_000)
    await handleContext(deps, event(FITS(), "ses_settle"))
    await settle()
    let returned = false
    const turn = handleContext(deps, event(toolLoop(lastText), "ses_settle")).then(() => {
      returned = true
    })
    await settle()
    const waited = !returned
    model.answer("Two early rows condensed.")
    await turn
    await deps.detached?.running.get("ses_settle")?.done
    return { waited, waits: settleWaits(events) }
  }
  const small = await runLoop("loop-small", "tiny")
  check("tool loop with tiny trailing result: does not settle-wait on prior history", small.waited === false && small.waits.length === 0, JSON.stringify(small))
  const large = await runLoop("loop-large", body)
  check("tool loop with large trailing result: does settle-wait", large.waited === true && large.waits.length === 1 && large.waits[0]?.settled === true, JSON.stringify(large))
}

check("no unhandled rejection in any settle-wait scenario", unhandled === 0, `${unhandled}`)

console.log(failures === 0 ? "all settle-wait checks passed" : `${failures} settle-wait check(s) failed`)
process.exit(failures === 0 ? 0 : 1)
