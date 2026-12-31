// A fold's summariser call cannot be cancelled: the runtime's stateless generate
// takes `{prompt, model}` and nothing else — no signal, no abort handle — so a
// `summariser_timeout_ms` rejection reaches the shim, not the provider request
// behind it. Two live runs pinned the observable half of that: fold_stopped
// `no-answer` at 120 s, with the provider request still running.
//
// This file pins the invariant the shim can keep instead of cancellation:
//
//   1. A fold proposed while an earlier generation from the same session is still
//      in flight never starts a second one — it is abandoned, the daemon gets its
//      abandon, and the turn continues on model-free work exactly as after a
//      timeout.
//   2. A timeout stops the turn waiting and nothing else. The proposal is left
//      standing for the rest of its lease, and the answer that arrives inside that
//      lease is committed once, under the token the proposal was minted with. What
//      a timeout costs is a late turn, not a paid answer.
//   3. The slot is released when the orphan settles, so the session folds again.
//   4. While that proposal stands, no second call is bought for it.
//
// What remains impossible, and is not asserted here: reclaiming the orphan itself.
// A generation that never settles keeps its session from folding until it does.
//
// Stub provider only: the summariser is a promise the case resolves by hand.

import { existsSync, mkdirSync, mkdtempSync, readFileSync } from "node:fs"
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

const module = (await import("../plugin/index.ts")) as any
const { handleContext, EventLog } = module
const { readSettings } = await import("../plugin/settings.ts")

const SHIPPED = join(import.meta.dir, "..", "project", "settings-v3.json")
const root = mkdtempSync(join(tmpdir(), "acp-fold-timeout-"))
const settings = await readSettings(SHIPPED)

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const KEY = "deepseek/deepseek-flash"
const MODEL = { providerID: "deepseek", id: "deepseek-flash" }
const FOLD_OK = { version: 2, ok: true, verb: "commit", applied: true }

const body = "lorem ipsum dolor sit amet ".repeat(1_850)
function user(id: string, text: string) {
  return { id, role: "user", content: [{ type: "text", text }] }
}
const rows = () => [user("u1", body), user("u2", body), user("u3", "the row the fold leaves behind")]

/** A summariser that answers only when the case says so. Every call is kept. */
function stalled() {
  const calls: any[] = []
  const settle: Array<(value: unknown) => void> = []
  return {
    calls,
    text: (args: any) => {
      calls.push(args)
      return new Promise((resolve) => {
        settle.push(resolve)
      })
    },
    answer(answer: string) {
      for (const resolve of settle.splice(0)) resolve({ text: answer })
    },
  }
}

/** A summariser that answers at once. */
function immediate(answer: string) {
  const calls: any[] = []
  return {
    calls,
    text: async (args: any) => {
      calls.push(args)
      return { text: answer }
    },
  }
}

/** Offers one fold per sync, up to `folds`, then reports the projection as within. */
function foldingDaemon(folds: number) {
  const syncs: any[] = []
  const abandons: string[] = []
  const commits: any[] = []
  return {
    syncs,
    abandons,
    commits,
    async call(request: any) {
      if (request.verb === "commit") {
        commits.push(JSON.parse(JSON.stringify(request)))
        return { ...FOLD_OK, projection: [{ kind: "summary", block: 3, at: "u1", covers: ["u1", "u2"], text: "x" }] }
      }
      if (request.verb === "abandon") {
        abandons.push(String(request.fold))
        return { version: 2, ok: true, verb: "abandon", dropped: true }
      }
      syncs.push(JSON.parse(JSON.stringify(request)))
      const offered = syncs.length <= folds
      return {
        version: 2,
        ok: true,
        verb: "sync",
        state: offered ? "over" : "within",
        tokens: offered ? 26_224 : 300,
        target_tokens: Number(request.target_tokens),
        moves: offered ? [{ kind: "fold", span: ["u1", "u2"] }] : [],
        ...(offered
          ? {
              fold: {
                token: `f${syncs.length}`,
                sources: ["u1", "u2"],
                span: ["u1", "u2"],
                prompt: "Condense the two rows.",
                summary_target_tokens: 400,
                bound_tokens: 500,
              },
            }
          : {}),
        terminal: { kind: "within" },
      }
    },
  }
}

/** Collects what the shim writes to either console channel. */
function capture() {
  const lines: string[] = []
  const oldInfo = console.info
  const oldError = console.error
  console.info = (message?: unknown) => {
    lines.push(String(message))
  }
  console.error = (message?: unknown) => {
    lines.push(String(message))
  }
  return {
    lines,
    restore() {
      console.info = oldInfo
      console.error = oldError
    },
  }
}

function depsFor(backend: any, summariser: any, tag: string, summariserTimeout: number) {
  const stateDir = join(root, tag)
  mkdirSync(stateDir, { recursive: true })
  return {
    stateDir,
    deps: {
      backend,
      ctx: {
        session: { context: async () => [] },
        generate: { text: summariser.text },
        experimental: { generate: { text: summariser.text } },
      },
      options: {},
      windows: new Map([[KEY, 200_000]]),
      settings: { ...settings, summariser_timeout_ms: summariserTimeout },
      requests: new Map(),
      calibration: new Map(),
      enabled: true,
      events: EventLog.open(stateDir),
    },
  }
}

function turn(deps: any, sessionID: string, messages: unknown[] = rows()) {
  return handleContext(deps, {
    sessionID,
    model: MODEL,
    messages,
    options: { maxTokens: 1_024 },
    system: null,
    tools: null,
  })
}

/** Waits until `ready()` holds, or gives up after `cap` ms. */
async function until(ready: () => boolean, cap = 500) {
  const start = Date.now()
  while (!ready() && Date.now() - start < cap) await Bun.sleep(2)
  return ready()
}

// ---------------------------------------------------------------------------
// 1: the timeout stops the turn, and the late answer inside the lease lands.
// ---------------------------------------------------------------------------
{
  const summariser = stalled()
  const backend = foldingDaemon(1)
  const { deps, stateDir } = depsFor(backend, summariser, "stall", 80)
  const eyes = capture()
  try {
    await turn(deps, "ses_stall")
  } finally {
    eyes.restore()
  }
  check(
    "the stalled fold is not abandoned: its proposal stands for the lease",
    backend.abandons.length === 0,
    JSON.stringify(backend.abandons),
  )
  check("the stalled fold committed nothing yet", backend.commits.length === 0, `${backend.commits.length} commit(s)`)
  check(
    "the timeout is reported as the turn stopping, not as the fold being given up",
    eyes.lines.some((line) => line.includes("the summary model failed") && line.includes("stays open for the rest of its lease")),
    eyes.lines.join(" | ").slice(0, 200),
  )
  const events = existsSync(join(stateDir, "plugin-events.jsonl")) ? readFileSync(join(stateDir, "plugin-events.jsonl"), "utf8") : ""
  check("the turn's notice names the reason the fold stopped", events.includes("no-answer"), events.slice(0, 200))
  check(
    "the paid call is recorded once, as a timeout",
    events.split("\n").filter((line) => line.includes('"kind":"usage"')).length === 1 &&
      events.includes('"outcome":"timeout"'),
    events.slice(0, 200),
  )

  const late = capture()
  try {
    summariser.answer("LATE-ANSWER-TEXT")
    await until(() => backend.commits.length > 0)
  } finally {
    late.restore()
  }
  const lateLines = late.lines
  check(
    "an answer that arrives inside the lease is landed, not discarded",
    lateLines.some((line) => line.includes("the summary model answered after") && line.includes("the answer was landed")),
    lateLines.join(" | ").slice(0, 200),
  )
  check(
    "and it is committed once, under the proposal's own token",
    backend.commits.length === 1 && backend.commits[0].fold === "f1" && backend.commits[0].summary === "LATE-ANSWER-TEXT",
    JSON.stringify(backend.commits),
  )
  check("and the shim wrote no other line for it", lateLines.length === 1, `${lateLines.length} line(s)`)
  check("the landed line never carries the answer's text", !lateLines.some((line) => line.includes("LATE-ANSWER-TEXT")), lateLines.join(" | ").slice(0, 200))
  const after = existsSync(join(stateDir, "plugin-events.jsonl")) ? readFileSync(join(stateDir, "plugin-events.jsonl"), "utf8") : ""
  check(
    "the landing writes no second usage record",
    after.split("\n").filter((line) => line.includes('"kind":"usage"')).length === 1,
    after.slice(0, 200),
  )
}

// ---------------------------------------------------------------------------
// 2: a second fold in the same session never starts a second generation.
// ---------------------------------------------------------------------------
{
  const summariser = stalled()
  const backend = foldingDaemon(2)
  const first = depsFor(backend, summariser, "one-a", 400)
  const second = depsFor(backend, summariser, "one-b", 400)
  const eyes = capture()
  let firstDone: Promise<void> | null = null
  let secondDone: Promise<void> | null = null
  try {
    firstDone = turn(first.deps, "ses_one")
    const started = await until(() => summariser.calls.length === 1)
    check("the first fold's generation is in flight", started, `${summariser.calls.length} call(s)`)
    secondDone = turn(second.deps, "ses_one")
    await secondDone
    check(
      "the second fold started no second generation",
      summariser.calls.length === 1,
      `${summariser.calls.length} call(s)`,
    )
    check("the second fold was abandoned", backend.abandons.includes("f2"), JSON.stringify(backend.abandons))
    check(
      "the shim says why it abandoned the second fold",
      eyes.lines.some((line) => line.includes("an earlier summary model call for this session is still running")),
      eyes.lines.join(" | ").slice(0, 300),
    )
    summariser.answer("THE SUMMARY")
    await firstDone
  } finally {
    eyes.restore()
  }
  check(
    "the first fold still commits when its late answer arrives, and only once",
    backend.commits.length === 1 && backend.commits[0]?.fold === "f1" && backend.commits[0]?.summary === "THE SUMMARY",
    JSON.stringify(backend.commits.map((entry: any) => entry.fold)),
  )
}

// ---------------------------------------------------------------------------
// 3: once the orphan settles, the same session folds again — the slot the guard
// holds is released by the orphan's own settling, not by a timeout.
// ---------------------------------------------------------------------------
{
  const backend = foldingDaemon(1)
  const { deps } = depsFor(backend, immediate("RECOVERED SUMMARY"), "recover", 400)
  const eyes = capture()
  try {
    await turn(deps, "ses_stall")
  } finally {
    eyes.restore()
  }
  check(
    "a settled orphan does not keep the session from folding",
    backend.commits.length === 1 && backend.commits[0]?.summary === "RECOVERED SUMMARY",
    `${backend.commits.length} commit(s)`,
  )
}

// ---------------------------------------------------------------------------
// 4: the proposal of a call that timed out is offered again while its lease stands. No turn
// buys a second call for it: one that fits goes on, one that does not waits for the answer.
// ---------------------------------------------------------------------------
/** Offers one standing token until it is committed or abandoned. */
function standingDaemon() {
  let minted = 1
  const syncs: any[] = []
  const fault = { commit: false, abandon: false }
  const abandons: string[] = []
  const commits: any[] = []
  return {
    abandons,
    commits,
    syncs,
    fault,
    expire: () => minted++,
    async call(request: any) {
      if (request.verb === "commit") {
        commits.push(JSON.parse(JSON.stringify(request)))
        if (fault.commit) throw new Error("the socket closed before the reply")
        return { ...FOLD_OK, projection: [{ kind: "summary", block: 3, at: "u1", covers: ["u1", "u2"], text: "x" }] }
      }
      if (request.verb === "abandon") {
        if (fault.abandon) throw new Error("the queue is full")
        abandons.push(String(request.fold))
        minted++
        return { version: 2, ok: true, verb: "abandon", dropped: true }
      }
      syncs.push(request.fold_token ?? null)
      const offered = commits.length === 0
      const fold = { token: `s${minted}`, sources: ["u1", "u2"], span: ["u1", "u2"], prompt: "Condense the two rows.", summary_target_tokens: 400, bound_tokens: 500 }
      return {
        version: 2, ok: true, verb: "sync", state: offered ? "over" : "within", tokens: offered ? 26_224 : 300,
        target_tokens: Number(request.target_tokens), moves: offered ? [{ kind: "fold", span: ["u1", "u2"] }] : [],
        ...(request.fold_token === undefined ? {} : { reconciliation: { fold_token: request.fold_token, applied: false } }),
        ...(offered ? { fold } : {}), terminal: { kind: "within" },
      }
    },
  }
}
for (const mode of ["fits", "detached", "forced", "never"] as const) {
  const summariser = stalled()
  const backend = standingDaemon()
  const { deps } = depsFor(backend, summariser, `again-${mode}`, 120) as { deps: any }
  if (mode === "detached") deps.settings = { ...deps.settings, detached_folds: 1 }
  const sid = `ses_again_${mode}`
  const eyes = capture()
  try {
    // The first turn fits. Its call times out, and its proposal stands.
    await turn(deps, sid)
    await until(() => deps.detached?.late.has(sid), 1_000)
    await until(() => !deps.detached?.running.has(sid), 1_000)
    check(`${mode}: one call was made and its proposal stands`, summariser.calls.length === 1 && backend.abandons.length === 0, `${summariser.calls.length} call(s)`)
    // A detached fold that failed is not started again anyway. Only the open call is judged here.
    deps.detached?.failed.clear()
    if (mode === "forced" || mode === "never") deps.windows.set(KEY, 40_000)
    // A new row, so the turn is decided anew and not replayed.
    const second = turn(deps, sid, [...rows(), user("u4", "one more question")]).catch((error: unknown) => error)
    if (mode === "forced") {
      await Bun.sleep(40)
      summariser.answer("THE FIRST ANSWER")
    }
    if (mode === "never") {
      await until(() => summariser.calls.length === 2, 1_000)
      check("never: the proposal is given back before another call is bought", backend.abandons.join() === "s1", backend.abandons.join())
      summariser.answer("THE SECOND ANSWER")
    }
    await second
    if (mode === "fits" || mode === "detached") {
      await Bun.sleep(20)
      check(`${mode}: a turn that fits buys no second call`, summariser.calls.length === 1, `${summariser.calls.length} call(s)`)
      summariser.answer("THE FIRST ANSWER")
      await until(() => backend.commits.length > 0)
    }
    if (mode === "forced") check("forced: the turn waits for the answer already paid for", summariser.calls.length === 1, `${summariser.calls.length} call(s)`)
    const token = mode === "never" ? "s2" : "s1"
    check(`${mode}: the fold lands under ${token}`, backend.commits.some((entry) => entry.fold === token), JSON.stringify(backend.commits.map((entry) => entry.fold)))
    if (mode === "never") check("never: the answer to the proposal given back is not committed", backend.commits.length === 1, JSON.stringify(backend.commits.map((entry) => entry.fold)))
    await until(() => !deps.detached?.late.has(sid))
    check(`${mode}: nothing is kept about the call once it settled`, !deps.detached?.late.has(sid))
  } finally {
    eyes.restore()
  }
}

// ---------------------------------------------------------------------------
// 5: giving the proposal back fails, so it may still stand. No second call is bought for it.
// ---------------------------------------------------------------------------
{
  const summariser = stalled()
  const backend = standingDaemon()
  const { deps } = depsFor(backend, summariser, "kept", 60) as { deps: any }
  const eyes = capture()
  try {
    await turn(deps, "ses_kept")
    await until(() => deps.detached?.late.has("ses_kept"), 1_000)
    deps.windows.set(KEY, 40_000)
    backend.fault.abandon = true
    // A fitting host keeps its answer floor even while the old fold stands.
    // A smaller window still refuses. Neither attempt buys a second call.
    for (const [text, window, expected] of [["a question", 40_000, "admitted"], ["another question", 33_000, "over_budget"]] as const) {
      deps.windows.set(KEY, window)
      const outcome = await turn(deps, "ses_kept", [...rows(), user("u4", text)]).then(() => "admitted", (error: any) => error.code)
      check(`a proposal that could not be given back buys no second call (${text})`, summariser.calls.length === 1 && outcome === expected, `${summariser.calls.length} call(s), ${outcome}`)
    }
    summariser.answer("THE FIRST ANSWER")
    await until(() => backend.commits.length > 0)
    check("and its answer still lands", backend.commits[0]?.fold === "s1", JSON.stringify(backend.commits))
  } finally {
    eyes.restore()
  }
}

// ---------------------------------------------------------------------------
// 5b: many other sessions stop waiting too. The record of a call whose proposal can still be offered
//     stays, and the ones past that make room.
// ---------------------------------------------------------------------------
{
  const summariser = stalled()
  const backend = standingDaemon()
  const { deps } = depsFor(backend, summariser, "crowded", 60) as { deps: any }
  const eyes = capture()
  try {
    await turn(deps, "ses_first")
    await until(() => deps.detached?.late.has("ses_first"), 1_000)
    const { late } = deps.detached
    const first = late.get("ses_first")
    for (let i = 0; i < 300; i++) late.set(`ses_past_${i}`, { ...first, offeredUntil: 0 })
    await turn(deps, "ses_other")
    await until(() => late.has("ses_other"), 1_000)
    check("a call whose proposal can still be offered stays on record", late.get("ses_first") === first)
    check("records past that make room", late.size === 256, `${late.size}`)
    const calls = summariser.calls.length
    deps.windows.set(KEY, 40_000)
    backend.fault.abandon = true
    await turn(deps, "ses_first", [...rows(), user("u4", "a question")]).catch(() => undefined)
    check("and no second call is bought for it", summariser.calls.length === calls, `${summariser.calls.length - calls} more call(s)`)
  } finally {
    eyes.restore()
  }
}

// ---------------------------------------------------------------------------
// 6: two commits of one session lose their replies. Each is reconciled, the older loss first.
// ---------------------------------------------------------------------------
{
  const late = stalled()
  const backend = standingDaemon()
  const { deps } = depsFor(backend, late, "two-lost", 60) as { deps: any }
  deps.unresolved = new Map()
  const sid = "ses_two_lost"
  const eyes = capture()
  try {
    await turn(deps, sid)
    await until(() => deps.detached?.late.has(sid), 1_000)
    // The lease of s1 ends, and the daemon offers s2. Its commit is sent and loses its reply.
    backend.expire()
    backend.fault.commit = true
    deps.ctx.generate.text = deps.ctx.experimental.generate.text = immediate("THE SECOND ANSWER").text
    await turn(deps, sid, [...rows(), user("u4", "one more question")]).catch(() => undefined)
    check("the second commit is unresolved", deps.unresolved.get(sid)?.fold_token === "s2", JSON.stringify(deps.unresolved.get(sid)))
    late.answer("THE FIRST ANSWER")
    await until(() => backend.commits.length === 2)
    await until(() => deps.unresolved.get(sid)?.later !== undefined)
    const before = backend.syncs.length
    await turn(deps, sid, [...rows(), user("u4", "one more question"), user("u5", "and another")])
    check("the next turn reconciles both, one sync each", JSON.stringify(backend.syncs.slice(before)) === '["s2","s1"]', JSON.stringify(backend.syncs.slice(before)))
    check("and nothing is left unresolved", !deps.unresolved.has(sid))
  } finally {
    eyes.restore()
  }
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
