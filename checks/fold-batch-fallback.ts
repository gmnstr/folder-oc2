// The daemon's batch-to-single fallback, as the plugin admits it — and only it.
//
// Run: bun checks/fold-batch-fallback.ts
//
// A batched fold answers several sections in one reply; a refusal of that answer is
// stood down by re-offering the *same covered rows* as one single-section fold. Both
// proposals carry the same `sources` (a batch's sources are its units' rows, in span
// order), so `foldCoverage(...).key` is identical for the two — which is why a guard
// keyed only on the span would refuse the fallback as a repeat, and the daemon's
// stand-down could never be reached in a plugin-driven turn.
//
// What is kept: a failure is still not a retry licence. A repeat of the shape that
// was spent is refused exactly as before, and the fallback is taken at most once —
// `plugin/index.ts` records *how many sections* spent the key and *whether that
// attempt failed*, and admits one later unbatched offer only after a batched attempt
// that failed. A batch that committed is progress, not a licence: the rows it stood
// for are gone, so an offer over that key afterwards is stale and refused.
//
// Each scenario names the observation that would fail without the fix, so a green
// line means the check could have gone red.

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

const { handleContext, parseSettings, DaemonError } = (await import("../plugin/index.ts")) as {
  handleContext(deps: any, event: any): Promise<void>
  parseSettings(value: unknown): any
  DaemonError: new (code: string, detail: string, reply?: Record<string, unknown>) => Error
}

const CANONICAL = JSON.parse(readFileSync(join(import.meta.dir, "..", "project", "settings-v3.json"), "utf8"))

const KEY = "anthropic/claude-opus-4-6"
const SMALL_MODEL = { providerID: "anthropic", id: "claude-opus-4-6", limit: { context: 4_000, output: 1_024 } }

// The window convergences's S2 uses: `inputBudget` is 2,464 message tokens, which the
// 12,000-character row below exceeds. The turn therefore runs in the over-budget arms,
// the only ones that continue the loop after a refused fold and so the only ones that
// can see the daemon's fallback at all — the fits arm dispatches straight away.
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

const user = (id: string, text: string) => ({ id, role: "user", content: [{ type: "text", text }] })
const assistant = (id: string, text: string) => ({ id, role: "assistant", content: [{ type: "text", text }] })
const rowsOf = (messages: ReadonlyArray<any>) =>
  messages.map((message) => ({ id: message.id, type: message.role === "assistant" ? "assistant" : "user", raw: message }))

const FOLD_OK = { version: 2, ok: true, verb: "commit", applied: true }
const ABANDON_OK = { version: 2, ok: true, verb: "abandon", dropped: true }

// The one proposal the daemon makes of these two rows, in the three shapes the wire
// can carry. `sources` is the same array in all of them: that is the whole point.
const COVERED = ["u1", "a1"]
const BATCHED = {
  token: "b1",
  sources: COVERED,
  span: COVERED,
  prompt: "Condense these rows, answering two sections.",
  summary_target_tokens: 400,
  bound_tokens: 500,
  // `units` is what the daemon publishes per section (`project/src/main.rs:4693-4700`).
  units: [
    { sources: ["u1"], span: ["u1"], bound_tokens: 300, summary_target_tokens: 200 },
    { sources: ["a1"], span: ["a1"], bound_tokens: 200, summary_target_tokens: 200 },
  ],
}
const BATCHED_AGAIN = { ...clone(BATCHED), token: "b2" }
const SINGLE = {
  token: "s1",
  sources: COVERED,
  span: COVERED,
  prompt: "Condense these rows.",
  summary_target_tokens: 200,
  bound_tokens: 250,
  units: [{ sources: COVERED, span: COVERED, bound_tokens: 250, summary_target_tokens: 200 }],
}
const SINGLE_AGAIN = { ...clone(SINGLE), token: "s2" }
// A daemon that predates the field states no sections at all — unbatched, like a rollup.
const PLAIN = { token: "p1", sources: COVERED, span: COVERED, prompt: "Condense these rows." }
const PLAIN_AGAIN = { ...clone(PLAIN), token: "p2" }

const MALFORMED = "u1 was long; a1 answered."
const CONDENSED = "condensed record"

const refusals = {
  sections: () =>
    new DaemonError(
      "sections",
      "the answer carries the line `u1 was long; a1 answered.`, which is not a section header this proposal asked for; it asked for exactly 2",
    ),
  overBound: () =>
    new DaemonError("over_bound", "the summary is 900 tokens; this proposal allowed 250, of which the ask was 200"),
}

const projection = [{ kind: "summary", block: 1, at: "u1", covers: COVERED, text: CONDENSED }]
const within = () => ({
  version: 2,
  ok: true,
  verb: "sync",
  state: "within",
  tokens: 40,
  moves: [],
  projection: clone(projection),
  terminal: { kind: "within" },
})
const over = (fold: any) => ({
  version: 2,
  ok: true,
  verb: "sync",
  state: "over",
  moves: [{ kind: "fold", span: fold.sources }],
  fold: clone(fold),
})

interface World {
  settings: any
  model: any
  messages: any[]
  syncs?: any[]
  generateFn?: (args: any) => Promise<any>
  commitFn?: (request: any) => any
  abandonFn?: (request: any) => any
  syncFn?: (request: any, index: number) => any
  store?: Map<string, any>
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
}

async function attempt(world: World, sessionID: string): Promise<Outcome> {
  const syncRequests: any[] = []
  const commitRequests: any[] = []
  const abandonRequests: any[] = []
  let generateCalls = 0
  const text = async (args: any) => {
    generateCalls++
    return world.generateFn ? world.generateFn(args) : { text: CONDENSED }
  }
  const deps = {
    backend: {
      async call(request: any) {
        if (request.verb === "commit") {
          commitRequests.push(clone(request))
          return world.commitFn ? world.commitFn(request) : clone(FOLD_OK)
        }
        if (request.verb === "abandon") {
          abandonRequests.push(clone(request))
          return world.abandonFn ? world.abandonFn(request) : clone(ABANDON_OK)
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
      session: { context: async () => rowsOf(world.messages) },
      generate: { text },
      experimental: { generate: { text } },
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
  try {
    await handleContext(deps, event)
    return { ok: true, event, syncRequests, commitRequests, abandonRequests, generateCalls }
  } catch (error) {
    const refusal = error as any
    return { ok: false, refusal, error: String(refusal?.message ?? refusal), event, syncRequests, commitRequests, abandonRequests, generateCalls }
  }
}

const oversized = () => [user("u1", "x".repeat(12_000)), assistant("a1", "noted")]

// A: the batch is refused, its fallback is taken, and the fallback's own answer is
// committed. Negative control: without the shape-aware guard the second sync is
// refused as `over_budget`, so `generateCalls` stays 1 and the turn is refused.
{
  let answers = 0
  const run = await attempt(
    {
      settings: policy({ ...SMALL_OVERRIDES }),
      model: SMALL_MODEL,
      messages: oversized(),
      syncFn: (_request, index) => {
        if (index === 0) return over(BATCHED)
        if (index === 1) return over(SINGLE)
        if (index === 2) return within()
        throw new Error("unexpected additional sync")
      },
      generateFn: async () => ({ text: answers++ === 0 ? MALFORMED : CONDENSED }),
      commitFn: (request) => {
        if (request.fold === "b1") throw refusals.sections()
        return { ...clone(FOLD_OK), projection: clone(projection) }
      },
    },
    "ses_batch_fallback",
  )
  check("A: the turn is admitted", run.ok, String(run.refusal?.code ?? run.error ?? "ok"))
  check("A: the batch and its fallback both reached the model", run.generateCalls === 2, `${run.generateCalls} generate(s)`)
  check("A: the refused answer was the batch's", run.commitRequests[0]?.fold === "b1" && run.commitRequests[0]?.summary === MALFORMED)
  check(
    "A: the fallback committed the model's own text",
    run.commitRequests[1]?.fold === "s1" && run.commitRequests[1]?.summary === CONDENSED,
    JSON.stringify(run.commitRequests[1] ?? null).slice(0, 120),
  )
  check("A: three syncs — the batch, the fallback, and the history it wrote", run.syncRequests.length === 3, `${run.syncRequests.length} sync(s)`)
  check("A: nothing was abandoned", run.abandonRequests.length === 0, `${run.abandonRequests.length} abandon(s)`)
  const dispatched = JSON.stringify(run.event.messages)
  check("A: the admitted array is the projection", dispatched.includes(CONDENSED) && !dispatched.includes("xxxxxxxxxx"), dispatched.slice(0, 120))
}

// B: the batch itself is not re-run. Negative control: a guard that admitted any
// unspent-looking repeat would buy a second model call here.
{
  const run = await attempt(
    {
      settings: policy({ ...SMALL_OVERRIDES }),
      model: SMALL_MODEL,
      messages: oversized(),
      syncFn: (_request, index) => {
        if (index === 0) return over(BATCHED)
        if (index === 1) return over(BATCHED_AGAIN)
        throw new Error("unexpected additional sync")
      },
      generateFn: async () => ({ text: MALFORMED }),
      commitFn: () => {
        throw refusals.sections()
      },
    },
    "ses_batch_repeat",
  )
  check("B: a re-proposed batch is refused over_budget", !run.ok && run.refusal?.code === "over_budget", String(run.refusal?.code ?? "admitted"))
  check("B: it was not run a second time", run.generateCalls === 1, `${run.generateCalls} generate(s)`)
  check("B: the refusal names the spent span", /already spent a move on/.test(String(run.refusal?.message)), String(run.refusal?.message).slice(0, 120))
}

// C: the fallback is itself admitted once. After it is refused the covered rows are
// stood down: a second single-section offer is a repeat, and a batch again is one too.
{
  const run = await attempt(
    {
      settings: policy({ ...SMALL_OVERRIDES }),
      model: SMALL_MODEL,
      messages: oversized(),
      syncFn: (_request, index) => {
        if (index === 0) return over(BATCHED)
        if (index === 1) return over(SINGLE)
        if (index === 2) return over(SINGLE_AGAIN)
        throw new Error("unexpected additional sync")
      },
      generateFn: async () => ({ text: CONDENSED }),
      commitFn: (request) => {
        if (request.fold === "b1") throw refusals.sections()
        throw refusals.overBound()
      },
    },
    "ses_batch_fallback_once",
  )
  check("C: the fallback was run", run.generateCalls === 2, `${run.generateCalls} generate(s)`)
  check("C: its answer was committed as a whole, not pre-checked", run.commitRequests.length === 2 && run.commitRequests[1]?.fold === "s1", `${run.commitRequests.length} commit(s)`)
  check("C: a second fallback is refused over_budget", !run.ok && run.refusal?.code === "over_budget", String(run.refusal?.code ?? "admitted"))
  check("C: and no third model call was bought", run.generateCalls === 2, `${run.generateCalls} generate(s)`)
}

// C2: after the fallback is spent, the batch that failed is not offered again either —
// the retake is one shape transition, not a reopening of the span.
{
  const run = await attempt(
    {
      settings: policy({ ...SMALL_OVERRIDES }),
      model: SMALL_MODEL,
      messages: oversized(),
      syncFn: (_request, index) => {
        if (index === 0) return over(BATCHED)
        if (index === 1) return over(SINGLE)
        if (index === 2) return over(BATCHED_AGAIN)
        throw new Error("unexpected additional sync")
      },
      generateFn: async () => ({ text: CONDENSED }),
      commitFn: (request) => {
        if (request.fold === "b1") throw refusals.sections()
        throw refusals.overBound()
      },
    },
    "ses_batch_fallback_then_batch",
  )
  check("C2: a batch offered after its fallback is refused over_budget", !run.ok && run.refusal?.code === "over_budget", String(run.refusal?.code ?? "admitted"))
  check("C2: nothing further was run", run.generateCalls === 2, `${run.generateCalls} generate(s)`)
}

// D: a daemon that states no sections keeps the old guard — one fold per span, and a
// repeat is refused. Negative control: a guard keyed on "spent at least once, so one
// more is free" would pass A and fail here.
{
  const run = await attempt(
    {
      settings: policy({ ...SMALL_OVERRIDES }),
      model: SMALL_MODEL,
      messages: oversized(),
      syncFn: (_request, index) => {
        if (index === 0) return over(PLAIN)
        if (index === 1) return over(PLAIN_AGAIN)
        throw new Error("unexpected additional sync")
      },
      generateFn: async () => ({ text: CONDENSED }),
      commitFn: () => {
        throw refusals.overBound()
      },
    },
    "ses_plain_repeat",
  )
  check("D: an unbatched fold is still taken once", run.generateCalls === 1, `${run.generateCalls} generate(s)`)
  check("D: and its repeat is refused over_budget", !run.ok && run.refusal?.code === "over_budget", String(run.refusal?.code ?? "admitted"))
}

// E: a batch that COMMITTED is progress, not a licence. Negative control: a guard that
// compared section counts alone would buy this single-section offer — one model call
// spent on a commit the daemon has no rows left to accept.
{
  const run = await attempt(
    {
      settings: policy({ ...SMALL_OVERRIDES }),
      model: SMALL_MODEL,
      messages: oversized(),
      syncFn: (_request, index) => {
        if (index === 0) return { ...over(BATCHED), tokens: 26_000, target_tokens: 20_000 }
        if (index === 1) return { ...over(SINGLE), tokens: 25_000, target_tokens: 20_000 }
        throw new Error("unexpected additional sync")
      },
      generateFn: async () => ({ text: CONDENSED }),
      commitFn: () => clone(FOLD_OK),
    },
    "ses_batch_committed_then_single",
  )
  check("E: the batch committed", run.commitRequests.length === 1 && run.commitRequests[0]?.fold === "b1", `${run.commitRequests.length} commit(s)`)
  check("E: a single-section offer after it is refused over_budget", !run.ok && run.refusal?.code === "over_budget", String(run.refusal?.code ?? "admitted"))
  check("E: and no model call was bought for it", run.generateCalls === 1, `${run.generateCalls} generate(s)`)
}

// E2: the same committed key offered again as another batch is refused too — unchanged
// by this tightening, kept so neither shape can reopen a span that already committed.
{
  const run = await attempt(
    {
      settings: policy({ ...SMALL_OVERRIDES }),
      model: SMALL_MODEL,
      messages: oversized(),
      syncFn: (_request, index) => {
        if (index === 0) return { ...over(BATCHED), tokens: 26_000, target_tokens: 20_000 }
        if (index === 1) return { ...over(BATCHED_AGAIN), tokens: 25_000, target_tokens: 20_000 }
        throw new Error("unexpected additional sync")
      },
      generateFn: async () => ({ text: CONDENSED }),
      commitFn: () => clone(FOLD_OK),
    },
    "ses_batch_committed_then_batch",
  )
  check("E2: a re-cut batch after a committed batch is refused over_budget", !run.ok && run.refusal?.code === "over_budget", String(run.refusal?.code ?? "admitted"))
  check("E2: nothing further was run", run.generateCalls === 1, `${run.generateCalls} generate(s)`)
}

// F: the abandonment reason is what buys the fallback. The retry on an empty answer
// (`7344f5e`) makes each fold ask twice, so two folds make four calls. A daemon that
// records a refusal for an empty answer (`reason: "empty"`) offers the single-summary fold on the next
// sync, and after a second empty answer it stands the span down and states no fold at
// all. Negative control: a sender that omitted the reason leaves the daemon inert, so
// the next sync re-cuts the identical batch and no fallback is ever bought.
{
  const reasons: any[] = []
  const run = await attempt(
    {
      settings: policy({ ...SMALL_OVERRIDES }),
      model: SMALL_MODEL,
      messages: oversized(),
      generateFn: async () => ({ text: "   " }),
      abandonFn: (request) => {
        reasons.push(request.reason)
        return clone(ABANDON_OK)
      },
      syncFn: (_request, index) => {
        if (index === 0) return { ...over(BATCHED), tokens: 26_000, target_tokens: 20_000 }
        if (reasons.length === 1 && reasons[0] === "empty") {
          return { ...over(SINGLE), tokens: 26_000, target_tokens: 20_000 }
        }
        if (reasons.length >= 2) {
          return { version: 2, ok: true, verb: "sync", state: "over", tokens: 26_000, target_tokens: 20_000, moves: [], terminal: { kind: "over" } }
        }
        return { ...over(BATCHED), tokens: 26_000, target_tokens: 20_000 }
      },
    },
    "ses_abandon_empty_fallback",
  )
  check("F: the empty answer travels with reason empty", reasons[0] === "empty", String(reasons[0]))
  // The plugin asks once more on every route when a summary answer is empty, so each
  // fold makes two calls: the batch asks twice, then the single-summary fallback asks
  // twice. Four calls in all, and the fallback is one of them.
  check("F: the fallback is taken after the batch's two empty asks", run.generateCalls === 4, `${run.generateCalls} generate(s)`)
  check("F: the second empty answer is abandoned too", reasons.length === 2 && reasons[1] === "empty", `${reasons.length} abandon(s)`)
  check(
    "F: nothing was committed and no third call was bought",
    run.commitRequests.length === 0 && run.generateCalls === 4,
    `${run.commitRequests.length} commit(s), ${run.generateCalls} generate(s)`,
  )
}

// G: a call this turn stopped waiting for is the shim's own bound expiring, and it is
// not an answer about these rows. So the proposal is left standing — no `abandon` is
// sent — and the answer that arrives inside the lease is committed once, under the
// token the proposal was minted with. What a timeout costs is a late turn, not a paid
// answer.
{
  const reasons: any[] = []
  const run = await attempt(
    {
      settings: policy({ ...SMALL_OVERRIDES, summariser_timeout_ms: 20 }),
      model: SMALL_MODEL,
      messages: oversized(),
      generateFn: () => new Promise((resolve) => setTimeout(() => resolve({ text: CONDENSED }), 200)),
      abandonFn: (request) => {
        reasons.push(request.reason)
        return clone(ABANDON_OK)
      },
      syncFn: (_request, index) => (index === 0 ? { ...over(BATCHED), tokens: 26_000, target_tokens: 20_000 } : within()),
    },
    "ses_abandon_timeout",
  )
  check("G: the timed-out call sends no abandonment", run.abandonRequests.length === 0, JSON.stringify(reasons))
  for (let waited = 0; waited < 1_500 && run.commitRequests.length === 0; waited += 20) await Bun.sleep(20)
  check(
    "G: the late answer is committed once, under the proposal's own token",
    run.commitRequests.length === 1 && run.commitRequests[0].summary === CONDENSED && run.commitRequests[0].fold === BATCHED.token,
    JSON.stringify(run.commitRequests).slice(0, 240),
  )
}

// H: an abandonment the shim cannot classify travels with no reason at all — the daemon
// treats an absent reason as inert, so a proposal taken back for supersession is never
// remembered as a summary these rows refused.
{
  const run = await attempt(
    {
      settings: policy({ ...SMALL_OVERRIDES }),
      model: SMALL_MODEL,
      messages: oversized(),
      generateFn: async () => ({ text: CONDENSED }),
      abandonFn: () => clone(ABANDON_OK),
      syncFn: (_request, index) =>
        index === 0
          ? { ...over({ ...clone(PLAIN), prompt: "   " }), tokens: 26_000, target_tokens: 20_000 }
          : within(),
    },
    "ses_abandon_unclassified",
  )
  check(
    "H: the unclassified abandonment carries no reason",
    run.abandonRequests.length === 1 && !("reason" in run.abandonRequests[0]),
    JSON.stringify(run.abandonRequests[0] ?? null),
  )
  check("H: and no model call was made for it", run.generateCalls === 0, `${run.generateCalls} generate(s)`)
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
