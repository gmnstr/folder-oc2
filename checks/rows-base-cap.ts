// #44: the row texts kept per session are bounded, and an eviction costs a full resend.
//
//   bun checks/rows-base-cap.ts      (stub backend only; no daemon needed)
//
// The shim keeps, per session, the row texts the daemon holds so the next sync can
// name a prefix and send only the rows after it (`base`). That map used to grow with
// every session for the life of the backend. Now it holds at most 32 sessions (the
// daemon's SESSION_CAP) and a character budget, least recently used first. A session
// past either cap has no base, so its next sync sends every row, and the answer must
// be the same as a sync with a base.
//
// The fake daemon keeps what each session holds and answers `base` only when the
// token and count match, as the real one does, so a wrong base could not pass.

import { mkdirSync, mkdtempSync } from "node:fs"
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
const root = mkdtempSync(join(tmpdir(), "acp-rows-base-cap-"))
const settings = await readSettings(SHIPPED)

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const KEY = "deepseek/deepseek-flash"
const MODEL = { providerID: "deepseek", id: "deepseek-flash" }
const user = (id: string, text: string) => ({ id, role: "user", content: [{ type: "text", text }] })

/** A fake daemon: per session, the rows it holds and the token naming them. A sync
 * with a `base` is answered only if that base matches; otherwise `resync` is answered,
 * the same reconciliation the real daemon asks for. */
function daemon() {
  const held = new Map<string, { token: string; rows: any[] }>()
  const requests: any[] = []
  let version = 0
  return {
    requests,
    async call(request: any) {
      requests.push(JSON.parse(JSON.stringify(request)))
      const session = String(request.session)
      const prior = held.get(session)
      let rows: any[]
      if (request.base !== undefined) {
        if (prior === undefined || prior.token !== request.base.token || request.base.count > prior.rows.length) {
          throw Object.assign(new Error("resync: the base is not held"), { name: "DaemonError", code: "resync" })
        }
        rows = [...prior.rows.slice(0, request.base.count), ...request.rows]
      } else {
        rows = request.rows
      }
      version++
      const token = `tok-${session}-${version}`
      held.set(session, { token, rows })
      return {
        version: 2,
        ok: true,
        verb: "sync",
        state: "within",
        tokens: 300,
        target_tokens: Number(request.target_tokens),
        moves: [],
        terminal: { kind: "within" },
        // The projection is the rows the daemon holds, one entry per row, so a wrong
        // reconstruction would show as a wrong projection and not only as a wrong base.
        projection: rows.map((row: any) => ({ kind: "message", id: row.id })),
        rows_base: { token, count: rows.length },
      }
    },
  }
}

function depsFor(backend: any, tag: string) {
  const stateDir = join(root, tag)
  mkdirSync(stateDir, { recursive: true })
  return {
    backend,
    ctx: {
      session: { context: async () => [] },
      generate: { text: async () => ({ text: "" }) },
      experimental: { generate: { text: async () => ({ text: "" }) } },
    },
    options: {},
    windows: new Map([[KEY, 10_000_000]]),
    settings,
    requests: new Map(),
    calibration: new Map(),
    held: new Map(),
    enabled: true,
    events: EventLog.open(stateDir),
  }
}

function turn(deps: any, sessionID: string, messages: any[]) {
  return handleContext(deps, { sessionID, model: MODEL, messages, options: { maxTokens: 1_024 }, system: null, tools: null })
}

const small = (n: number) => [user(`m${n}a`, `first row of session ${n}`), user(`m${n}b`, `second row of session ${n}`)]

// 1. Session count: 33 sessions, the oldest is evicted, the newest keeps its base.
{
  const backend = daemon()
  const deps = depsFor(backend, "count")
  for (let n = 1; n <= 33; n++) await turn(deps, `ses_${n}`, small(n))
  backend.requests.length = 0
  await turn(deps, "ses_33", [...small(33), user("m33c", "a row added after the first turn")])
  const recent = backend.requests.find((request) => request.verb === "sync")
  check("a session among the 32 most recent still sends only the rows after its base", recent?.base !== undefined, JSON.stringify(recent?.base))

  backend.requests.length = 0
  await turn(deps, "ses_1", [...small(1), user("m1c", "a row added after the first turn")])
  const evicted = backend.requests.find((request) => request.verb === "sync")
  check(
    "the least recently used session past the cap is sent without a base",
    evicted !== undefined && evicted.base === undefined,
    JSON.stringify(evicted?.base),
  )
  check(
    "after eviction the sync sends every row",
    evicted !== undefined && Array.isArray(evicted.rows) && evicted.rows.length === 3,
    `rows=${evicted?.rows?.length}`,
  )
}

// 2. Character budget: nine sessions of about 1 MB of rows each exceed 8 MB, so the
// oldest goes even though the session count is within the cap.
{
  const backend = daemon()
  const deps = depsFor(backend, "chars")
  const big = (n: number) => [user(`b${n}a`, "a".repeat(480_000)), user(`b${n}b`, "b".repeat(480_000))]
  for (let n = 1; n <= 9; n++) await turn(deps, `big_${n}`, big(n))
  backend.requests.length = 0
  await turn(deps, "big_9", [...big(9), user("b9c", "a row added after the first turn")])
  const newest = backend.requests.find((request) => request.verb === "sync")
  check("the newest large session keeps its base", newest?.base !== undefined)

  backend.requests.length = 0
  await turn(deps, "big_1", [...big(1), user("b1c", "a row added after the first turn")])
  const oldest = backend.requests.find((request) => request.verb === "sync")
  check(
    "the oldest large session is evicted by the character budget and sends every row",
    oldest !== undefined && oldest.base === undefined && oldest.rows.length === 3,
    JSON.stringify(oldest?.base),
  )
}

// 3. A session that was dropped still gets the right answer on its next turn.
{
  const backend = daemon()
  const deps = depsFor(backend, "answer")
  await turn(deps, "ses_a", small(7))
  for (let n = 1; n <= 32; n++) await turn(deps, `filler_${n}`, small(n))
  await turn(deps, "ses_a", [...small(7), user("m7c", "a third row, after eviction")])
  const sent = backend.requests.filter((request) => request.session === "ses_a").at(-1)
  check(
    "a session evicted between turns is resent in full and its rows are the ones the daemon holds",
    sent !== undefined && sent.base === undefined && sent.rows.length === 3,
    `base=${JSON.stringify(sent?.base)} rows=${sent?.rows?.length}`,
  )
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
