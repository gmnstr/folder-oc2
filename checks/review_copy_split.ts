// Repeat-shrink around the splitter, for `acp-oc2d`.
//
// Run: bun checks/review_copy_split.ts
//
// The splitter turns a rollup into its children, and each part is a block of its
// own — a copy of the child it consumed. Two questions follow, and this file
// answers both against a running daemon rather than by reading the code:
//
//   1. Can the same material be taken apart again and again, once per sync,
//      until the request is nothing but fragments? It cannot, for a reason that
//      is a property of the store: a part is a copy, a copy carries no children,
//      and the splitter only ever picks a block that has some. Section 2 watches
//      a split and then syncs again under the same rows.
//
//   2. Can a split leave the request larger than it found it? Not for a block
//      this daemon merged: `Plan::replaces` prices a rollup at the summaries it
//      restates and `Plan::bound` caps the summary at that number, so the parent
//      is never larger than its children. Section 1 pins that on the wire
//      (`fold.bound <= fold.replaces`) and pins the neutral split it permits —
//      the parts are individually legal where the block was not, so the split
//      buys room without buying tokens.
//
// What a split cannot do is help a turn that is over budget for size rather than
// for shape. A block whose own summary is too long for the window has no smaller
// truthful form, so once the parts are themselves over their share nothing is
// offered and the reply says the turn does not fit: section 3.

import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const dir = mkdtempSync(join(tmpdir(), "acp-copy-split-"))

const BIG = 1000
const SMALL = 500
const TINY = 200
const FILLER = "lorem ipsum dolor sit amet "

interface Daemon {
  call(request: unknown): Promise<any>
  kill(): void
}

function start(): Daemon {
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
  return {
    call: (request: unknown) =>
      new Promise((resolve) => {
        waiting.push(resolve)
        ;(proc.stdin as any).write(`${JSON.stringify(request)}\n`)
        ;(proc.stdin as any).flush?.()
      }),
    kill: () => proc.kill(),
  }
}

const row = (i: number) => ({
  id: `msg_${String(i).padStart(3, "0")}`,
  type: "user",
  raw: { type: "user", text: `message ${i} ${FILLER.repeat(12)}` },
})
const rows = (n: number) => Array.from({ length: n }, (_, i) => row(i))
const text = (tokens: number) => `SUMMARY ${"detail ".repeat(Math.ceil((tokens * 4) / 7))}`.slice(0, tokens * 4)

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? `  ${detail}` : ""}`)
  if (!ok) failures++
}
const isRollup = (fold: any) => String(fold?.prompt ?? "").startsWith("Merge the conversation summaries below")
const active = (status: any): any[] => (status?.tiers ?? []).filter((entry: any) => entry.active)

let proc = start()

// Two leaves of a hundred tokens each, then the merge the daemon offers over
// them. Building stops at the offer: the caller decides what to write into it.
async function mergeOffer(session: string): Promise<any> {
  let sync = await proc.call({ op: "sync", session, limit: BIG, rows: rows(9) })
  if (!sync.fold) return null
  await proc.call({ op: "commit", session, fold: sync.fold.id, summary: text(100) })
  for (let n = 12; n <= 60; n++) {
    sync = await proc.call({ op: "sync", session, limit: BIG, rows: rows(n) })
    if (!sync.fold) continue
    if (!isRollup(sync.fold)) {
      await proc.call({ op: "commit", session, fold: sync.fold.id, summary: text(100) })
      continue
    }
    return sync.fold
  }
  return null
}

// The same, written at whatever the daemon says the proposal may carry — which
// is the material it restates.
async function merged(session: string): Promise<any> {
  const offer = await mergeOffer(session)
  if (!offer) return null
  const answer = await proc.call({ op: "commit", session, fold: offer.id, summary: text(Number(offer.bound)) })
  return answer.accept === "committed" ? { offer, answer } : null
}

// 1. The merge cannot outgrow its children, so a split cannot grow the request.
{
  const session = "ses_copy_bound"
  const built = await merged(session)
  check("a merge of two leaves is committed", built !== null)
  if (built) {
    check(
      "the merge may not be written larger than the children it restates",
      Number(built.offer.bound) <= Number(built.offer.replaces),
      `bound=${built.offer.bound} replaces=${built.offer.replaces}`,
    )
  }
}

// 1b. That ceiling is enforced, not advised. A merge written above it is refused
// by the daemon itself, so the growth case is impossible rather than merely
// unobserved — which is why the splitter can afford to allow a neutral split.
{
  const session = "ses_copy_over"
  const offer = await mergeOffer(session)
  check("a merge is offered for the third session", offer !== null)
  if (offer) {
    const over = await proc.call({ op: "commit", session, fold: offer.id, summary: text(Number(offer.bound) + 40) })
    check(
      "a summary larger than the material it replaces is refused",
      over.kind === "over_bound",
      `kind=${over.kind ?? over.op} accept=${over.accept ?? "-"} bound=${offer.bound} replaces=${offer.replaces}`,
    )
    const again = await proc.call({ op: "commit", session, fold: offer.id, summary: text(Number(offer.bound)) })
    check(
      "and the refused proposal is not honoured afterwards",
      again.kind !== undefined || again.accept !== "committed",
      `kind=${again.kind ?? "-"} accept=${again.accept ?? "-"}`,
    )
  }
}

// 2. The split itself: taken once, its parts are leaves, and never again.
{
  const session = "ses_copy_shrink"
  check("a merge is committed for the second session", (await merged(session)) !== null)
  // The same rows are loaded at the wide window first, so the two statuses
  // below describe one history rather than two: the split is the only change.
  await proc.call({ op: "sync", session, limit: BIG, rows: rows(40) })
  const before = await proc.call({ op: "status", session })
  const tight = await proc.call({ op: "sync", session, limit: SMALL, rows: rows(40) })
  check("the rollup is split at the smaller window", tight.structural?.kind === "decompose", JSON.stringify(tight.structural ?? null))
  check("the split keeps both children", Number(tight.structural?.parts) === 2, `parts=${tight.structural?.parts}`)
  const after = await proc.call({ op: "status", session })
  check(
    "and the request is not larger for it",
    Number(after?.tokens ?? 0) <= Number(before?.tokens ?? 0),
    `tokens=${before?.tokens} -> ${after?.tokens}`,
  )
  const leaves = active(after).filter((entry: any) => (entry.children ?? []).length === 0)
  check("the parts are leaves, not blocks that could be split again", leaves.length >= 2, `leaves=${leaves.length}`)
  const former = active(before).find((entry: any) => (entry.children ?? []).length === 2)
  check(
    "and the block they came from no longer stands",
    !former || !active(after).some((entry: any) => entry.id === former.id),
    `former=${former?.id ?? "none"}`,
  )

  const quiet = await proc.call({ op: "sync", session, limit: SMALL, rows: rows(40) })
  check(
    "the same rows are not split a second time",
    quiet.structural === undefined || quiet.structural === null,
    JSON.stringify(quiet.structural ?? null),
  )
  const settled = await proc.call({ op: "status", session })
  check(
    "and the block count is where the split left it",
    active(settled).length === active(after).length,
    `${active(after).length} -> ${active(settled).length}`,
  )

  // 3. A window in which the parts are themselves over their share. They are
  //    copies, so there is nothing to take apart, and the honest answer is the
  //    over-budget turn the shim refuses rather than a loop of futile moves.
  const tiny = await proc.call({ op: "sync", session, limit: TINY, rows: rows(40) })
  check(
    "a part over its share is left alone rather than split into nothing",
    tiny.structural === undefined || tiny.structural === null,
    JSON.stringify(tiny.structural ?? null),
  )
  check(
    "and the turn says it does not fit",
    Number(tiny.tokens) > TINY ? tiny.budget?.dispatch === "unsafe" : true,
    `tokens=${tiny.tokens} window=${TINY} dispatch=${tiny.budget?.dispatch}`,
  )
  proc.kill()
  proc = start()
  const replay = await proc.call({ op: "sync", session, limit: TINY, rows: rows(40) })
  check(
    "and a restart finds the same partition",
    JSON.stringify(replay.projection ?? []) === JSON.stringify(tiny.projection ?? []),
    `entries=${(replay.projection ?? []).length}`,
  )
}

proc.kill()
rmSync(dir, { recursive: true, force: true })
console.log(failures > 0 ? `FAIL (${failures})` : "PASS")
process.exit(failures > 0 ? 1 : 0)
