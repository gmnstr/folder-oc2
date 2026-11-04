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

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const FIXTURE = `${import.meta.dir}/fixtures/v1`
const dir = mkdtempSync(join(tmpdir(), "acp-upgrade-"))
cpSync(FIXTURE, dir, { recursive: true })
const session = "ses_upgrade"
const FILLER = "lorem ipsum dolor sit amet "

const proc = Bun.spawn([BIN, dir], { stdin: "pipe", stdout: "pipe", stderr: "inherit" })

let buffer = ""
const waiting: ((value: any) => void)[] = []
const decoder = new TextDecoder()
const reader = (proc.stdout as ReadableStream<Uint8Array>).getReader()
void (async () => {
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

function rows(n: number) {
  return Array.from({ length: n }, (_, i) => ({
    id: `msg_${String(i).padStart(3, "0")}`,
    type: "user",
    raw: { type: "user", text: `message ${i} ${FILLER.repeat(12)}` },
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
const opened = await call({ op: "sync", session, limit: 1_000_000, rows: rows(12) })
check("the old store opens", opened.op === "ok", JSON.stringify(opened).slice(0, 240))
const carried = summaries(opened)
check("the old fold is still a summary", carried.length === 1, JSON.stringify(summaries(opened)))
check("the summary keeps its text", carried[0]?.text === "SUMMARY-ONE-V1", String(carried[0]?.text))
check("the summary stands where its rows stood", opened.projection?.[0]?.kind === "summary", JSON.stringify(opened.projection?.[0] ?? null))
check("the summary names the rows it covers", (carried[0]?.covers ?? []).length === 10, String((carried[0]?.covers ?? []).length))
check("the rows it never covered follow it", JSON.stringify(ids(opened)) === JSON.stringify(["msg_010", "msg_011"]), JSON.stringify(ids(opened)))
check("nothing was dropped on the way", opened.drop?.length === 10 && opened.keep?.length === 2, JSON.stringify({ drop: opened.drop, keep: opened.keep }))

const before = await call({ op: "status", session })
check("the old state is intact", before.messages === 12 && before.blocks === 1 && before.commit_rev >= 1, JSON.stringify(before))

// 2. New rows append onto the recovered store, exactly as they would have
//    before the upgrade: no rewrite, no second copy of the history.
const grown = await call({ op: "sync", session, limit: 1_000_000, rows: rows(14) })
check("new rows append to the old store", grown.op === "ok" && !grown.rewrite, JSON.stringify(grown.rewrite ?? null))
check("the old summary survives the append", summaries(grown).some((e: any) => e.text === "SUMMARY-ONE-V1"), JSON.stringify(summaries(grown)))
check("the new rows are the last two", JSON.stringify(ids(grown).slice(-2)) === JSON.stringify(["msg_012", "msg_013"]), JSON.stringify(ids(grown)))
const afterAppend = await call({ op: "status", session })
check("the append added messages and no block", afterAppend.messages === 14 && afterAppend.blocks === 1, JSON.stringify(afterAppend))

// 2b. The lineage this store was recovered from was written before groups were
// recorded, so it carries no group field at all. Recovering it must reproduce the
// rows exactly — a replay that invented or dropped a grouping would make the very
// next sync compare unequal and rewrite a history nobody changed.
const replayAgain = await call({ op: "sync", session, limit: 1_000_000, rows: rows(14) })
const afterReplay = await call({ op: "status", session })
check(
  "a lineage written before groups replays to the same rows",
  replayAgain.op === "ok" && !replayAgain.rewrite && afterReplay.messages === 14,
  JSON.stringify({ rewrite: replayAgain.rewrite ?? null, messages: afterReplay.messages }),
)

// 3. A fold committed after the upgrade joins the summary that was already
//    there instead of replacing it — the old projection is a starting point,
//    not something to be rewritten away.
const synced = await call({ op: "sync", session, limit: 40, rows: rows(14) })
check("the recovered store still asks for folds", Boolean(synced.fold), JSON.stringify(synced.budget?.note ?? null))
if (synced.fold) {
  const committed = await call({ op: "commit", session, fold: synced.fold.id, summary: "SUMMARY-TWO" })
  check("a fold after the upgrade is accepted", committed.accept === "committed", String(committed.accept ?? committed.kind))
  const texts = summaries(committed).map((e: any) => String(e.text))
  check("the older summary was not replaced", texts.includes("SUMMARY-ONE-V1"), JSON.stringify(texts))
  check("the newer summary is there too", texts.includes("SUMMARY-TWO"), JSON.stringify(texts))
}

proc.kill()
rmSync(dir, { recursive: true, force: true })
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
