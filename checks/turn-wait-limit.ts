// The turn's wait limit: a turn that has to wait for a summary waits at most `waitLimitMs` for it, however the
// summary call behaves, and then sends what it can. Judged against design.md sections A, C and the
// `waitLimitOf` rule (A1): a slow call, a stalled call, a silent call, a fast call, a second turn while a fold
// still runs, two folds in one turn, a request nothing can make fit, no limit, a background fold, and the
// settings rule.
//
// Pins:
//   1. A slow summary (3x the limit): the turn returns at about the limit, one `wait_limit` with sent true, and
//      the summary commits once after the turn.
//   2. A stalled call (some answer text, then the stream never ends): the turn returns at about the limit, and
//      the partial text is not a summary.
//   3. A silent call (no byte, summariser_timeout_ms 120000), and a silent duplicate as well: the turn returns at
//      about the limit, never at the 120 s timeout.
//   4. A fast call inside the limit: no `wait_limit`, no duplicate, and the fold commits inside the turn.
//   5. A second turn of the same session while the same fold still runs: it sends at once.
//   6. Two folds forced in one turn share one limit: the turn's wait is about one limit, not two.
//   7. A request nothing can make fit: the turn is not refused at the limit, `wait_limit` has sent false, and the
//      turn ends once the answer arrives and the fold commits.
//   8. waitLimitMs 0: the turn waits for the whole call, with no `wait_limit` and no duplicate.
//   9. A fold a background run already started (detached_folds 1) is subject to the same limit when a later
//      turn needs it.
//  10. `waitLimitOf`: absent is 8000, 0 and whole numbers are taken, and negative, fractional and non-number
//      values are refused.
//  11. A request that fits, with a fold offered and `detached_folds` 0: the turn waits at most the limit.
//
// Stub provider only: the summariser and the daemon are stubs. Limits are 200 ms, not 8 s.
//
// Phase 4 item 13 residual (t-vkpxpkvb), recorded 2026-12-28: pin 3 proves a single silent
// call (and a silent duplicate) returns at the test limit against a stub daemon; pin 10
// proves an absent limit defaults to 8000 ms. NOT proven: the real 8 s limit under load
// (stub checks run at 200 ms), and the cannot-fit path (pin 7, wait_limit sent false by
// design) combined with a silent call can still block a turn until summariser_timeout_ms
// (120 s). Gate condition: no paid angle-suite run starts until this residual is accepted
// by the operator or fixed in the plugin. No plugin code is changed here (outside the
// claimed scope of this item).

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

const module = (await import("../plugin/index.ts")) as any
const { handleContext, waitLimitOf, wireSummaryRoute } = module
const { readSettings } = await import("../plugin/settings.ts")

const SHIPPED = join(import.meta.dir, "..", "project", "settings-v3.json")
const settings = await readSettings(SHIPPED)

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const KEY = "deepseek/deepseek-flash"
const MODEL = { providerID: "deepseek", id: "deepseek-flash" }
const FOLD_OK = { version: 2, ok: true, verb: "commit", applied: true }

/** The limit used by the cases. Slow answers come at 3x it. */
const L = 200
const SLOW = 3 * L

const BODY = "lorem ipsum dolor sit amet ".repeat(1_850)
const user = (id: string, text: string) => ({ id, role: "user", content: [{ type: "text", text }] })
const rows = () => [user("u1", BODY), user("u2", BODY), user("u3", "the row the fold leaves behind")]

/** True when `value` is about `target`: a little under it or over it, never the 3x of a slow call. */
const about = (value: number, target: number) => value >= target * 0.9 - 10 && value <= target * 1.6 + 100

/** Waits until `ready()` holds, or gives up after `cap` ms. */
async function until(ready: () => boolean, cap = 2_000) {
  const start = Date.now()
  while (!ready() && Date.now() - start < cap) await Bun.sleep(2)
  return ready()
}

/**
 * A daemon that offers one fold per token until `folds` commits have landed. Fold k covers `sources[k]` (default
 * the first two rows). A projection names every row that stays, as a message, and each fold's summary where its
 * rows were. Every commit reply and every sync after a commit carries the projection, as the daemon does. A fold
 * that still runs is offered again under the same token.
 */
function daemon(options: { folds: number; sources?: string[][] }) {
  const sources = (k: number) => options.sources?.[k] ?? ["u1", "u2"]
  const commits: any[] = []
  const abandons: string[] = []
  const expands: string[] = []
  const expandable = new Map<string, string>()
  const faults = { commit: false }
  let rowIds = ["u1", "u2", "u3"]
  const projection = () => {
    const covered = new Map<string, number>()
    commits.forEach((_, k) => sources(k).forEach((id) => covered.set(id, k)))
    const out: any[] = []
    const placed = new Set<number>()
    for (const id of rowIds) {
      const k = covered.get(id)
      if (k === undefined) out.push({ kind: "message", id })
      else if (!placed.has(k)) {
        placed.add(k)
        out.push({ kind: "summary", block: 3 + k, at: sources(k)[0], covers: sources(k), text: "x" })
      }
    }
    return out
  }
  return {
    commits,
    abandons,
    expands,
    expandable,
    faults,
    async call(request: any) {
      if (request.verb === "commit") {
        commits.push(JSON.parse(JSON.stringify(request)))
        if (faults.commit) {
          commits.pop()
          throw new Error("the socket closed before the reply")
        }
        return { ...FOLD_OK, projection: projection() }
      }
      if (request.verb === "abandon") {
        abandons.push(String(request.fold))
        return { version: 2, ok: true, verb: "abandon", dropped: true }
      }
      if (request.verb === "expand") {
        expands.push(String(request.handle))
        const text = expandable.get(String(request.handle))
        return text === undefined ? { version: 2, ok: false } : { version: 2, ok: true, items: [{ handle: "row:7", text }] }
      }
      if (Array.isArray(request.rows)) rowIds = request.rows.map((row: any) => String(row.id))
      const k = commits.length
      const offering = k < options.folds
      const span = sources(k)
      const after = commits.length > 0
      return {
        version: 2,
        ok: true,
        verb: "sync",
        state: offering ? "over" : "within",
        tokens: offering ? 26_224 : 300,
        target_tokens: Number(request.target_tokens),
        moves: offering ? [{ kind: "fold", span: [span[0], span[span.length - 1]] }] : [],
        ...(offering
          ? {
              fold: {
                token: `f${k + 1}`,
                sources: span,
                span: [span[0], span[span.length - 1]],
                prompt: "Condense the rows.",
                summary_target_tokens: 400,
                bound_tokens: 500,
              },
            }
          : {}),
        ...(after ? { projection: projection() } : {}),
        terminal: { kind: "within" },
      }
    },
  }
}

/**
 * The summariser on the stateless route. Call n follows plan[n] (the last step for later calls). `after` counts
 * from the call's own start. A silent step never answers and never fails.
 */
function summariser(plan: Array<{ after?: number; text?: string; fail?: string; silent?: boolean }>) {
  const calls: Array<{ t: number; prompt: string }> = []
  return {
    calls,
    text(args: { prompt: string }) {
      const index = calls.length
      calls.push({ t: Date.now(), prompt: args.prompt })
      const step = plan[Math.min(index, plan.length - 1)]
      if (step === undefined || step.silent === true) return new Promise(() => {})
      return new Promise((resolve, reject) =>
        setTimeout(() => (step.fail !== undefined ? reject(new Error(step.fail)) : resolve({ text: step.text })), step.after ?? 0),
      )
    },
  }
}

/**
 * A session-route host: `session.generate` answers through the `http.response` hook as OpenCode does. `answer`
 * decides what each call does with the hook it is given.
 */
function sessionHost(answer: (call: number, hooks: Map<string, any>) => Promise<unknown>) {
  const hooks = new Map<string, any>()
  let calls = 0
  const ctx: any = {
    model: { list: async () => [{ providerID: MODEL.providerID, id: MODEL.id, limit: { output: 8_192 } }] },
    session: {
      context: async () => [],
      hook: async (name: string, fn: any) => {
        hooks.set(name, fn)
        return { dispose: async () => void (hooks.get(name) === fn && hooks.delete(name)) }
      },
      generate: (_input: unknown) => answer(calls++, hooks),
    },
    generate: { text: async () => ({ text: "A stateless summary." }) },
  }
  return { ctx, hooks, calls: () => calls }
}

/** Deps for handleContext. The events are collected in `log`, with the kind first. */
function depsFor(
  backend: any,
  summary: { text: (args: any) => unknown },
  options: { limit: number; window: number; timeout?: number; detached?: number; ctx?: any },
) {
  const log: Array<Record<string, any>> = []
  const events = {
    append: (kind: string, _session: string, detail: Record<string, unknown>) => {
      log.push({ kind, ...detail })
    },
  }
  const ctx = options.ctx ?? {
    session: { context: async () => [] },
    generate: { text: summary.text },
    experimental: { generate: { text: summary.text } },
  }
  const deps: any = {
    backend,
    ctx,
    options: {},
    windows: new Map([[KEY, options.window]]),
    settings: { ...settings, summariser_timeout_ms: options.timeout ?? 120_000, detached_folds: options.detached ?? 0 },
    requests: new Map(),
    calibration: new Map(),
    enabled: true,
    events,
    waitLimitMs: options.limit,
  }
  return { deps, log }
}

/** One turn. Returns the event, whose messages are what the turn sent. */
async function turn(deps: any, sessionID: string, messages: unknown[] = rows()) {
  const event: any = { sessionID, model: MODEL, messages, options: { maxTokens: 1_024 }, system: null, tools: null }
  await handleContext(deps, event)
  return event
}

/** The estimate the plugin makes of the rows, read from an admission with room for everything. */
async function estimateOf(messages: unknown[]): Promise<number> {
  const { deps, log } = depsFor(daemon({ folds: 0 }), summariser([]), { limit: 0, window: 10_000_000 })
  await turn(deps, "ses_probe", messages)
  const admission = log.find((entry) => entry.kind === "admission")
  return Number(admission?.est)
}

const E = await estimateOf(rows())
/** Over the planning budget but within the dispatch budget: a fold is wanted and the request can be sent. */
const WINDOW_OVER = E + 6_000
/** Nothing can be sent until the fold commits. */
const WINDOW_SMALL = E - 6_000
check("setup: the rows have a measured estimate", Number.isFinite(E) && E > 0, `est ${E}`)

const admissions = (log: Array<Record<string, any>>, reason: string) => log.filter((entry) => entry.kind === "admission" && entry.reason === reason)
const waits = (log: Array<Record<string, any>>) => log.filter((entry) => entry.kind === "wait_limit")
const duplicates = (log: Array<Record<string, any>>) => log.filter((entry) => entry.kind === "summary_duplicate")

// ---------------------------------------------------------------------------
// 1: a slow summary. The turn returns at the limit and sends; the summary commits once afterwards.
// ---------------------------------------------------------------------------
{
  const d = daemon({ folds: 1 })
  const s = summariser([{ after: SLOW, text: "THE SUMMARY" }])
  const { deps, log } = depsFor(d, s, { limit: L, window: WINDOW_OVER })
  const started = Date.now()
  await turn(deps, "ses_c1")
  const took = Date.now() - started
  check("c1: the turn returns at about the limit, not at the 3x of the slow call", about(took, L), `${took} ms`)
  const sent = waits(log)
  check("c1: exactly one wait_limit event, with sent true", sent.length === 1 && sent[0].sent === true, JSON.stringify(sent))
  const [admission] = admissions(log, "wait_limit")
  check(
    "c1: the request sent at the limit is over the planning budget and within the dispatch budget",
    admission !== undefined && admission.est > admission.planning_budget && admission.est <= admission.budget,
    JSON.stringify(admission),
  )
  check("c1: blocked_ms on the admission is near the limit", admission !== undefined && about(admission.blocked_ms, L), JSON.stringify(admission?.blocked_ms))
  check("c1: the summary is not committed by the time the turn returns", d.commits.length === 0, `${d.commits.length} commit(s)`)
  await until(() => d.commits.length > 0)
  await Bun.sleep(50)
  check("c1: the summary commits afterwards, exactly once", d.commits.length === 1 && d.commits[0].summary === "THE SUMMARY", JSON.stringify(d.commits.map((c: any) => c.fold)))
}

// ---------------------------------------------------------------------------
// 2: a stalled call: the answer begins, then the stream never ends. The turn returns at the limit, and the
// partial text is not a summary.
// ---------------------------------------------------------------------------
{
  const d = daemon({ folds: 1 })
  const host = sessionHost(async (_call, hooks) => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const line = `data: ${JSON.stringify({ choices: [{ index: 0, delta: { role: "assistant", content: "Partial answer" } }] })}\n\n`
        controller.enqueue(new TextEncoder().encode(line))
      },
    })
    void Promise.resolve(hooks.get("http.response")?.({ sessionID: "ses_c2", kind: "generate", response: new Response(body, { headers: { "content-type": "text/event-stream" } }) })).catch(() => undefined)
    return new Promise(() => {})
  })
  const { deps, log } = depsFor(d, summariser([]), { limit: L, window: WINDOW_OVER, ctx: host.ctx })
  await wireSummaryRoute(deps, host.ctx)
  const started = Date.now()
  await turn(deps, "ses_c2")
  const took = Date.now() - started
  check("c2: the turn returns at about the limit while the stream never ends", about(took, L), `${took} ms`)
  check("c2: one wait_limit event, with sent true", waits(log).length === 1 && waits(log)[0].sent === true, JSON.stringify(waits(log)))
  const [admissionC2] = admissions(log, "wait_limit")
  check("c2: blocked_ms on the admission is near the limit", admissionC2 !== undefined && about(admissionC2.blocked_ms, L), JSON.stringify(admissionC2?.blocked_ms))
  await Bun.sleep(40)
  check("c2: the partial text is not committed as a summary", d.commits.length === 0, `${d.commits.length} commit(s)`)
}

// ---------------------------------------------------------------------------
// 3: a silent call: no answer and no byte, with summariser_timeout_ms 120000. The turn returns at the limit,
// not at the timeout. Then the same with a silent duplicate as well.
// ---------------------------------------------------------------------------
{
  const d = daemon({ folds: 1 })
  const s = summariser([{ silent: true }])
  const { deps, log } = depsFor(d, s, { limit: L, window: WINDOW_OVER, timeout: 120_000 })
  const started = Date.now()
  await turn(deps, "ses_c3a")
  const took = Date.now() - started
  check("c3: a silent call: the turn returns at about the limit, not at 120 s", about(took, L) && took < 5_000, `${took} ms`)
  const [admission] = admissions(log, "wait_limit")
  check("c3: a silent call: the admission's blocked_ms is near the limit", admission !== undefined && about(admission.blocked_ms, L), JSON.stringify(admission?.blocked_ms))
  check("c3: a silent call: the wait_limit event has sent true", waits(log).length === 1 && waits(log)[0].sent === true, JSON.stringify(waits(log)))
}
{
  const d = daemon({ folds: 1 })
  const s = summariser([{ silent: true }])
  const { deps, log } = depsFor(d, s, { limit: L, window: WINDOW_OVER, timeout: 120_000 })
  const started = Date.now()
  await turn(deps, "ses_c3b")
  const took = Date.now() - started
  await until(() => s.calls.length === 2 && duplicates(log).length === 1, 400)
  check("c3: a silent call and a silent duplicate: the turn still returns at about the limit", about(took, L) && took < 5_000, `${took} ms`)
  check("c3: a silent call and a silent duplicate: the duplicate was started once", s.calls.length === 2 && duplicates(log).length === 1, `${s.calls.length} request(s), ${duplicates(log).length} duplicate event(s)`)
}

// ---------------------------------------------------------------------------
// 4: a fast call inside the limit: no wait_limit, no duplicate, and the fold commits inside the turn.
// ---------------------------------------------------------------------------
{
  const d = daemon({ folds: 1 })
  const s = summariser([{ after: 20, text: "FAST SUMMARY" }])
  const { deps, log } = depsFor(d, s, { limit: L, window: WINDOW_OVER })
  await turn(deps, "ses_c4")
  check("c4: no wait_limit event for a call inside the limit", waits(log).length === 0, JSON.stringify(waits(log)))
  check("c4: no duplicate for a call inside the limit", s.calls.length === 1 && duplicates(log).length === 0, `${s.calls.length} request(s)`)
  check("c4: the fold commits inside the turn", d.commits.length === 1 && d.commits[0].summary === "FAST SUMMARY", `${d.commits.length} commit(s)`)
}

// ---------------------------------------------------------------------------
// 5: a second turn of the same session while the same fold still runs: it sends at once, without waiting the
// limit again, and no second summary call is made.
// ---------------------------------------------------------------------------
{
  const d = daemon({ folds: 1 })
  const s = summariser([{ after: SLOW, text: "THE SUMMARY" }])
  const { deps, log } = depsFor(d, s, { limit: L, window: WINDOW_OVER })
  await turn(deps, "ses_c5")
  const started = Date.now()
  await turn(deps, "ses_c5", [...rows(), user("u4", "one more question")])
  const took = Date.now() - started
  check("c5: the second turn sends at once, well inside the limit", took < L / 2, `${took} ms`)
  check("c5: the second turn records a wait_limit with sent true", waits(log).length === 2 && waits(log)[1].sent === true, JSON.stringify(waits(log)))
  check("c5: still one summary call", s.calls.length === 1, `${s.calls.length} call(s)`)
  await until(() => d.commits.length > 0)
  await Bun.sleep(40)
  check("c5: the summary commits once", d.commits.length === 1, `${d.commits.length} commit(s)`)
}

// ---------------------------------------------------------------------------
// 6: two folds forced in one turn. The first is fast and commits; the second is slow. The turn's total wait is
// about one limit, because the limit counts from the turn's first wait.
// ---------------------------------------------------------------------------
{
  // u2 is twice the size of a body, so after the first fold (which covers u1) the request is still over the
  // planning budget and within the dispatch budget: a second fold is forced, and the window is sized for that.
  const big = BODY + BODY
  const est23 = await estimateOf([user("u2", big), user("u3", "the row the fold leaves behind")])
  const window6 = est23 + 5_072
  const d = daemon({ folds: 2, sources: [["u1"], ["u2"]] })
  // The first fold takes 0.6 of the limit, so a limit that restarted for the second fold would be seen as a turn
  // of about 1.6 limits.
  const s = summariser([{ after: Math.round(0.6 * L), text: "FIRST FOLD" }, { after: SLOW, text: "SECOND FOLD" }])
  const { deps, log } = depsFor(d, s, { limit: L, window: window6 })
  const started = Date.now()
  await turn(deps, "ses_c6", [user("u1", BODY), user("u2", big), user("u3", "the row the fold leaves behind")])
  const took = Date.now() - started
  check("c6: two folds in one turn share one limit: the turn waits about one limit", took >= L * 0.9 && took <= L * 1.25, `${took} ms`)
  check("c6: exactly one wait_limit event", waits(log).length === 1, JSON.stringify(waits(log)))
  await until(() => d.commits.length >= 2, 2_000)
  check("c6: both folds commit, the first inside the turn", d.commits[0]?.summary === "FIRST FOLD", JSON.stringify(d.commits.map((c: any) => c.summary)))
  check("c6: the second commits once it answers", d.commits.length === 2 && d.commits[1]?.summary === "SECOND FOLD", `${d.commits.length} commit(s)`)
}

// ---------------------------------------------------------------------------
// 7: nothing can be made to fit before the fold commits. The turn is not refused at the limit; wait_limit has
// sent false; the turn ends once the answer arrives and the fold commits.
// ---------------------------------------------------------------------------
{
  const d = daemon({ folds: 1 })
  const s = summariser([{ after: 2 * L, text: "THE SUMMARY" }])
  const { deps, log } = depsFor(d, s, { limit: L, window: WINDOW_SMALL })
  const started = Date.now()
  let refused: unknown = undefined
  try {
    await turn(deps, "ses_c7")
  } catch (error) {
    refused = error
  }
  const took = Date.now() - started
  check("c7: the turn is not refused at the limit", refused === undefined, String(refused ?? ""))
  check("c7: exactly one wait_limit event, with sent false", waits(log).length === 1 && waits(log)[0].sent === false, JSON.stringify(waits(log)))
  check("c7: the turn ends once the answer arrives, not at the limit", took >= 2 * L - 30 && took < 4 * L, `${took} ms`)
  check("c7: the fold commits inside the turn, once", d.commits.length === 1 && d.commits[0].summary === "THE SUMMARY", `${d.commits.length} commit(s)`)
}

// ---------------------------------------------------------------------------
// 8: waitLimitMs 0: the turn waits for the whole call. No wait_limit, no duplicate.
// ---------------------------------------------------------------------------
{
  const d = daemon({ folds: 1 })
  const s = summariser([{ after: SLOW, text: "THE SUMMARY" }])
  const { deps, log } = depsFor(d, s, { limit: 0, window: WINDOW_OVER })
  const started = Date.now()
  await turn(deps, "ses_c8")
  const took = Date.now() - started
  check("c8: with no limit the turn waits for the whole call", took >= SLOW - 30, `${took} ms`)
  check("c8: no wait_limit event", waits(log).length === 0, JSON.stringify(waits(log)))
  check("c8: no duplicate", s.calls.length === 1 && duplicates(log).length === 0, `${s.calls.length} request(s)`)
  check("c8: the fold commits inside the turn", d.commits.length === 1 && d.commits[0].summary === "THE SUMMARY", `${d.commits.length} commit(s)`)
}

// ---------------------------------------------------------------------------
// 9: a fold a background run already started (detached_folds 1). A later turn that needs it is subject to the
// same limit.
// ---------------------------------------------------------------------------
{
  const d = daemon({ folds: 1 })
  const s = summariser([{ after: SLOW, text: "BACKGROUND SUMMARY" }])
  // The first turn fits its window and the daemon offers a fold: with detached_folds 1 the fold starts in the
  // background and this turn does not wait for it.
  const { deps, log } = depsFor(d, s, { limit: L, window: 200_000, detached: 1 })
  const first = Date.now()
  await turn(deps, "ses_c9")
  check("c9: the first turn does not wait for the background fold", Date.now() - first < L / 2, `${Date.now() - first} ms`)
  const started9 = await until(() => s.calls.length === 1, 500)
  check("c9: the background fold has started its one call", started9 && s.calls.length === 1, `${s.calls.length} call(s)`)
  // A later turn that needs the fold waits for it, up to the limit. A new row keeps the request from being replayed.
  deps.windows.set(KEY, WINDOW_OVER)
  const second = Date.now()
  await turn(deps, "ses_c9", [...rows(), user("u4", "one more question")])
  const took = Date.now() - second
  check("c9: the later turn that needs the background fold waits about the limit", about(took, L), `${took} ms`)
  check("c9: exactly one wait_limit event, with sent true", waits(log).length === 1 && waits(log)[0].sent === true, JSON.stringify(waits(log)))
  await until(() => d.commits.length > 0)
  await Bun.sleep(40)
  check("c9: the background summary commits once", d.commits.length === 1 && d.commits[0].summary === "BACKGROUND SUMMARY", `${d.commits.length} commit(s)`)
}

// ---------------------------------------------------------------------------
// 11: a request that already fits, with a fold offered and detached_folds 0 (design C6). The turn waits for the
// fold up to the limit, then dispatches the request it has, and the fold commits later.
// ---------------------------------------------------------------------------
{
  const d = daemon({ folds: 1 })
  const s = summariser([{ after: SLOW, text: "FITS SUMMARY" }])
  const { deps, log } = depsFor(d, s, { limit: L, window: 200_000 })
  const started = Date.now()
  const sent = await turn(deps, "ses_c11")
  const took = Date.now() - started
  check("c11: a fitting request with a fold offered waits about the limit, not for the call", about(took, L), `${took} ms`)
  check("c11: one wait_limit event, with sent true", waits(log).length === 1 && waits(log)[0].sent === true, JSON.stringify(waits(log)))
  check("c11: the request dispatched is the host's own rows", sent.messages?.length === 3, `${sent.messages?.length} message(s)`)
  await until(() => d.commits.length > 0)
  await Bun.sleep(40)
  check("c11: the fold commits once afterwards", d.commits.length === 1 && d.commits[0].summary === "FITS SUMMARY", `${d.commits.length} commit(s)`)
}

// ---------------------------------------------------------------------------
// 10: the setting. Absent is 8000; 0 and whole numbers are taken; negative, fractional and non-number values are
// refused.
// ---------------------------------------------------------------------------
{
  check("c10: absent waitLimitMs is 8000", waitLimitOf({}) === 8_000, String(waitLimitOf({})))
  check("c10: waitLimitMs 0 is taken as 0", waitLimitOf({ waitLimitMs: 0 }) === 0)
  check("c10: a whole number is taken as given", waitLimitOf({ waitLimitMs: 250 }) === 250)
  for (const [label, value] of [
    ["negative", -1],
    ["fractional", 1.5],
    ["a string", "5000"],
    ["a boolean", true],
  ] as const) {
    let refused = false
    try {
      waitLimitOf({ waitLimitMs: value as any })
    } catch {
      refused = true
    }
    check(`c10: ${label} waitLimitMs is refused`, refused)
  }
}

console.log(failures === 0 ? "ok   checks/turn-wait-limit.ts: every check passed" : `FAIL checks/turn-wait-limit.ts: ${failures} check(s) failed`)
process.exit(failures === 0 ? 0 : 1)
