// One duplicate summary call per fold, once a call passes the wait limit. Judged against design.md section E
// (askWithDuplicate, the session route's twin, the stateless route, usage records, the event) and the wait
// limit of section C. Pins:
//   1. A first call slower than the limit gets exactly one duplicate, started at the limit. The first answer with
//      text wins, both when the first call wins and when the duplicate wins. The fold commits once.
//   2. Never more than one duplicate per fold. A first call that comes back empty after the duplicate ran, with
//      the duplicate empty too, gets one retry, and the retry gets no duplicate. Expected requests: 3 (the
//      first, its one duplicate, and the one retry).
//   3. A first session call that fails while the duplicate runs: no stateless fallback is bought, and the
//      duplicate's answer is used.
//   4. Usage: one record per finished request. The duplicate's record says duplicate true, and a losing request
//      that ends later is still recorded.
//   5. After a win nothing is left: no armed entry on the session route and no `http.response` hook standing,
//      also when the losing call never ends.
//   6. No summary prompt that reaches the provider carries the plugin's mark, and both requests of a pair carry
//      the same messages.
//   7. One `summary_duplicate` event per duplicate.
//   8. summariser_timeout_ms passes with both requests in flight: two `timeout` usage records, and an answer that
//      lands later is committed once.
//
// Stub provider only. Limits are 150 to 200 ms; the summariser is a stub that answers when the case says so.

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
const { handleContext, wireSummaryRoute } = module
const { readSettings } = await import("../plugin/settings.ts")
const { throughResponseHook } = await import("./support/provider-response.ts")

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
const PROJECTION = [{ kind: "summary", block: 3, at: "u1", covers: ["u1", "u2"], text: "x" }]
const MARK_TEXT = "folder-oc2 summary request"

/** The wait limit of every case. A first call answers at 2x or 3x of it. */
const L = 150
const SLOW = 2 * L

const BODY = "lorem ipsum dolor sit amet ".repeat(1_850)
const user = (id: string, text: string) => ({ id, role: "user", content: [{ type: "text", text }] })
const rows = () => [user("u1", BODY), user("u2", BODY), user("u3", "the row the fold leaves behind")]

/** Waits until `ready()` holds, or gives up after `cap` ms. */
async function until(ready: () => boolean, cap = 2_000) {
  const start = Date.now()
  while (!ready() && Date.now() - start < cap) await Bun.sleep(2)
  return ready()
}

/** A daemon that offers one fold until its commit lands, and names the retained rows in each projection. */
function daemon() {
  const commits: any[] = []
  let rowIds = ["u1", "u2", "u3"]
  const projection = () => (commits.length === 0 ? rowIds.map((id) => ({ kind: "message", id })) : PROJECTION)
  return {
    commits,
    async call(request: any) {
      if (request.verb === "commit") {
        commits.push(JSON.parse(JSON.stringify(request)))
        return { ...FOLD_OK, projection: PROJECTION }
      }
      if (request.verb === "abandon") return { version: 2, ok: true, verb: "abandon", dropped: true }
      if (request.verb === "expand") return { version: 2, ok: false }
      if (Array.isArray(request.rows)) rowIds = request.rows.map((row: any) => String(row.id))
      const offering = commits.length === 0
      return {
        version: 2,
        ok: true,
        verb: "sync",
        state: offering ? "over" : "within",
        tokens: offering ? 26_224 : 300,
        target_tokens: Number(request.target_tokens),
        moves: offering ? [{ kind: "fold", span: ["u1", "u2"] }] : [],
        ...(offering
          ? {
              fold: {
                token: "f1",
                sources: ["u1", "u2"],
                span: ["u1", "u2"],
                prompt: "Condense the two rows.",
                summary_target_tokens: 400,
                bound_tokens: 500,
              },
            }
          : {}),
        ...(commits.length > 0 ? { projection: projection() } : {}),
        terminal: { kind: "within" },
      }
    },
  }
}

type Step = { after?: number; text?: string; fail?: string; silent?: boolean }

/**
 * The stateless summariser. Call n follows plan[n] (the last step for later calls). `after` counts from the
 * call's own start. A silent step never answers.
 */
function stateless(plan: Step[]) {
  const calls: Array<{ t: number; prompt: string }> = []
  return {
    calls,
    stateless: 0,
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
 * The session route. `session.generate` runs the host's generate hook on the request, as OpenCode does, then
 * answers through the `http.response` hook. Each request is kept after the hook, so what reaches the provider
 * is what is checked. `watching` counts the `http.response` hooks that stand.
 */
function session(plan: Step[], options: { stateless?: (args: any) => unknown } = {}) {
  const hooks = new Map<string, any>()
  const sent: any[] = []
  let watching = 0
  let stateCalls = 0
  const ctx: any = {
    model: { list: async () => [{ providerID: MODEL.providerID, id: MODEL.id, limit: { output: 64_000 } }] },
    session: {
      context: async () => [],
      hook: async (name: string, fn: any) => {
        hooks.set(name, fn)
        if (name !== "http.response") return undefined
        watching++
        return { dispose: async () => void (watching--, hooks.get(name) === fn && hooks.delete(name)) }
      },
      generate: async (input: { sessionID?: string; prompt: string }) => {
        const index = sent.length
        const sid = String(input.sessionID ?? "")
        const event: any = {
          sessionID: sid,
          agent: "build",
          kind: "generate",
          model: MODEL,
          system: ["You are an agent."],
          tools: { read: { description: "Read a file", input: { type: "object" } } },
          options: {},
          messages: [user("u1", "alpha"), user("u2", "beta"), user("prompt", input.prompt)],
        }
        hooks.get("generate")?.(event)
        sent.push(event)
        const step = plan[Math.min(index, plan.length - 1)]
        if (step === undefined || step.silent === true) return new Promise(() => {})
        await new Promise((resolve) => setTimeout(resolve, step.after ?? 0))
        if (step.fail !== undefined) throw new Error(step.fail)
        await throughResponseHook(hooks.get("http.response"), sid, step.text ?? "")
        return { text: step.text, tokens: { input: 900, output: 40, reasoning: 0, cache: { read: 0, write: 0 } }, cost: 0.002 }
      },
    },
    generate: {
      text: async (args: any) => {
        stateCalls++
        return options.stateless ? options.stateless(args) : { text: "A stateless summary." }
      },
    },
  }
  return { ctx, sent, hooks, watching: () => watching, stateCalls: () => stateCalls }
}

/** Deps for handleContext. Every event is collected in `log`, with its kind first. */
function depsFor(backend: any, ctx: any, options: { limit: number; window: number; timeout?: number }) {
  const log: Array<Record<string, any>> = []
  const events = {
    append: (kind: string, sessionID: string, detail: Record<string, unknown>) => {
      log.push({ kind, sessionID, ...detail })
    },
  }
  const deps: any = {
    backend,
    ctx,
    options: {},
    windows: new Map([[KEY, options.window]]),
    settings: { ...settings, summariser_timeout_ms: options.timeout ?? 120_000 },
    requests: new Map(),
    calibration: new Map(),
    enabled: true,
    events,
    waitLimitMs: options.limit,
  }
  return { deps, log }
}

async function turn(deps: any, sessionID: string, messages: unknown[] = rows()) {
  const event: any = { sessionID, model: MODEL, messages, options: { maxTokens: 1_024 }, system: null, tools: null }
  await handleContext(deps, event)
  return event
}

/** The estimate the plugin makes of the rows, from an admission with room for everything. */
async function estimateOf(messages: unknown[]): Promise<number> {
  const { deps, log } = depsFor(daemon(), { session: { context: async () => [] }, generate: { text: async () => ({ text: "" }) } }, { limit: 0, window: 10_000_000 })
  await turn(deps, "ses_probe", messages)
  return Number(log.find((entry) => entry.kind === "admission")?.est)
}

const E = await estimateOf(rows())
/** Over the planning budget and within the dispatch budget: a fold is wanted, and the turn sends at the limit. */
const WINDOW_OVER = E + 6_000

const usages = (log: Array<Record<string, any>>) => log.filter((entry) => entry.kind === "usage" && entry.call === "summary")
const duplicates = (log: Array<Record<string, any>>) => log.filter((entry) => entry.kind === "summary_duplicate")
const near = (value: number, target: number) => value >= target - 30 && value <= target + 120

// ---------------------------------------------------------------------------
// 1a: the first call wins. The duplicate starts at the limit; the first answer wins; one commit.
// ---------------------------------------------------------------------------
{
  const d = daemon()
  const s = stateless([{ after: 2 * L, text: "FIRST ANSWER" }, { after: 2 * L, text: "SECOND ANSWER" }])
  const { deps, log } = depsFor(d, { session: { context: async () => [] }, generate: { text: s.text }, experimental: { generate: { text: s.text } } }, { limit: L, window: WINDOW_OVER })
  await turn(deps, "ses_1a")
  await until(() => s.calls.length === 2, 500)
  check("1a: the duplicate starts at the limit, after the first call", s.calls.length === 2 && near(s.calls[1].t - s.calls[0].t, L), `${s.calls.length} request(s), ${s.calls.length === 2 ? s.calls[1].t - s.calls[0].t : "?"} ms apart`)
  await until(() => d.commits.length > 0 && usages(log).length === 2, 1_500)
  check("1a: the first answer with text wins and is committed", d.commits.length === 1 && d.commits[0].summary === "FIRST ANSWER", JSON.stringify(d.commits.map((c: any) => c.summary)))
  check("1a: the fold commits once", d.commits.length === 1, `${d.commits.length} commit(s)`)
  const dup = duplicates(log)
  check("1a: exactly one summary_duplicate event", dup.length === 1, JSON.stringify(dup))
}

// ---------------------------------------------------------------------------
// 1b: the duplicate wins. The first call answers later, and its text is not the summary.
// ---------------------------------------------------------------------------
{
  const d = daemon()
  const s = stateless([{ after: 3 * L, text: "FIRST ANSWER" }, { after: L, text: "SECOND ANSWER" }])
  const { deps, log } = depsFor(d, { session: { context: async () => [] }, generate: { text: s.text }, experimental: { generate: { text: s.text } } }, { limit: L, window: WINDOW_OVER })
  await turn(deps, "ses_1b")
  await until(() => d.commits.length > 0, 1_500)
  check("1b: the duplicate's answer wins and is committed", d.commits.length === 1 && d.commits[0].summary === "SECOND ANSWER", JSON.stringify(d.commits.map((c: any) => c.summary)))
  await until(() => usages(log).length === 2, 1_500)
  await Bun.sleep(40)
  check("1b: the fold commits once, though the first call answers later", d.commits.length === 1, `${d.commits.length} commit(s)`)
}

// ---------------------------------------------------------------------------
// 2: one duplicate at most. The first call and its duplicate are both empty, and the retry is slow. Expected
// requests: 3, the first, its one duplicate and the one retry. The retry gets no duplicate.
// ---------------------------------------------------------------------------
{
  const d = daemon()
  const s = stateless([{ after: SLOW, text: "" }, { after: SLOW, text: "" }, { after: 2 * SLOW, text: "RETRY ANSWER" }])
  const { deps, log } = depsFor(d, { session: { context: async () => [] }, generate: { text: s.text }, experimental: { generate: { text: s.text } } }, { limit: L, window: WINDOW_OVER })
  await turn(deps, "ses_2")
  await until(() => d.commits.length > 0, 3_000)
  check(
    "2: expected 3 requests (the first, its one duplicate, the one retry), and no second duplicate: made 3",
    s.calls.length === 3,
    `${s.calls.length} request(s)`,
  )
  check("2: one summary_duplicate event for the fold", duplicates(log).length === 1, `${duplicates(log).length} event(s)`)
  check("2: the retry's answer is the summary, and it commits once", d.commits.length === 1 && d.commits[0].summary === "RETRY ANSWER", JSON.stringify(d.commits.map((c: any) => c.summary)))
}

// ---------------------------------------------------------------------------
// 3: the first session call fails while the duplicate runs. No stateless fallback is bought; the duplicate's
// answer is used.
// ---------------------------------------------------------------------------
{
  const d = daemon()
  const host = session([{ after: SLOW, fail: "the connection was lost" }, { after: 2 * SLOW, text: "DUPLICATE ANSWER" }])
  const { deps } = depsFor(d, host.ctx, { limit: L, window: WINDOW_OVER })
  await wireSummaryRoute(deps, host.ctx)
  await turn(deps, "ses_3")
  await until(() => d.commits.length > 0, 2_500)
  check("3: no stateless fallback is bought while the duplicate runs", host.stateCalls() === 0, `${host.stateCalls()} stateless call(s)`)
  check("3: the two session requests were made", host.sent.length === 2, `${host.sent.length} request(s)`)
  check("3: the duplicate's answer is the summary and commits once", d.commits.length === 1 && d.commits[0].summary === "DUPLICATE ANSWER", JSON.stringify(d.commits.map((c: any) => c.summary)))
}

// ---------------------------------------------------------------------------
// 4: usage records. One per finished request; the duplicate's says duplicate true; the losing request that ends
// later is still recorded.
// ---------------------------------------------------------------------------
{
  const d = daemon()
  const s = stateless([{ after: 2 * L, text: "FIRST ANSWER" }, { after: 2 * L, text: "SECOND ANSWER" }])
  const { deps, log } = depsFor(d, { session: { context: async () => [] }, generate: { text: s.text }, experimental: { generate: { text: s.text } } }, { limit: L, window: WINDOW_OVER })
  await turn(deps, "ses_4")
  await until(() => usages(log).length === 2, 2_000)
  const records = usages(log)
  check("4: one usage record per finished request, two in all", records.length === 2, `${records.length} record(s)`)
  check(
    "4: the duplicate's record says duplicate true, the first's says false",
    records.filter((r) => r.duplicate === true).length === 1 && records.filter((r) => r.duplicate === false).length === 1,
    JSON.stringify(records.map((r) => [r.duplicate, r.outcome])),
  )
  check("4: the losing request that ends later is recorded as answered", records.every((r) => r.outcome === "answered"), JSON.stringify(records.map((r) => r.outcome)))
}

// ---------------------------------------------------------------------------
// 5a: after a win nothing is left. Both requests end.
// 5b: the same when the losing call never ends.
// ---------------------------------------------------------------------------
for (const [label, plan] of [
  ["5a", [{ after: 2 * L, text: "FIRST ANSWER" }, { after: 2 * L, text: "SECOND ANSWER" }]],
  ["5b", [{ silent: true }, { after: 2 * L, text: "WINNER ANSWER" }]],
] as const) {
  const d = daemon()
  const host = session([...plan])
  const { deps } = depsFor(d, host.ctx, { limit: L, window: WINDOW_OVER })
  await wireSummaryRoute(deps, host.ctx)
  await turn(deps, `ses_${label}`)
  await until(() => d.commits.length > 0, 2_000)
  await Bun.sleep(3 * L)
  check(`${label}: both requests went through the session route`, host.sent.length === 2, `${host.sent.length} request(s)`)
  check(`${label}: after the win no armed call is left on the session route`, deps.summaryRoute.armed.size === 0, `${deps.summaryRoute.armed.size} armed`)
  check(`${label}: and no http.response hook stands`, host.watching() === 0 && !host.hooks.has("http.response"), `${host.watching()} standing`)
  check(`${label}: the fold commits once`, d.commits.length === 1, `${d.commits.length} commit(s)`)
}

// ---------------------------------------------------------------------------
// 6: no summary prompt that reaches the provider carries the plugin's mark, and the two requests of a pair carry
// the same messages.
// ---------------------------------------------------------------------------
{
  const d = daemon()
  const host = session([{ after: 2 * L, text: "FIRST ANSWER" }, { after: 2 * L, text: "SECOND ANSWER" }])
  const { deps } = depsFor(d, host.ctx, { limit: L, window: WINDOW_OVER })
  await wireSummaryRoute(deps, host.ctx)
  await turn(deps, "ses_6")
  await until(() => host.sent.length === 2, 1_000)
  await Bun.sleep(2 * L)
  const texts = host.sent.map((event) => JSON.stringify(event.messages))
  check("6: both requests of the pair reached the provider", host.sent.length === 2, `${host.sent.length} request(s)`)
  check("6: no request that reaches the provider carries the plugin's mark", texts.every((text) => !text.includes(MARK_TEXT)), texts.find((text) => text.includes(MARK_TEXT))?.slice(0, 160) ?? "")
  check("6: the pair carries the same messages", host.sent.length === 2 && texts[0] === texts[1], texts.map((text) => text.length).join(" / "))
}

// ---------------------------------------------------------------------------
// 7: one summary_duplicate event per duplicate. Two folds in two sessions, each with its duplicate: two events.
// ---------------------------------------------------------------------------
{
  const log: Array<Record<string, any>> = []
  for (const sid of ["ses_7a", "ses_7b"]) {
    const d = daemon()
    const s = stateless([{ after: 2 * L, text: "FIRST ANSWER" }, { after: 2 * L, text: "SECOND ANSWER" }])
    const { deps, log: own } = depsFor(d, { session: { context: async () => [] }, generate: { text: s.text }, experimental: { generate: { text: s.text } } }, { limit: L, window: WINDOW_OVER })
    await turn(deps, sid)
    await until(() => d.commits.length > 0, 1_500)
    log.push(...own)
  }
  const events = duplicates(log)
  check("7: one summary_duplicate event per duplicate, two in all", events.length === 2, `${events.length} event(s)`)
  check("7: each event names its fold and the time the first call had run", events.every((e) => e.fold === "f1" && near(e.after_ms, L)), JSON.stringify(events))
}

// ---------------------------------------------------------------------------
// 8: summariser_timeout_ms passes with both requests in flight. Two timeout records, and the late answer commits
// once.
// ---------------------------------------------------------------------------
{
  const d = daemon()
  const s = stateless([{ after: 1_000, text: "LATE ANSWER" }, { silent: true }])
  const { deps, log } = depsFor(d, { session: { context: async () => [] }, generate: { text: s.text }, experimental: { generate: { text: s.text } } }, { limit: L, window: WINDOW_OVER, timeout: 4 * L })
  await turn(deps, "ses_8")
  await until(() => usages(log).length === 2, 2 * L * 4 + 500)
  const timed = usages(log).filter((r) => r.outcome === "timeout")
  check("8: both requests in flight at the timeout are recorded as timeout", timed.length === 2, JSON.stringify(usages(log).map((r) => [r.duplicate, r.outcome])))
  await until(() => d.commits.length > 0, 2_000)
  await Bun.sleep(40)
  check("8: the answer that lands after the timeout commits once", d.commits.length === 1 && d.commits[0].summary === "LATE ANSWER", `${d.commits.length} commit(s)`)
  check("8: and it writes no second usage record", usages(log).length === 2, `${usages(log).length} record(s)`)
}

if (failures > 0) {
  console.log(`FAIL checks/summary-duplicate.ts: ${failures} check(s) failed`)
  process.exit(1)
}
console.log("ok   checks/summary-duplicate.ts: every check passed")
process.exit(0)
