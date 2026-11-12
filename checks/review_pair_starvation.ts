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
import { daemonArgv } from "./daemon-args.ts"

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const dir = mkdtempSync(join(tmpdir(), "acp-pair-starvation-"))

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
    proc.stdin.write(`${JSON.stringify(request)}\n`)
    proc.stdin.flush?.()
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
  const status = await call({ version: 2, verb: "status", session, target_tokens: limit, deficit: 0 })
  const tiers: any[] = Array.isArray(status.tiers) ? status.tiers : []
  return {
    blocks: Number(status.blocks ?? 0),
    active: tiers.filter((entry) => entry.active),
    parents: tiers.filter((entry) => entry.active && (entry.children ?? []).length > 0),
  }
}

// Protocol v2 has no `fold.parent` flag: identity is `fold.sources` — a leaf names
// the rows it covers, a rollup's material is blocks. The prompt is what the daemon
// states either way, and `namesRows` is what makes the leaf case refutable.
const isRollup = (fold: any) => String(fold?.prompt ?? "").startsWith("Merge the conversation summaries below")
const namesRows = (fold: any) =>
  Array.isArray(fold?.sources) && fold.sources.length > 0 && fold.sources.every((source: any) => /^msg_/.test(String(source)))
// v2 removed `budget` and `withheld`: the soft ceiling is three quarters of the
// window the request stated, and a withheld row is one the reply puts in `drop`
// without naming anywhere in the projection (`keep` excludes it by construction).
const ceilingOf = (reply: any, limit: number): number => Math.floor((Number(reply?.target_tokens ?? limit) * 3) / 4)
const withheldCount = (reply: any): number => {
  const shown = new Set<string>()
  for (const entry of reply?.projection ?? []) {
    if (entry.kind === "message") shown.add(String(entry.id))
    else if (entry.kind === "summary") for (const id of entry.covers ?? []) shown.add(String(id))
  }
  return (reply?.drop ?? []).filter((id: string) => !shown.has(String(id))).length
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
    const synced = await call({ version: 2, verb: "sync", session, target_tokens: BUILD, deficit: 0, rows: source })
    const fold = synced.fold
    if (!fold) {
      trace.push(`round ${round}: no proposal tokens=${synced.tokens}`)
      source = [...source, ...rows(source.length, 8)]
      continue
    }
    const isMerge = isRollup(fold)
    // A leaf is written at forty tokens; a merge is written at exactly what its
    // two children stand for, so taking it apart later is neutral rather than
    // larger — the bound is a hundred, so eighty fits.
    const summary = text(isMerge ? Math.min(Number(fold.bound_tokens ?? LEAF), 2 * LEAF) : LEAF)
    const committed = await call({ version: 2, verb: "commit", session, fold: fold.token, summary })
    if (committed.accept !== "committed") {
      trace.push(`round ${round}: commit ${committed.error?.code ?? committed.accept}`)
      source = [...source, ...rows(source.length, 8)]
      continue
    }
    if (isMerge) merges += 1
    else leaves += 1
    trace.push(`round ${round}: ${isMerge ? "merge" : "leaf"} bound=${fold.bound_tokens}`)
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
    const offered = await call({ version: 2, verb: "sync", session, target_tokens: BUILD, deficit: 0, rows: built.source })
    check(
      "and the pair they make is offered for merging",
      Boolean(offered.fold) && isRollup(offered.fold) && !namesRows(offered.fold),
      `sources=${JSON.stringify(offered.fold?.sources ?? null)} bound=${offered.fold?.bound_tokens ?? "-"}`,
    )
    check(
      "the daemon answers a v2 sync reply, not the v1 envelope",
      offered.version === 2 && offered.ok === true && offered.op === undefined && Array.isArray(offered.projection),
      JSON.stringify({ version: offered.version, ok: offered.ok, op: offered.op }),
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
  const shrunk = await call({ version: 2, verb: "sync", session, target_tokens: SMALL, deficit: 0, rows: built.source })
  check(
    "the older merge is taken apart when the window shrinks",
    shrunk.structural?.kind === "decompose",
    `structural=${shrunk.structural?.kind ?? "none"} parts=${shrunk.structural?.parts ?? "-"} tokens=${shrunk.tokens} ceiling=${ceilingOf(shrunk, SMALL)} withheld=${withheldCount(shrunk)} exhausted=${shrunk.exhausted ?? "-"} moves=${shrunk.moves ?? "-"}`,
  )
  const afterSplit = await tierShape(session, SMALL)
  check("the split leaves three blocks standing", afterSplit.active.length === 3, `active=${afterSplit.active.length}`)
  check("and none of the parts stands above children", afterSplit.parents.length === 0, `parents=${afterSplit.parents.length}`)

  // The same rows, asked again. Nothing about the history changed, so the pair
  // the split took apart is still remembered — and the pair behind it, the second
  // copy and the leaf that followed, is legal: same tier, adjacent, not withheld.
  // A pair search that stops at the first candidate finds only the remembered
  // ones and offers a leaf fold instead; one that skips refused pairs offers this.
  const same = await call({ version: 2, verb: "sync", session, target_tokens: SMALL, deficit: 0, rows: built.source })
  check(
    "the pair behind the refused one is still offered",
    Boolean(same.fold) && isRollup(same.fold) && !namesRows(same.fold),
    `sources=${JSON.stringify(same.fold?.sources ?? null)} bound=${same.fold?.bound_tokens ?? "-"} tokens=${same.tokens} ceiling=${ceilingOf(same, SMALL)}`,
  )

  // New rows on top, so the turn is over budget again and a move has to be chosen.
  let source = built.source
  let merges = 0
  let folds = 0
  const evidence: string[] = []
  for (let round = 0; round < 8; round += 1) {
    source = [...source, ...rows(source.length, 6)]
    const offered = await call({ version: 2, verb: "sync", session, target_tokens: SMALL, deficit: 0, rows: source })
    if (offered.structural?.kind === "decompose") {
      evidence.push(`round ${round}: split parts=${offered.structural.parts}`)
      continue
    }
    if (!offered.fold) {
      evidence.push(`round ${round}: no proposal tokens=${offered.tokens}`)
      continue
    }
    if (isRollup(offered.fold)) merges += 1
    else folds += 1
    evidence.push(`round ${round}: rollup=${isRollup(offered.fold)} bound=${offered.fold.bound_tokens}`)
    const committed = await call({
      version: 2,
      verb: "commit",
      session,
      fold: offered.fold.token,
      summary: text(Math.min(Number(offered.fold.bound_tokens ?? LEAF), 80)),
    })
    if (committed.ok !== true) evidence.push(`round ${round}: commit ${committed.error?.code ?? committed.accept}`)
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
