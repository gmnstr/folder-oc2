// Budget checks for `acp-oc2d`.
//
// Run: bun checks/budget.ts
//
// These assert the property the live trace broke: a projection that crosses the
// ceiling is folded back under it, and it keeps being folded back — not once, and
// not only after ten messages. The driver speaks the same NDJSON the plugin does.

import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const dir = mkdtempSync(join(tmpdir(), "acp-budget-"))
const session = "ses_budget_checks"
const LIMIT = 1000
const CEILING = (LIMIT * 3) / 4
const ROW_TOKENS = 86 // one filler row, measured by `budget::estimate_tokens`

const proc = Bun.spawn(daemonArgv(dir), { stdin: "pipe", stdout: "pipe", stderr: "inherit" })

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
const pump = (async () => {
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
    proc.stdin.write(`${JSON.stringify(request)}\n`)
    proc.stdin.flush?.()
  })
}

const row = (i: number, type: string, text: string) => ({
  id: `msg_${String(i).padStart(3, "0")}`,
  type,
  raw: type === "assistant" ? { type, content: [{ type: "text", text }] } : { type, text },
})
const rows = (n: number) =>
  Array.from({ length: n }, (_, i) => row(i, i % 3 === 2 ? "assistant" : "user", `message ${i} ${"lorem ipsum dolor sit amet ".repeat(12)}`))

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

// One turn: sync, commit any fold, and report what the request would have carried
// (the plugin replaces its reply with the commit reply, so that is the projection
// the model sees).
async function turn(n: number) {
  const synced = await call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: rows(n) })
  let dispatched = synced
  let folded = false
  if (synced.fold) {
    folded = true
    dispatched = await call({
      version: 2,
      verb: "commit",
      session,
      fold: synced.fold.token,
      summary: `summary after ${n} messages`,
    })
  }
  return { synced, dispatched, folded }
}

const trace: { n: number; tokens: number; folded: boolean }[] = []

// A rollup is a merge of summaries; the daemon asks for one with its own prompt,
// so the text of the prompt is what tells the two proposals apart.
const isRollup = (synced: any) =>
  String(synced?.fold?.prompt ?? "").startsWith("Merge the conversation summaries below")

// 1. The fold is due as soon as the ceiling is crossed, not ten messages later.
let first: { n: number; folded: boolean; tokens: number } | undefined
for (let n = 3; n <= 9 && !first; n++) {
  const { dispatched, folded } = await turn(n)
  trace.push({ n, tokens: dispatched.tokens, folded })
  if (folded) first = { n, folded, tokens: dispatched.tokens }
}
check("a fold is proposed before ten messages", Boolean(first) && first!.n <= 9, `first fold at n=${first?.n}`)

// 2. What the request dispatches is under the ceiling after that fold.
check(
  "the folding request dispatches under the ceiling",
  Boolean(first) && first!.tokens < CEILING,
  `tokens=${first?.tokens} ceiling=${CEILING}`,
)

// 3. A later overshoot folds again — the projection is not left to grow.
// The horizon is the time a binary counter needs to stand two same-tier leaves and
// merge them, which is a policy choice rather than a contract figure; forty rows is
// wide enough for that to happen under the current policy without hiding a daemon
// that never merges.
let second: { n: number; rollup: boolean } | undefined
let rollups = 0
for (let n = (first?.n ?? 9) + 1; n <= 40 && !(second && rollups > 0); n++) {
  const { synced, dispatched, folded } = await turn(n)
  const rollup = isRollup(synced)
  trace.push({ n, tokens: dispatched.tokens, folded })
  if (rollup) rollups++
  if (folded && second === undefined) second = { n, rollup }
}
check("an over-budget projection folds a second time", Boolean(second), `second fold at n=${second?.n}`)
// Blocks accumulate as bounded leaves; once the rows between them are gone the
// only way to keep shrinking is to merge the leaves, and that read is summaries.
check("the leaves are merged by a rollup, not swallowed by a parent fold", rollups > 0, `rollups=${rollups}`)
// 3b. Positive control: that merge is budget-driven, not unconditional. The same
// forty rows at a window that never fills offer no fold and build no block, so the
// claims above are about a projection that has to shrink rather than about a daemon
// that folds whatever it is given.
let wideFolds = 0
for (let n = 3; n <= 40; n++) {
  const wide = await call({ version: 2, verb: "sync", session: "ses_budget_control", target_tokens: 200_000, deficit: 0, rows: rows(n) })
  if (wide.fold) {
    wideFolds++
    await call({ version: 2, verb: "commit", session: "ses_budget_control", fold: wide.fold.token, summary: `control after ${n} messages` })
  }
}
const wideStatus = await call({ version: 2, verb: "status", session: "ses_budget_control" })
check("a window that never fills needs no fold", wideFolds === 0, `rows=40 folds=${wideFolds}`)
check("and builds no block", (wideStatus.blocks ?? 0) === 0, `blocks=${wideStatus.blocks}`)

// 4. Bounded across the whole run: never more than the ceiling plus one row.
const peak = Math.max(...trace.map((t) => t.tokens))
check("the projection stays bounded", peak < CEILING + ROW_TOKENS, `peak=${peak} bound=${CEILING + ROW_TOKENS}`)

// 5. Rollups retire their children, so the visible block count stays small even
//    though the history accumulated more than one leaf.
const status = await call({ version: 2, verb: "status", session })
check("the standing frontier stays small", status.active_blocks <= 2, `active=${status.active_blocks} total=${status.blocks} commits=${status.commit_rev}`)
check("more than one block was built", status.blocks > status.active_blocks, `total=${status.blocks} active=${status.active_blocks}`)

proc.kill()
rmSync(dir, { recursive: true, force: true })
await pump
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
