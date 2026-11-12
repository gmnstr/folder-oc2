// Upgrade check: state written by the previous daemon keeps working.
//
// Run: bun checks/upgrade.ts
//
// `checks/fixtures/v1/` was written by the daemon as it stood before ordered
// projections: one summary per projection, `keep`/`drop` as the only instruction
// to the plugin. The files are a real journal/floor/lineage/store set, not a
// hand-written approximation, so this check answers the question that matters
// after an upgrade — does a store that already holds a fold still open, still
// render its summary where its rows stood, and still take new writes?

import { cpSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"
import { policyFile } from "./policy.ts"

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const FIXTURE = `${import.meta.dir}/fixtures/v1`
const dir = mkdtempSync(join(tmpdir(), "acp-upgrade-"))
cpSync(FIXTURE, dir, { recursive: true })
const session = "ses_upgrade"
const FILLER = "lorem ipsum dolor sit amet "

const proc = Bun.spawn(daemonArgv(dir, [], policyFile()), { stdin: "pipe", stdout: "pipe", stderr: "inherit" })

let buffer = ""
// The bound every call is held to. A request with no reply inside it fails and
// names the verb and what was outstanding, so the report says what happened.
const CALL_TIMEOUT_MS = 10_000

interface Waiter {
  readonly verb: string
  settle(reply: any): void
  fail(error: Error): void
  done: boolean
}

// Bumped when the child that owns this `waiting` list is replaced, so the old
// reader cannot settle or fail the replacement's waiters.
let generation = 0
const waiting: Waiter[] = []

// A call that is never answered fails inside a bound rather than hanging: a dead
// or replaced daemon must read as a failure, not as a slow suite. A closed stdin
// rejects immediately with EPIPE, so that case never looks like a timeout.
function verbOf(request: unknown): string {
  const wire = request as Record<string, unknown> | null | undefined
  if (typeof wire?.verb === "string") return wire.verb
  if (typeof wire?.op === "string") return wire.op
  return "request"
}

function park(verb: string, resolve: (value: any) => void, reject: (error: Error) => void): void {
  const waiter: Waiter = {
    verb,
    done: false,
    settle(reply: any) {
      if (waiter.done) return
      waiter.done = true
      clearTimeout(timer)
      const at = waiting.indexOf(waiter)
      if (at >= 0) waiting.splice(at, 1)
      resolve(reply)
    },
    fail(error: Error) {
      if (waiter.done) return
      waiter.done = true
      clearTimeout(timer)
      const at = waiting.indexOf(waiter)
      if (at >= 0) waiting.splice(at, 1)
      reject(error)
    },
  }
  const timer = setTimeout(() => {
    waiter.fail(new Error(`the daemon did not answer ${verb} within ${CALL_TIMEOUT_MS}ms; ${waiting.length} call(s) outstanding and no reply line arrived`))
  }, CALL_TIMEOUT_MS)
  waiting.push(waiter)
}

function deliver(reply: any, at: number): void {
  if (at !== generation) return
  const next = waiting.shift()
  if (next) next.settle(reply)
}

function drain(reason: string): void {
  const parked = waiting.splice(0, waiting.length)
  for (const waiter of parked) {
    waiter.fail(new Error(`${reason} before answering ${waiter.verb}; ${parked.length} call(s) were outstanding`))
  }
}

const decoder = new TextDecoder()
const reader = (proc.stdout as ReadableStream<Uint8Array>).getReader()
void (async () => {
  const myGeneration = generation
  for (;;) {
    const { done, value } = await reader.read()
    if (done) {
      if (myGeneration === generation) drain("the daemon closed its stdout")
      return
    }
    buffer += decoder.decode(value, { stream: true })
    for (let nl = buffer.indexOf("\n"); nl >= 0; nl = buffer.indexOf("\n")) {
      const line = buffer.slice(0, nl)
      buffer = buffer.slice(nl + 1)
      if (line.trim()) deliver(JSON.parse(line), myGeneration)
    }
  }
})()

function call(request: unknown): Promise<any> {
  return new Promise((resolve, reject) => {
    park(verbOf(request), resolve, reject)
    // Protocol v2: every request states its version once, here, and the envelope
    // carries `verb` — the v1 `op` field is gone.
    proc.stdin.write(`${JSON.stringify({ version: 2, ...(request as Record<string, unknown>) })}\n`)
    proc.stdin.flush?.()
  })
}

// Rows 0..11 are the ones the v1 journal already holds: they must be
// byte-identical, because a different text is a *changed* row and the daemon
// correctly refuses to stand the old block over material it no longer recognises.
// The fixture is a binary journal written by the previous daemon, so those rows
// cannot be widened here. Rows from RECOVERED on are the ones this check appends,
// and they carry the fold's room: inside the pressure band a fold has to replace
// at least `PRESSURE_FLOOR_TOKENS` (1024, project/src/main.rs:118), and the
// unsummarised tail outside the protected rows had only ~170 tokens to give.
const RECOVERED = 12
const APPENDED = 12
const APPENDED_FILLER = FILLER.repeat(96)

function rows(n: number) {
  return Array.from({ length: n }, (_, i) => ({
    id: `msg_${String(i).padStart(3, "0")}`,
    type: "user",
    raw: { type: "user", text: `message ${i} ${i < RECOVERED ? FILLER.repeat(12) : APPENDED_FILLER}` },
  }))
}

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const ids = (reply: any): string[] => (reply.projection ?? []).filter((e: any) => e.kind === "message").map((e: any) => e.id)
const summaries = (reply: any): any[] => (reply.projection ?? []).filter((e: any) => e.kind === "summary")

// 1. The old store opens, and the fold it already holds renders where its rows
//    stood: one summary in place of the ten messages that were dropped, with the
//    two rows the block never covered after it.
const opened = await call({ verb: "sync", session, limit: 1_000_000, rows: rows(12) })
check("the old store opens", opened.ok === true && opened.verb === "sync", JSON.stringify(opened).slice(0, 240))
const carried = summaries(opened)
check("the old fold is still a summary", carried.length === 1, JSON.stringify(summaries(opened)))
check("the summary keeps its text", carried[0]?.text === "SUMMARY-ONE-V1", String(carried[0]?.text))
check("the summary stands where its rows stood", opened.projection?.[0]?.kind === "summary", JSON.stringify(opened.projection?.[0] ?? null))
check("the summary names the rows it covers", (carried[0]?.covers ?? []).length === 10, String((carried[0]?.covers ?? []).length))
check("the rows it never covered follow it", JSON.stringify(ids(opened)) === JSON.stringify(["msg_010", "msg_011"]), JSON.stringify(ids(opened)))
check("nothing was dropped on the way", opened.drop?.length === 10 && opened.keep?.length === 2, JSON.stringify({ drop: opened.drop, keep: opened.keep }))

const before = await call({ verb: "status", session })
check("the old state is intact", before.messages === 12 && before.blocks === 1 && before.commit_rev >= 1, JSON.stringify(before))

// 2. New rows append onto the recovered store, exactly as they would have
//    before the upgrade: no rewrite, no second copy of the history.
const grown = await call({ verb: "sync", session, limit: 1_000_000, rows: rows(RECOVERED + APPENDED) })
check("new rows append to the old store", grown.ok === true && grown.verb === "sync" && !grown.rewrite, JSON.stringify(grown.rewrite ?? null))
check("the old summary survives the append", summaries(grown).some((e: any) => e.text === "SUMMARY-ONE-V1"), JSON.stringify(summaries(grown)))
const appendedIds = Array.from({ length: APPENDED }, (_, i) => `msg_${String(RECOVERED + i).padStart(3, "0")}`)
check("the new rows are the last ones, in order", JSON.stringify(ids(grown).slice(-APPENDED)) === JSON.stringify(appendedIds), JSON.stringify(ids(grown).slice(-APPENDED)))
const afterAppend = await call({ verb: "status", session })
check("the append added messages and no block", afterAppend.messages === RECOVERED + APPENDED && afterAppend.blocks === 1, JSON.stringify(afterAppend))

// 2b. The lineage this store was recovered from was written before groups were
// recorded, so it carries no group field at all. Recovering it must reproduce the
// rows exactly — a replay that invented or dropped a grouping would make the very
// next sync compare unequal and rewrite a history nobody changed.
const replayAgain = await call({ verb: "sync", session, limit: 1_000_000, rows: rows(RECOVERED + APPENDED) })
const afterReplay = await call({ verb: "status", session })
check(
  "a lineage written before groups replays to the same rows",
  replayAgain.ok === true && replayAgain.verb === "sync" && !replayAgain.rewrite && afterReplay.messages === RECOVERED + APPENDED,
  JSON.stringify({ rewrite: replayAgain.rewrite ?? null, messages: afterReplay.messages }),
)

// 3. A fold committed after the upgrade joins the summary that was already
//    there instead of replacing it — the old projection is a starting point,
//    not something to be rewritten away.
const synced = await call({ verb: "sync", session, limit: 40, rows: rows(RECOVERED + APPENDED) })
check("the recovered store still asks for folds", Boolean(synced.fold), JSON.stringify(synced.fold?.token ?? synced.error ?? "no fold offered"))
if (synced.fold) {
  const committed = await call({ verb: "commit", session, fold: synced.fold.token, summary: "SUMMARY-TWO" })
  check("a fold after the upgrade is accepted", committed.accept === "committed", String(committed.accept ?? committed.kind))
  const texts = summaries(committed).map((e: any) => String(e.text))
  check("the older summary was not replaced", texts.includes("SUMMARY-ONE-V1"), JSON.stringify(texts))
  check("the newer summary is there too", texts.includes("SUMMARY-TWO"), JSON.stringify(texts))
}

proc.kill()
rmSync(dir, { recursive: true, force: true })
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
