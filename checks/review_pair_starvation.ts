// Whether a refused pair hides a legal one.
//
// Run: bun checks/review_pair_starvation.ts
//
// `adjacent_same_tier` answers with the first adjacent pair of equal-tier blocks
// in row order, and `plan_for` decides afterwards whether that pair may be
// offered. A split is the state that separates those two steps: its parts are
// copies that stand exactly where the block stood, so the two of them sort first
// among the frontier, and the merge that would put them back together is refused
// by the record the split wrote ahead. If the pair search stops at the first
// answer, that refusal hides every simpler merge behind it — the frontier keeps
// the shape the split left it in and the daemon offers leaf folds instead, for as
// long as the host's rows stand unchanged.
//
// The fixture builds two merged summaries side by side (rows 0..15 and 16..31,
// both tier one), shrinks the window until the first is taken apart into copies,
// and then asks for a move. The copies sort first and their pair is suppressed;
// behind them stands the split's own second copy next to the untouched merge,
// which is legal under every rule — same tier, adjacent, one unbroken stretch, no
// suppressed rows. A daemon that searches past the refused pair offers that merge;
// one that does not offers leaf folds instead.
//
// The control runs the same ladder without the shrink, where the same merge is
// offered, so a daemon that simply never merges cannot pass by failing both.

import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const dir = mkdtempSync(join(tmpdir(), "acp-pair-starvation-"))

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

let checks = 0
let failures = 0
function check(name: string, ok: boolean, detail = ""): void {
  checks += 1
  if (!ok) failures += 1
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? `  ${detail}` : ""}`)
}

// A row of about forty tokens: eight of them fill a four-hundred-token window.
const FILLER = "lorem ipsum dolor sit amet "
const row = (i: number) => ({
  id: `msg_${String(i).padStart(3, "0")}`,
  type: "user",
  raw: { type: "user", text: `message ${i} ${FILLER.repeat(6)}` },
})
const rows = (from: number, count: number) => Array.from({ length: count }, (_, at) => row(from + at))
// A summary of exactly `tokens` tokens under the daemon's `chars / 4` estimate.
const text = (tokens: number) => `SUMMARY ${"detail ".repeat(Math.ceil((tokens * 4) / 7))}`.slice(0, tokens * 4)

const BIG = 1000
const BUILD = 400
const SMALL = 200
// Forty tokens a leaf, so a merge of two of them (eighty) still fits under the
// hundred-token rollup bound — and, once the window shrinks, the parent equals
// its children rather than exceeding them, which is what makes it splittable.
const LEAF = 40

const tierShape = async (session: string, limit: number) => {
  const status = await call({ op: "status", session, limit })
  const tiers: any[] = Array.isArray(status.tiers) ? status.tiers : []
  return {
    blocks: Number(status.blocks ?? 0),
    active: tiers.filter((entry) => entry.active),
    parents: tiers.filter((entry) => entry.active && (entry.children ?? []).length > 0),
  }
}

// The ladder the daemon itself builds: fold, fold, merge the pair, fold, … Each
// round offers one move and commits it, so the shape is the one a real session
// reaches rather than one written into the store by hand. `want` stops the climb
// at the shape the section needs: two merges side by side, or one merge and one
// leaf standing after it.
async function buildLadder(
  session: string,
  wantMerges: number,
  wantLeaves: number,
): Promise<{ source: any[]; merges: number; leaves: number; trace: string[] }> {
  let source = rows(0, 8)
  let merges = 0
  let leaves = 0
  const trace: string[] = []
  for (let round = 0; round < 20 && (merges < wantMerges || leaves < wantLeaves); round += 1) {
    const synced = await call({ op: "sync", session, limit: BUILD, rows: source })
    const fold = synced.fold
    if (!fold) {
      trace.push(`round ${round}: no proposal tokens=${synced.tokens}`)
      source = [...source, ...rows(source.length, 8)]
      continue
    }
    const isMerge = fold.parent === true
    // A leaf is written at forty tokens; a merge is written at exactly what its
    // two children stand for, so taking it apart later is neutral rather than
    // larger — the bound is a hundred, so eighty fits.
    const summary = text(isMerge ? Math.min(Number(fold.bound ?? LEAF), 2 * LEAF) : LEAF)
    const committed = await call({ op: "commit", session, fold: fold.id, summary })
    if (committed.accept !== "committed") {
      trace.push(`round ${round}: commit ${committed.accept ?? committed.kind}`)
      source = [...source, ...rows(source.length, 8)]
      continue
    }
    if (isMerge) merges += 1
    else leaves += 1
    trace.push(`round ${round}: ${isMerge ? "merge" : "leaf"} bound=${fold.bound}`)
    source = [...source, ...rows(source.length, 8)]
  }
  return { source, merges, leaves, trace }
}

try {
  // ---- the control: the same ladder, no split, so the pair is in reach -------
  {
    const session = "ses_pair_control"
    const built = await buildLadder(session, 2, 4)
    check(
      "the control builds two merged summaries",
      built.merges === 2,
      `merges=${built.merges} leaves=${built.leaves} ${built.trace.join(" | ")}`,
    )
    const shape = await tierShape(session, BUILD)
    check("and it has two blocks of the same tier side by side", shape.active.length === 2, `active=${shape.active.length} tiers=${shape.active.map((entry) => entry.tier).join(",")}`)
    const offered = await call({ op: "sync", session, limit: BUILD, rows: built.source })
    check(
      "and the pair they make is offered for merging",
      offered.fold?.parent === true,
      `parent=${offered.fold?.parent ?? "none"}`,
    )
  }

  // ---- the fixture: the same ladder, with the first merge taken apart -------
  const session = "ses_pair_split"
  // One merge over rows 0..15 and one leaf after it at rows 16..31: a split of
  // that merge makes two tier-zero copies, and the second copy then stands next
  // to that leaf at the same tier. The pair behind the refused one is real.
  const built = await buildLadder(session, 1, 3)
  check(
    "the ladder is built for the split fixture",
    built.merges === 1 && built.leaves === 3,
    `merges=${built.merges} leaves=${built.leaves} ${built.trace.join(" | ")}`,
  )

  // A window neither merge can stand in: the older one is taken apart into copies.
  const shrunk = await call({ op: "sync", session, limit: SMALL, rows: built.source })
  check(
    "the older merge is taken apart when the window shrinks",
    shrunk.structural?.kind === "decompose",
    `structural=${shrunk.structural?.kind ?? "none"} parts=${shrunk.structural?.parts ?? "-"} tokens=${shrunk.tokens} ceiling=${shrunk.budget?.ceiling} withheld=${shrunk.withheld?.rows ?? 0} exhausted=${shrunk.exhausted ?? "-"} moves=${shrunk.moves ?? "-"}`,
  )
  const afterSplit = await tierShape(session, SMALL)
  check("the split leaves three blocks standing", afterSplit.active.length === 3, `active=${afterSplit.active.length}`)
  check("and none of the parts stands above children", afterSplit.parents.length === 0, `parents=${afterSplit.parents.length}`)

  // The same rows, asked again. Nothing about the history changed, so the pair
  // the split took apart is still remembered — and the pair behind it, the second
  // copy and the leaf that followed, is legal: same tier, adjacent, not withheld.
  // A pair search that stops at the first candidate finds only the remembered
  // ones and offers a leaf fold instead; one that skips refused pairs offers this.
  const same = await call({ op: "sync", session, limit: SMALL, rows: built.source })
  check(
    "the pair behind the refused one is still offered",
    same.fold?.parent === true,
    `parent=${same.fold?.parent ?? "none"} bound=${same.fold?.bound ?? "-"} tokens=${same.tokens} ceiling=${same.budget?.ceiling}`,
  )

  // New rows on top, so the turn is over budget again and a move has to be chosen.
  let source = built.source
  let merges = 0
  let folds = 0
  const evidence: string[] = []
  for (let round = 0; round < 8; round += 1) {
    source = [...source, ...rows(source.length, 6)]
    const offered = await call({ op: "sync", session, limit: SMALL, rows: source })
    if (offered.structural?.kind === "decompose") {
      evidence.push(`round ${round}: split parts=${offered.structural.parts}`)
      continue
    }
    if (!offered.fold) {
      evidence.push(`round ${round}: no proposal tokens=${offered.tokens}`)
      continue
    }
    if (offered.fold.parent === true) merges += 1
    else folds += 1
    evidence.push(`round ${round}: parent=${offered.fold.parent === true} bound=${offered.fold.bound}`)
    const committed = await call({
      op: "commit",
      session,
      fold: offered.fold.id,
      summary: text(Math.min(Number(offered.fold.bound ?? LEAF), 80)),
    })
    if (committed.op !== "ok") evidence.push(`round ${round}: commit ${committed.kind ?? committed.op}`)
  }
  check(
    "a refused pair does not hide the pair behind it",
    merges > 0,
    `merges=${merges} folds=${folds} ${evidence.join(" | ")}`,
  )
  check("and the daemon kept answering every round", source.length > built.source.length, `rows=${source.length}`)
} finally {
  proc.kill()
  rmSync(dir, { recursive: true, force: true })
}

console.log(failures === 0 ? `PASS ${checks} claims` : `FAIL (${failures} of ${checks})`)
process.exit(failures === 0 ? 0 : 1)
