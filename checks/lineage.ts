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

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const dir = mkdtempSync(join(tmpdir(), "acp-lineage-"))
const session = "ses_lineage_checks"
const LIMIT = 1000

function daemon() {
  const proc = Bun.spawn([BIN, dir], { stdin: "pipe", stdout: "pipe", stderr: "inherit" })
  let buffer = ""
  const waiting: ((value: any) => void)[] = []
  const decoder = new TextDecoder()
  const reader = (proc.stdout as ReadableStream<Uint8Array>).getReader()
  const pump = (async () => {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return
      buffer += decoder.decode(value, { stream: true })
      for (let nl = buffer.indexOf("\n"); nl >= 0; nl = buffer.indexOf("\n")) {
        const line = buffer.slice(0, nl)
        buffer = buffer.slice(nl + 1)
        if (line.trim()) waiting.shift()?.(JSON.parse(line))
      }
    }
  })()
  const call = (request: unknown): Promise<any> =>
    new Promise((resolve) => {
      waiting.push(resolve)
      ;(proc.stdin as any).write(`${JSON.stringify(request)}\n`)
      ;(proc.stdin as any).flush?.()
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
  Array.from({ length: n }, (_, i) => row(i, i % 3 === 2 ? "assistant" : "user", `message ${i} ${"lorem ipsum dolor sit amet ".repeat(12)}`))

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

// A reopen that replays the lineage must answer `sync` with no rewrite at all: the
// rebuilt history is bit-identical to what the rows describe, so there is nothing to
// repair. A recovery failure would come back as `{op:"error", kind:"recovery"}`.
async function reopen(name: string, current: any[]) {
  const proc = daemon()
  const reply = await proc.call({ op: "sync", session, limit: LIMIT, rows: current })
  check(
    `${name}: the daemon reopens and replays the lineage`,
    reply.op === "ok",
    reply.op === "ok" ? "" : `kind=${reply.kind} detail=${reply.detail}`,
  )
  check(`${name}: replayed history needs no second rewrite`, reply.op === "ok" && !reply.rewrite, `rewrite=${JSON.stringify(reply.rewrite ?? null)}`)
  const status = await proc.call({ op: "status", session })
  check(`${name}: status still answers`, status.op === "ok", status.detail ?? "")
  await proc.stop()
  return { reply, status }
}

// --- a fold, then a restart -------------------------------------------------
const first = daemon()
const one = await first.call({ op: "sync", session, limit: LIMIT, rows: rows(12) })
check("the first daemon proposes a fold", Boolean(one.fold), `tokens=${one.tokens} fold=${one.fold?.id}`)
const committed = one.fold
  ? await first.call({ op: "commit", session, fold: one.fold.id, summary: "a short summary of the folded prefix" })
  : { op: "error" }
check("the fold commits", committed.op === "ok", committed.detail ?? "")
const before = await first.call({ op: "status", session })
await first.stop()

const second = daemon()
const replay = await second.call({ op: "sync", session, limit: LIMIT, rows: rows(12) })
check("a restarted daemon reopens on the same rows", replay.op === "ok" && !replay.rewrite, replay.detail ?? `rewrite=${JSON.stringify(replay.rewrite ?? null)}`)
const after = await second.call({ op: "status", session })
check(
  "the block survives the restart",
  after.op === "ok" && after.blocks === before.blocks,
  `blocks ${before.blocks} -> ${after.blocks}`,
)
check(
  "the commit revision survives the restart",
  after.op === "ok" && after.commit_rev === before.commit_rev,
  `commit_rev ${JSON.stringify(before.commit_rev)} -> ${JSON.stringify(after.commit_rev)}`,
)
check(
  "the active block survives the restart",
  after.op === "ok" && after.active_blocks === before.active_blocks,
  `active_blocks ${before.active_blocks} -> ${after.active_blocks}`,
)
const more = await second.call({ op: "sync", session, limit: LIMIT, rows: rows(20) })
check("folding still works after the restart", Boolean(more.fold), `tokens=${more.tokens} fold=${more.fold?.id}`)
const folded = more.fold
  ? await second.call({ op: "commit", session, fold: more.fold.id, summary: "a second short summary" })
  : { op: "error" }
check("the second fold commits", folded.op === "ok", folded.detail ?? "")
check("the second fold is a new block", (await second.call({ op: "status", session })).blocks > before.blocks, "")
await second.stop()

// --- the four shapes a restart can see -------------------------------------
// Each shape is applied by a live daemon (which records it in the lineage), then the
// daemon is replaced and asked for the very same rows again.
let current = rows(20)
let live = daemon()

// 1. shrink: the host dropped the tail, so the history is rewritten shorter.
current = current.slice(0, 15)
const shrunk = await live.call({ op: "sync", session, limit: LIMIT, rows: current })
check(
  "the shrink is applied as a rewrite",
  shrunk.op === "ok" && Boolean(shrunk.rewrite),
  shrunk.detail ?? `epoch=${shrunk.rewrite?.epoch} changed=${shrunk.rewrite?.changed}`,
)
await live.stop()
await reopen("after a shrink", current)

// 2. reorder: same rows, different order — ids are carried, sequence numbers move.
live = daemon()
const swapped = [...current]
;[swapped[2], swapped[3]] = [swapped[3], swapped[2]]
current = swapped
const reordered = await live.call({ op: "sync", session, limit: LIMIT, rows: current })
check("the reorder is applied", reordered.op === "ok", reordered.detail ?? `epoch=${reordered.rewrite?.epoch}`)
await live.stop()
await reopen("after a reorder", current)

// 3. replacement: one row is replaced by a message with a different id.
live = daemon()
current = current.map((item, index) =>
  index === 4 ? row(40, "user", `replacement ${"lorem ipsum dolor sit amet ".repeat(12)}`) : item,
)
const replaced = await live.call({ op: "sync", session, limit: LIMIT, rows: current })
check(
  "the replacement is applied as a rewrite",
  replaced.op === "ok" && Boolean(replaced.rewrite),
  replaced.detail ?? `epoch=${replaced.rewrite?.epoch} changed=${replaced.rewrite?.changed}`,
)
await live.stop()
await reopen("after a replacement", current)

// 4. append after a deletion: the history is shortened, then new ids arrive at the tail.
live = daemon()
current = current.slice(0, 12)
const deleted = await live.call({ op: "sync", session, limit: LIMIT, rows: current })
check(
  "the deletion is applied as a rewrite",
  deleted.op === "ok" && Boolean(deleted.rewrite),
  deleted.detail ?? `epoch=${deleted.rewrite?.epoch} changed=${deleted.rewrite?.changed}`,
)
const beforeAppend = await live.call({ op: "status", session })
current = [...current, row(90, "user", `appended 90 ${"lorem ipsum dolor sit amet ".repeat(12)}`), row(91, "assistant", `appended 91 ${"lorem ipsum dolor sit amet ".repeat(12)}`)]
const appended = await live.call({ op: "sync", session, limit: LIMIT, rows: current })
const appendedStatus = await live.call({ op: "status", session })
check(
  "the append after the deletion lands as appends",
  appended.op === "ok" && !appended.rewrite && appendedStatus.messages === beforeAppend.messages + 2,
  `messages ${beforeAppend.messages} -> ${appendedStatus.messages} rewrite=${JSON.stringify(appended.rewrite ?? null)}`,
)
await live.stop()
await reopen("after an append following a deletion", current)

// --- a lineage the journal never accepted is refused, not rebuilt ----------
const lineagePath = join(dir, `${session}.lineage`)
const lineage = JSON.parse(readFileSync(lineagePath, "utf8"))
lineage.items[0].content = `${lineage.items[0].content}X`
writeFileSync(lineagePath, JSON.stringify(lineage))

const tampered = daemon()
const refused = await tampered.call({ op: "sync", session, limit: LIMIT, rows: current })
check(
  "a lineage the journal never accepted is refused as recovery",
  refused.op === "error" && refused.kind === "recovery",
  `op=${refused.op} kind=${refused.kind} detail=${refused.detail}`,
)
const stillClosed = await tampered.call({ op: "status", session })
check("the refused session stays closed rather than rebuilding", stillClosed.op === "error", `op=${stillClosed.op}`)
await tampered.stop()

rmSync(dir, { recursive: true, force: true })
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
