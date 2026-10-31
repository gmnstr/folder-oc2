// No-fit checks for `acp-oc2d`.
//
// Run: bun checks/limits.ts
//
// `budget.ts` asserts that a foldable projection keeps being folded. These
// assert what happens when nothing can be folded at all: a single message larger
// than the window, and a summary that does not reduce what it replaced. The
// daemon may dispatch over its soft ceiling in those cases — that is a lost
// margin — but it has to say so, and it has to say when it is past the window
// itself, because OC2's own overflow recovery is off while the plugin owns
// compaction.

import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const dir = mkdtempSync(join(tmpdir(), "acp-limits-"))
const LIMIT = 1000
const CEILING = (LIMIT * 3) / 4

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

function call(request: unknown): Promise<any> {
  return new Promise((resolve) => {
    waiting.push(resolve)
    ;(proc.stdin as any).write(`${JSON.stringify(request)}\n`)
    ;(proc.stdin as any).flush?.()
  })
}

const FILLER = "lorem ipsum dolor sit amet "
const row = (id: string, paragraphs: number) => ({
  id,
  type: "user",
  raw: { type: "user", text: `message ${id} ${FILLER.repeat(paragraphs)}` },
})
const rows = (n: number, paragraphs = 12) =>
  Array.from({ length: n }, (_, i) => row(`msg_${String(i).padStart(3, "0")}`, paragraphs))

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

async function turn(session: string, incoming: unknown[], summary: string) {
  const synced = await call({ op: "sync", session, limit: LIMIT, rows: incoming })
  if (!synced.fold) return { synced, dispatched: synced, folded: false }
  const dispatched = await call({
    op: "commit",
    session,
    fold: synced.fold.id,
    summary,
    parent: synced.fold.parent,
  })
  return { synced, dispatched, folded: true }
}

// 1. A single message larger than the window. Nothing can be folded: the only
// span would have to be that one message, and splitting is not on the table.
{
  const session = "ses_limits_single"
  const incoming = [row("msg_000", 400)] // ~2 700 tokens against a 1 000 window
  const { synced } = await turn(session, incoming, "unused")
  check("an over-window single message proposes no fold", !synced.fold)
  check(
    "the reason names the single message",
    synced.budget?.note === "a single message fills the window",
    `note=${JSON.stringify(synced.budget?.note)}`,
  )
  check("dispatch past the window is reported unsafe", synced.budget?.dispatch === "unsafe", `tokens=${synced.tokens} limit=${LIMIT}`)
}

// 2. A summary that does not reduce the projection. While the request still fits
// the window the daemon stops paying for model calls; once it does not fit, it
// tries again rather than dispatching blind.
{
  const session = "ses_limits_gain"
  let incoming = rows(9)
  let result = await turn(session, incoming, "x".repeat(2000)) // ~500 tokens: larger than the 5 rows it replaces
  check("the first fold is proposed", result.folded)
  check(
    "a non-reducing summary is reported",
    (result.dispatched?.budget?.summary_gain ?? 0) <= 0,
    `gain=${result.dispatched?.budget?.summary_gain}`,
  )
  check(
    "the projection is still over the soft ceiling",
    result.dispatched?.budget?.dispatch === "soft" || result.dispatched?.budget?.dispatch === "unsafe",
    `dispatch=${result.dispatched?.budget?.dispatch} tokens=${result.dispatched?.tokens}`,
  )

  // Grow one row at a time while the request still fits: no more fold proposals.
  let declined = false
  for (let n = 10; n <= 16; n++) {
    incoming = rows(n)
    const synced = await call({ op: "sync", session, limit: LIMIT, rows: incoming })
    if (synced.budget?.dispatch === "unsafe") break
    if (synced.budget?.fold === "declined") {
      declined = true
      check("a lost margin is not paid for twice", !synced.fold, `n=${n}`)
      check(
        "the decline says why",
        synced.budget?.note === "the last summary did not reduce the projection",
        `note=${JSON.stringify(synced.budget?.note)}`,
      )
    }
  }
  check("the daemon stops folding while the turn still fits", declined)

  // Cross the window: trying again is cheaper than dispatching a request the
  // provider will refuse.
  let retried = false
  for (let n = 17; n <= 30 && !retried; n++) {
    incoming = rows(n)
    const synced = await call({ op: "sync", session, limit: LIMIT, rows: incoming })
    if (synced.budget?.dispatch !== "unsafe") continue
    retried = Boolean(synced.fold)
    check("past the window a fold is attempted again", retried, `n=${n} tokens=${synced.tokens}`)
  }
  check("the projection eventually crosses the window", retried)
}

proc.kill()
rmSync(dir, { recursive: true, force: true })
await pump
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
