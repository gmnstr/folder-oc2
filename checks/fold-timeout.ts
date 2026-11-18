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

function turn(deps: any, sessionID: string) {
  return handleContext(deps, {
    sessionID,
    model: MODEL,
    messages: rows(),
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

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
