// Phase 2 fault e — Paths 4–6: remaining latent refusal paths.
//
// Run: bun checks/fault-e-refusals.ts
//
// Path 4: commit_unresolved / daemon unavailable must not refuse a turn whose
//         host array fits D1; the unresolved obligation is retained and a
//         maintenance event records the deferred fold.
// Path 5: transient 429/500 in takeFold is retried a bounded number of times on
//         the same span rather than becoming a mayTake over_budget refusal; a
//         deterministic failure still is not retried.
// Path 6: session_capacity on commit is unresolved/retriable (never plain
//         abandoned), and a capacity failure on sync with a fitting host
//         dispatches unchanged instead of daemon_unavailable_over_budget.
//
// Every path has a negative control on the shipped f9969b26 bytes where stated
// in the header of its scenario.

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
const SMALL_OVERRIDES = { output_reserve_floor: 1_024, admission_margin: 512, output_floor_tokens: 1_024 }

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T
const policy = (overrides: Record<string, unknown>): any => parseSettings({ ...clone(CANONICAL), ...overrides })
const user = (id: string, text: string) => ({ id, role: "user", content: [{ type: "text", text }] })
const assistant = (id: string, text: string) => ({ id, role: "assistant", content: [{ type: "text", text }] })
const rowsOf = (messages: ReadonlyArray<any>) =>
  messages.map((message) => ({ id: message.id, type: message.role === "assistant" ? "assistant" : "user", raw: message }))

const FOLD_OK = { version: 2, ok: true, verb: "commit", applied: true }
const ABANDON_OK = { version: 2, ok: true, verb: "abandon", dropped: true }

const COVERED = ["u1", "a1"]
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
const projection = [{ kind: "summary", block: 1, at: "u1", covers: COVERED, text: "condensed record" }]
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

const fitting = () => [user("u1", "hello"), assistant("a1", "hi")]
const oversized = () => [user("u1", "x".repeat(12_000)), assistant("a1", "noted")]

interface World {
  settings: any
  model: any
  messages: any[]
  syncFn?: (request: any, index: number) => any
  generateFn?: (args: any) => Promise<any>
  commitFn?: (request: any) => any
  abandonFn?: (request: any) => any
  store?: Map<string, any>
  detached?: any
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
  const text = async (args: any) => {
    generateCalls++
    return world.generateFn ? world.generateFn(args) : { text: "condensed record" }
  }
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
          if (world.abandonFn) return world.abandonFn(request)
          return clone(ABANDON_OK)
        }
        syncRequests.push(clone(request))
        if (world.syncFn) return world.syncFn(request, syncRequests.length - 1)
        throw new Error("the check scripted no sync reply")
      },
    },
    ctx: {
      session: { context: async () => rowsOf(world.messages) },
      generate: {
        text,
      },
      experimental: { generate: { text } },
    },
    options: {},
    windows: new Map([[KEY, world.model.limit.context]]),
    settings: world.settings,
    requests: new Map(),
    unresolved: (world.store ??= new Map()),
    detached: world.detached,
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
  } finally {
    if (JSON.stringify(world.messages) !== before) {
      check("(harness) the shim did not mutate the host's array in place", false)
    }
  }
}

const maintenance = (run: Outcome) =>
  run.events.find((entry) => entry.kind === "maintenance" || entry.kind === "unmanaged")?.detail ?? null

// P4a: unresolved commit on a turn whose host array fits D1. RED on f9969b26:
// the inline fold throws Refusal("commit_unresolved") from plugin/index.ts:4838.
{
  const world: World = {
    settings: policy({ ...SMALL_OVERRIDES, detached_folds: 0 }),
    model: SMALL_MODEL,
    messages: fitting(),
    syncFn: () => ({ ...within(), fold: clone(SINGLE) }),
    commitFn: () => {
      throw new DaemonError("commit_unresolved", "the commit reply was lost")
    },
  }
  const run = await attempt(world, "ses_e_p4_commit")
  check("P4a: fitting host is not refused on commit_unresolved", run.ok, String(run.refusal?.code ?? run.error ?? "ok"))
  check("P4a: obligation retained for fold s1", world.store?.get("ses_e_p4_commit")?.fold_token === "s1", JSON.stringify([...(world.store?.values() ?? [])]))
  check("P4a: host array dispatched unchanged", JSON.stringify(run.event.messages) === JSON.stringify(fitting()))
  check("P4a: maintenance event names the deferred token", JSON.stringify(maintenance(run) ?? {}).includes("s1"), JSON.stringify(maintenance(run)))
}

// P4b: sync unavailable while an unresolved commit stands, on a fitting host.
// RED on f9969b26: plugin/index.ts:4482 throws daemon_unavailable_over_budget.
for (const code of ["unavailable", "session_capacity"]) {
  const world: World = {
    settings: policy({ ...SMALL_OVERRIDES }),
    model: SMALL_MODEL,
    messages: fitting(),
    store: new Map([["ses_e_p4_sync", { fold_token: "f0", span: COVERED, count: 2 }]]),
    syncFn: () => {
      if (code === "session_capacity") throw new DaemonError("session_capacity", "all resident sessions have pending folds")
      throw new Error("socket ECONNREFUSED")
    },
  }
  const run = await attempt(world, "ses_e_p4_sync")
  check(`P4b(${code}): fitting host is not refused on unavailable sync`, run.ok, String(run.refusal?.code ?? run.error ?? "ok"))
  check(`P4b(${code}): obligation f0 is retained`, world.store?.get("ses_e_p4_sync")?.fold_token === "f0")
  check(`P4b(${code}): host array dispatched unchanged`, JSON.stringify(run.event.messages) === JSON.stringify(fitting()))
  check(`P4b(${code}): maintenance/unmanaged event records f0`, JSON.stringify(maintenance(run) ?? {}).includes("f0"), JSON.stringify(maintenance(run)))
}

// P4c: a worker-wait refusal still carries blocked_ms, enumerated tried steps and
// why they were insufficient, and leaves the host array untouched.
// RED on f9969b26: evidence lacks tried_steps / why_insufficient.
{
  const messages = oversized()
  const run = await attempt(
    {
      settings: policy({ ...SMALL_OVERRIDES }),
      model: SMALL_MODEL,
      messages,
      syncFn: () => over(SINGLE),
      generateFn: async () => {
        await new Promise((resolve) => setTimeout(resolve, 5))
        return { text: "condensed record" }
      },
      commitFn: () => {
        throw new DaemonError("commit_unresolved", "the commit reply was lost")
      },
    },
    "ses_e_p4_evidence",
  )
  const evidence = run.refusal?.evidence ?? {}
  check("P4c: over-budget host with unresolved commit is refused", !run.ok && run.refusal?.code === "commit_unresolved", String(run.refusal?.code ?? "ok"))
  check("P4c: refusal carries blocked_ms after worker wait", typeof evidence.blocked_ms === "number" && evidence.blocked_ms >= 5, String(evidence.blocked_ms))
  check("P4c: refusal enumerates tried_steps", Array.isArray(evidence.tried_steps) && evidence.tried_steps.length > 0, JSON.stringify(evidence.tried_steps))
  check("P4c: refusal states why_insufficient", typeof evidence.why_insufficient === "string" && evidence.why_insufficient.length > 0, String(evidence.why_insufficient))
  check("P4c: host array untouched on refusal", JSON.stringify(run.event.messages) === JSON.stringify(messages))
}

// P5a: transient 429 in the first fold attempt, then success on the same span.
// RED on f9969b26: takeFold files the span failed, mayTake refuses the repeat,
// and over_budget fires after one generate call.
{
  let calls = 0
  const world: World = {
    settings: policy({ ...SMALL_OVERRIDES }),
    model: SMALL_MODEL,
    messages: oversized(),
    syncFn: (_request, index) => {
      if (index === 0) return over(SINGLE)
      if (index === 1) return over(SINGLE_AGAIN)
      if (index === 2) return within()
      throw new Error("unexpected additional sync")
    },
    generateFn: async () => {
      if (calls++ === 0) throw new Error("429 rate limit exceeded")
      return { text: "condensed record" }
    },
    commitFn: () => ({ ...clone(FOLD_OK), projection: clone(projection) }),
  }
  const run = await attempt(world, "ses_e_p5_transient")
  check("P5a: transient 429 is retried and the turn is admitted", run.ok, String(run.refusal?.code ?? run.error ?? "ok"))
  check("P5a: exactly two generate calls (one retry)", run.generateCalls === 2, `${run.generateCalls} generate(s)`)
  check("P5a: the retry committed fold s2", run.commitRequests.length === 1 && run.commitRequests[0]?.fold === "s2", JSON.stringify(run.commitRequests.map((c: any) => c.fold)))
  check("P5a: retry evidence records failure class and retryable decision", run.events.some((entry) => JSON.stringify(entry.detail).includes("provider.rate-limit") && JSON.stringify(entry.detail).includes("retryable")), JSON.stringify(run.events.map((e) => e.kind)))
}

// P5b: persistent 500 stays bounded, then refuses over_budget with blocked_ms and
// enumeration. RED on f9969b26: only one generate call and no enumeration fields.
{
  const messages = oversized()
  const run = await attempt(
    {
      settings: policy({ ...SMALL_OVERRIDES }),
      model: SMALL_MODEL,
      messages,
      syncFn: () => over(SINGLE),
      generateFn: async () => {
        throw new Error("500 internal server error")
      },
      commitFn: () => clone(FOLD_OK),
    },
    "ses_e_p5_persistent",
  )
  const evidence = run.refusal?.evidence ?? {}
  check("P5b: persistent 500 is bounded then refused over_budget", !run.ok && run.refusal?.code === "over_budget", String(run.refusal?.code ?? "ok"))
  check("P5b: bounded to three attempts (two retries)", run.generateCalls === 3, `${run.generateCalls} generate(s)`)
  check("P5b: refusal carries blocked_ms and tried_steps", typeof evidence.blocked_ms === "number" && Array.isArray(evidence.tried_steps) && evidence.tried_steps.length > 0, JSON.stringify({ blocked_ms: evidence.blocked_ms, tried_steps: evidence.tried_steps }))
  check("P5b: refusal states why_insufficient naming provider.internal", typeof evidence.why_insufficient === "string" && evidence.why_insufficient.includes("provider.internal"), String(evidence.why_insufficient))
  check("P5b: host array untouched on refusal", JSON.stringify(run.event.messages) === JSON.stringify(messages))
}

// P5c: deterministic 400 is not retried (control; must stay green).
{
  const run = await attempt(
    {
      settings: policy({ ...SMALL_OVERRIDES }),
      model: SMALL_MODEL,
      messages: oversized(),
      syncFn: (_request, index) => {
        if (index === 0) return over(SINGLE)
        if (index === 1) return over(SINGLE_AGAIN)
        throw new Error("unexpected additional sync")
      },
      generateFn: async () => {
        throw new Error("400 invalid request")
      },
      commitFn: () => clone(FOLD_OK),
    },
    "ses_e_p5_deterministic",
  )
  check("P5c: deterministic 400 is refused over_budget", !run.ok && run.refusal?.code === "over_budget", String(run.refusal?.code ?? "ok"))
  check("P5c: deterministic 400 bought one generate call only", run.generateCalls === 1, `${run.generateCalls} generate(s)`)
}

// P6a: session_capacity on commit must be classified unresolved/retriable, keep
// the obligation, not abandon the proposal, and still dispatch a fitting host.
// RED on f9969b26: landCommit returns refused (land loses obligation) and
// commitFold logs the refusal without abandon; store stays empty.
{
  const world: World = {
    settings: policy({ ...SMALL_OVERRIDES, detached_folds: 0 }),
    model: SMALL_MODEL,
    messages: fitting(),
    syncFn: () => ({ ...within(), fold: clone(SINGLE) }),
    commitFn: (request) => {
      if (request.fold === "s1") throw new DaemonError("session_capacity", "all resident sessions have pending folds")
      return clone(FOLD_OK)
    },
  }
  const run = await attempt(world, "ses_e_p6_capacity_commit")
  check("P6a: capacity commit does not refuse a fitting host", run.ok, String(run.refusal?.code ?? run.error ?? "ok"))
  check("P6a: capacity commit retains unresolved obligation s1", world.store?.get("ses_e_p6_capacity_commit")?.fold_token === "s1", JSON.stringify([...(world.store?.values() ?? [])]))
  check("P6a: no abandon discards the capacity-held proposal", run.abandonRequests.length === 0, `${run.abandonRequests.length} abandon(s)`)
  check("P6a: maintenance event records capacity deferral", JSON.stringify(maintenance(run) ?? {}).includes("session_capacity"), JSON.stringify(maintenance(run)))
}

// P6b: second turn reconciles the capacity-held token exactly once, then clears it.
{
  const store = new Map([["ses_e_p6_retry", { fold_token: "s1", span: COVERED, count: 2 }]])
  let reconciliations = 0
  const world: World = {
    settings: policy({ ...SMALL_OVERRIDES }),
    model: SMALL_MODEL,
    messages: fitting(),
    store,
    syncFn: (request) => {
      if (request.fold_token === "s1") {
        reconciliations++
        return {
          version: 2,
          ok: true,
          verb: "sync",
          state: "within",
          tokens: 40,
          moves: [],
          projection: clone(projection),
          terminal: { kind: "within" },
          reconciliation: { fold_token: "s1", applied: true },
        }
      }
      return within()
    },
  }
  const run = await attempt(world, "ses_e_p6_retry")
  check("P6b: next sync carries the retained token", reconciliations === 1 && run.syncRequests[0]?.fold_token === "s1", JSON.stringify(run.syncRequests[0]?.fold_token))
  check("P6b: obligation is cleared exactly once", !store.has("ses_e_p6_retry"), JSON.stringify([...store.keys()]))
  check("P6b: reconciled turn dispatches without refusal", run.ok, String(run.refusal?.code ?? run.error ?? "ok"))
}

// P6c: capacity on sync without an outstanding obligation, fitting host: control
// that the unmanaged pass-through stays non-fatal (already green on baseline).
{
  const run = await attempt(
    {
      settings: policy({ ...SMALL_OVERRIDES }),
      model: SMALL_MODEL,
      messages: fitting(),
      syncFn: () => {
        throw new DaemonError("session_capacity", "all resident sessions have pending folds")
      },
    },
    "ses_e_p6_sync_fit",
  )
  check("P6c: capacity sync leaves fitting host dispatchable", run.ok, String(run.refusal?.code ?? run.error ?? "ok"))
  check("P6c: host array dispatched unchanged", JSON.stringify(run.event.messages) === JSON.stringify(fitting()))
  check("P6c: unmanaged event names session_capacity", JSON.stringify(maintenance(run) ?? {}).includes("session_capacity"), JSON.stringify(maintenance(run)))
}

// B1: a sync without a reconciliation cannot settle the token. A fitting
// host still dispatches, and a later valid sync must see the same obligation.
{
  const store = new Map([["ses_b1", { fold_token: "f0", span: COVERED, count: 2 }]])
  const world: World = {
    settings: policy({ ...SMALL_OVERRIDES }),
    model: SMALL_MODEL,
    messages: fitting(),
    store,
    syncFn: () => within(),
  }
  const run = await attempt(world, "ses_b1")
  check("B1: missing reconciliation dispatches fitting host unchanged", run.ok && JSON.stringify(run.event.messages) === JSON.stringify(fitting()), run.error ?? "")
  check("B1: missing reconciliation retains f0", store.get("ses_b1")?.fold_token === "f0")
  check("B1: missing reconciliation is recorded", JSON.stringify(maintenance(run) ?? {}).includes("f0"))
  world.syncFn = (request) => ({ ...within(), reconciliation: { fold_token: request.fold_token, applied: false } })
  const next = await attempt(world, "ses_b1")
  check("B1: a later sync reconciles the retained token", next.ok && next.syncRequests[0]?.fold_token === "f0" && !store.has("ses_b1"))
}

// B1 overtaken syncs: another background commit changes the outstanding token
// while each request is in flight. Exhausting sync attempts must preserve it.
{
  const store = new Map<string, any>()
  const world: World = {
    settings: policy({ ...SMALL_OVERRIDES }),
    model: SMALL_MODEL,
    messages: fitting(),
    store,
    syncFn: (_request, index) => {
      store.set("ses_b1_race", { fold_token: `f${index}`, span: COVERED, count: 2 })
      return within()
    },
  }
  const run = await attempt(world, "ses_b1_race")
  check("B1 race: fitting host dispatches unchanged after overtaken syncs", run.ok && JSON.stringify(run.event.messages) === JSON.stringify(fitting()), run.error ?? "")
  check("B1 race: bounded syncs retain the latest token", run.syncRequests.length === 3 && store.get("ses_b1_race")?.fold_token === "f2", JSON.stringify(run.syncRequests.map((r) => r.fold_token)))
}

// B2: session capacity on commit retries the exact same paid summary and token
// while the proposal lease remains valid. No additional generation is needed.
{
  let commits = 0
  const world: World = {
    settings: policy({ ...SMALL_OVERRIDES, detached_folds: 0 }),
    model: SMALL_MODEL,
    messages: oversized(),
    syncFn: (_request, index) => index === 0 ? over(SINGLE) : within(),
    commitFn: () => {
      if (commits++ === 0) throw new DaemonError("session_capacity", "all resident sessions have pending folds")
      return { ...clone(FOLD_OK), projection: clone(projection) }
    },
  }
  const run = await attempt(world, "ses_b2")
  check("B2: capacity commit retries and converges", run.ok && run.commitRequests.length === 2, run.error ?? JSON.stringify(run.commitRequests.map((r) => r.fold)))
  check("B2: retry uses the same token and text", run.commitRequests.length === 2 && run.commitRequests.every((r) => r.fold === "s1" && r.summary === "condensed record"))
  check("B2: retry does not buy another summary", run.generateCalls === 1, `${run.generateCalls} generate(s)`)
}

// B2 lease expiry: advance the clock after the first capacity response. The
// expired token must never be resubmitted. Restore the clock even on failure.
{
  const realNow = Date.now
  let offset = 0
  try {
    Date.now = () => realNow() + offset
    const world: World = {
      settings: policy({ ...SMALL_OVERRIDES, detached_folds: 0 }),
      model: SMALL_MODEL,
      messages: oversized(),
      syncFn: () => over(SINGLE),
      commitFn: () => {
        offset = 180_001
        throw new DaemonError("session_capacity", "all resident sessions have pending folds")
      },
    }
    const run = await attempt(world, "ses_b2_expired")
    check("B2 lease: expired token is not resubmitted", run.commitRequests.length === 1, `${run.commitRequests.length} commit(s)`)
    check("B2 lease: oversized request is not admitted", !run.ok && JSON.stringify(run.event.messages) === JSON.stringify(world.messages))
  } finally {
    Date.now = realNow
  }
}

// B2 sync: capacity is retried before refusing an oversized host.
{
  const run = await attempt({
    settings: policy({ ...SMALL_OVERRIDES }),
    model: SMALL_MODEL,
    messages: oversized(),
    syncFn: (_request, index) => {
      if (index === 0) throw new DaemonError("session_capacity", "all resident sessions have pending folds")
      return within()
    },
  }, "ses_b2_sync")
  check("B2 sync: capacity retry permits a confirmed projection", run.ok && run.syncRequests.length === 2, run.error ?? `${run.syncRequests.length} sync(s)`)
  check("B2 sync: projection replaces the oversized host", JSON.stringify(run.event.messages).includes("condensed record") && !JSON.stringify(run.event.messages).includes("x".repeat(12_000)))
}

// A retained capacity-held token can later be reported as not applied or
// unknown. In both cases the reconciliation settles the obligation without
// pretending the old paid summary was applied.
for (const applied of [false, null]) {
  const store = new Map<string, any>([["ses_b2_settled", { fold_token: "s1", span: COVERED, count: 2 }]])
  const run = await attempt({
    settings: policy({ ...SMALL_OVERRIDES }),
    model: SMALL_MODEL,
    messages: fitting(),
    store,
    syncFn: () => ({ ...within(), reconciliation: { fold_token: "s1", applied } }),
  }, "ses_b2_settled")
  check(`B2 reconciliation ${applied}: settles the carried token`, run.ok && run.syncRequests[0]?.fold_token === "s1" && !store.has("ses_b2_settled"), run.error ?? "")
  check(`B2 reconciliation ${applied}: no paid summary or commit is replayed`, run.generateCalls === 0 && run.commitRequests.length === 0)
}

// Persistent capacity must remain bounded and retain the uncertain token.
{
  const world: World = {
    settings: policy({ ...SMALL_OVERRIDES, detached_folds: 0 }),
    model: SMALL_MODEL,
    messages: oversized(),
    syncFn: () => over(SINGLE),
    commitFn: () => { throw new DaemonError("session_capacity", "all resident sessions have pending folds") },
  }
  const run = await attempt(world, "ses_b2_capacity_bound")
  check("B2 capacity: bounded to three same-token commits", !run.ok && run.commitRequests.length === 3 && run.commitRequests.every((r) => r.fold === "s1" && r.summary === "condensed record"), JSON.stringify(run.commitRequests.map((r) => r.fold)))
  check("B2 capacity: unresolved token is retained", world.store?.get("ses_b2_capacity_bound")?.fold_token === "s1")
}

// B3: once a transient failure has been retried successfully, a stale
// re-proposal of that same span must not purchase a third summary.
{
  let calls = 0
  const run = await attempt({
    settings: policy({ ...SMALL_OVERRIDES }),
    model: SMALL_MODEL,
    messages: oversized(),
    syncFn: () => over(SINGLE),
    generateFn: async () => {
      if (calls++ === 0) throw new Error("429 rate limit exceeded")
      return { text: "condensed record" }
    },
    commitFn: () => ({ ...clone(FOLD_OK), projection: clone(projection) }),
  }, "ses_b3")
  check("B3: a committed span is not purchased again", run.generateCalls === 2 && run.commitRequests.length === 1, `${run.generateCalls} generate(s), ${run.commitRequests.length} commit(s)`)
}

// B4: a failed optional commit must leave the already confirmed, fitting
// pre-commit projection available even when the raw host is oversized.
{
  const world: World = {
    settings: policy({ ...SMALL_OVERRIDES, detached_folds: 0 }),
    model: SMALL_MODEL,
    messages: oversized(),
    syncFn: () => ({ ...within(), fold: clone(SINGLE) }),
    commitFn: () => { throw new DaemonError("commit_unresolved", "reply lost") },
  }
  const run = await attempt(world, "ses_b4")
  check("B4: fitting confirmed projection dispatches", run.ok && JSON.stringify(run.event.messages).includes("condensed record") && !JSON.stringify(run.event.messages).includes("x".repeat(12_000)), run.error ?? "")
  check("B4: uncertain optional commit stays recorded", world.store?.get("ses_b4")?.fold_token === "s1")
}

// B5: a retry does not spend the one-fold cap twice. The structured 429
// carries no rate-limit text, and the retry must wait before buying again.
{
  const times: number[] = []
  const run = await attempt({
    settings: policy({ ...SMALL_OVERRIDES, max_folds_per_turn: 1 }),
    model: SMALL_MODEL,
    messages: oversized(),
    syncFn: (_request, index) => index === 0 ? over(SINGLE) : index === 1 ? over(SINGLE_AGAIN) : within(),
    generateFn: async () => {
      times.push(Date.now())
      if (times.length === 1) throw Object.assign(new Error("request rejected"), { status: 429 })
      return { text: "condensed record" }
    },
    commitFn: () => ({ ...clone(FOLD_OK), projection: clone(projection) }),
  }, "ses_b5")
  check("B5: structured 429 retries within one fold", run.ok && run.generateCalls === 2 && run.commitRequests.length === 1, run.error ?? "")
  check("B5: retry waits after rate limiting", times.length === 2 && times[1] - times[0] >= 75, JSON.stringify(times.length === 2 ? times[1] - times[0] : null))
}

// B6: a deterministic failure ran once and has no retry allowance to exhaust.
{
  const run = await attempt({
    settings: policy({ ...SMALL_OVERRIDES }),
    model: SMALL_MODEL,
    messages: oversized(),
    syncFn: (_request, index) => index === 0 ? over(SINGLE) : over(SINGLE_AGAIN),
    generateFn: async () => { throw new Error("400 invalid request") },
  }, "ses_b6")
  const evidence = run.refusal?.evidence ?? {}
  check("B6: deterministic evidence reports one attempt", run.generateCalls === 1 && /attempts[ :]+1\b/.test(JSON.stringify(evidence.tried_steps ?? [])), JSON.stringify(evidence))
  check("B6: deterministic evidence does not claim retry exhaustion", !/retry allowance (?:was )?exhausted/.test(String(evidence.why_insufficient ?? "")), JSON.stringify(evidence))
}

// A daemon count within the original target may still fail the calibrated
// host gate. Ask for a smaller projection in daemon units before refusing.
{
  const messages = [user("u1", "x".repeat(8_000)), assistant("a1", "noted")]
  const run = await attempt({
    settings: policy({ ...SMALL_OVERRIDES }),
    model: SMALL_MODEL,
    messages,
    syncFn: (request) => request.target_tokens < 2040
      ? within()
      : { ...within(), tokens: 2040, projection: [] },
  }, "ses_wire_disagreement")
  check("D1: a fitting daemon estimate cannot end structural recovery early", run.ok && run.syncRequests.length === 2 && JSON.stringify(run.event.messages).includes("condensed record"), run.error ?? JSON.stringify(run.syncRequests.map(r => r.target_tokens)))
}

// D1: the planning reserve is larger than the minimum useful answer. A host
// above the planning budget may still dispatch when the actual answer room
// meets the floor. Exercise each fallback independently at the floor boundary.
{
  const model = { providerID: "anthropic", id: "claude-opus-4-6", limit: { context: 20_000, output: 8_192 } }
  const settings = policy({ output_reserve_floor: 8_192, output_floor_tokens: 1_024, admission_margin: 2_048, detached_folds: 0 })
  const ratio = Math.min(1, settings.estimator_prior_tokens_per_char * settings.estimator_safety_factor)
  const estimate = (messages: any[]) => Math.ceil(JSON.stringify(messages).length * ratio)
  const messagesAt = (target: number) => {
    const make = (length: number) => [user("u1", "x".repeat(length)), assistant("a1", "noted")]
    const base = JSON.stringify(make(0)).length
    const length = Math.floor(target / ratio) - base
    const messages = make(length)
    check(`D1 fixture: estimate is exactly ${target}`, estimate(messages) === target, String(estimate(messages)))
    return messages
  }
  const planningBudget = 20_000 - 8_192 - 2_048
  const scenarios = ["irreducible", "unavailable", "precommit"] as const
  for (const [label, target, room] of [
    ["above planning", planningBudget + 66, 8_126],
    ["at floor", 20_000 - 2_048 - 1_024, 1_024],
    ["below floor", 20_000 - 2_048 - 1_023, 1_023],
  ] as const) {
    for (const scenario of scenarios) {
      const messages = messagesAt(target)
      const world: World = {
        settings, model, messages,
        syncFn: () => {
          if (scenario === "unavailable") throw new Error("backend unavailable")
          if (scenario === "irreducible") return { version: 2, ok: true, verb: "sync", state: "over", moves: [], projection: [], terminal: { kind: "irreducible" } }
          return { ...within(), projection: [], fold: clone(SINGLE) }
        },
        commitFn: () => { throw new DaemonError("commit_unresolved", "reply lost") },
      }
      const run = await attempt(world, `ses_floor_${scenario}_${room}`)
      const name = `D1 ${scenario} ${label}`
      if (room >= 1_024) {
        check(`${name}: dispatches unchanged`, run.ok && JSON.stringify(run.event.messages) === JSON.stringify(messages), run.error ?? "")
        check(`${name}: maxTokens reflects actual answer room`, run.event.options.maxTokens === room, String(run.event.options.maxTokens))
        if (scenario === "precommit") {
          check(`${name}: optional commit remains outstanding`, world.store?.get(`ses_floor_${scenario}_${room}`)?.fold_token === "s1")
        }
      } else {
        check(`${name}: refuses below the answer floor`, !run.ok && JSON.stringify(run.event.messages) === JSON.stringify(messages), run.error ?? "admitted")
      }
    }
  }
}


if (failures > 0) {
  console.log(`\n${failures} failure(s)`)
  process.exit(1)
}
console.log("\nall fault-e refusal checks passed")
