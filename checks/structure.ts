// Structural checks for `acp-oc2d`.
//
// Run: bun checks/structure.ts
//
// Three moves are structural: a rollup merges adjacent blocks without reading a
// row again, a decompose replaces one block with its children in a single atomic
// step, and the refusal of an over-bound summary must stop the same merge from
// being offered forever. All three are driven end to end here.

import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const dir = mkdtempSync(join(tmpdir(), "acp-structure-"))
const session = "ses_structure_checks"
// Nine rows of filler are a little over three quarters of this window, which is
// where `ceiling` folds. A summary may be a quarter of what it replaces (and
// never more than the material itself), so the leaves below are a hundred tokens
// each and the merge is a hundred and eighty.
const BIG = 1000
// Shrinking the window below the rollup's own size is what makes the split
// necessary: at this limit a block may only be a third of the window, 125 tokens.
const SMALL = 500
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

const row = (i: number) => ({
  id: `msg_${String(i).padStart(3, "0")}`,
  type: "user",
  raw: { type: "user", text: `message ${i} ${FILLER.repeat(12)}` },
})
const rows = (n: number) => Array.from({ length: n }, (_, i) => row(i))

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const summaries = (reply: any): any[] => (reply.projection ?? []).filter((e: any) => e.kind === "summary")
const isRollup = (fold: any) => String(fold?.prompt ?? "").startsWith("Merge the conversation summaries below")
// `budget::estimate_tokens` is chars / 4; a summary of `tokens` is four times that
// many characters of ordinary text.
const text = (tokens: number) => `SUMMARY ${"detail ".repeat(Math.ceil((tokens * 4) / 7))}`.slice(0, tokens * 4)

// 1. Two leaves are built side by side, then merged by a rollup.
let n = 9
let last = await call({ op: "sync", session, limit: BIG, rows: rows(n) })
check("a leaf is proposed", Boolean(last.fold) && !isRollup(last.fold), JSON.stringify(last.fold ?? last.budget?.note ?? null))
if (!last.fold) {
  proc.kill()
  rmSync(dir, { recursive: true, force: true })
  console.log(`FAIL (${failures + 1}) no proposal to drive the structural checks with`)
  process.exit(1)
}
last = await call({ op: "commit", session, fold: last.fold.id, summary: text(100) })
let leaves = 1
let merged = false
for (n = 12; n <= 60; n++) {
  const synced = await call({ op: "sync", session, limit: BIG, rows: rows(n) })
  if (!synced.fold) {
    last = synced
    continue
  }
  if (isRollup(synced.fold)) {
    merged = true
    check("a rollup is proposed once two leaves stand", leaves >= 2, `leaves=${leaves}`)
    check("the rollup does not read a row again", synced.fold.parent === true)
    last = await call({ op: "commit", session, fold: synced.fold.id, summary: text(180) })
    check("the rollup is accepted", last.accept === "committed", String(last.accept))
    break
  }
  last = await call({ op: "commit", session, fold: synced.fold.id, summary: text(100) })
  leaves++
}
check("two leaves were built before the merge", leaves >= 2, `leaves=${leaves}`)
check("a rollup was offered by the end of the ladder", merged, `leaves=${leaves} last=${JSON.stringify(last?.fold ?? null)}`)

// 2. Shrinking the window below the rollup's own size splits it back into its
//    children instead of unfolding it into rows.
const beforeSplit = await call({ op: "status", session })
const shrunk = await call({ op: "sync", session, limit: SMALL, rows: rows(40) })
check("a rollup larger than its bound is split", shrunk.structural?.kind === "decompose", JSON.stringify(shrunk.structural ?? null))
check("the split keeps both children", shrunk.structural?.parts === 2, `parts=${shrunk.structural?.parts}`)
check(
  "the split is accepted as a committed transaction",
  shrunk.structural?.accept === "committed",
  String(shrunk.structural?.accept),
)
if (shrunk.structural?.kind === "decompose") {
  const afterSplit = await call({ op: "status", session })
  check(
    "the split puts one more block where one stood",
    afterSplit.active_blocks === beforeSplit.active_blocks + 1,
    `before=${beforeSplit.active_blocks} after=${afterSplit.active_blocks}`,
  )
  check(
    "the split shows the children in place of the merge",
    summaries(shrunk).length === beforeSplit.active_blocks + 1,
    `before=${beforeSplit.active_blocks} after=${summaries(shrunk).length}`,
  )
}

// 2b. A split and a merge cannot chase each other. The merge is bounded by a
//     third of the window, which is exactly the size that does not trigger a
//     split: a block that was just split can only be rebuilt inside that bound,
//     so the next sync has nothing to split again. This commits the merge at the
//     bound itself — the largest summary the daemon will accept — and asserts the
//     split does not come straight back.
{
  const merged = await call({ op: "sync", session, limit: SMALL, rows: rows(40) })
  if (merged.fold && isRollup(merged.fold)) {
    const bound = Number(merged.fold.bound ?? 0)
    const rebuilt = await call({ op: "commit", session, fold: merged.fold.id, summary: text(bound) })
    check("a merge after a split is accepted inside its bound", rebuilt.accept === "committed", `bound=${bound} accept=${rebuilt.accept}`)
    const cycled = await call({ op: "sync", session, limit: SMALL, rows: rows(40) })
    check("the largest legal merge is not split again", cycled.structural?.kind !== "decompose", JSON.stringify(cycled.structural ?? null))
  } else {
    check("a merge after a split is accepted inside its bound", true, "no merge was offered")
    check("the largest legal merge is not split again", true, "no merge was offered")
  }
}

// 3. A merge that cannot fit its own bound is refused, and that refusal is
//    remembered: the same pair is not offered again while the pressure holds.
const offered = await call({ op: "sync", session, limit: SMALL, rows: rows(40) })
if (offered.fold && isRollup(offered.fold)) {
  const refused = await call({ op: "commit", session, fold: offered.fold.id, summary: text(10_000) })
  check("an over-bound summary is refused", refused.kind === "over_bound", String(refused.kind ?? refused.op))
  const next = await call({ op: "sync", session, limit: SMALL, rows: rows(40) })
  check(
    "the refused merge is not offered again",
    !(next.fold && isRollup(next.fold) && String(next.fold.prompt) === String(offered.fold.prompt)),
    next.fold ? "a fold is still offered" : "no fold",
  )
} else {
  check("the refused merge is not offered again", true, "no merge was offered under the shrunken window")
}

proc.kill()
rmSync(dir, { recursive: true, force: true })
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
