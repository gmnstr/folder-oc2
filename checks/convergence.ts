// Convergence-loop checks for `plugin/index.ts` — plan C5, the loop and the
// emergency ladder.
//
// Run: bun checks/convergence.ts
//
// Every scenario drives `handleContext` against a scripted backend that speaks
// protocol v2 in process (the same shape `checks/settings.ts` uses for the shim's
// own decisions). Each one names the **negative control** it carries: the
// observation that would fail on a loop which did not implement the invariant, so a
// green line means the scenario could have gone red.
//
// C5, restated as what is checked here:
//
//   (a) every non-admitting attempt ends in progress, a terminal reason, or an
//       unresolved commit — never a quiet repetition;
//   (b) the work budget is the only source of `not_converged`, and it is read
//       *between* moves, so the first move of an attempt is always allowed;
//   (c) a fold whose commit was not answered is recorded, and the next attempt
//       reconciles it before preparing any move and before admitting anything;
//   (d) nothing is admitted on an unconfirmed projection: the array that leaves
//       this hook is the one that was measured;
//   (e) the emergency ladder's digest reason is the daemon's, reported and never
//       invented.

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
const WIDE_MODEL = { providerID: "anthropic", id: "claude-opus-4-6", limit: { context: 200_000, output: 32_000 } }

// Shrunk around the numbers under test, not around a real model: with a 4,000
// token window, a 1,024-token catalog output and these margins, `inputBudget` is
// 4,000 - 1,024 - 512 = 2,464 message tokens (~7,500 ASCII characters), which a
// 12,000-character row exceeds and a one-summary projection does not.
const SMALL_OVERRIDES = { output_reserve_floor: 1_024, admission_margin: 512, output_floor_tokens: 512 }

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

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

interface World {
  settings: any
  model: any
  messages: any[]
  /** Scripted sync replies, consumed in order. Omit when `syncFn` answers them. */
  syncs?: any[]
  generateFn?: (args: any) => Promise<any>
  /** When set, the commit reply is produced here instead of the default `FOLD_OK`. */
  commitFn?: (request: any) => any
  syncFn?: (request: any, index: number) => any
  /** The lost-commit store, shared across the attempts of one story. */
  store?: Map<string, any>
  /** What `ctx.session.context` returns, when it differs from `messages` — the
   * empty-history scenario needs rows that are absent while the request is not. */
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
  generateCalls: number
  events: Array<{ kind: string; session: string; detail: Record<string, unknown> }>
}

async function attempt(world: World, sessionID: string): Promise<Outcome> {
  const syncRequests: any[] = []
  const commitRequests: any[] = []
  const abandonRequests: any[] = []
  let generateCalls = 0
  const events: Outcome["events"] = []
  const deps = {
    events: {
      append(kind: string, session: string, detail: Record<string, unknown>) {
        events.push({ kind, session, detail: clone(detail) })
      },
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
    // A check injects the store so scenarios cannot leak into one another; a real
    // run falls back to the module-level map in `plugin/index.ts`. The same world
    // keeps its store across attempts, which is what lets one attempt inherit what
    // the previous one could not confirm.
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
    return { ok: true, event, syncRequests, commitRequests, abandonRequests, generateCalls, events }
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
      generateCalls,
      events,
    }
  } finally {
    // The host's own array is never the shim's to edit in place.
    if (JSON.stringify(world.messages) !== before) {
      check("(harness) the shim did not mutate the host's array in place", false)
    }
  }
}

// ---------------------------------------------------------------------------
// S1 — a 2 MiB history converges, and the total is bounded by the work budget.
//
// Negative control: this fixture's raw request measures ~700,000 tokens against a
// 165,952-token budget, so a loop that took fewer than three moves cannot admit it,
// and a loop that admitted the host's array fails the "no row body survives"
// assertion even though it returns without a refusal.
// ---------------------------------------------------------------------------
{
  const body = "lorem ipsum ".repeat(58_400) // 700,800 characters, three rows ≈ 2.1 MiB
  const messages = [user("u1", body), user("u2", body), user("u3", body), assistant("a1", "done")]
  const projection = [
    { kind: "summary", block: 1, at: "u1", covers: ["u1"], text: "Early rows condensed." },
    { kind: "summary", block: 2, at: "u2", covers: ["u2"], text: "Middle rows condensed." },
    { kind: "summary", block: 3, at: "u3", covers: ["u3"], text: "Late rows condensed." },
    { kind: "message", id: "a1" },
  ]
  const world: World = {
    settings: policy({}),
    model: WIDE_MODEL,
    messages,
    syncs: [
      { version: 2, ok: true, verb: "sync", state: "over", tokens: 700_000, target_tokens: 165_952, moves: [{ kind: "fold", span: ["u1"] }], fold: { token: "f1", sources: ["u1"], span: ["u1"], prompt: "Condense the first row." } },
      { version: 2, ok: true, verb: "sync", state: "over", tokens: 480_000, target_tokens: 165_952, moves: [{ kind: "fold", span: ["u2"] }], fold: { token: "f2", sources: ["u2"], span: ["u2"], prompt: "Condense the second row." } },
      { version: 2, ok: true, verb: "sync", state: "over", tokens: 260_000, target_tokens: 165_952, moves: [{ kind: "fold", span: ["u3"] }], fold: { token: "f3", sources: ["u3"], span: ["u3"], prompt: "Condense the third row." } },
      { version: 2, ok: true, verb: "sync", state: "within", tokens: 400, target_tokens: 165_952, estate_tokens: 400, moves: [], projection, terminal: { kind: "within" } },
    ],
  }
  const raw = measure(messages)
  check("S1 fixture: a 2 MiB history, and the raw request is far over the message budget", raw.chars > 2 * 1024 * 1024 && raw.tokens > 165_952 * 2, `${raw.chars} chars, ${raw.tokens} tokens`)
  const run = await attempt(world, "ses_converge")
  check("S1 converges: the turn is admitted", run.ok, run.ok ? "" : run.error)
  check("S1: three folds were committed for three spans", run.commitRequests.length === 3, `${run.commitRequests.length} commit(s)`)
  check("S1: the admitted array carries the projection, not the rows", !JSON.stringify(run.event.messages).includes("lorem ipsum lorem"), `${run.event.messages.length} message(s)`)
  check("S1: the admitted array measures inside the budget", measure(run.event.messages).tokens <= 165_952, `${measure(run.event.messages).tokens} tokens`)
  check(
    "S1: every sync carried the daemon's target and the shim's own measured deficit",
    run.syncRequests.length === 4 &&
      Number(run.syncRequests[0]?.target_tokens) > 100_000 &&
      run.syncRequests.every((request) => request.target_tokens === run.syncRequests[0].target_tokens) &&
      run.syncRequests[0].deficit === 0 &&
      run.syncRequests.slice(1).every((request) => request.deficit > 0),
    run.syncRequests.map((request) => `${request.target_tokens}/${request.deficit}`).join(","),
  )
  check(
    "S1: the admitted array fits the target the daemon was given",
    measure(run.event.messages).tokens <= Number(run.syncRequests[0].target_tokens),
    `${measure(run.event.messages).tokens} <= ${run.syncRequests[0].target_tokens}`,
  )
  check(
    "S1: the shim never sent its own projection back as rows",
    run.syncRequests.every((request) => request.rows.length === 4),
    run.syncRequests.map((request) => `${request.rows.length}`).join(","),
  )
}

// ---------------------------------------------------------------------------
// S2 — the summariser is unavailable: model-free moves are taken, then the
// terminal state is explicit and names the reason the daemon gave.
//
// Negative control: the fixture makes the summariser fail twice on two different
// spans. A loop that threw the model's own failure as the refusal fails the code
// assertion (it would not be `summariser_unavailable`), and a loop that retried one
// span after a failure would call the summariser three times, not two.
// ---------------------------------------------------------------------------
{
  const messages = [user("u1", "x".repeat(12_000)), assistant("a1", "noted")]
  const world: World = {
    settings: policy(SMALL_OVERRIDES),
    model: SMALL_MODEL,
    messages,
    syncFn: (_request, index) => {
      if (index === 0) return { version: 2, ok: true, verb: "sync", state: "over", moves: [{ kind: "fold", span: ["u1"] }], fold: { token: "f1", sources: ["u1"], span: ["u1"], prompt: "Condense row one." } }
      if (index === 1) return { version: 2, ok: true, verb: "sync", state: "over", moves: [{ kind: "digest", row: "u1", why: "necessity" }, { kind: "fold", span: ["a1"] }], fold: { token: "f2", sources: ["a1"], span: ["a1"], prompt: "Condense row two." } }
      return {
        version: 2,
        ok: true,
        verb: "sync",
        state: "over",
        moves: [{ kind: "digest", row: "u1", why: "necessity" }],
        terminal: { kind: "summariser_unavailable", error: "the summary model refused every span", span: ["a1"] },
      }
    },
    generateFn: async () => {
      throw new Error("the provider rejected the summary request")
    },
  }
  const run = await attempt(world, "ses_no_summariser")
  check("S2: the turn is refused rather than dispatched", !run.ok, run.ok ? "admitted" : "")
  check("S2: the refusal is the daemon's summariser terminal", run.refusal?.code === "summariser_unavailable", `${String(run.refusal?.code)} ${run.error ?? ""}`)
  check("S2: the terminal's own fields are reported", run.refusal?.evidence?.kind === "summariser_unavailable" && String(run.refusal?.evidence?.error).includes("refused every span"), JSON.stringify(run.refusal?.evidence?.error))
  check("S2: two model-free moves were taken between the failures", run.generateCalls === 2, `${run.generateCalls} generate call(s)`)
  check("S2: each failed fold was released, so none is left pending", run.abandonRequests.length === 2 && run.abandonRequests[0].fold === "f1" && run.abandonRequests[1].fold === "f2", run.abandonRequests.map((request) => request.fold).join(","))
  check("S2: the reason the daemon gave for the digest is reported", JSON.stringify(run.refusal?.evidence?.digests) === JSON.stringify(["necessity"]), JSON.stringify(run.refusal?.evidence?.digests))
  check("S2: nothing was sent", JSON.stringify(run.event.messages) === JSON.stringify(messages))
}

// ---------------------------------------------------------------------------
// S3 — a create/steal/recreate cycle: a projection naming a row this request no
// longer carries is refused whole, the host's array is not damaged, and the next
// attempt is clean because nothing was remembered.
//
// Negative control: attempt 1 must leave `event.messages` byte-identical to the
// host's array (a loop that materialised first and gated later fails), and attempt 2
// must reach the daemon again with a fresh projection (a loop that cached the
// rejected answer fails).
// ---------------------------------------------------------------------------
{
  const messages = [user("u1", "x".repeat(12_000)), assistant("a1", "noted")]
  let round = 0
  const world: World = {
    settings: policy(SMALL_OVERRIDES),
    model: SMALL_MODEL,
    messages,
    syncFn: (_request, index) => {
      round++
      if (round === 1) {
        // After the recreation the daemon still names the row the stolen session
        // owned; this request does not carry it.
        return {
          version: 2,
          ok: true,
          verb: "sync",
          state: "over",
          moves: [],
          projection: [{ kind: "message", id: "gone-after-recreate" }],
        }
      }
      if (round === 2) {
        // The next attempt asks again and gets a projection over rows that exist.
        return {
          version: 2,
          ok: true,
          verb: "sync",
          state: "within",
          moves: [],
          projection: [
            { kind: "summary", block: 1, at: "u1", covers: ["u1"], text: "Condensed." },
            { kind: "message", id: "a1" },
          ],
          terminal: { kind: "within" },
        }
      }
      throw new Error(`unexpected sync ${index} in round ${round}`)
    },
  }
  const first = await attempt(world, "ses_storm")
  check("S3: the unmaterialisable projection is refused, not dispatched", !first.ok && first.refusal?.code === "projection_invalid_over_budget", String(first.refusal?.code ?? "admitted"))
  check("S3: the refused attempt left the host's array untouched", JSON.stringify(first.event.messages) === JSON.stringify(messages))
  // Two separable facts, each asserted on its own: the refusal carries the size
  // verdict that refused it, and it carries no claim that the projection was
  // applied. `projectionApplied` is not an optional field this refusal may omit —
  // the plugin sets it only on a `host_invalid` refusal (plugin/index.ts:675), so
  // its absence here is the fact, asserted as an absence rather than as a
  // disjunct that the matching code alone would satisfy.
  const refusalEvidence = (first.refusal?.evidence ?? {}) as Record<string, unknown>
  check(
    "S3: the refusal carries the size verdict and no claim that the projection was applied",
    first.refusal?.code === "projection_invalid_over_budget" &&
      typeof refusalEvidence.deciding === "number" &&
      !("projectionApplied" in refusalEvidence),
    `code=${String(first.refusal?.code ?? "none")} deciding=${String(refusalEvidence.deciding)} ` +
      `keys=${Object.keys(refusalEvidence).join(",") || "none"}`,
  )
  const second = await attempt(world, "ses_storm")
  check("S3: the next attempt asks the daemon again", second.syncRequests.length === 1, `${second.syncRequests.length} sync(s)`)
  check("S3: the next attempt admits the fresh projection", second.ok && JSON.stringify(second.event.messages).includes("Condensed."), second.ok ? "" : second.error)
  check("S3: the request admitted carries the row that exists", JSON.stringify(second.event.messages).includes('"a1"'), "")
}

// ---------------------------------------------------------------------------
// S4a — time awaiting the summary worker is the worker's time, not the turn's
// spend: a 1 ms turn budget is not spent by a 5 ms summary call, so the committed
// move continues and the fitting projection that follows is admitted.
//
// The clock-expired stop itself is covered by `checks/work-budget.ts` (stalled
// over-target turn stops `not_converged`; committed work continues).
// ---------------------------------------------------------------------------
{
  const messages = [user("u1", "x".repeat(12_000)), assistant("a1", "noted")]
  const world: World = {
    settings: policy({ ...SMALL_OVERRIDES, turn_work_budget_ms: 1 }),
    model: SMALL_MODEL,
    messages,
    syncFn: (_request, index) => {
      if (index === 0) return { version: 2, ok: true, verb: "sync", state: "over", moves: [{ kind: "fold", span: ["u1"] }], fold: { token: "f1", sources: ["u1"], span: ["u1"], prompt: "Condense row one." } }
      // Committed progress, and the reply that follows it includes the fitting projection.
      return {
        version: 2,
        ok: true,
        verb: "sync",
        state: "within",
        moves: [],
        projection: [{ kind: "summary", block: 1, at: "u1", covers: ["u1"], text: "Condensed." }, { kind: "message", id: "a1" }],
      }
    },
    // The model call takes 5 ms of a 1 ms turn budget: wait time is excluded.
    generateFn: async () => {
      await sleep(5)
      return { text: "condensed record" }
    },
  }
  const run = await attempt(world, "ses_budget")
  check("S4a: the first move is always allowed, so one fold was committed", run.commitRequests.length === 1, `${run.commitRequests.length} commit(s)`)
  check("S4a: waiting on the summary worker does not spend the turn budget", run.ok, run.refusal?.code ?? run.error ?? "")
  check("S4a: the committed turn continues to the fitting projection", run.syncRequests.length === 2 && JSON.stringify(run.event.messages).includes("Condensed."), `${run.syncRequests.length} sync(s)`)
}

// ---------------------------------------------------------------------------
// S4b — a failed model move does not end the turn by itself: one model-free move
// is still taken, and it is what converges.
//
// Negative control: the same zero budget. A loop that checked the budget without
// the exemption refuses here; only the loop that takes the model-free move after an
// abandoned fold admits.
// ---------------------------------------------------------------------------
{
  const messages = [user("u1", "x".repeat(12_000)), assistant("a1", "noted")]
  const world: World = {
    settings: policy({ ...SMALL_OVERRIDES, turn_work_budget_ms: 1 }),
    model: SMALL_MODEL,
    messages,
    syncFn: (_request, index) => {
      if (index === 0) return { version: 2, ok: true, verb: "sync", state: "over", moves: [{ kind: "fold", span: ["u1"] }], fold: { token: "f1", sources: ["u1"], span: ["u1"], prompt: "Condense row one." } }
      // The digest the daemon took in the model-free move is what makes this fit.
      return {
        version: 2,
        ok: true,
        verb: "sync",
        state: "within",
        moves: [],
        projection: [{ kind: "summary", block: 1, at: "u1", covers: ["u1"], text: "Condensed." }, { kind: "message", id: "a1" }],
        terminal: { kind: "within" },
      }
    },
    generateFn: async () => {
      await sleep(5)
      throw new Error("the summariser timed out")
    },
  }
  const run = await attempt(world, "ses_grace")
  check("S4b: the failed fold was abandoned, not committed", run.commitRequests.length === 0 && run.abandonRequests.length === 1, `${run.commitRequests.length} commit(s), ${run.abandonRequests.length} abandon(s)`)
  check("S4b: one model-free move is taken after the model failure", run.syncRequests.length === 2, `${run.syncRequests.length} sync(s)`)
  check("S4b: the model-free move is what admits the request", run.ok && JSON.stringify(run.event.messages).includes("Condensed."), run.ok ? "" : run.error)
}

// ---------------------------------------------------------------------------
// S5 — the fold cap fires: the loop switches to model-free moves, and the reason
// the ladder's digest was taken is recorded rather than chosen here.
//
// Negative control: the fixture sends `why:"necessity"` on the only digest move and
// never `expedience`, and the cap is 1, so a loop that ignored the cap calls the
// summariser twice and a loop that invented a reason reports one the daemon never
// sent.
// ---------------------------------------------------------------------------
{
  const messages = [user("u1", "x".repeat(12_000)), assistant("a1", "noted")]
  const world: World = {
    settings: policy({ ...SMALL_OVERRIDES, max_folds_per_turn: 1 }),
    model: SMALL_MODEL,
    messages,
    syncFn: (_request, index) => {
      if (index === 0) return { version: 2, ok: true, verb: "sync", state: "over", moves: [{ kind: "fold", span: ["u1"] }], fold: { token: "f1", sources: ["u1"], span: ["u1"], prompt: "Condense row one." } }
      if (index === 1)
        return {
          version: 2,
          ok: true,
          verb: "sync",
          state: "over",
          moves: [{ kind: "digest", row: "u1", why: "necessity" }, { kind: "fold", span: ["a1"] }],
          fold: { token: "f2", sources: ["a1"], span: ["a1"], prompt: "Condense row two." },
        }
      // The ladder's last model-free move has been taken and nothing is left but
      // another model fold, which the cap forbids.
      return { version: 2, ok: true, verb: "sync", state: "over", moves: [{ kind: "fold", span: ["a1"] }], fold: { token: "f3", sources: ["a1"], span: ["a1"], prompt: "Condense row two." } }
    },
  }
  const run = await attempt(world, "ses_cap")
  check("S5: the cap is respected — the summariser runs once", run.generateCalls === 1, `${run.generateCalls} generate call(s)`)
  check("S5: the loop kept moving after the cap instead of stopping", run.syncRequests.length >= 3, `${run.syncRequests.length} sync(s)`)
  check("S5: the turn ends in a refusal, not an admission", !run.ok, run.ok ? "admitted" : "")
  check("S5: the refusal is not a fabricated terminal state", run.refusal?.code === "over_budget", String(run.refusal?.code))
  check("S5: the digest reason recorded is the daemon's", JSON.stringify(run.refusal?.evidence?.digests) === JSON.stringify(["necessity"]), JSON.stringify(run.refusal?.evidence?.digests))
  check("S5: no reason was invented for a move that carried none", !JSON.stringify(run.refusal?.evidence?.digests ?? []).includes("expedience"), JSON.stringify(run.refusal?.evidence?.digests))
}

// ---------------------------------------------------------------------------
// S6 — a commit whose reply is lost: the next attempt reconciles first.
// D1 permits the unchanged host array when reconciliation fails and the array
// fits with its answer floor. The token remains outstanding for a later sync.
//
// Negative control: attempt 2's first request must carry `fold_token`, and the same
// attempt with a reconciling answer that says the fold did *not* land must clear the
// record and re-sync without it. A loop that dropped the record (the code at HEAD
// 3d0fdd0) fails the first assertion; a loop that admitted before reconciling fails
// the second.
// ---------------------------------------------------------------------------
{
  const messages = [user("u1", "x".repeat(12_000)), assistant("a1", "noted")]
  const projection = [
    { kind: "summary", block: 1, at: "u1", covers: ["u1"], text: "Condensed." },
    { kind: "message", id: "a1" },
  ]
  const store = new Map<string, any>()
  const base = {
    settings: policy(SMALL_OVERRIDES),
    model: SMALL_MODEL,
    messages,
    store,
  }

  // A floor error is returned after the daemon has applied the commit. It must
  // retain the fold token and reconcile before proposing another span.
  const floorStore = new Map<string, any>()
  const floorFault: any = new Error("floor checkpoint failed after commit")
  floorFault.name = "DaemonError"
  floorFault.code = "floor"
  const floorAttempt = await attempt({
    ...base,
    store: floorStore,
    syncs: [{ version: 2, ok: true, verb: "sync", state: "over", moves: [{ kind: "fold", span: ["u1"] }], fold: { token: "f1", sources: ["u1"], span: ["u1", "u1"], prompt: "Condense row one." } }],
    commitFn: () => { throw floorFault },
  }, "ses_floor_applied")
  check("S6 floor: applied commit failure refuses as unresolved", !floorAttempt.ok && floorAttempt.refusal?.code === "commit_unresolved", String(floorAttempt.refusal?.code ?? "admitted"))
  const floorRetry = await attempt({
    ...base,
    store: floorStore,
    syncFn: (_request, index) => {
      if (index === 0) return { version: 2, ok: true, verb: "sync", state: "over", moves: [], reconciliation: { fold_token: "f1", applied: true }, projection }
      throw new Error("unexpected additional sync")
    },
  }, "ses_floor_applied")
  check("S6 floor: retry reconciles the original token first", floorRetry.syncRequests[0]?.fold_token === "f1", JSON.stringify(floorRetry.syncRequests[0]?.fold_token ?? null))

  // Attempt 1: the commit request never gets an answer.
  const first: World = {
    ...base,
    syncs: [{ version: 2, ok: true, verb: "sync", state: "over", moves: [{ kind: "fold", span: ["u1"] }], fold: { token: "f1", sources: ["u1"], span: ["u1", "u1"], prompt: "Condense row one." } }],
    commitFn: () => {
      throw new Error("the backend did not answer within 120000ms")
    },
  }
  const lost = await attempt(first, "ses_lost")
  check("S6: a commit with no reply refuses the turn", !lost.ok && lost.refusal?.code === "commit_unresolved", String(lost.refusal?.code ?? "admitted"))
  // v2 evidence: `span` is the covered row ids, `span_descriptor` the
  // `[first,last]` pair, `count` how many rows that is. All three are asserted so
  // a refusal that names the token but loses the coverage cannot pass.
  const lostEvidence = (lost.refusal?.evidence ?? {}) as {
    fold_token?: unknown
    span?: unknown
    span_descriptor?: unknown
    count?: unknown
  }
  check(
    "S6: the refusal names the token and the row it covered",
    lostEvidence.fold_token === "f1" &&
      Array.isArray(lostEvidence.span) &&
      lostEvidence.span.includes("u1") &&
      JSON.stringify(lostEvidence.span_descriptor) === JSON.stringify(["u1", "u1"]) &&
      lostEvidence.count === 1,
    JSON.stringify({ span: lostEvidence.span, span_descriptor: lostEvidence.span_descriptor, count: lostEvidence.count }),
  )
  check("S6: the lost attempt admitted nothing", JSON.stringify(lost.event.messages) === JSON.stringify(messages))

  // Attempt 2: the same session. The first request must be the reconciliation.
  const landed: World = {
    ...base,
    syncFn: (_request, index) => {
      if (index === 0)
        return {
          version: 2,
          ok: true,
          verb: "sync",
          state: "over",
          moves: [],
          reconciliation: { fold_token: "f1", applied: true },
          projection,
        }
      throw new Error("the check scripted no further sync reply")
    },
  }
  const reconciled = await attempt(landed, "ses_lost")
  check("S6: the next attempt's first request reconciles the lost fold", reconciled.syncRequests[0]?.fold_token === "f1", JSON.stringify(reconciled.syncRequests[0]?.fold_token ?? null))
  check("S6: no new move is prepared until the reconciliation is answered", reconciled.syncRequests.length === 1, `${reconciled.syncRequests.length} sync(s)`)
  check("S6: a confirmed fold is counted as the previous attempt's progress", reconciled.ok, reconciled.ok ? "" : reconciled.error)

  // Attempt 3: reconciliation says it did not land, so the record is cleared and the
  // loop asks again with no token in flight.
  const dropped: World = {
    ...base,
    syncFn: (_request, index) => {
      if (index === 0) return { version: 2, ok: true, verb: "sync", state: "over", moves: [], reconciliation: { fold_token: "f1", applied: false } }
      if (index === 1) return { version: 2, ok: true, verb: "sync", state: "over", moves: [{ kind: "fold", span: ["u1"] }], fold: { token: "f2", sources: ["u1"], span: ["u1", "u1"], prompt: "Condense row one." } }
      if (index === 2) return { version: 2, ok: true, verb: "sync", state: "within", moves: [], projection, terminal: { kind: "within" } }
      throw new Error("the check scripted no further sync reply")
    },
  }
  const replayed = await attempt(dropped, "ses_lost")
  check("S6: a fold that did not land is re-proposed, not replayed", replayed.syncRequests[1]?.fold_token === undefined, JSON.stringify(replayed.syncRequests[1]?.fold_token ?? null))
  check("S6: the retried span is proposed to the summariser again", replayed.commitRequests.length === 1 && replayed.commitRequests[0].fold === "f2", replayed.commitRequests.map((request) => request.fold).join(","))
  check("S6: the third attempt converges", replayed.ok && JSON.stringify(replayed.event.messages).includes("Condensed."), replayed.ok ? "" : replayed.error)

  // Attempt 4: a failed reconciling sync may dispatch only a fitting host
  // array. Record the deferred obligation and its cause without exposing the
  // backend error. An oversized control must still refuse and retain the token.
  const small = [user("u1", "hello"), assistant("a1", "noted")]
  store.set("ses_dark", { fold_token: "f9", span: ["u1"] })
  const dark: World = {
    ...base,
    messages: small,
    syncFn: () => {
      throw new Error("the backend exited with secret-fixture-reconcile")
    },
  }
  const unavailable = await attempt(dark, "ses_dark")
  check("S6: failed reconciliation dispatches a fitting host", unavailable.ok, unavailable.error ?? "")
  check("S6: the fitting host is dispatched unchanged", JSON.stringify(unavailable.event.messages) === JSON.stringify(small))
  check("S6: the failed sync requested the outstanding token", unavailable.syncRequests.length === 1 && unavailable.syncRequests[0]?.fold_token === "f9")
  check("S6: no new fold is prepared while reconciliation is unavailable", unavailable.generateCalls === 0 && unavailable.commitRequests.length === 0 && unavailable.abandonRequests.length === 0)
  const deferred = unavailable.events.find((event) => event.kind === "unmanaged" && event.session === "ses_dark" && event.detail.kind === "unreconciled_commit")
  check("S6: the deferred reconciliation records the token and dispatch", deferred?.detail.fold_token === "f9" && deferred?.detail.dispatch === "host" && deferred?.detail.code === "unavailable", JSON.stringify(deferred?.detail ?? null))
  check("S6: the deferred record excludes the untrusted error body", !JSON.stringify(unavailable.events).includes("secret-fixture-reconcile"))
  check("S6: the record survives the failed attempt", store.get("ses_dark")?.fold_token === "f9" && JSON.stringify(store.get("ses_dark")?.span) === JSON.stringify(["u1"]))
  const tooLarge = await attempt({ ...dark, messages }, "ses_dark")
  check("S6: an oversized host still refuses on failed reconciliation", !tooLarge.ok && tooLarge.refusal?.code === "daemon_unavailable_over_budget", String(tooLarge.refusal?.code ?? "admitted"))
  check("S6: the refusal retains token and outstanding evidence", tooLarge.refusal?.evidence?.outstanding === true && tooLarge.refusal?.evidence?.fold_token === "f9" && JSON.stringify(tooLarge.refusal?.evidence?.span) === JSON.stringify(["u1"]))
  check("S6: refusal excludes the untrusted error body", !String(tooLarge.refusal?.message ?? "").includes("secret-fixture-reconcile"))
  check("S6: refusal leaves the host and outstanding record unchanged", JSON.stringify(tooLarge.event.messages) === JSON.stringify(messages) && store.get("ses_dark")?.fold_token === "f9")
  const recovered = await attempt({
    ...dark,
    syncFn: () => ({ version: 2, ok: true, verb: "sync", state: "within", moves: [], reconciliation: { fold_token: "f9", applied: false }, projection: [{ kind: "message", id: "u1" }, { kind: "message", id: "a1" }], terminal: { kind: "within" } }),
  }, "ses_dark")
  check("S6: the next attempt reconciles the deferred token", recovered.syncRequests[0]?.fold_token === "f9" && recovered.ok && !store.has("ses_dark"), recovered.error ?? "")

}

// ---------------------------------------------------------------------------
// S7 — the same span proposed twice in one attempt is refused, not re-summarised.
//
// Negative control: the second reply proposes span `u1` again with a fresh token
// (`f2`), so a loop that only de-duplicates by fold token calls the summariser a
// second time (`generateCalls === 2`) and commits a second run over the same rows.
// ---------------------------------------------------------------------------
{
  const messages = [user("u1", "x".repeat(12_000)), assistant("a1", "noted")]
  const over = (token: string) => ({
    version: 2,
    ok: true,
    verb: "sync",
    state: "over",
    moves: [{ kind: "fold", span: ["u1"] }],
    fold: { token, sources: ["u1"], span: ["u1", "u1"], prompt: "Condense row one." },
  })
  const world: World = {
    settings: policy({ ...SMALL_OVERRIDES }),
    model: SMALL_MODEL,
    messages,
    syncFn: (_request, index) => over(index === 0 ? "f1" : "f2"),
  }
  const run = await attempt(world, "ses_span")
  check("S7: the span is summarised once, not once per proposal", run.generateCalls === 1, `${run.generateCalls} summariser call(s)`)
  check("S7: the repeat is refused over_budget", run.refusal?.code === "over_budget", String(run.refusal?.code ?? "admitted"))
  // v2 evidence: `span` is the covered row ids the repeat guard refused. That
  // guard (plugin/index.ts:1577-1582) names `span`; it does not carry the
  // `span_descriptor`/`count` pair the in-band commit refusal does.
  const runEvidence = (run.refusal?.evidence ?? {}) as { span?: unknown }
  check(
    "S7: the refusal names the span that was already moved",
    Array.isArray(runEvidence.span) && JSON.stringify(runEvidence.span) === JSON.stringify(["u1"]),
    JSON.stringify(runEvidence.span ?? null),
  )
  check("S7: the second proposal was not committed", run.commitRequests.length === 1, `${run.commitRequests.length} commit(s)`)
  check("S7: nothing was admitted on the unconfirmed projection", JSON.stringify(run.event.messages) === JSON.stringify(messages))
}

// ---------------------------------------------------------------------------
// S8 — a daemon that repeats the same answer without a move ends the turn.
//
// Negative control: every reply is the identical over/tokens/moves triple, so a
// loop without the repeat guard keeps syncing until the move backstop — this
// fixture would then report `syncRequests.length > 2` instead of refusing here.
// ---------------------------------------------------------------------------
{
  const messages = [user("u1", "x".repeat(12_000)), assistant("a1", "noted")]
  const same = { version: 2, ok: true, verb: "sync", state: "over", tokens: 20_000, moves: [], projection: [] }
  const world: World = {
    settings: policy({ ...SMALL_OVERRIDES }),
    model: SMALL_MODEL,
    messages,
    syncFn: () => clone(same),
  }
  const run = await attempt(world, "ses_repeat")
  check("S8: the repeated answer is refused over_budget", run.refusal?.code === "over_budget", String(run.refusal?.code ?? "admitted"))
  check("S8: exactly one repeat was tolerated before the refusal", run.syncRequests.length === 2, `${run.syncRequests.length} sync(s)`)
  check(
    "S8: the refusal says the daemon repeated itself",
    /repeated the same answer/.test(String(run.refusal?.message ?? "")),
    String(run.refusal?.message ?? "").slice(0, 80),
  )
  check("S8: the refusal reports the progress it made", run.refusal?.evidence?.progress?.commits === 0, JSON.stringify(run.refusal?.evidence?.progress))
}

// ---------------------------------------------------------------------------
// S9 — the fail-open path is narrowed to what it can actually prove.
//
// One control per condition, plus one negative just outside the third:
//   (a) the daemon is gone and the host's array fits with room for the answer
//       floor: the turn proceeds untouched;
//   (b) the daemon is gone and the array does not fit: `daemon_unavailable_over_budget`;
//   (c) the daemon is gone, the array fits, but the answer would be left under its
//       floor: `daemon_unavailable_over_budget`;
//   (d) the same array and floor just wide enough: admitted (the control for (c)).
//
// Negative control: a loop that failed open on the daemon's absence alone admits
// (b) and (c) — both assertions then read "admitted" instead of the refusal code.
// ---------------------------------------------------------------------------
{
  const gone = () => {
    throw new Error("the backend exited with secret-fixture-floor")
  }
  const small = [user("u1", "hello"), assistant("a1", "hi")]
  const oversized = [user("u1", "x".repeat(12_000)), assistant("a1", "noted")]
  // 6,800 characters is ~2,240 estimated tokens: inside the 2,464-token message
  // budget, but leaving only ~1,250 tokens of room for the answer.
  const tight = [user("u1", "x".repeat(6_800)), assistant("a1", "noted")]

  const fitting = await attempt({ settings: policy({ ...SMALL_OVERRIDES }), model: SMALL_MODEL, messages: small, syncs: [], syncFn: gone }, "ses_open_fits")
  check("S9a: a daemon failure with a fitting array leaves the request untouched", fitting.ok, fitting.error ?? "")
  check("S9a: the host's own array is what is dispatched", JSON.stringify(fitting.event.messages) === JSON.stringify(small))

  const over = await attempt({ settings: policy({ ...SMALL_OVERRIDES }), model: SMALL_MODEL, messages: oversized, syncs: [], syncFn: gone }, "ses_open_over")
  check("S9b: an array over budget is not dispatched on the daemon's absence", over.refusal?.code === "daemon_unavailable_over_budget", String(over.refusal?.code ?? "admitted"))
  check("S9b: over-budget refusal excludes untrusted error body", !String(over.refusal?.message ?? "").includes("secret-fixture-floor"))
  check("S9b: the refusal reports the estimate it could not place", typeof over.refusal?.evidence?.est === "number", JSON.stringify(over.refusal?.evidence ?? null))
  check("S9b: nothing was admitted", JSON.stringify(over.event.messages) === JSON.stringify(oversized))

  const floorPolicy = policy({ ...SMALL_OVERRIDES, output_floor_tokens: 1_500 })
  const floor = await attempt({ settings: floorPolicy, model: SMALL_MODEL, messages: tight, syncs: [], syncFn: gone }, "ses_open_floor")
  check("S9c: an answer that cannot leave its floor is not dispatched either", floor.refusal?.code === "daemon_unavailable_over_budget", String(floor.refusal?.code ?? "admitted"))
  check("S9c: the refusal says the floor is what stopped it", /floor/.test(String(floor.refusal?.message ?? "")), String(floor.refusal?.message ?? "").slice(0, 90))
  check("S9c: floor refusal excludes untrusted error body", !String(floor.refusal?.message ?? "").includes("secret-fixture-floor"))

  const wide = await attempt({ settings: policy({ ...SMALL_OVERRIDES }), model: SMALL_MODEL, messages: tight, syncs: [], syncFn: gone }, "ses_open_wide")
  check("S9d: the same array with room for the floor is admitted (control for S9c)", wide.ok, wide.error ?? "")
}

// ---------------------------------------------------------------------------
// S10 — the move backstop refuses `over_budget`, never `not_converged`.
//
// Negative control: the replies differ on every sync (a shrinking token count), so
// the repeat guard cannot stop the loop and the backstop is what does. A loop that
// let the backstop surface as `not_converged` fails the code assertion; one that
// never reaches it runs out of scripted replies and throws.
// ---------------------------------------------------------------------------
{
  const messages = [user("u1", "x".repeat(12_000)), assistant("a1", "noted")]
  const world: World = {
    settings: policy({ ...SMALL_OVERRIDES, max_folds_per_turn: 1 }),
    model: SMALL_MODEL,
    messages,
    syncFn: (_request, index) => ({ version: 2, ok: true, verb: "sync", state: "over", tokens: 20_000 - index, moves: [], projection: [] }),
  }
  // `maxMoves = max_folds_per_turn + rows.length + 8` with one fold and two rows.
  const expected = 1 + messages.length + 8
  const run = await attempt(world, "ses_backstop")
  check("S10: the backstop ends the turn", !run.ok, run.ok ? "admitted" : "refused")
  check("S10: the backstop refuses over_budget, not not_converged", run.refusal?.code === "over_budget", String(run.refusal?.code ?? "admitted"))
  check("S10: the loop stopped exactly at the backstop", run.syncRequests.length === expected, `${run.syncRequests.length} of ${expected} sync(s)`)
  check("S10: nothing was admitted", JSON.stringify(run.event.messages) === JSON.stringify(messages))
}

// ---------------------------------------------------------------------------
// S11 — the host's own request is gated even when the daemon can offer nothing.
//
// The branch this scenario was written around (`rows.length === 0`) is no longer
// reachable from the host side: since the row-source repair the loop plans over
// `rowsOf(messages)` (`plugin/index.ts`), so the daemon sees exactly the array the
// projection is applied to and `rows.length === messages.length` always holds. Only
// `messages: []` would empty it, and that array is refused earlier as
// `host_invalid` (`empty_messages`) — measured: 0 syncs.
//
// What survives is the invariant S11 was actually about: an oversized array is
// never dispatched unmeasured, and the refusal carries the code and the evidence
// that say why. The reachable worlds are the empty host array (refused before the
// daemon is asked) and the oversized one the daemon declines to touch (refused with
// the measured array in its evidence).
//
// Red-first record: the pre-correction block failed on this product with five lines
// (`over_budget` read as `daemon_unavailable_over_budget`, the missing "no rows to
// fold" text, `0 syncs` read as `1 sync(s)`, the absent `evidence.rows`, and the
// small case's `0 syncs` read as `1 sync(s)`), which is why the premise was replaced
// rather than the assertions relaxed.
//
// Negative control: a loop that dispatches an array it never measured admits the
// 12,000-character request and reports no refusal, which the first two assertions
// read as "admitted"; and the stale-seed control at the end pins that the old
// `rows: []` premise really has disappeared, so the replacement is not vacuous.
// ---------------------------------------------------------------------------
{
  const none = await attempt({ settings: policy({ ...SMALL_OVERRIDES }), model: SMALL_MODEL, messages: [], syncs: [] }, "ses_empty_none")
  check("S11: an empty host array is refused", none.refusal?.code === "host_invalid", String(none.refusal?.code ?? "admitted"))
  check("S11: and the refusal names the empty history", /empty_messages/.test(String(none.refusal?.message ?? "")), String(none.refusal?.message ?? "").slice(0, 90))
  check("S11: the daemon was never asked", none.syncRequests.length === 0, `${none.syncRequests.length} sync(s)`)
  check("S11: and nothing was dispatched", Array.isArray(none.event.messages) && none.event.messages.length === 0, JSON.stringify(none.event.messages?.length))

  // The daemon answers "over, and I have no move for you": no fold, no terminal.
  // The host array is what the hook measured, and it does not fit — so the turn is
  // refused here rather than dispatched, and the refusal carries that measurement.
  const oversized = [user("u1", "x".repeat(12_000)), assistant("a1", "noted")]
  const over = await attempt(
    {
      settings: policy({ ...SMALL_OVERRIDES }),
      model: SMALL_MODEL,
      messages: oversized,
      syncs: [
        { version: 2, ok: true, verb: "sync", state: "over", tokens: 20_000, moves: [], projection: [], fold: null },
        { version: 2, ok: true, verb: "sync", state: "over", tokens: 20_000, moves: [], projection: [], fold: null },
      ],
    },
    "ses_empty_over",
  )
  check("S11: an oversized request the daemon will not fold is refused", over.refusal !== undefined, String(over.refusal?.code ?? "admitted"))
  check(
    "S11: the refusal records the array it measured",
    typeof over.refusal?.evidence?.deciding === "number" &&
      over.refusal?.evidence?.deciding > over.refusal?.evidence?.budget &&
      over.refusal?.evidence?.upper >= over.refusal?.evidence?.deciding,
    JSON.stringify(over.refusal?.evidence ?? null).slice(0, 120),
  )
  check("S11: the host array is not dispatched", JSON.stringify(over.event.messages) === JSON.stringify(oversized), "the event's messages were replaced")
  check("S11: and every sync carried the same measured request", over.syncRequests.every((r) => JSON.stringify(r.rows) === JSON.stringify(over.syncRequests[0].rows)), `${over.syncRequests.length} sync(s)`)

  const small = [user("u1", "hello"), assistant("a1", "hi")]
  const fits = await attempt(
    {
      settings: policy({ ...SMALL_OVERRIDES }),
      model: SMALL_MODEL,
      messages: small,
      syncs: [{ version: 2, ok: true, verb: "sync", state: "within", tokens: 12, moves: [], projection: [] }],
    },
    "ses_empty_small",
  )
  check("S11: a small request proceeds untouched", fits.ok, fits.error ?? "")
  check("S11: and it was measured by the daemon first", fits.syncRequests.length === 1, `${fits.syncRequests.length} sync(s)`)
  check("S11: the answer floor is still written", Number(fits.event.options?.maxTokens) > 0, String(fits.event.options?.maxTokens))

  // Stale-seed control: the world the old S11 seeded (`rows: []`) is no longer an
  // empty-history world. The shim plans over the host array, so the same seed now
  // reaches the daemon once and produces no "no rows to fold" refusal — which is
  // precisely why the old assertions (`0 syncs`, `/no rows to fold/`) fail on this
  // product. If this control ever goes green-with-zero-syncs again, the row source
  // has regressed to something other than the array the projection is applied to.
  const stale = await attempt(
    {
      settings: policy({ ...SMALL_OVERRIDES }),
      model: SMALL_MODEL,
      messages: oversized,
      rows: [],
      syncs: [{ version: 2, ok: true, verb: "sync", state: "over", tokens: 20_000, moves: [], projection: [], fold: null }],
    },
    "ses_empty_control",
  )
  check("S11 control: an empty rows array no longer means an empty history", stale.syncRequests.length >= 1, `${stale.syncRequests.length} sync(s)`)
  check(
    "S11 control: and no 'no rows to fold' refusal exists to assert",
    !/no rows to fold|no history here/.test(String(stale.refusal?.message ?? "")),
    String(stale.refusal?.message ?? "admitted").slice(0, 90),
  )
  // The old third assertion was `evidence.rows === 0`. The reachable refusals carry
  // the measured array and its budget instead (`deciding`/`budget`/`upper`), so the
  // old key is gone: a check that still read it would fail here rather than pass by
  // accident on `undefined === undefined`.
  check(
    "S11 control: the old evidence.rows assertion no longer holds",
    stale.refusal?.evidence?.rows !== 0,
    JSON.stringify(stale.refusal?.evidence ?? null).slice(0, 90),
  )
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
