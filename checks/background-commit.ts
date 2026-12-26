/**
 * Background commits and what follows a commit whose outcome is not known:
 *
 * - a turn that waited for a background fold reads the unresolved-commit record again
 *   before its next sync, so the reconciling sync carries the token;
 * - a late answer, which lands after its turn stopped waiting, classifies the commit
 *   reply the way an ordinary commit does and records an unknown outcome;
 * - a repeated summary call (the no-text retry, the fallback to the stateless route)
 *   starts only while the fold is still wanted, the plugin is not stopping and the fold
 *   still owns the session's generation;
 * - a background completion notice names only the blocks its own commit created.
 *
 * Run: bun checks/background-commit.ts
 *
 * Order is asserted, never elapsed time. The summary timeout is the one place time
 * matters, and it is short so the timeout fires inside the check.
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

const { handleContext, QueueFull, wireHandoff, summaryWork, EventLog } = (await import("../plugin/index.ts")) as any
const { readSettings } = await import("../plugin/settings.ts")

const SHIPPED = join(import.meta.dir, "..", "project", "settings-v3.json")
const root = mkdtempSync(join(tmpdir(), "acp-background-commit-"))
const baseSettings = await readSettings(SHIPPED)
const ON = { ...baseSettings, detached_folds: 1 }
const OFF = { ...baseSettings, detached_folds: 0 }
const SHORT = { ...OFF, summariser_timeout_ms: 25 }

const MODEL = { providerID: "anthropic", id: "claude-opus-4-6", limit: { context: 200_000, output: 32_000 } }
const KEY = "anthropic/claude-opus-4-6"
const SUMMARY = "Two early rows condensed."
const SUMMARY_B = "The later row condensed."
const body = "lorem ipsum dolor sit amet ".repeat(1_850)
const A = { kind: "summary", block: 7, at: "u1", covers: ["u1", "u2"], text: SUMMARY }
const B = { kind: "summary", block: 8, at: "u3", covers: ["u3"], text: SUMMARY_B }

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
function daemonFault(code: string, detail: string): Error {
  const error: any = new Error(`${code}: ${detail}`)
  error.name = "DaemonError"
  error.code = code
  return error
}
const FITS = () => [user("u1", body), user("u2", body), user("u3", "the row the fold leaves behind")]

/** Let every already-queued microtask and a few macrotasks run. Order only, no time. */
async function settle(): Promise<void> {
  for (let i = 0; i < 30; i++) await new Promise((resolve) => setImmediate(resolve))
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
  }
  return model
}

/** A host whose session route answers from `model` and shows its responses to the hook. */
function sessionHost(model: ReturnType<typeof scriptedModel>, text: () => Promise<unknown>) {
  const hooks = new Map<string, (event: any) => any>()
  return {
    session: {
      hook: async (name: string, fn: (event: any) => any) => void hooks.set(name, fn),
      context: async () => [],
      generate: async ({ sessionID }: { sessionID: string }) => {
        const answer: any = await model.generate()
        await throughResponseHook(hooks.get("http.response"), sessionID, answer.text)
        return answer
      },
    },
    generate: { text },
  }
}

interface Fault {
  /** The commit call (1-based) that fails. */
  readonly on: number
  readonly error: unknown
  /** Whether the daemon applied the commit before the reply was lost. */
  readonly landed: boolean
}

/** A stub daemon. It offers `offer` while it stands, commits what it is asked, and answers
 * the reconciliation a lost commit needs. `events` records every commit and every sync, with
 * the fold token a sync carried, so an order can be asserted. */
function daemon(options: {
  fault?: Fault
  projections?: ReadonlyArray<ReadonlyArray<unknown>>
  /** When set, a commit waits for it before it is answered, so a sync can queue behind it. */
  gate?: Promise<void>
  /** When set, a sync that carries no fold token fails with no reply once a commit was sent. */
  failTokenlessSync?: boolean
} = {}) {
  const state = {
    events: [] as string[],
    commits: 0,
    landed: new Set<string>(),
    offer: { token: "f1", sources: ["u1", "u2"] } as { token: string; sources: string[] } | undefined,
    nextOffer: undefined as { token: string; sources: string[] } | undefined,
    current: undefined as unknown[] | undefined,
    syncProjection: undefined as unknown[] | undefined,
    /** Runs when a sync arrives, after it is recorded; an error it returns fails that sync. */
    onSync: undefined as undefined | ((request: any) => Error | undefined),
    call: async (request: any): Promise<any> => {
      if (request.verb === "abandon") {
        state.events.push("abandon")
        state.offer = undefined
        return { version: 2, ok: true, verb: "abandon", dropped: true }
      }
      if (request.verb === "commit") {
        state.events.push("commit")
        state.commits++
        const token = String(request.fold)
        const projection = options.projections?.[state.commits - 1] ?? [A]
        state.offer = state.nextOffer
        state.nextOffer = undefined
        if (options.gate !== undefined) await options.gate
        const fault = options.fault
        if (fault !== undefined && fault.on === state.commits) {
          if (fault.landed) {
            state.landed.add(token)
            state.current = [...projection]
          }
          throw fault.error
        }
        state.landed.add(token)
        state.current = [...projection]
        return { version: 2, ok: true, verb: "commit", applied: true, projection }
      }
      state.events.push(`sync:${request.fold_token ?? "-"}`)
      if (options.failTokenlessSync === true && request.fold_token === undefined && state.commits > 0) throw new Error("the socket closed before the reply")
      const failure = state.onSync?.(request)
      if (failure !== undefined) throw failure
      const base = { version: 2, ok: true, verb: "sync", target_tokens: Number(request.target_tokens), terminal: { kind: "within" } }
      if (request.fold_token !== undefined) {
        return { ...base, state: "within", tokens: 300, moves: [], reconciliation: { applied: state.landed.has(String(request.fold_token)) } }
      }
      const projection = state.syncProjection ?? state.current
      const withProjection = projection === undefined ? {} : { projection }
      if (state.offer !== undefined) {
        return {
          ...base,
          state: "over",
          tokens: 26_224,
          moves: [{ kind: "fold", span: state.offer.sources }],
          fold: { token: state.offer.token, sources: state.offer.sources, span: state.offer.sources, prompt: "Condense the rows." },
          ...withProjection,
        }
      }
      return { ...base, state: "within", tokens: 300, moves: [], ...withProjection }
    },
  }
  return state
}

/** A backend that runs one call at a time, in the order the calls were made, as the real one does. */
function serialised(inner: any) {
  let queue: Promise<unknown> = Promise.resolve()
  return {
    get events() {
      return inner.events
    },
    call(request: unknown, timeoutMs: number): Promise<any> {
      const run = queue.then(() => inner.call(request, timeoutMs))
      queue = run.catch(() => undefined)
      return run
    },
  }
}

function harness(name: string, settings: unknown, backend: any, model: any, ctx?: any) {
  const dir = join(root, name)
  mkdirSync(dir, { recursive: true })
  const events = EventLog.open(dir)
  const deps: any = {
    backend,
    ctx: ctx ?? { session: { context: async () => [] }, generate: { text: (input: any) => model.generate(input) } },
    options: {},
    windows: new Map([[KEY, 200_000]]),
    settings,
    requests: new Map(),
    calibration: new Map(),
    enabled: true,
    events,
    notify: { show: () => undefined },
    unresolved: new Map(),
  }
  return { deps, events }
}

// ---------------------------------------------------------------------------
// 1. A turn that waited for a background commit reconciles it before its next sync
//    when the host no longer fits; when the host fits under D1 the fitting array
//    is dispatched unchanged and the unresolved token stays recorded.
// ---------------------------------------------------------------------------
async function waitedScenario(name: string, windowSize: number) {
  const model = scriptedModel()
  const backend = daemon({ fault: { on: 1, error: new Error("the socket closed before the reply"), landed: false } })
  const { deps } = harness(name, ON, backend, model)
  const sid = `ses_${name}`
  // The admitted turn starts the background fold and returns while the model call is pending.
  await handleContext(deps, event(FITS(), sid))
  await settle()
  deps.windows.set(KEY, windowSize)
  const forced = event(FITS(), sid)
  const running = handleContext(deps, forced).catch((error: unknown) => error)
  await settle()
  model.answer(SUMMARY)
  const result = await running
  await deps.detached?.running.get(sid)?.done
  await settle()
  return { backend, deps, result, forced, sid }
}
{
  const fitting = await waitedScenario("waited-commit-fitting", 50_000)
  const afterCommit = fitting.backend.events.slice(fitting.backend.events.indexOf("commit"))
  const syncs = fitting.backend.events.filter((event) => event.startsWith("sync"))
  check(
    "a fitting host array is dispatched unchanged while the background commit is unresolved",
    !(fitting.result instanceof Error) &&
      JSON.stringify(fitting.forced.messages) === JSON.stringify(FITS()) &&
      fitting.deps.unresolved.get(fitting.sid)?.fold_token === "f1" &&
      syncs.length === 1 &&
      afterCommit.join(" ") === "commit",
    `result ${fitting.result instanceof Error ? fitting.result.message : "admitted"}, events ${fitting.backend.events.join(" ")}, record ${JSON.stringify(fitting.deps.unresolved.get(fitting.sid) ?? null)}`,
  )
  check(
    "the fitting unresolved turn keeps the configured answer floor",
    Number(fitting.forced.options.maxTokens) >= baseSettings.output_floor_tokens,
    `maxTokens=${fitting.forced.options.maxTokens} floor=${baseSettings.output_floor_tokens}`,
  )
}
{
  const narrow = await waitedScenario("waited-commit-narrow", 30_000)
  const afterCommit = narrow.backend.events.slice(narrow.backend.events.indexOf("commit"))
  const nextSync = afterCommit.find((event) => event.startsWith("sync"))
  check(
    "a turn that waited for a background commit that lost its reply sends its token on the next sync",
    nextSync === "sync:f1" && narrow.backend.commits === 1,
    `events ${narrow.backend.events.join(" ")}, commits ${narrow.backend.commits}`,
  )
}

// ---------------------------------------------------------------------------
// 2. A late answer classifies its commit reply as an ordinary commit does.
// ---------------------------------------------------------------------------
for (const [label, error, landed] of [
  ["post_commit", daemonFault("post_commit", "the commit landed; a later write failed"), true],
  ["lost-reply", new Error("the socket closed before the reply"), false],
] as const) {
  const model = scriptedModel()
  const backend = daemon({ fault: { on: 1, error, landed } })
  const { deps } = harness(`late-${label}`, SHORT, backend, model)
  const sid = `ses_late_${label}`
  // The turn stops waiting at the summary timeout; the answer arrives afterwards.
  await handleContext(deps, event(FITS(), sid)).catch((error: unknown) => error)
  model.answer(SUMMARY)
  await settle()
  check(
    `a late answer whose commit fails (${label}) records an unknown outcome for the next sync`,
    backend.events.includes("commit") && deps.unresolved.get(sid)?.fold_token === "f1",
    `events ${backend.events.join(" ")}, record ${JSON.stringify(deps.unresolved.get(sid) ?? null)}`,
  )
}

{
  // The array of the last request answers a retry of it. Any other request in between, or a commit,
  // means that the daemon moved on, and then the same body is a new question.
  const model = scriptedModel()
  const backend = daemon({})
  const { deps } = harness("retry", ON, backend, model)
  const sid = "ses_retry"
  const syncs = () => backend.events.filter((event) => event.startsWith("sync")).length
  const edited = () => [user("u1", `${body} edited`), ...FITS().slice(1)]
  const asked: number[] = []
  const ask = async (messages: unknown) => {
    const before = syncs()
    await handleContext(deps, event(messages, sid)).catch((error: unknown) => error)
    asked.push(syncs() - before)
  }
  await ask(FITS())
  await ask(FITS())
  await ask(edited())
  await ask(FITS())
  await ask(FITS())
  model.answer(SUMMARY)
  await deps.detached?.running.get(sid)?.done
  await settle()
  await ask(FITS())
  // A request whose sync lost its reply moved the daemon too.
  await ask(FITS())
  const call = deps.backend.call.bind(deps.backend)
  deps.backend.call = async (request: any, ...rest: unknown[]) => {
    await call(request, ...rest)
    throw new Error("the socket closed before the reply")
  }
  await ask(edited())
  deps.backend.call = call
  await ask(FITS())
  check(
    "a request whose sync lost its reply counts as one in between",
    asked[6] === 0 && asked[7] > 0 && asked[8] > 0,
    `syncs per turn ${asked.join(" ")}`,
  )
  check(
    "a retry is answered from memory only while nothing came in between",
    asked[1] === 0 && asked[2] > 0 && asked[3] > 0 && asked[4] === 0 && asked[5] > 0 && backend.events.includes("commit"),
    `syncs per turn ${asked.join(" ")}, events ${backend.events.join(" ")}`,
  )
}

{
  // The plugin's own queue refused the commit: the daemon never saw it, so nothing is unknown.
  const model = scriptedModel()
  const backend = daemon({ fault: { on: 1, error: new QueueFull("the queue is full"), landed: false } })
  const { deps } = harness("late-queue-full", SHORT, backend, model)
  const sid = "ses_late_queue_full"
  await handleContext(deps, event(FITS(), sid)).catch((error: unknown) => error)
  model.answer(SUMMARY)
  await settle()
  check(
    "a commit refused before it is sent leaves no unresolved record",
    backend.events.includes("commit") && deps.unresolved.get(sid) === undefined,
    `events ${backend.events.join(" ")}, record ${JSON.stringify(deps.unresolved.get(sid) ?? null)}`,
  )
}

{
  // A late answer the daemon ended with a structural move: released, not retried, not recorded.
  const model = scriptedModel()
  const backend = daemon({ fault: { on: 1, error: daemonFault("proposal_ended", "a structural move ended the proposal"), landed: false } })
  const { deps } = harness("late-proposal-ended", SHORT, backend, model)
  const sid = "ses_late_ended"
  await handleContext(deps, event(FITS(), sid)).catch((error: unknown) => error)
  model.answer(SUMMARY)
  await settle()
  check(
    "a late answer ended by proposal_ended is released without a record or a retry",
    backend.events.filter((event) => event === "commit").length === 1 && deps.unresolved.get(sid) === undefined,
    `events ${backend.events.join(" ")}, record ${JSON.stringify(deps.unresolved.get(sid) ?? null)}`,
  )
}

// ---------------------------------------------------------------------------
// 3. A repeated summary call starts only while the fold is still wanted.
// ---------------------------------------------------------------------------
{
  // Positive control: a turn that still waits is asked again once after an empty answer.
  const model = scriptedModel()
  const { deps } = harness("retry-control", OFF, daemon(), model)
  const turn = handleContext(deps, event(FITS(), "ses_control")).catch((error: unknown) => error)
  await settle()
  model.answer("")
  await settle()
  model.answer("")
  await turn
  check("an empty answer the turn still waits for is asked once more (stateless route)", model.calls === 2, `calls ${model.calls}`)
}
{
  // The turn stopped waiting, then the empty answer arrives: no second paid call.
  const model = scriptedModel()
  const { deps } = harness("retry-stopped", SHORT, daemon(), model)
  await handleContext(deps, event(FITS(), "ses_stopped")).catch((error: unknown) => error)
  const before = model.calls
  model.answer("")
  await settle()
  check("stateless route: an empty answer after the turn stopped waiting is not asked again", model.calls === before, `calls ${before} then ${model.calls}`)
}
{
  // The same on the session route, with a summary call that stopped waiting.
  const sessionModel = scriptedModel()
  const statelessModel = scriptedModel()
  const host = sessionHost(sessionModel, () => statelessModel.generate())
  const { deps } = harness("session-stopped", OFF, daemon(), statelessModel, host)
  const state = await wireHandoff(deps, host)
  state.routes.add("ses_session")
  state.last.set("ses_session", { anchor: { rowIds: [], model: KEY, agent: "", systemDigest: "", toolsDigest: "" }, entries: [], messages: [], fits: () => true })
  const wanted = { live: true, fold: "f1" }
  const work = summaryWork(deps, "ses_session", "Condense.", MODEL, MODEL, wanted)
  await settle()
  check("session route: the first call went to the session", sessionModel.calls === 1 && statelessModel.calls === 0, `session ${sessionModel.calls}, stateless ${statelessModel.calls}`)
  wanted.live = false
  sessionModel.answer("")
  // The work is not awaited: when a second call is made it is never answered here, so waiting
  // on the work would wait on that call. The count is what this check reads.
  await settle()
  check("session route: an empty answer after the fold stopped waiting is not asked again", sessionModel.calls === 1, `session calls ${sessionModel.calls}`)
  void work
  // Positive control on the session route: a fold that still waits is asked again once.
  const liveModel = scriptedModel()
  const liveHost = sessionHost(liveModel, () => scriptedModel().generate())
  const live = harness("session-control", OFF, daemon(), liveModel, liveHost)
  const liveState = await wireHandoff(live.deps, liveHost)
  liveState.routes.add("ses_live")
  liveState.last.set("ses_live", { anchor: { rowIds: [], model: KEY, agent: "", systemDigest: "", toolsDigest: "" }, entries: [], messages: [], fits: () => true })
  const liveWork = summaryWork(live.deps, "ses_live", "Condense.", MODEL, MODEL, { live: true, fold: "f1" })
  await settle()
  liveModel.answer("")
  await settle()
  liveModel.answer(SUMMARY)
  await liveWork
  check("session route: an empty answer the fold still waits for is asked once more", liveModel.calls === 2, `session calls ${liveModel.calls}`)
}

// ---------------------------------------------------------------------------
// 4. A completion notice names only the blocks its own commit created.
// ---------------------------------------------------------------------------
{
  const model = scriptedModel()
  // The first commit's projection holds A. The second commit's holds A and the block it made, B.
  const backend = daemon({ projections: [[A], [A, B]] })
  const { deps } = harness("owed-new-blocks", ON, backend, model)
  const sid = "ses_owed"
  backend.nextOffer = { token: "f2", sources: ["u3"] }
  await handleContext(deps, event(FITS(), sid))
  await settle()
  model.answer(SUMMARY)
  await deps.detached?.running.get(sid)?.done
  // The next turn dispatches A's projection, which writes A's notice and clears the record.
  await handleContext(deps, event([...FITS(), user("u4", "a later row")], sid))
  await settle()
  // The turn's offer is f2: its background call commits B, whose projection repeats A.
  await handleContext(deps, event([...FITS(), user("u4", "a later row")], sid))
  await settle()
  model.answer(SUMMARY_B)
  await deps.detached?.running.get(sid)?.done
  await settle()
  const owed = deps.detached?.owed.get(sid)?.at(-1)
  check("the owed notice for the second commit names one block, not the repeated one", owed !== undefined && owed.handles.length === 1, `owed ${JSON.stringify(owed ?? null)} events ${backend.events.join(" ")}`)
  // A projection that does not yet show B must not consume that notice.
  backend.syncProjection = [A]
  await handleContext(deps, event([...FITS(), user("u4", "a later row"), user("u5", "one more row")], sid))
  check("a dispatched projection without the new block leaves the notice owed", deps.detached?.owed.has(sid) === true, `owed ${deps.detached?.owed.has(sid)}`)
  // The rows under A left the request with the first fold. The second notice compares two
  // requests, so it must not count them as if this fold had removed them.
  backend.syncProjection = [A, B]
  await handleContext(deps, event([...FITS(), user("u4", "a later row"), user("u5", "one more row"), user("u6", "and another")], sid))
  const folds = readFileSync(deps.events.status().path, "utf8").split("\n").filter(Boolean).map((line: string) => JSON.parse(line)).filter((line: any) => line.kind === "notice" && line.detail.kind === "fold")
  const [first, second] = folds.map((line: any) => line.detail)
  check("two folds give two notices", folds.length === 2, `${folds.length}`)
  check("the second notice starts from the last request's size", second !== undefined && second.before < 1_000 && first.before > 20_000, `${first?.before} then ${second?.before} → ${second?.after}`)
}

{
  // After a restart the plugin remembers no block. The sync that offers the fold carries the
  // standing ones, so the notice still names only the new block.
  const model = scriptedModel()
  const backend = daemon({ projections: [[A, B]] })
  backend.current = [A]
  const { deps } = harness("owed-after-restart", ON, backend, model)
  const sid = "ses_owed_restart"
  await handleContext(deps, event(FITS(), sid))
  await settle()
  model.answer(SUMMARY_B)
  await deps.detached?.running.get(sid)?.done
  await settle()
  const owed = deps.detached?.owed.get(sid)?.at(-1)
  check("after a restart the notice still names only the new block", owed !== undefined && owed.handles.length === 1, JSON.stringify(owed ?? null))
}

{
  // A held view can outlast a second background commit. Both blocks are owed; the request that
  // first shows them names both, and nothing stays behind.
  const model = scriptedModel()
  const backend = daemon({ projections: [[A], [A, B]] })
  const { deps } = harness("owed-two", ON, backend, model)
  const sid = "ses_owed_two"
  backend.nextOffer = { token: "f2", sources: ["u3"] }
  await handleContext(deps, event(FITS(), sid))
  await settle()
  model.answer(SUMMARY)
  await deps.detached?.running.get(sid)?.done
  // The first block is committed and not shown yet: the next request still sends the old view.
  backend.syncProjection = [{ kind: "message", id: "u1" }, { kind: "message", id: "u2" }]
  await handleContext(deps, event([...FITS(), user("u4", "a later row")], sid))
  await settle()
  model.answer(SUMMARY_B)
  await deps.detached?.running.get(sid)?.done
  check("two commits no request has shown are both owed", deps.detached?.owed.get(sid)?.length === 2, JSON.stringify(deps.detached?.owed.get(sid) ?? null))
  backend.syncProjection = [A, B]
  await handleContext(deps, event([...FITS(), user("u4", "a later row"), user("u5", "one more row")], sid))
  const notices = readFileSync(deps.events.status().path, "utf8").split("\n").filter(Boolean).map((line: string) => JSON.parse(line)).filter((line: any) => line.kind === "notice" && line.detail.kind === "fold")
  check("the request that shows both names both, once", notices.length === 1 && notices[0].detail.handles.length === 2 && deps.detached?.owed.has(sid) === false, JSON.stringify(notices.map((n: any) => n.detail)))
}

{
  // The user changes to a model with no known window while a commit is unresolved. There is no
  // target to sync against, so the turn is refused; back on a known model it reconciles.
  const model = scriptedModel()
  const backend = daemon({ projections: [[A]] })
  const { deps } = harness("unknown-window", ON, backend, model)
  const sid = "ses_unknown_window"
  const elsewhere = () => ({ ...event(FITS(), sid), model: { providerID: "nowhere", id: "unlisted" } })
  let before = "admitted"
  await handleContext(deps, elsewhere()).catch((error: any) => (before = error.code))
  check("a model with no known window is admitted while nothing is unresolved", before === "admitted", before)
  deps.unresolved.set(sid, { fold_token: "f-lost" })
  let code = "admitted"
  await handleContext(deps, elsewhere()).catch((error: any) => (code = error.code))
  check("with a commit unresolved it is refused, and the record stays", code === "commit_unresolved" && deps.unresolved.has(sid), code)
}

// ---------------------------------------------------------------------------
// 5. A sync queued before a commit lost its reply is not used. The sync that carries the token
//    is the one whose reply is used, and no fold starts before it.
// ---------------------------------------------------------------------------
for (const [label, failTokenlessSync] of [
  ["reply", false],
  ["transport error", true],
] as const) {
  const model = scriptedModel()
  const generate = model.generate
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const inner = daemon({ fault: { on: 1, error: new Error("the socket closed before the reply"), landed: false }, gate, failTokenlessSync })
  model.generate = () => {
    inner.events.push("model")
    return generate()
  }
  const backend = serialised(inner)
  const { deps } = harness(`queued-sync-${label.replace(" ", "-")}`, ON, backend, model)
  const sid = `ses_queued_${label.replace(" ", "_")}`
  // The turn starts the background fold, and the model answers: the commit is sent and waits at the gate.
  await handleContext(deps, event(FITS(), sid))
  await settle()
  model.answer(SUMMARY)
  await settle()
  // A foreground turn that needs no fold sends its first sync with no token. It queues behind the commit.
  // Its rows differ from the first turn's, so it does not replay the first turn's decision.
  const foreground = handleContext(deps, event([...FITS(), user("u4", "a later row")], sid)).catch((error: unknown) => error)
  await settle()
  release()
  const result = await foreground
  await deps.detached?.running.get(sid)?.done
  await settle()
  const afterCommit = inner.events.slice(inner.events.indexOf("commit") + 1)
  check(
    `a sync queued before a commit lost its reply (${label}) is discarded and sent again with the token`,
    afterCommit.slice(0, 2).join(" ") === "sync:- sync:f1",
    `events ${inner.events.join(" ")}`,
  )
  check(
    `the foreground turn (${label}) is answered by the sync that carried the token, and the record is reconciled`,
    !(result instanceof Error) && deps.unresolved.get(sid) === undefined,
    `result ${result instanceof Error ? result.message : "ok"}, record ${JSON.stringify(deps.unresolved.get(sid) ?? null)}`,
  )
  check(
    `no fold starts before the token-carrying sync (${label})`,
    !afterCommit.includes("model"),
    `events ${inner.events.join(" ")}`,
  )
}

// ---------------------------------------------------------------------------
// 5b. Under D1 a retry that carries the token and also fails leaves the fitting
//     host array dispatchable unchanged while the token stays outstanding: the
//     outcome of the commit is still unknown, and no second paid fold starts.
// ---------------------------------------------------------------------------
for (const [label, failure] of [
  ["transport error", () => new Error("the socket closed before the reply")],
  ["timeout", () => new Error("daemon request within 25ms")],
] as const) {
  const model = scriptedModel()
  const generate = model.generate
  let release!: () => void
  const gate = new Promise<void>((resolve) => {
    release = resolve
  })
  const inner = daemon({ fault: { on: 1, error: new Error("the socket closed before the reply"), landed: false }, gate })
  // Once the commit has been sent, every sync fails, the token-carrying retry included.
  inner.onSync = () => (inner.commits > 0 ? failure() : undefined)
  model.generate = () => {
    inner.events.push("model")
    return generate()
  }
  const backend = serialised(inner)
  const { deps } = harness(`fitting-retry-${label.replace(" ", "-")}`, ON, backend, model)
  const sid = `ses_fitting_${label.replace(" ", "_")}`
  await handleContext(deps, event(FITS(), sid))
  await settle()
  model.answer(SUMMARY)
  await settle()
  const retryRows = [...FITS(), user("u4", "a later row")]
  const retryEvent = event(structuredClone(retryRows), sid)
  const foreground = handleContext(deps, retryEvent).catch((error: unknown) => error)
  await settle()
  release()
  const result = await foreground
  await deps.detached?.running.get(sid)?.done
  await settle()
  const afterCommit = inner.events.slice(inner.events.indexOf("commit") + 1)
  const retryRowsAfter = retryEvent.messages as any[]
  check(
    `a retry that carries the token and fails (${label}) dispatches the fitting host array unchanged and does not refuse`,
    !(result instanceof Error) &&
      JSON.stringify(retryEvent.messages) === JSON.stringify(retryRows) &&
      new Set(retryRowsAfter.map((message: any) => message.id)).size === retryRows.length &&
      retryRowsAfter.map((message: any) => message.id).join(",") === "u1,u2,u3,u4",
    `result ${result instanceof Error ? `${(result as any).code}: ${result.message}` : "admitted"}, rows ${(retryRowsAfter ?? []).map((message: any) => message.id).join(",")}`,
  )
  check(
    `the fitting unresolved retry sends one token-carrying sync (${label}) and starts no second fold`,
    afterCommit.filter((event) => event === "sync:f1").length === 1 &&
      inner.commits === 1 &&
      !afterCommit.includes("model"),
    `events ${inner.events.join(" ")}, commits ${inner.commits}`,
  )
  check(
    `the unresolved record stays outstanding after the fitting turn (${label})`,
    deps.unresolved.get(sid)?.fold_token === "f1",
    `record ${JSON.stringify(deps.unresolved.get(sid) ?? null)}`,
  )
  check(
    `the fitting unresolved retry keeps the configured answer floor (${label})`,
    Number(retryEvent.options.maxTokens) >= baseSettings.output_floor_tokens,
    `maxTokens=${retryEvent.options.maxTokens} floor=${baseSettings.output_floor_tokens}`,
  )
}

// ---------------------------------------------------------------------------
// 5c. A sync is sent at most three times in a turn while the unresolved token keeps changing;
//     the fitting host array then dispatches unchanged with the newest token outstanding.
// ---------------------------------------------------------------------------
{
  const model = scriptedModel()
  const inner = daemon({})
  let next = 0
  let deps: any
  const sid = "ses_bound_sends"
  // Each sync that is in flight finds a new commit has lost its reply.
  inner.onSync = () => {
    next++
    deps.unresolved.set(sid, { fold_token: `g${next}`, span: ["u1"], count: 1 })
    return undefined
  }
  const opened = harness("send-bound", ON, serialised(inner), model)
  deps = opened.deps
  const turnEvent = event(FITS(), sid)
  const result = await handleContext(deps, turnEvent).catch((error: unknown) => error)
  const syncs = inner.events.filter((event) => event.startsWith("sync"))
  const turnRowsAfter = turnEvent.messages as any[]
  check(
    "a turn sends at most three syncs while the unresolved token keeps changing, then dispatches the fitting host array",
    syncs.length === 3 &&
      syncs.join(" ") === "sync:- sync:g1 sync:g2" &&
      !(result instanceof Error) &&
      JSON.stringify(turnEvent.messages) === JSON.stringify(FITS()) &&
      new Set(turnRowsAfter.map((message: any) => message.id)).size === FITS().length &&
      turnRowsAfter.map((message: any) => message.id).join(",") === "u1,u2,u3" &&
      deps.unresolved.get(sid)?.fold_token === "g3",
    `syncs ${syncs.join(" ")}, result ${result instanceof Error ? (result as any).code : "admitted"}, record ${JSON.stringify(deps.unresolved.get(sid) ?? null)}`,
  )
  check(
    "the bounded-sync fitting turn keeps the configured answer floor",
    Number(turnEvent.options.maxTokens) >= baseSettings.output_floor_tokens,
    `maxTokens=${turnEvent.options.maxTokens} floor=${baseSettings.output_floor_tokens}`,
  )
}

// ---------------------------------------------------------------------------
// 6. The per-session records of the detached state stay within 256 sessions, and the newest are kept.
// ---------------------------------------------------------------------------
{
  const SESSIONS = 300
  const KEEP = 256
  const ids = Array.from({ length: SESSIONS }, (_, i) => `ses_bound_${i}`)
  const newest = ids.slice(-KEEP)
  const keysOf = (map: Map<string, unknown> | undefined) => [...(map?.keys() ?? [])]

  // 300 sessions, each with one successful background fold.
  {
    const model = scriptedModel()
    const backend = daemon({})
    const { deps } = harness("bound-success", ON, backend, model)
    for (const sid of ids) {
      backend.offer = { token: `ok_${sid}`, sources: ["u1", "u2"] }
      await handleContext(deps, event(FITS(), sid))
      await settle()
      model.answer(SUMMARY)
      await deps.detached?.running.get(sid)?.done
      await settle()
    }
    const state = deps.detached
    for (const [name, map] of [["owed", state?.owed], ["known", state?.known], ["sent", state?.sent]] as const) {
      check(`after 300 successful background folds ${name} holds at most ${KEEP} sessions`, (map?.size ?? 0) <= KEEP, `size ${map?.size}`)
    }
    check(
      "after 300 successful background folds owed keeps the newest 256 sessions, oldest first",
      JSON.stringify(keysOf(state?.owed)) === JSON.stringify(newest),
      `size ${state?.owed.size}, first ${keysOf(state?.owed)[0]}`,
    )
    check(
      "after 300 successful background folds known keeps the newest 256 sessions",
      JSON.stringify(keysOf(state?.known)) === JSON.stringify(newest),
      `size ${state?.known.size}`,
    )
  }

  // 300 sessions, each with one failed background fold: the commit is refused.
  {
    const model = scriptedModel()
    const backend = daemon({})
    let refuse = true
    const call = backend.call
    backend.call = async (request: any) => {
      if (request.verb === "commit" && refuse) {
        backend.events.push("commit")
        throw daemonFault("proposal_ended", "a structural move ended the proposal")
      }
      return call(request)
    }
    const { deps } = harness("bound-failed", ON, backend, model)
    for (const sid of ids) {
      backend.offer = { token: `bad_${sid}`, sources: ["u1", "u2"] }
      await handleContext(deps, event(FITS(), sid))
      await settle()
      model.answer(SUMMARY)
      await deps.detached?.running.get(sid)?.done
      await settle()
    }
    const state = deps.detached
    check(
      "after 300 failed background folds failed keeps the newest 256 sessions, oldest first",
      JSON.stringify(keysOf(state?.failed)) === JSON.stringify(newest),
      `size ${state?.failed.size}`,
    )
    check("a refused background fold records no notice", (state?.owed.size ?? 0) === 0, `owed ${state?.owed.size}`)

    // A session whose fold failed and then succeeded keeps no failure record.
    const sid = newest[newest.length - 1]
    refuse = false
    backend.offer = { token: `retry_${sid}`, sources: ["u1", "u2"] }
    // Rows that differ from the failed turn's, so the turn is not replayed from the remembered decision.
    await handleContext(deps, event([...FITS(), user("u4", "a later row")], sid))
    await settle()
    model.answer(SUMMARY)
    await deps.detached?.running.get(sid)?.done
    await settle()
    check("a successful background fold clears the session's failure record", state?.failed.has(sid) === false, `failed ${JSON.stringify(keysOf(state?.failed).slice(-2))}`)
  }
}

check("no unhandled rejection in any scenario", unhandled === 0, `${unhandled}`)
console.log(failures === 0 ? "all background-commit checks passed" : `${failures} background-commit check(s) failed`)
process.exit(failures === 0 ? 0 : 1)
