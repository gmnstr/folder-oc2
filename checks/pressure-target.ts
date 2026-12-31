// Pressure-band checks for `plugin/index.ts` — `target_tokens` is the band, not the
// admission ceiling.
//
// Run: bun checks/pressure-target.ts
//
// The defect these pin: `settings.max_context_pressure` was parsed and then never
// read by the shim, so the wire's `target_tokens` was the *admission* budget — the
// estimate at which the request would be refused. The daemon treats
// `tokens <= target_tokens` as `within` and only offers a fold when the projection
// is over the target, so it stopped folding as soon as the projection fitted the
// window at all. A live session on the 4203 server made it visible: window
// 1,048,576 with `max_context_pressure: 0.1` — a band at 104,858, against an
// admission budget of 1,027,743 — and folds that landed at 128,543, 150,809,
// 186,063 and 217,722 tokens, every one of them a real fold, every one answered
// `within`.
//
// Each scenario names the observation that fails on a shim which states the
// admission budget: the fixture always sits *between* the band and the ceiling, so a
// `within` reply and no fold is exactly what the old target produced.

import { readFileSync } from "node:fs"
import { join } from "node:path"
import { inputBudget } from "../plugin/admission.ts"

Bun.plugin({
  name: "stub-opencode-plugin",
  setup(build) {
    build.module("@opencode/plugin", () => ({
      loader: "object",
      exports: { Plugin: { define: (spec: unknown) => spec } },
    }))
  },
})

const { handleContext, measure, parseSettings } = (await import("../plugin/index.ts")) as {
  handleContext(deps: any, event: any): Promise<void>
  measure(messages: ReadonlyArray<unknown>): { chars: number; tokens: number; messages: number }
  parseSettings(value: unknown): any
}

const CANONICAL = JSON.parse(readFileSync(join(import.meta.dir, "..", "project", "settings-v3.json"), "utf8"))

const KEY = "anthropic/claude-opus-4-6"
// The live session's shape, shrunk to one model: a 200,000-token window with a
// 32,000-token answer and the shipped 2,048 margin leaves a 165,952-token message
// budget, exactly as `checks/convergence.ts` computes it.
const MODEL = { providerID: "anthropic", id: "claude-opus-4-6", limit: { context: 200_000, output: 32_000 } }
const LIMIT = 200_000
const RESERVE = 32_000
const MARGIN = 2_048
const BUDGET = inputBudget({
  contextLimit: LIMIT,
  outputLimit: RESERVE,
  outputReserveFloor: RESERVE,
  admissionMargin: MARGIN,
  overheadTokens: 0,
})
// The live profile's band, an order of magnitude below the shipped 0.75 — the
// setting the operator actually run with when the folds above were measured.
const SHARE = 0.1
// The band's denominator is the *window*, not the admission budget: README calls
// `max_context_pressure` "the share of the window at which a projection is over
// budget". On the live session (window 1,048,576, share 0.1) that is 104,858 —
// against 102,774 if the share were taken of the 1,027,743 admission budget, and
// 99,012 of the effective input. Only the window figure is the contract.
const BAND = Math.floor(LIMIT * SHARE)

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

function policy(overrides: Record<string, unknown>): any {
  return parseSettings({ ...clone(CANONICAL), ...overrides })
}

function user(id: string, text: string) {
  return { id, role: "user", content: [{ type: "text", text }] }
}

function rowsOf(messages: ReadonlyArray<any>) {
  return messages.map((message) => ({ id: message.id, type: message.role === "assistant" ? "assistant" : "user", raw: message }))
}

const FOLD_OK = { version: 2, ok: true, verb: "commit", applied: true }

interface World {
  settings: any
  messages: any[]
  syncFn: (request: any, index: number) => any
}

async function attempt(world: World, sessionID: string, window: number = LIMIT, model: any = MODEL) {
  const syncRequests: any[] = []
  const commitRequests: any[] = []
  const deps = {
    backend: {
      async call(request: any) {
        if (request.verb === "commit") {
          commitRequests.push(clone(request))
          return clone(FOLD_OK)
        }
        if (request.verb === "abandon") return { version: 2, ok: true, verb: "abandon", dropped: true }
        syncRequests.push(clone(request))
        return clone(world.syncFn(request, syncRequests.length - 1))
      },
    },
    ctx: {
      session: { context: async () => rowsOf(world.messages) },
      generate: { text: async () => ({ text: "condensed record" }) },
    },
    options: {},
    windows: new Map([[KEY, window]]),
    settings: world.settings,
    requests: new Map(),
    unresolved: new Map(),
    enabled: true,
  }
  const event = {
    sessionID,
    model,
    messages: clone(world.messages),
    options: { maxTokens: 1_024 },
    system: null,
    tools: null,
  }
  try {
    await handleContext(deps, event)
    return { ok: true, refusal: undefined as any, error: "", event, syncRequests, commitRequests }
  } catch (error) {
    const refusal = error as any
    return { ok: false, refusal, error: String(refusal?.message ?? refusal), event, syncRequests, commitRequests }
  }
}

// ---------------------------------------------------------------------------
// P1 — a projection between the band and the ceiling is folded back inside the band.
//
// Fixture: three rows of 52,000 characters each (156,000 characters, ~39,000 daemon
// tokens). That is over the 16,595-token band and far under the 165,952-token
// admission budget — the exact region the old target called `within`.
//
// Negative control: with the admission budget on the wire the daemon answers the
// first sync `within` and offers no fold, so `commitRequests.length` is 0 and the
// admitted estimate stays ~39,000. Both assertions below fail on that shim.
// ---------------------------------------------------------------------------
{
  const body = "lorem ipsum dolor sit amet ".repeat(1_850) // 52,450 characters ≈ 13,112 daemon tokens
  const messages = [user("u1", body), user("u2", body), user("u3", body)]
  const projection = [
    { kind: "summary", block: 1, at: "u1", covers: ["u1", "u2", "u3"], text: "Three early rows condensed." },
  ]
  // A faithful stand-in for the daemon's one relevant rule: a projection is `over`
  // and a fold is offered only while it exceeds the `target_tokens` it was given.
  // That is what makes this scenario discriminating rather than scripted — a shim
  // stating the admission budget never sees `over` here and never buys the fold.
  const AFTER_FOLD = 620
  const world: World = {
    settings: policy({ max_context_pressure: SHARE }),
    messages,
    syncFn: (request, index) => {
      const tokens = index === 0 ? 39_336 : AFTER_FOLD
      if (tokens > Number(request.target_tokens)) {
        return {
          version: 2,
          ok: true,
          verb: "sync",
          state: "over",
          tokens,
          target_tokens: Number(request.target_tokens),
          moves: [{ kind: "fold", span: ["u1", "u2", "u3"] }],
          fold: { token: "f1", sources: ["u1", "u2", "u3"], span: ["u1", "u2", "u3"], prompt: "Condense the three rows." },
        }
      }
      // No block was ever committed at this point, so a real daemon has nothing to
      // project: the array leaves as the host sent it.
      return { version: 2, ok: true, verb: "sync", state: "within", tokens, target_tokens: Number(request.target_tokens), moves: [], ...(index === 0 ? {} : { projection }), terminal: { kind: "within" } }
    },
  }
  const raw = measure(messages)
  check("P1 fixture: the array is over the band and under the admission budget", raw.tokens > BAND && raw.tokens < BUDGET, `${raw.tokens} tokens, band ${BAND}, budget ${BUDGET}`)
  const run = await attempt(world, "ses_pressure")
  check("P1: the turn is admitted", run.ok, run.ok ? "" : run.error)
  check(
    "P1: the wire states the pressure band, not the admission budget",
    run.syncRequests.length === 2 && run.syncRequests.every((request) => request.target_tokens === BAND),
    run.syncRequests.map((request) => String(request.target_tokens)).join(",") + ` (band ${BAND}, budget ${BUDGET})`,
  )
  check(
    "P1: the control holds — the old target would have called this turn within",
    raw.tokens < BUDGET && raw.tokens > BAND,
    `${raw.tokens} < ${BUDGET} and > ${BAND}`,
  )
  check("P1: the offered fold was committed", run.commitRequests.length === 1, `${run.commitRequests.length} commit(s)`)
  check(
    "P1: the admitted projection is back inside the band",
    measure(run.event.messages).tokens <= BAND,
    `${measure(run.event.messages).tokens} <= ${BAND}`,
  )
  check("P1: nothing of the folded rows was dispatched", !JSON.stringify(run.event.messages).includes("lorem ipsum dolor"), `${run.event.messages.length} message(s)`)
}

// ---------------------------------------------------------------------------
// P2 — a turn already inside the band is not touched.
//
// Negative control: a shim that folds whenever it can would commit a fold here; the
// daemon offers none for a `within` reply, so this stays a check that the band does
// not make the shim purchase moves nobody asked for.
// ---------------------------------------------------------------------------
{
  const messages = [user("u1", "x".repeat(4_000))]
  const world: World = {
    settings: policy({ max_context_pressure: SHARE }),
    messages,
    syncFn: () => ({ version: 2, ok: true, verb: "sync", state: "within", tokens: 1_000, target_tokens: BAND, moves: [], projection: [{ kind: "message", id: "u1" }], terminal: { kind: "within" } }),
  }
  const run = await attempt(world, "ses_quiet")
  check("P2: an array inside the band is dispatched as it stands", run.ok && run.commitRequests.length === 0 && run.syncRequests.length === 1, `${run.syncRequests.length} sync(s), ${run.commitRequests.length} commit(s) ${run.error}`)
  check("P2: the array that leaves is the host's own", JSON.stringify(run.event.messages) === JSON.stringify(messages), "")
}

// ---------------------------------------------------------------------------
// P3 — the band is not reachable and the daemon says so: the turn is still admitted
// once the projection fits the admission budget, and the terminal is not turned into
// a refusal for a request that can go.
//
// Negative control: F2 is what this pins — a shim that refuses on a non-`within`
// terminal before measuring refuses here with `not_converged`/`benefit_below_floor`
// even though the projection below fits the window.
// ---------------------------------------------------------------------------
{
  const body = "y".repeat(60_000) // 60,000 characters ≈ 15,000 daemon tokens
  const messages = [user("u1", body), user("u2", "the row the fold leaves behind")]
  const projection = [
    { kind: "summary", block: 1, at: "u1", covers: ["u1"], text: "The first row, condensed." },
    { kind: "message", id: "u2" },
  ]
  const world: World = {
    settings: policy({ max_context_pressure: SHARE }),
    messages,
    syncFn: (_request, index) => {
      if (index === 0) {
        return {
          version: 2,
          ok: true,
          verb: "sync",
          state: "over",
          tokens: 30_000,
          target_tokens: BAND,
          moves: [{ kind: "fold", span: ["u1"] }],
          fold: { token: "f1", sources: ["u1"], span: ["u1"], prompt: "Condense the first row." },
        }
      }
      return {
        version: 2,
        ok: true,
        verb: "sync",
        state: "over",
        tokens: 15_000,
        target_tokens: BAND,
        moves: [],
        projection,
        terminal: { kind: "not_converged", reason: "benefit_below_floor" },
      }
    },
  }
  const run = await attempt(world, "ses_floor")
  check("P3: the turn is admitted once the projection fits, band or no band", run.ok, run.error)
  check("P3: the fold that got it there was committed", run.commitRequests.length === 1, `${run.commitRequests.length} commit(s)`)
  check("P3: the array that leaves is the projection", !JSON.stringify(run.event.messages).includes("yyyyyyyyyyyy"), `${run.event.messages.length} message(s)`)
  check("P3: the attempt still asked the daemon twice, not until it gave up", run.syncRequests.length === 2, `${run.syncRequests.length} sync(s)`)
}

// ---------------------------------------------------------------------------
// P4 — the band is a lower bound on the target, never a widening: a share small
// enough to round the band to nothing still yields a target of at least 1,
// and the array is still gated on the admission budget.
// ---------------------------------------------------------------------------
{
  const tiny = { providerID: "anthropic", id: "claude-opus-4-6", limit: { context: 20_000, output: 1_024 } }
  const messages = [user("u1", "z".repeat(2_000))]
  const world: World = {
    settings: policy({ max_context_pressure: 0.01, output_reserve_floor: 1_024, admission_margin: 512 }),
    messages,
    syncFn: () => ({ version: 2, ok: true, verb: "sync", state: "within", tokens: 500, target_tokens: 1, moves: [], projection: [{ kind: "message", id: "u1" }], terminal: { kind: "within" } }),
  }
  const run = await attempt(world, "ses_tiny", 20_000, tiny)
  // The window here comes from the model, so the check recomputes it the same way.
  const smallBudget = inputBudget({ contextLimit: 20_000, outputLimit: 1_024, outputReserveFloor: 1_024, admissionMargin: 512, overheadTokens: 0 })
  const smallBand = Math.max(1, Math.floor(20_000 * 0.01))
  check("P4: a one-percent share still leaves a defined target", run.ok && run.syncRequests.length === 1 && Number(run.syncRequests[0]?.target_tokens) === Math.min(smallBudget, smallBand), `${run.syncRequests[0]?.target_tokens} vs ${Math.min(smallBudget, smallBand)} (band ${smallBand}, budget ${smallBudget})`)
  check("P4: the target never exceeds the admission budget", Number(run.syncRequests[0]?.target_tokens) <= smallBudget, `${run.syncRequests[0]?.target_tokens} <= ${smallBudget}`)
}

console.log(failures === 0 ? "\nPASS" : `\nFAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
