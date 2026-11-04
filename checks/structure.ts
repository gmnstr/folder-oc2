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
// necessary: at this limit the working window is its ceiling, three quarters of
// the limit (375), and a block may only be a third of that — 125 tokens, not the
// 166 a third of 500 would suggest.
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
    // The bound a merge is held to is the same number the splitter calls
    // oversized: a third of the working window, not a third of the material. A
    // merge accepted above it would be split on the next sync and offered again,
    // so the two numbers are asserted here rather than only in the unit test.
    const window = Number(synced.budget?.ceiling ?? Math.floor((BIG * 3) / 4))
    check(
      "the rollup's bound is the splitter's own threshold",
      Number(synced.fold.bound) <= Math.floor(window / 3),
      `bound=${synced.fold.bound} ceiling=${window}`,
    )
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
  // The precondition is asserted rather than assumed: a tolerant `else` that
  // passes when no merge is offered would hide the daemon no longer merging.
  check(
    "a merge is offered again under the shrunken window",
    Boolean(merged.fold) && isRollup(merged.fold),
    JSON.stringify(merged.fold?.prompt ?? null).slice(0, 40),
  )
  {
    const bound = Number(merged.fold?.bound ?? 0)
    const rebuilt = await call({ op: "commit", session, fold: merged.fold?.id, summary: text(bound) })
    check("a merge after a split is accepted inside its bound", rebuilt.accept === "committed", `bound=${bound} accept=${rebuilt.accept}`)
    const cycled = await call({ op: "sync", session, limit: SMALL, rows: rows(40) })
    // Absence is the expected value here, so this claim is a control: section 4
    // splits the identical merge once the window tightens below its size. That
    // does not say what this turn did internally; it says the block was eligible
    // and the silence is a decision about this window.
    check("the largest legal merge is not split again", cycled.structural?.kind !== "decompose", JSON.stringify(cycled.structural ?? null))
  }
}

// 3. A fold that cannot fit its own bound is refused, and that refusal is
//    remembered: the same proposal is not offered again while the pressure holds.
//    Under the shrunken window the daemon may offer a leaf rather than a merge —
//    the refusal path is the same one, sized by `Plan::bound`, so the check does
//    not require which of the two it is; it requires that a fold is offered.
const offered = await call({ op: "sync", session, limit: SMALL, rows: rows(40) })
check(
  "a fold that cannot fit its bound is offered",
  Boolean(offered.fold),
  JSON.stringify(offered.fold?.prompt ?? null).slice(0, 40),
)
{
  const refused = await call({ op: "commit", session, fold: offered.fold?.id, summary: text(10_000) })
  check("an over-bound summary is refused", refused.kind === "over_bound", String(refused.kind ?? refused.op))
  // The refusal drops the proposal, whatever kind it was. A merge is additionally
  // remembered (`refused_rollup`), which `checks/budget.ts` pins; here the claim is
  // the one that holds for every plan: the spent token cannot be used afterwards.
  const after = await call({ op: "commit", session, fold: offered.fold?.id, summary: text(10) })
  check("the refused proposal cannot be committed afterwards", after.kind === "no_fold", String(after.kind ?? after.op))
}

// 4. The control for section 2b. That turn found nothing to split; this one splits
//    the identical merge once the window tightens below its size. It shows the
//    block was eligible all along and the path runs at this shape — not that 2b's
//    turn did anything internally beyond returning no move.
{
  const tight = await call({ op: "sync", session, limit: 200, rows: rows(40) })
  check(
    "the merge the wider window left whole is split once it cannot fit",
    tight.structural?.kind === "decompose" && Number(tight.structural?.parts) === 2,
    JSON.stringify(tight.structural ?? null),
  )
}

proc.kill()
rmSync(dir, { recursive: true, force: true })
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
