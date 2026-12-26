// #51: a commit whose reply was lost after the daemon made it durable is unresolved.
//
//   bun checks/post-commit.ts      (stub backend only; no daemon needed)
//
// The daemon answers a failure that comes after the commit is durable with error
// code `post_commit`. The fold landed, so the shim must treat it the way it treats
// `commit_unresolved`: the outcome is unresolved, nothing is abandoned, and the
// token stays recorded for reconciliation. Under D1 (a request that fits with its
// answer floor is dispatched), the fitting host array goes out unchanged while the
// unresolved token stays recorded; a later reconciliation clears that token once.
// Before the fix, `post_commit` fell through to "the daemon refused the commit":
// the paid fold was abandoned and its proposal taken back although its commit had
// landed.
//
// Sections 3 and 4 prove row integrity across that window: every host row is
// dispatched exactly once, in host order, with a tool call and its result still
// paired, before and after the reconciling sync lands. Delivery is exactly-once:
// one commit, one reconciliation, no replayed or duplicated rows.
//
// Control: a real refusal (`bad_request`) is still a refusal.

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
const { handleContext, Refusal, DaemonError } = module
const { readSettings } = await import("../plugin/settings.ts")

const SHIPPED = join(import.meta.dir, "..", "project", "settings-v3.json")
const root = mkdtempSync(join(tmpdir(), "acp-post-commit-"))
const settings = await readSettings(SHIPPED)

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const KEY = "deepseek/deepseek-flash"
const MODEL = { providerID: "deepseek", id: "deepseek-flash" }
const body = "lorem ipsum dolor sit amet ".repeat(1_850)
const user = (id: string, text: string) => ({ id, role: "user", content: [{ type: "text", text }] })
const rows = () => [user("u1", body), user("u2", body), user("u3", "the row the fold leaves behind")]

/** One fold offered on the first sync; the commit answers with `commitError`. */
function daemon(commitError: Error) {
  const abandons: string[] = []
  let commits = 0
  let syncs = 0
  const fold = {
    token: "f1",
    sources: ["u1", "u2"],
    span: ["u1", "u2"],
    prompt: "Condense the two rows.",
    summary_target_tokens: 400,
    bound_tokens: 500,
  }
  return {
    abandons,
    get commits() {
      return commits
    },
    syncs: () => syncs,
    async call(request: any) {
      if (request.verb === "commit") {
        commits++
        throw commitError
      }
      if (request.verb === "abandon") {
        abandons.push(String(request.fold))
        return { version: 2, ok: true, verb: "abandon", dropped: true }
      }
      syncs++
      const offered = syncs === 1
      return {
        version: 2,
        ok: true,
        verb: "sync",
        state: offered ? "over" : "within",
        tokens: offered ? 26_224 : 300,
        target_tokens: Number(request.target_tokens),
        moves: offered ? [{ kind: "fold", span: ["u1", "u2"] }] : [],
        ...(offered ? { fold } : {}),
        terminal: { kind: "within" },
      }
    },
  }
}

function makeDeps(tag: string, backend: any) {
  const stateDir = join(root, tag)
  mkdirSync(stateDir, { recursive: true })
  const unresolved = new Map()
  const summariser = { text: async () => ({ text: "a short summary" }) }
  const deps = {
    backend,
    ctx: {
      session: { context: async () => [] },
      generate: summariser,
      experimental: { generate: summariser },
    },
    options: {},
    windows: new Map([[KEY, 200_000]]),
    settings,
    requests: new Map(),
    calibration: new Map(),
    unresolved,
    enabled: true,
  }
  return { deps, unresolved }
}

async function turn(deps: any, sessionID: string, messages: unknown[], options: any = { maxTokens: 1_024 }) {
  const event = { sessionID, model: MODEL, messages: structuredClone(messages), options: structuredClone(options), system: null, tools: null }
  const logged: string[] = []
  const oldError = console.error
  const oldInfo = console.info
  console.error = (message?: unknown) => logged.push(String(message))
  console.info = (message?: unknown) => logged.push(String(message))
  let thrown: any = null
  try {
    await handleContext(deps, event)
  } catch (error) {
    thrown = error
  } finally {
    console.error = oldError
    console.info = oldInfo
  }
  return { event, thrown, logged }
}

async function run(commitError: Error, tag: string) {
  const backend = daemon(commitError)
  const { deps, unresolved } = makeDeps(tag, backend)
  const sessionID = `ses_${tag}`
  const outcome = await turn(deps, sessionID, rows())
  return { backend, unresolved, sessionID, ...outcome }
}

function ids(messages: ReadonlyArray<any>): string[] {
  return messages.map((message) => String(message?.id ?? ""))
}

function pairingIntact(messages: ReadonlyArray<any>): boolean {
  let callAt = -1
  let resultAt = -1
  const callIds: string[] = []
  const resultIds: string[] = []
  messages.forEach((message, index) => {
    const content = Array.isArray(message?.content) ? message.content : []
    for (const part of content) {
      if (part?.type === "tool-call") {
        if (part.id === "call_1") callAt = index
        callIds.push(String(part.id ?? ""))
      }
      if (part?.type === "tool-result") {
        if (part.id === "call_1") resultAt = index
        resultIds.push(String(part.id ?? ""))
      }
    }
  })
  return (
    callAt >= 0 &&
    resultAt > callAt &&
    callIds.length === 1 &&
    resultIds.length === 1 &&
    callIds[0] === "call_1" &&
    resultIds[0] === "call_1"
  )
}

function rowsExact(actual: ReadonlyArray<any>, expected: ReadonlyArray<any>): boolean {
  return JSON.stringify(actual) === JSON.stringify(expected)
}

// 1. The daemon reports a failure after the commit became durable.
{
  const outcome = await run(new DaemonError("post_commit", "the commit is durable; the reply could not be sent"), "post")
  check(
    "post_commit dispatches the fitting host array unchanged instead of refusing the turn",
    outcome.thrown === null && rowsExact(outcome.event.messages, rows()),
    outcome.thrown instanceof Error ? `${outcome.thrown.name}: ${outcome.thrown.message.slice(0, 120)}` : `rows ${ids(outcome.event.messages ?? []).join(",")}`,
  )
  check("the commit was sent once", outcome.backend.commits === 1, `commits=${outcome.backend.commits}`)
  check("the landed fold is not abandoned", outcome.backend.abandons.length === 0, `${outcome.backend.abandons.length} abandoned`)
  check(
    "the outstanding token is recorded so the next sync reconciles it",
    outcome.unresolved.get(outcome.sessionID)?.fold_token === "f1",
    JSON.stringify([...outcome.unresolved.entries()]).slice(0, 160),
  )
  check(
    "the answer keeps its configured floor",
    Number(outcome.event.options.maxTokens) >= settings.output_floor_tokens,
    `maxTokens=${outcome.event.options.maxTokens} floor=${settings.output_floor_tokens}`,
  )
  check(
    "the log does not say the daemon refused the commit",
    !outcome.logged.some((line) => line.includes("the daemon refused the commit")),
    outcome.logged.join(" | ").slice(0, 160),
  )
  check(
    "the log names the unresolved commitment as untouched",
    outcome.logged.some((line) => line.includes("left the request untouched, unmanaged: fold f1 commit is unresolved")),
    outcome.logged.join(" | ").slice(0, 240),
  )
}

// 2. Control: a real refusal is still a refusal.
{
  const outcome = await run(new DaemonError("bad_request", "the commit names no fold this session holds"), "refused")
  check(
    "a real refusal is not reported as an unresolved commit",
    !(outcome.thrown instanceof Refusal && outcome.thrown.code === "commit_unresolved"),
    outcome.thrown instanceof Error ? outcome.thrown.message.slice(0, 120) : "turn continued",
  )
  check(
    "a real refusal is logged as the daemon refusing the commit",
    outcome.logged.some((line) => line.includes("the daemon refused the commit")),
    outcome.logged.join(" | ").slice(0, 160),
  )
  check("a real refusal records no unresolved token", !outcome.unresolved.has(outcome.sessionID))
  check("a real refusal does not abandon the fold", outcome.backend.abandons.length === 0)
}

// 3. Row-integrity proof: a fitting host dispatches before reconciliation, a
// retry fails while the commit is still unresolved, the reconciliation lands
// later, and the following turn sees the cleared record. Exactly-once, order and
// tool-call/result pairing are asserted on every dispatched array.
{
  let commits = 0
  let offered = true
  let failCarried = false
  const landed = new Set<string>()
  const requests: Array<{ fork?: string; fold_token?: string }> = []
  const reconciliations: Array<{ token: string; applied: boolean }> = []
  const backend = {
    get commits() {
      return commits
    },
    requests,
    reconciliations,
    set failCarried(value: boolean) {
      failCarried = value
    },
    async call(request: any) {
      if (request.verb === "commit") {
        commits++
        landed.add(String(request.fold))
        throw new DaemonError("post_commit", "the commit is durable; the reply could not be sent")
      }
      if (request.verb === "abandon") {
        return { version: 2, ok: true, verb: "abandon", dropped: true }
      }
      requests.push(request.fold_token === undefined ? {} : { fold_token: String(request.fold_token) })
      if (request.fold_token !== undefined) {
        if (failCarried) throw new Error("the socket closed before the reply")
        const token = String(request.fold_token)
        const applied = landed.has(token)
        reconciliations.push({ token, applied })
        return {
          version: 2,
          ok: true,
          verb: "sync",
          state: "within",
          tokens: 300,
          target_tokens: Number(request.target_tokens),
          moves: [],
          reconciliation: { applied },
          terminal: { kind: "within" },
        }
      }
      if (offered) {
        offered = false
        return {
          version: 2,
          ok: true,
          verb: "sync",
          state: "over",
          tokens: 26_224,
          target_tokens: Number(request.target_tokens),
          moves: [{ kind: "fold", span: ["u1", "u2"] }],
          fold: {
            token: "f1",
            sources: ["u1", "u2"],
            span: ["u1", "u2"],
            prompt: "Condense the two rows.",
            summary_target_tokens: 400,
            bound_tokens: 500,
          },
          terminal: { kind: "within" },
        }
      }
      return {
        version: 2,
        ok: true,
        verb: "sync",
        state: "within",
        tokens: 300,
        target_tokens: Number(request.target_tokens),
        moves: [],
        terminal: { kind: "within" },
      }
    },
  }
  const base = () => [
    user("u1", body),
    user("u2", body),
    { id: "a1", role: "assistant", content: [{ type: "tool-call", id: "call_1", name: "read", input: { path: "big.log" } }] },
    { id: "t1", role: "tool", content: [{ type: "tool-result", id: "call_1", result: { output: "ok" } }] },
    user("u3", "the row the fold leaves behind"),
  ]
  const { deps, unresolved } = makeDeps("row-integrity", backend)
  const sid = "ses_integrity"
  const dispatched: Array<{ event: any; expected: any[] }> = []

  const firstRows = base()
  const first = await turn(deps, sid, firstRows)
  dispatched.push({ event: first.event, expected: firstRows })
  check(
    "the unresolved commit leaves the fitting host array dispatchable without a refusal",
    first.thrown === null && unresolved.get(sid)?.fold_token === "f1" && backend.commits === 1,
    `thrown=${first.thrown instanceof Error ? first.thrown.message.slice(0, 80) : String(first.thrown)} token=${unresolved.get(sid)?.fold_token} commits=${backend.commits}`,
  )
  check(
    "the first unresolved dispatch delivers every row exactly once, in host order",
    rowsExact(first.event.messages, firstRows) &&
      new Set(ids(first.event.messages)).size === ids(first.event.messages).length &&
      ids(first.event.messages).join(",") === "u1,u2,a1,t1,u3",
    `rows ${ids(first.event.messages ?? []).join(",")}`,
  )
  check("the first unresolved dispatch keeps the tool call and result paired in order", pairingIntact(first.event.messages ?? []))
  check(
    "the first unresolved dispatch still reserves the configured answer floor",
    Number(first.event.options.maxTokens) >= settings.output_floor_tokens,
    `maxTokens=${first.event.options.maxTokens}`,
  )

  backend.failCarried = true
  const secondRows = [...base(), user("u4", "a later row")]
  const second = await turn(deps, sid, secondRows)
  dispatched.push({ event: second.event, expected: secondRows })
  check(
    "a token-carrying retry that fails leaves the fitting host dispatchable and the token outstanding",
    second.thrown === null && unresolved.get(sid)?.fold_token === "f1" && backend.commits === 1,
    `thrown=${second.thrown instanceof Error ? second.thrown.message.slice(0, 80) : String(second.thrown)} token=${unresolved.get(sid)?.fold_token} commits=${backend.commits}`,
  )
  check(
    "the second unresolved dispatch delivers every row exactly once, in host order",
    rowsExact(second.event.messages, secondRows) &&
      new Set(ids(second.event.messages)).size === ids(second.event.messages).length &&
      ids(second.event.messages).join(",") === "u1,u2,a1,t1,u3,u4",
    `rows ${ids(second.event.messages ?? []).join(",")}`,
  )
  check("the second unresolved dispatch keeps the tool call and result paired in order", pairingIntact(second.event.messages ?? []))
  check("the failed retry made no duplicate commit", backend.commits === 1 && reconciliations.length === 0, `commits=${backend.commits} reconciliations=${reconciliations.length}`)

  backend.failCarried = false
  const thirdRows = [...base(), user("u4", "a later row"), user("u5", "after the retry")]
  const beforeThird = requests.length
  const third = await turn(deps, sid, thirdRows)
  dispatched.push({ event: third.event, expected: thirdRows })
  const thirdRequests = requests.slice(beforeThird)
  check(
    "the later reconciliation lands once on the carried token and clears the record",
    reconciliations.length === 1 &&
      reconciliations[0].token === "f1" &&
      reconciliations[0].applied === true &&
      !unresolved.has(sid) &&
      third.thrown === null,
    `reconciliations=${JSON.stringify(reconciliations)} unresolved=${unresolved.has(sid)} thrown=${third.thrown instanceof Error ? third.thrown.message.slice(0, 80) : String(third.thrown)}`,
  )
  check(
    "the reconciling turn sends exactly one token-carrying sync and no extra sync",
    JSON.stringify(thirdRequests) === JSON.stringify([{ fold_token: "f1" }]),
    JSON.stringify(thirdRequests),
  )
  check(
    "the reconciled turn delivers every row exactly once, in host order",
    rowsExact(third.event.messages, thirdRows) &&
      new Set(ids(third.event.messages)).size === ids(third.event.messages).length &&
      ids(third.event.messages).join(",") === "u1,u2,a1,t1,u3,u4,u5",
    `rows ${ids(third.event.messages ?? []).join(",")}`,
  )
  check("the reconciled turn keeps the tool call and result paired in order", pairingIntact(third.event.messages ?? []))
  check("reconciliation did not commit or abandon the fold again", backend.commits === 1, `commits=${backend.commits}`)

  const fourthRows = [...base(), user("u4", "a later row"), user("u5", "after the retry"), user("u6", "post-reconcile")]
  const beforeFourth = requests.length
  const fourth = await turn(deps, sid, fourthRows)
  const fourthRequests = requests.slice(beforeFourth)
  check(
    "the turn after reconciliation sends no token again and performs no duplicate delivery",
    fourth.thrown === null &&
      backend.commits === 1 &&
      JSON.stringify(fourthRequests) === JSON.stringify([{}]) &&
      reconciliations.length === 1 &&
      rowsExact(fourth.event.messages, fourthRows) &&
      new Set(ids(fourth.event.messages)).size === ids(fourth.event.messages).length &&
      ids(fourth.event.messages).join(",") === "u1,u2,a1,t1,u3,u4,u5,u6",
    `requests=${JSON.stringify(fourthRequests)} rows=${ids(fourth.event.messages ?? []).join(",")} commits=${backend.commits}`,
  )
  check("every dispatched array preserved the call/result pairing", dispatched.every(({ event }) => pairingIntact(event.messages ?? [])))
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
