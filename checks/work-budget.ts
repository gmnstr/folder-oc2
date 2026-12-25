// Work-budget invariants for `plugin/index.ts` — phase 2 slice c.
//
// Run: bun checks/work-budget.ts
//
// The turn's `turn_work_budget_ms` bounds the time the turn itself spends between
// moves. Time spent waiting on a summary worker the turn already started is the
// worker's work, not turn spend, and once a move is committed the turn may still
// continue while it is closer to the target window. A stalled over-budget turn
// still stops `not_converged` at the budget, and the loop remains bounded by
// `maxMoves` (`over_budget`). Every scenario uses a fake `Date.now` clock so the
// timing is deterministic and no real sleeps are involved.

import { readFileSync } from "node:fs"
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

const { handleContext, measure, parseSettings } = (await import("../plugin/index.ts")) as {
  handleContext(deps: any, event: any): Promise<void>
  measure(messages: ReadonlyArray<unknown>): { chars: number; tokens: number; messages: number }
  parseSettings(value: unknown): any
}

const CANONICAL = JSON.parse(readFileSync(join(import.meta.dir, "..", "project", "settings-v3.json"), "utf8"))

const KEY = "anthropic/claude-opus-4-6"
const SMALL_MODEL = { providerID: "anthropic", id: "claude-opus-4-6", limit: { context: 4_000, output: 1_024 } }
// Shrunk around the numbers under test: `inputBudget` is 2,464 message tokens,
// which a 12,000-character row exceeds and three one-summary projections do not.
const SMALL_OVERRIDES = { output_reserve_floor: 1_024, admission_margin: 512, output_floor_tokens: 512 }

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

function assistant(id: string, text: string) {
  return { id, role: "assistant", content: [{ type: "text", text }] }
}

function rowsOf(messages: ReadonlyArray<any>) {
  return messages.map((message) => ({ id: message.id, type: message.role === "assistant" ? "assistant" : "user", raw: message }))
}

const FOLD_OK = { version: 2, ok: true, verb: "commit", applied: true }
const ABANDON_OK = { version: 2, ok: true, verb: "abandon", dropped: true }

let now = 1_000_000
const realNow = Date.now
Date.now = () => now
const resetClock = () => {
  now = 1_000_000
}

interface World {
  settings: any
  model: any
  messages: any[]
  syncs?: any[]
  generateFn?: (args: any) => Promise<any>
  commitFn?: (request: any) => any
  syncFn?: (request: any, index: number) => any
  store?: Map<string, any>
  rows?: any[]
}

interface Outcome {
  ok: boolean
  refusal?: any
  error?: string
  event: any
  syncRequests: any[]
  commitRequests: any[]
  abandonRequests: any[]
  events: any[]
  generateCalls: number
}

async function attempt(world: World, sessionID: string): Promise<Outcome> {
  const syncRequests: any[] = []
  const commitRequests: any[] = []
  const abandonRequests: any[] = []
  const events: any[] = []
  let generateCalls = 0
  const deps = {
    events: {
      append(kind: string, session: string, detail: Record<string, unknown>) {
        events.push({ kind, session, detail: clone(detail) })
      },
      status: () => ({ path: "", seq: events.length, failed: 0 }),
    },
    backend: {
      async call(request: any) {
        if (request.verb === "commit") {
          commitRequests.push(clone(request))
          if (world.commitFn) return world.commitFn(request)
          return clone(FOLD_OK)
        }
        if (request.verb === "abandon") {
          abandonRequests.push(clone(request))
          return clone(ABANDON_OK)
        }
        syncRequests.push(clone(request))
        const index = syncRequests.length - 1
        if (world.syncFn) return world.syncFn(request, index)
        const next = world.syncs?.shift()
        if (next === undefined) throw new Error("the check scripted no further sync reply")
        return clone(next)
      },
    },
    ctx: {
      session: { context: async () => rowsOf(world.rows ?? world.messages) },
      generate: {
        text: async (args: any) => {
          generateCalls++
          return world.generateFn ? world.generateFn(args) : { text: "condensed record" }
        },
      },
    },
    options: {},
    windows: new Map([[KEY, world.model.limit.context]]),
    settings: world.settings,
    requests: new Map(),
    unresolved: (world.store ??= new Map()),
    enabled: true,
  }
  const event = {
    sessionID,
    model: world.model,
    messages: clone(world.messages),
    options: { maxTokens: 1_024 },
    system: null,
    tools: null,
  }
  const before = JSON.stringify(world.messages)
  try {
    await handleContext(deps, event)
    if (JSON.stringify(world.messages) !== before) {
      check(`(harness) ${sessionID}: the shim did not mutate the host's array in place`, false)
    }
    return { ok: true, event, syncRequests, commitRequests, abandonRequests, events, generateCalls }
  } catch (error) {
    const refusal = error as any
    return {
      ok: false,
      refusal,
      error: String(refusal?.message ?? refusal),
      event,
      syncRequests,
      commitRequests,
      abandonRequests,
      events,
      generateCalls,
    }
  }
}

try {
  // -------------------------------------------------------------------------
  // B1 — the recorded fault: 3 summary worker waits of 40 s each cross the
  // 90 s budget, every move committed, and the request is at target (deficit 0).
  // A turn that counts worker wait as its own spend refuses `not_converged`.
  // -------------------------------------------------------------------------
  {
    resetClock()
    const messages = [user("u1", "x".repeat(12_000)), user("u2", "y".repeat(12_000)), user("u3", "z".repeat(12_000)), assistant("a1", "noted")]
    const projection = [
      { kind: "summary", block: 1, at: "u1", covers: ["u1"], text: "First condensed." },
      { kind: "summary", block: 2, at: "u2", covers: ["u2"], text: "Second condensed." },
      { kind: "summary", block: 3, at: "u3", covers: ["u3"], text: "Third condensed." },
      { kind: "message", id: "a1" },
    ]
    const world: World = {
      settings: policy({ ...SMALL_OVERRIDES, turn_work_budget_ms: 90_000 }),
      model: SMALL_MODEL,
      messages,
      syncFn: (request, index) => {
        if (index < 3) {
          const id = ["u1", "u2", "u3"][index]
          return {
            version: 2,
            ok: true,
            verb: "sync",
            state: "over",
            tokens: Number(request.target_tokens),
            moves: [{ kind: "fold", span: [id] }],
            fold: { token: `f${index + 1}`, sources: [id], span: [id], prompt: "Condense one row." },
          }
        }
        return { version: 2, ok: true, verb: "sync", state: "within", tokens: 400, moves: [], projection, terminal: { kind: "within" } }
      },
      // Each summary worker takes 40 s: 3 x 40 s = 120 s of worker time across
      // a 90 s turn budget. Local deficit is zero on every fold reply.
      generateFn: async () => {
        now += 40_000
        return { text: "condensed record" }
      },
    }
    const run = await attempt(world, "ses_wb_worker")
    check("B1: three folds committed before the third worker wait", run.commitRequests.length === 3, `${run.commitRequests.length} commit(s)`)
    check("B1: worker wait does not spend the turn budget, so the turn is admitted", run.ok, run.ok ? "" : run.error)
    check("B1: the admitted projection is the fourth sync reply", run.syncRequests.length === 4 && run.event.messages.some((m: any) => JSON.stringify(m).includes("Third condensed.")), `${run.syncRequests.length} sync(s)`)
    check("B1: the admitted array fits the target", measure(run.event.messages).tokens <= Number(run.syncRequests[0]?.target_tokens ?? 0), `${measure(run.event.messages).tokens} tokens`)
    const admitted = run.events.filter((entry) => entry.kind === "admission")
    check("B1: the admission record reports the worker time the turn waited", admitted.length === 1 && admitted[0]?.detail?.blocked_ms === 120_000, JSON.stringify(admitted.map((entry) => entry.detail?.blocked_ms)))
  }

  // -------------------------------------------------------------------------
  // B2 — deadline crossed by active sync time while deficit > 0 but strictly
  // closer than the turn's previous distance. Negative control: a loop that
  // refuses purely on elapsed clock stops after sync 2.
  // -------------------------------------------------------------------------
  {
    resetClock()
    const messages = [user("u1", "x".repeat(12_000)), assistant("a1", "noted")]
    const projection = [
      { kind: "summary", block: 1, at: "u1", covers: ["u1"], text: "Condensed." },
      { kind: "message", id: "a1" },
    ]
    const world: World = {
      settings: policy({ ...SMALL_OVERRIDES, turn_work_budget_ms: 1_000 }),
      model: SMALL_MODEL,
      messages,
      syncFn: (request, index) => {
        const target = Number(request.target_tokens)
        if (index === 0) {
          return {
            version: 2,
            ok: true,
            verb: "sync",
            state: "over",
            tokens: target + 5_000,
            moves: [{ kind: "fold", span: ["u1"] }],
            fold: { token: "f1", sources: ["u1"], span: ["u1"], prompt: "Condense." },
          }
        }
        if (index === 1) {
          now += 1_500 // active daemon sync time crosses the 1,000 ms budget
          return { version: 2, ok: true, verb: "sync", state: "over", tokens: target + 1_000, moves: [], projection: [] }
        }
        return { version: 2, ok: true, verb: "sync", state: "within", tokens: 400, moves: [], projection, terminal: { kind: "within" } }
      },
    }
    const run = await attempt(world, "ses_wb_closer")
    check("B2: committed move then a strictly closer over-target reply continues", run.ok && run.syncRequests.length === 3, run.ok ? `${run.syncRequests.length} sync(s)` : run.error)
    check("B2: the turn admits the final fitting projection", JSON.stringify(run.event.messages).includes("Condensed."), `${run.event.messages.length} message(s)`)
    check("B2: the closer reply carried a positive deficit", run.syncRequests.length >= 2 && run.syncRequests[1].deficit > 0, String(run.syncRequests[1]?.deficit))
  }

  // -------------------------------------------------------------------------
  // B3 — genuinely stalled over-target turn with no commit and no closer
  // deficit: the budget still stops it `not_converged`, with bounded syncs.
  // -------------------------------------------------------------------------
  {
    resetClock()
    const messages = [user("u1", "x".repeat(12_000)), assistant("a1", "noted")]
    const world: World = {
      settings: policy({ ...SMALL_OVERRIDES, turn_work_budget_ms: 1_000 }),
      model: SMALL_MODEL,
      messages,
      syncFn: (request, index) => {
        now += 1_500
        return { version: 2, ok: true, verb: "sync", state: "over", tokens: Number(request.target_tokens) + 5_000, moves: [], projection: [] }
      },
    }
    const run = await attempt(world, "ses_wb_stalled")
    check("B3: a stalled over-target turn is stopped not_converged", !run.ok && run.refusal?.code === "not_converged", String(run.refusal?.code ?? "admitted"))
    check("B3: no committed progress is claimed", run.refusal?.evidence?.progress?.commits === 0, JSON.stringify(run.refusal?.evidence?.progress))
    check("B3: the remaining deficit is positive", Number(run.refusal?.evidence?.remaining?.deficit) > 0, String(run.refusal?.evidence?.remaining?.deficit))
    check("B3: the stop is bounded to one sync, not a loop", run.syncRequests.length === 1, `${run.syncRequests.length} sync(s)`)
    check("B3: nothing was admitted", JSON.stringify(run.event.messages) === JSON.stringify(messages))
  }

  // -------------------------------------------------------------------------
  // B4 — a committed move lets the turn continue once past the deadline, but
  // if the next reply makes no progress the turn still stops `not_converged`
  // rather than looping forever.
  // -------------------------------------------------------------------------
  {
    resetClock()
    const messages = [user("u1", "x".repeat(12_000)), assistant("a1", "noted")]
    const world: World = {
      settings: policy({ ...SMALL_OVERRIDES, turn_work_budget_ms: 100 }),
      model: SMALL_MODEL,
      messages,
      syncFn: (request, index) => {
        if (index === 0) {
          now += 150 // first sync spends the whole budget
          return {
            version: 2,
            ok: true,
            verb: "sync",
            state: "over",
            tokens: Number(request.target_tokens) + 5_000,
            moves: [{ kind: "fold", span: ["u1"] }],
            fold: { token: "f1", sources: ["u1"], span: ["u1"], prompt: "Condense." },
          }
        }
        return { version: 2, ok: true, verb: "sync", state: "over", tokens: Number(request.target_tokens) + 5_000, moves: [], projection: [] }
      },
    }
    const run = await attempt(world, "ses_wb_commit_then_stall")
    check("B4: the committed fold continues to one more sync", run.syncRequests.length === 2, `${run.syncRequests.length} sync(s)`)
    check("B4: the follow-up reply with no progress stops not_converged", !run.ok && run.refusal?.code === "not_converged", String(run.refusal?.code ?? "admitted"))
    check("B4: the refusal reports the committed move", run.refusal?.evidence?.progress?.commits === 1, JSON.stringify(run.refusal?.evidence?.progress))
  }

  // -------------------------------------------------------------------------
  // B5 — closer deficits are bounded by `maxMoves`: the deadline guard must not
  // turn a shrinking sequence into an unbounded loop, and the backstop still
  // refuses `over_budget`, never `not_converged`.
  // -------------------------------------------------------------------------
  {
    resetClock()
    const messages = [user("u1", "x".repeat(12_000)), assistant("a1", "noted")]
    const world: World = {
      settings: policy({ ...SMALL_OVERRIDES, turn_work_budget_ms: 1_000_000, max_folds_per_turn: 1 }),
      model: SMALL_MODEL,
      messages,
      syncFn: (request, index) => {
        if (index >= 1) now += 1_500_000 // expire the deadline after the baseline reply
        return { version: 2, ok: true, verb: "sync", state: "over", tokens: Number(request.target_tokens) + (100 - index), moves: [], projection: [] }
      },
    }
    const expected = 1 + messages.length + 8
    const run = await attempt(world, "ses_wb_bounded")
    check("B5: a shrinking sequence ends at maxMoves as over_budget", !run.ok && run.refusal?.code === "over_budget", String(run.refusal?.code ?? "admitted"))
    check("B5: the loop stopped exactly at the backstop", run.syncRequests.length === expected, `${run.syncRequests.length} of ${expected} sync(s)`)
    check("B5: nothing was admitted", JSON.stringify(run.event.messages) === JSON.stringify(messages))
  }

  // -------------------------------------------------------------------------
  // B6 — exhaust non-fatal degradation before refusing: a daemon-offered
  // model-free move after active time crossed the budget is still taken once,
  // and when it converges the turn admits instead of refusing `not_converged`.
  // -------------------------------------------------------------------------
  {
    resetClock()
    const messages = [user("u1", "x".repeat(12_000)), assistant("a1", "noted")]
    const projection = [
      { kind: "summary", block: 1, at: "u1", covers: ["u1"], text: "Condensed." },
      { kind: "message", id: "a1" },
    ]
    const world: World = {
      settings: policy({ ...SMALL_OVERRIDES, turn_work_budget_ms: 100 }),
      model: SMALL_MODEL,
      messages,
      syncFn: (request, index) => {
        if (index === 0) {
          now += 150
          return {
            version: 2,
            ok: true,
            verb: "sync",
            state: "over",
            tokens: Number(request.target_tokens) + 5_000,
            moves: [{ kind: "digest", reasons: ["over_budget"] }],
            projection: [],
          }
        }
        return { version: 2, ok: true, verb: "sync", state: "within", tokens: 400, moves: [], projection, terminal: { kind: "within" } }
      },
    }
    const run = await attempt(world, "ses_wb_degrade")
    check("B6: the offered model-free move is taken before refusal", run.ok && run.syncRequests.length === 2, run.ok ? `${run.syncRequests.length} sync(s)` : run.error)
    check("B6: the turn admits the converged projection", JSON.stringify(run.event.messages).includes("Condensed."), `${run.event.messages.length} message(s)`)
  }

  // -------------------------------------------------------------------------
  // B7 — after a commit the request fits: the turn dispatches and starts no
  // further blocking fold, even when the fitting reply also offers one.
  // Negative control: the old accepting arm bought the offered fold inline,
  // spending another summary call before the turn could send.
  // -------------------------------------------------------------------------
  {
    resetClock()
    const messages = [user("u1", "x".repeat(12_000)), user("u2", "y".repeat(12_000)), assistant("a1", "noted")]
    const projection = [
      { kind: "summary", block: 1, at: "u1", covers: ["u1", "u2"], text: "Both condensed." },
      { kind: "message", id: "a1" },
    ]
    const world: World = {
      settings: policy({ ...SMALL_OVERRIDES, turn_work_budget_ms: 90_000 }),
      model: SMALL_MODEL,
      messages,
      syncFn: (request, index) => {
        if (index === 0) {
          return {
            version: 2,
            ok: true,
            verb: "sync",
            state: "over",
            tokens: Number(request.target_tokens) + 5_000,
            moves: [{ kind: "fold", span: ["u1", "u2"] }],
            fold: { token: "f1", sources: ["u1", "u2"], span: ["u1", "u2"], prompt: "Condense both." },
          }
        }
        return {
          version: 2,
          ok: true,
          verb: "sync",
          state: "within",
          tokens: 400,
          moves: [{ kind: "fold", span: ["a1"] }],
          projection,
          terminal: { kind: "within" },
          fold: { token: "f2", sources: ["a1"], span: ["a1"], prompt: "Condense a1." },
        }
      },
      generateFn: async () => {
        now += 40_000 // the first committed fold's worker time is excluded from the active budget; a second would block 40 s more
        return { text: "condensed record" }
      },
    }
    const run = await attempt(world, "ses_wb_fit_no_fold")
    check("B7: the fitting reply is admitted without waiting on another fold", run.ok, run.ok ? "" : run.error)
    check("B7: only the first committed fold called the summariser", run.generateCalls === 1, `${run.generateCalls} generate call(s)`)
    check("B7: the turn sent the second reply without another sync", run.syncRequests.length === 2, `${run.syncRequests.length} sync(s)`)
    check("B7: the fitting projection is what the host sends", JSON.stringify(run.event.messages).includes("Both condensed."), `${run.event.messages.length} message(s)`)
    const admitted = run.events.filter((entry) => entry.kind === "admission")
    check("B7: admission evidence reports the 40 s worker wait", admitted.length === 1 && admitted[0]?.detail?.blocked_ms === 40_000, JSON.stringify(admitted.map((entry) => entry.detail?.blocked_ms)))
  }

  // -------------------------------------------------------------------------
  // B8 — the probe shape: three committed summaries spend 120 s of worker
  // time on a loose budget, the daemon keeps answering over target with no
  // move, and the repeat guard ends the turn `over_budget`. The refusal must
  // still report the blocked time the admission accumulated.
  // -------------------------------------------------------------------------
  {
    resetClock()
    const messages = [user("u1", "x".repeat(12_000)), user("u2", "y".repeat(12_000)), user("u3", "z".repeat(12_000)), assistant("a1", "noted")]
    const world: World = {
      settings: policy({ ...SMALL_OVERRIDES, turn_work_budget_ms: 1_000_000 }),
      model: SMALL_MODEL,
      messages,
      syncFn: (request, index) => {
        const target = Number(request.target_tokens)
        if (index < 3) {
          const id = ["u1", "u2", "u3"][index]
          return {
            version: 2,
            ok: true,
            verb: "sync",
            state: "over",
            tokens: target + 5_000,
            moves: [{ kind: "fold", span: [id] }],
            fold: { token: `f${index + 1}`, sources: [id], span: [id], prompt: "Condense one row." },
          }
        }
        // The same over-target answer twice: the repeat guard ends the turn.
        return { version: 2, ok: true, verb: "sync", state: "over", tokens: target + 5_000, moves: [], projection: [] }
      },
      generateFn: async () => {
        now += 40_000
        return { text: "condensed record" }
      },
    }
    const run = await attempt(world, "ses_wb_over_budget")
    check("B8: three summaries were committed before the refusal", run.commitRequests.length === 3, `${run.commitRequests.length} commit(s)`)
    check("B8: the repeated over-target reply refuses over_budget", !run.ok && run.refusal?.code === "over_budget", String(run.refusal?.code ?? "admitted"))
    check(
      "B8: the over_budget refusal reports the accumulated worker wait",
      run.refusal?.evidence?.blocked_ms === 120_000,
      JSON.stringify(run.refusal?.evidence?.blocked_ms ?? null),
    )
    const refused = run.events.filter((entry) => entry.kind === "refusal")
    check(
      "B8: the refusal event reports the accumulated worker wait",
      refused.length === 1 && refused[0]?.detail?.blocked_ms === 120_000,
      JSON.stringify(refused.map((entry) => entry.detail?.blocked_ms)),
    )
    check(
      "B8: the refusal keeps the progress evidence it already carried",
      run.refusal?.evidence?.progress?.commits === 3 && Array.isArray(run.refusal?.evidence?.offered),
      JSON.stringify({ progress: run.refusal?.evidence?.progress ?? null, offered: Array.isArray(run.refusal?.evidence?.offered) }),
    )
  }

  // -------------------------------------------------------------------------
  // B9 — a commit asked after a 40 s worker wait ends unresolved: the
  // commit_unresolved refusal must carry the blocked time too, not null.
  // -------------------------------------------------------------------------
  {
    resetClock()
    const messages = [user("u1", "x".repeat(12_000)), assistant("a1", "noted")]
    const world: World = {
      settings: policy({ ...SMALL_OVERRIDES, turn_work_budget_ms: 90_000 }),
      model: SMALL_MODEL,
      messages,
      syncFn: (request, index) => {
        if (index === 0) {
          return {
            version: 2,
            ok: true,
            verb: "sync",
            state: "over",
            tokens: Number(request.target_tokens) + 5_000,
            moves: [{ kind: "fold", span: ["u1"] }],
            fold: { token: "f1", sources: ["u1"], span: ["u1"], prompt: "Condense one row." },
          }
        }
        throw new Error("unexpected additional sync")
      },
      generateFn: async () => {
        now += 40_000
        return { text: "condensed record" }
      },
      commitFn: () => {
        throw new Error("the backend did not answer within 120000ms")
      },
    }
    const run = await attempt(world, "ses_wb_commit_unresolved")
    check("B9: the fold's worker was waited on once", run.generateCalls === 1, `${run.generateCalls} generate call(s)`)
    check("B9: the lost commit refuses commit_unresolved", !run.ok && run.refusal?.code === "commit_unresolved", String(run.refusal?.code ?? "admitted"))
    check(
      "B9: the commit_unresolved refusal reports the worker wait",
      run.refusal?.evidence?.blocked_ms === 40_000,
      JSON.stringify(run.refusal?.evidence?.blocked_ms ?? null),
    )
    const refused = run.events.filter((entry) => entry.kind === "refusal")
    check(
      "B9: the refusal event reports the worker wait",
      refused.length === 1 && refused[0]?.detail?.blocked_ms === 40_000,
      JSON.stringify(refused.map((entry) => entry.detail?.blocked_ms)),
    )
    check(
      "B9: the refusal keeps the fold evidence it already carried",
      run.refusal?.evidence?.fold_token === "f1" && run.refusal?.evidence?.code === "no_reply",
      JSON.stringify({ fold_token: run.refusal?.evidence?.fold_token ?? null, code: run.refusal?.evidence?.code ?? null }),
    )
  }
} finally {
  Date.now = realNow
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
