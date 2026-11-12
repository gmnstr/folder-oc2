// Restart-durability checks for `acp-oc2d`.
//
// Run: bun checks/lineage.ts
//
// A restart used to rebuild the kernel's history from the rows the host sent. That
// only works while the host still sends exactly what the daemon last saw: once a
// rewrite has landed (a fold, a drift repair, a truncated conversation) the rows no
// longer reproduce the history the kernel is bound to, and `check_binding` fails —
// the daemon then either refused to open at all or, worse, rebuilt a history the
// journal never accepted.
//
// The daemon now records the history it built (`.lineage`: ids, contents, epoch, rev)
// after every state change and replays it on reopen. This check drives the four
// shapes a restart can see — a shrink, a reorder, a replacement and an append after a
// deletion — and proves the blocks and the commit revision survive them, that folding
// keeps working afterwards, and that a lineage which no longer matches the journal is
// still refused (`kind:"recovery"`) rather than silently rebuilt.

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"
import { policyFile } from "./policy.ts"

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const dir = mkdtempSync(join(tmpdir(), "acp-lineage-"))
const session = "ses_lineage_checks"
const LIMIT = 1000

function daemon() {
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
  const call = (request: unknown): Promise<any> =>
    new Promise((resolve, reject) => {
      park(verbOf(request), resolve, reject)
      proc.stdin.write(`${JSON.stringify(request)}\n`)
      proc.stdin.flush?.()
    })
  const stop = async () => {
    proc.kill()
    await pump
  }
  return { call, stop }
}

const row = (i: number, type: string, text: string) => ({
  id: `msg_${String(i).padStart(3, "0")}`,
  type,
  raw: type === "assistant" ? { type, content: [{ type: "text", text }] } : { type, text },
})
const rows = (n: number) =>
  Array.from({ length: n }, (_, i) => row(i, i % 3 === 2 ? "assistant" : "user", `message ${i} ${"lorem ipsum dolor sit amet ".repeat(48)}`))

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

// A reopen that replays the lineage must answer `sync` with no rewrite at all: the
// rebuilt history is bit-identical to what the rows describe, so there is nothing to
// repair. A recovery failure would come back as `{ok:false, error:{code:"recovery"}}`.
async function reopen(name: string, current: any[]) {
  const proc = daemon()
  const reply = await proc.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: current })
  check(
    `${name}: the daemon reopens and replays the lineage`,
    reply.ok === true && reply.verb === "sync",
    reply.ok === true ? "" : `code=${reply.error?.code} detail=${reply.error?.detail}`,
  )
  check(`${name}: replayed history needs no second rewrite`, reply.ok === true && !reply.rewrite, `rewrite=${JSON.stringify(reply.rewrite ?? null)}`)
  const status = await proc.call({ version: 2, verb: "status", session })
  check(`${name}: status still answers`, status.ok === true && status.verb === "status", status.error?.detail ?? "")
  await proc.stop()
  return { reply, status }
}

// --- a fold, then a restart -------------------------------------------------
const first = daemon()
const one = await first.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: rows(12) })
check("the first daemon proposes a fold", Boolean(one.fold), `tokens=${one.tokens} fold=${one.fold?.token}`)
const committed = one.fold
  ? await first.call({ version: 2, verb: "commit", session, fold: one.fold.token, summary: "a short summary of the folded prefix" })
  : { ok: false, verb: "commit", error: { code: "no_fold", detail: "the sync proposed no fold" } }
check("the fold commits", committed.ok === true && committed.verb === "commit", committed.error?.detail ?? "")
const before = await first.call({ version: 2, verb: "status", session })
await first.stop()

const second = daemon()
const replay = await second.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: rows(12) })
check("a restarted daemon reopens on the same rows", replay.ok === true && !replay.rewrite, replay.error?.detail ?? `rewrite=${JSON.stringify(replay.rewrite ?? null)}`)
const after = await second.call({ version: 2, verb: "status", session })
check(
  "the block survives the restart",
  after.ok === true && after.verb === "status" && after.blocks === before.blocks,
  `blocks ${before.blocks} -> ${after.blocks}`,
)
check(
  "the commit revision survives the restart",
  after.ok === true && after.commit_rev === before.commit_rev,
  `commit_rev ${JSON.stringify(before.commit_rev)} -> ${JSON.stringify(after.commit_rev)}`,
)
check(
  "the active block survives the restart",
  after.ok === true && after.active_blocks === before.active_blocks,
  `active_blocks ${before.active_blocks} -> ${after.active_blocks}`,
)
const more = await second.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: rows(20) })
check("folding still works after the restart", Boolean(more.fold), `tokens=${more.tokens} fold=${more.fold?.token}`)
const folded = more.fold
  ? await second.call({ version: 2, verb: "commit", session, fold: more.fold.token, summary: "a second short summary" })
  : { ok: false, verb: "commit", error: { code: "no_fold", detail: "the sync proposed no fold" } }
check("the second fold commits", folded.ok === true && folded.verb === "commit", folded.error?.detail ?? "")
check("the second fold is a new block", (await second.call({ version: 2, verb: "status", session })).blocks > before.blocks, "")
await second.stop()

// --- the four shapes a restart can see -------------------------------------
// Each shape is applied by a live daemon (which records it in the lineage), then the
// daemon is replaced and asked for the very same rows again.
let current = rows(20)
let live = daemon()

// 1. shrink: the host dropped the tail, so the history is rewritten shorter.
current = current.slice(0, 15)
const shrunk = await live.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: current })
check(
  "the shrink is applied as a rewrite",
  shrunk.ok === true && Boolean(shrunk.rewrite),
  shrunk.error?.detail ?? `epoch=${shrunk.rewrite?.epoch} changed=${shrunk.rewrite?.changed}`,
)
await live.stop()
await reopen("after a shrink", current)

// 2. reorder: same rows, different order — ids are carried, sequence numbers move.
live = daemon()
const swapped = [...current]
;[swapped[2], swapped[3]] = [swapped[3], swapped[2]]
current = swapped
const reordered = await live.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: current })
check(
  "the reorder is applied as a rewrite",
  reordered.ok === true &&
    Boolean(reordered.rewrite) &&
    Number(reordered.rewrite?.changed) === 0 &&
    Number(reordered.rewrite?.dropped) === 0,
  reordered.error?.detail ??
    `rewrite=${JSON.stringify(reordered.rewrite ?? null)}`,
)
await live.stop()
await reopen("after a reorder", current)

// 3. replacement: one row is replaced by a message with a different id.
live = daemon()
current = current.map((item, index) =>
  index === 4 ? row(40, "user", `replacement ${"lorem ipsum dolor sit amet ".repeat(48)}`) : item,
)
const replaced = await live.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: current })
check(
  "the replacement is applied as a rewrite",
  replaced.ok === true && Boolean(replaced.rewrite),
  replaced.error?.detail ?? `epoch=${replaced.rewrite?.epoch} changed=${replaced.rewrite?.changed}`,
)
await live.stop()
await reopen("after a replacement", current)

// 4. append after a deletion: the history is shortened, then new ids arrive at the tail.
live = daemon()
current = current.slice(0, 12)
const deleted = await live.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: current })
check(
  "the deletion is applied as a rewrite",
  deleted.ok === true && Boolean(deleted.rewrite),
  deleted.error?.detail ?? `epoch=${deleted.rewrite?.epoch} changed=${deleted.rewrite?.changed}`,
)
const beforeAppend = await live.call({ version: 2, verb: "status", session })
current = [...current, row(90, "user", `appended 90 ${"lorem ipsum dolor sit amet ".repeat(48)}`), row(91, "assistant", `appended 91 ${"lorem ipsum dolor sit amet ".repeat(48)}`)]
const appended = await live.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: current })
const appendedStatus = await live.call({ version: 2, verb: "status", session })
check(
  "the append after the deletion lands as appends",
  appended.ok === true && !appended.rewrite && appendedStatus.messages === beforeAppend.messages + 2,
  `messages ${beforeAppend.messages} -> ${appendedStatus.messages} rewrite=${JSON.stringify(appended.rewrite ?? null)}`,
)
await live.stop()
await reopen("after an append following a deletion", current)

// --- a lineage the journal never accepted is refused, not rebuilt ----------
// The file is a record log (C10b), so the tamper edits a record's row content in
// place: the id still sits below next_id, so only the journal's own binding can
// catch it. A version 1 snapshot is tampered the same way on the second leg, because
// the log must not be the only shape that is checked.
const lineagePath = join(dir, `${session}.lineage`)
const lines = readFileSync(lineagePath, "utf8").split("\n")
const at = lines.findIndex((line) => line.includes('"kind":"rewrite"') || line.includes('"kind":"append"'))
if (at < 0) throw new Error("the lineage holds no record to tamper with")
const record = JSON.parse(lines[at])
const named = record.items ?? record.put
named[0][1] = `${named[0][1]}X`
lines[at] = JSON.stringify(record)
writeFileSync(lineagePath, lines.join("\n"))

const tampered = daemon()
const refused = await tampered.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: current })
check(
  "a lineage the journal never accepted is refused as recovery",
  refused.ok === false && refused.error?.code === "recovery",
  `ok=${refused.ok} code=${refused.error?.code} detail=${refused.error?.detail}`,
)
const stillClosed = await tampered.call({ version: 2, verb: "status", session })
check("the refused session stays closed rather than rebuilding", stillClosed.ok === false, `ok=${stillClosed.ok} code=${stillClosed.error?.code}`)
await tampered.stop()

// The same tamper in a version 1 snapshot: the legacy reader must refuse it too.
// A version 1 snapshot is one JSON object; `items` is an array of {id, content}
// objects, so a file shaped any other way is refused for being unreadable rather
// than for disagreeing with the journal, which is what this leg is about.
writeFileSync(
  lineagePath,
  JSON.stringify({ next_id: 2, epoch: 1, rev: 1, items: [{ id: 1, content: JSON.stringify({ type: "user", text: "forged" }) }] }),
)
const legacy = daemon()
const legacyRefused = await legacy.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: current })
check(
  "a version 1 snapshot the journal never accepted is refused as recovery",
  legacyRefused.ok === false && legacyRefused.error?.code === "recovery",
  `ok=${legacyRefused.ok} code=${legacyRefused.error?.code} detail=${legacyRefused.error?.detail}`,
)
await legacy.stop()

rmSync(dir, { recursive: true, force: true })
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
