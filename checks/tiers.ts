// Tier checks for `folder-oc2d`.
//
// Run: bun checks/tiers.ts
//
// A frontier of blocks is a binary counter, not a row of interchangeable parts:
// two blocks of the same tier merge into one block a tier above them, so the
// oldest material rises in carry chains and `n` leaves stand at most `log2(n)`
// deep. Two rules follow from that and neither is visible in the projection:
//
//   * only blocks of the same tier may merge. The kernel would accept a mixed
//     parent and label it a generation above the deeper child, so a daemon that
//     leaves the choice to `selection::rollup` produces one, and its summary
//     describes children standing at different distances from the rows;
//   * a merge never cascades inside one proposal.
//
// Six hundred turns are enough for the mixed pair to appear early if the selection
// is tier-blind: with blocks standing at tiers `[1, 0, 0]` the first three blocks in
// row order are one rollup and two leaves, and the tier-blind pick merges the
// rollup with the first leaf. The check below therefore fails on exactly that
// state and passes on a same-tier frontier.
//
// The depth it asserts is derived, not fitted — and derived from the run rather than
// from the number of turns, because the number of leaves a turn count leaves behind
// depends on how often a fold is due, which is daemon policy and not this check's
// subject. A binary counter over `n` leaves stands at most `log2(n)` deep, so the
// bound is read from the leaves the run actually minted, with one generation of
// headroom for the leaf that covers only eight rows instead of the dozen that filled
// the window. Deeper than that means merges reached past a generation the rows do
// not justify, which is what a tier-blind pair does; the sharper, count-independent
// form of the same rule (`2^deepest <= blocks`) is asserted beside it.

import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"
import { policyFile } from "./policy.ts"

const dir = mkdtempSync(join(tmpdir(), "acp-tiers-"))
const session = "ses_tier_checks"

// A window small enough that a dozen short rows fill it, so a leaf of eight rows
// is worth a merge and the frontier is driven rather than starved.
const LIMIT = 400
const FILLER = "lorem ipsum "
// The run is long enough that the frontier is driven far above the window: the
// depth it may stand at is a function of the leaves it mints, not of this number,
// and is counted after the run (see the header and the depth assertion below).
const TURNS = 1800
// Every twenty-third turn carries a tool exchange, so a merge that cut one would
// show up as a summary holding half of it.
const PAIR = 23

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
    // Protocol v2: the version is stated once, here, and the envelope carries
    // `verb` — the v1 `op` field is gone.
    proc.stdin.write(`${JSON.stringify({ version: 2, ...(request as Record<string, unknown>) })}\n`)
    proc.stdin.flush?.()
  })
}

// Every `PAIR`th turn is a tool exchange: the assistant row that calls and the row
// that answers it. A merge whose range cut between them would put half an exchange
// inside one summary, and a provider handed that rejects the request.
const isCall = (i: number) => i % PAIR === 11
const isResult = (i: number) => i % PAIR === 12
const row = (i: number) => {
  const id = `msg_${String(i).padStart(3, "0")}`
  if (isCall(i)) {
    return {
      id,
      type: "assistant",
      raw: {
        type: "assistant",
        content: [{ type: "tool-call", id: `call_${i}`, name: "read", input: { path: `file ${i}` } }],
      },
    }
  }
  if (isResult(i)) {
    return {
      id,
      type: "tool",
      raw: {
        type: "tool",
        content: [{ type: "tool-result", id: `call_${i - 1}`, result: { output: `contents ${i} ${FILLER.repeat(18)}` } }],
      },
    }
  }
  return { id, type: "user", raw: { type: "user", text: `message ${i} ${FILLER.repeat(18)}` } }
}
const rows = (n: number) => Array.from({ length: n }, (_, i) => row(i))
const exchanges = (n: number) => {
  const pairs: [number, number][] = []
  for (let i = 11; i + 1 < n; i += PAIR) pairs.push([i, i + 1])
  return pairs
}
const text = (tokens: number) => `T ${"detail ".repeat(Math.ceil(tokens))}`.slice(0, tokens * 4)
// Protocol v2 has no `fold.parent`: a fold's identity is `fold.sources`. A leaf
// names the rows it covers there, so its list is all row ids; a rollup's material
// is blocks, not rows, and the daemon publishes no row id for it.
const isRollup = (fold: any) => String(fold?.prompt ?? "").startsWith("Merge the conversation summaries below")
const namesRows = (fold: any) =>
  Array.isArray(fold?.sources) && fold.sources.length > 0 && fold.sources.every((source: any) => /^msg_/.test(String(source)))

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

type Block = { id: number; tier: number; active: boolean; children: number[]; covers: number }

// What the daemon believes about its own frontier. Block counts and tiers exist
// only in `status`; the projection shows rows and summaries, and a parent's
// generation is not recoverable from the text it carries.
const frontier = async (): Promise<Map<number, Block>> => {
  const status = await call({ version: 2, verb: "status", session })
  const blocks = new Map<number, Block>()
  for (const block of status.tiers ?? []) blocks.set(block.id, block)
  return blocks
}

const activeTiers = (blocks: Map<number, Block>) =>
  [...blocks.values()].filter((block) => block.active).map((block) => block.tier)

// The pair the rule allows: the two oldest neighbours at the same tier whose
// covered rows touch. Order comes from the rows, not the block ids — a split hands
// the copies fresh ids that no longer climb with the conversation, so an oracle
// built on ids would call a pair adjacent that the request carries far apart.
// Nothing about the offer under test is read here: this is the check's own model of
// the policy, and it is the only thing that makes the claims below refutable.
function sameTierNeighbours(blocks: Map<number, Block>, rendered: ReadonlyArray<any>): boolean {
  const spans: { first: number; last: number; tier: number }[] = []
  const rowAt = (id: string) => Number(String(id).replace(/^msg_/, ""))
  for (const entry of rendered) {
    if (entry.kind !== "summary") continue
    const block = blocks.get(Number(entry.block))
    if (!block || !block.active) continue
    const covered: number[] = (entry.covers ?? []).map(rowAt).filter((row: number) => Number.isFinite(row))
    if (covered.length === 0) continue
    spans.push({ first: Math.min(...covered), last: Math.max(...covered), tier: block.tier })
  }
  spans.sort((a, b) => a.first - b.first)
  for (let at = 1; at < spans.length; at++) {
    if (spans[at].tier === spans[at - 1].tier && spans[at].first === spans[at - 1].last + 1) return true
  }
  return false
}

let merges = 0
let leaves = 0
let splits = 0
let offeredWithoutPair = 0
let cascades = 0
let notAdjacent = 0
// v2 identity: a rollup names no row, a leaf names the rows it covers. Either
// count moving off zero means `sources` is not being published honestly.
let rollupNamedRows = 0
let leafNamedNoRows = 0
const summaries: number[] = []

for (let turn = 1; turn <= TURNS; turn++) {
  const synced = await call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: rows(turn) })
  const rendered = synced.projection ?? []
  const fold = synced.fold
  if (!fold) continue
  const merge = isRollup(fold)
  if (merge && namesRows(fold)) rollupNamedRows++
  if (!merge && !namesRows(fold)) leafNamedNoRows++
  const before = await frontier()
  if (merge && !sameTierNeighbours(before, rendered)) offeredWithoutPair++
  const summary = text(Math.min(Number(fold.bound_tokens ?? 60), 60))
  const committed = await call({ version: 2, verb: "commit", session, fold: fold.token, summary })
  if (committed.accept !== "committed") {
    check(`turn ${turn} commits its offer`, false, JSON.stringify(committed).slice(0, 200))
    break
  }
  summaries.push(summary.length / 4)
  if (merge) {
    merges++
    // The parent the daemon just wrote is read back rather than inferred from
    // the offer: a merge that consumed three children would show here.
    const wrote = await frontier()
    const parent = [...wrote.values()].find((block) => block.children.length > 0 && !before.has(block.id))
    if (!parent || parent.children.length !== 2) cascades++
    else {
      // Both children must have stood next to each other in the request that
      // asked for the merge: the pair a binary counter merges is adjacent in the
      // rendered order, not only in the block map.
      const spots = parent.children.map((child) =>
        rendered.findIndex((entry: any) => entry.kind === "summary" && Number(entry.block) === child),
      )
      if (spots.some((spot: number) => spot < 0) || spots[1] !== spots[0] + 1) notAdjacent++
    }
  } else {
    leaves++
  }
  if (committed.structural?.kind === "decompose") splits++
}

const after = await frontier()
const blocks = [...after.values()]
const parents = blocks.filter((block) => block.children.length > 0)
const active = blocks.filter((block) => block.active)

check("the run merges rather than only folding", merges > 100, `merges=${merges} leaves=${leaves}`)
check(
  "no merge paired blocks of different tiers",
  parents.every((parent) => new Set(parent.children.map((child) => after.get(child)?.tier)).size === 1),
  `parents=${parents.length}`,
)
check(
  "every parent sits exactly one tier above its children",
  parents.every((parent) =>
    parent.children.every((child) => after.get(child)?.tier === parent.tier - 1),
  ),
  JSON.stringify(parents.filter((p) => p.children.some((c) => after.get(c)?.tier !== p.tier - 1)).slice(0, 3)),
)
// The depth is derived in the header: a binary counter over the `leaves` this run
// minted stands at most `log2(leaves)` deep, plus one generation of headroom for a
// leaf that covers eight rows rather than the dozen that filled the window. A deeper
// block means merges reached past a generation the rows do not justify.
const deepest = blocks.length > 0 ? Math.max(...blocks.map((block) => block.tier)) : -1
const COUNTER_DEPTH = Math.ceil(Math.log2(Math.max(2, leaves))) + 1
check(
  "the deepest block stands no deeper than the counter over its leaves",
  deepest >= 0 && deepest <= COUNTER_DEPTH,
  `blocks=${blocks.length} leaves=${leaves} deepest=${deepest} limit=${COUNTER_DEPTH}`,
)
// The counter's own invariant: `n` blocks cannot stand deeper than `log2(n)`, so a
// chain that skipped a generation shows up here even if it stayed under the bound.
check(
  "the depth tracks the number of blocks",
  deepest <= 0 || 2 ** deepest <= blocks.length,
  `blocks=${blocks.length} deepest=${deepest} 2^deepest=${2 ** deepest}`,
)
check(
  "every merge paired neighbours in the rendered order",
  notAdjacent === 0,
  `merges=${merges} not-adjacent=${notAdjacent}`,
)
// A binary counter keeps at most one standing block per generation: a frontier of
// `log2(leaves)` generations cannot outgrow the tiers above them — the same counted
// bound as the depth, plus the transient pair the next turn merges. Anything beyond
// that is a frontier merging cannot collapse.
check(
  "the frontier stays inside the counter's width",
  active.length <= COUNTER_DEPTH + 1,
  `active=${active.length} limit=${COUNTER_DEPTH + 1} tiers=${JSON.stringify(activeTiers(after))}`,
)
check("the frontier is not a row of leaves", active.some((block) => block.tier > 0), JSON.stringify(activeTiers(after)))
check("no block was split during the run", splits === 0, `splits=${splits}`)
check("every merge was offered beside an equal-tier neighbour", offeredWithoutPair === 0, `without=${offeredWithoutPair}`)
check(
  "every rollup names no row and every leaf names the rows it covers",
  rollupNamedRows === 0 && leafNamedNoRows === 0,
  `rollup-naming-rows=${rollupNamedRows} leaf-naming-none=${leafNamedNoRows}`,
)
check("no merge proposal carried more than two children", cascades === 0, `cascades=${cascades}`)
check(
  "every parent consumed exactly two children",
  parents.every((parent) => parent.children.length === 2),
  JSON.stringify(parents.filter((p) => p.children.length !== 2).slice(0, 3)),
)
// A parent stands above other blocks; it must not also stand above message rows of
// its own. That shape is the mixed parent a parent-level fold would produce, and it
// is what makes the generation it claims to sit at a fiction.
check(
  "no parent mixes block children with message sources",
  parents.every((parent) => !(parent.children.length > 0 && parent.covers > 0)),
  JSON.stringify(parents.filter((p) => p.children.length > 0 && p.covers > 0).slice(0, 3)),
)

// Nothing is lost or duplicated: the projection names every row exactly once,
// either as a message or inside a summary's coverage.
const finalReply = await call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: rows(TURNS) })
check(
  "the daemon answers a v2 sync reply, not the v1 envelope",
  finalReply.version === 2 && finalReply.ok === true && !("op" in (finalReply as Record<string, unknown>)) && Array.isArray(finalReply.projection),
  JSON.stringify({ version: finalReply.version, ok: finalReply.ok, hasOp: "op" in (finalReply ?? {}) }),
)
const projection = finalReply.projection ?? []
const named: string[] = []
for (const entry of projection) {
  if (entry.kind === "message") named.push(entry.id)
  else if (entry.kind === "summary") named.push(...(entry.covers ?? []))
}
check("every row is named exactly once", named.length === TURNS && new Set(named).size === TURNS, `names=${named.length} unique=${new Set(named).size}`)

// A merge must not cut a tool exchange: every summary holds both halves of a pair
// or neither, since half an exchange inside one summary is a request the provider
// rejects.
const pairIds = exchanges(TURNS).map(
  ([head, tail]) =>
    [`msg_${String(head).padStart(3, "0")}`, `msg_${String(tail).padStart(3, "0")}`] as const,
)
const cut = projection
  .filter((entry: any) => entry.kind === "summary")
  .filter((entry: any) => {
    const held = new Set<string>(entry.covers ?? [])
    return pairIds.some(([head, tail]) => held.has(head) !== held.has(tail))
  })
check("no summary holds half a tool exchange", cut.length === 0, `pairs=${pairIds.length} cut=${cut.length}`)

// ------------------------------------------- the split parts come back together
// A split is a statement about the rows, not about the blocks: the suppression
// that keeps the merge from being offered again is keyed by the history, so once
// the host sends another row the two parts stand in front of the counter again as
// equal-tier neighbours. Without that, a tight window would strand the frontier at
// a generation the rows have outgrown.
{
  const again = "ses_tier_resplit"
  const wide = 1000
  const tight = 200
  let built: { n: number } | null = null
  // A merge needs two leaves, and a leaf stands for the rows that filled the
  // window, so the row count has to move by more than one per turn: each call
  // that folds only one block moves the count past the next window's worth.
  let used = 12
  for (let step = 0; step < 60 && !built; step += 1) {
    const offered = await call({ version: 2, verb: "sync", session: again, target_tokens: wide, deficit: 0, rows: rows(used) })
    if (!offered.fold) {
      used += 6
      continue
    }
    const merge = isRollup(offered.fold)
    const bound = Number(offered.fold.bound_tokens ?? 60)
    const committed = await call({
      version: 2,
      verb: "commit",
      session: again,
      fold: offered.fold.token,
      summary: text(merge ? Math.max(bound, 1) : Math.min(bound, 60)),
    })
    if (committed.ok === true && merge) built = { n: used }
    else used += 6
  }
  check("a merge is committed before the window shrinks again", built !== null, JSON.stringify(built))
  if (built) {
    const split = await call({ version: 2, verb: "sync", session: again, target_tokens: tight, deficit: 0, rows: rows(built.n) })
    check(
      "the merge is taken apart when the window can no longer hold it",
      split.structural?.kind === "decompose",
      JSON.stringify(split.structural ?? null),
    )
    const quiet = await call({ version: 2, verb: "sync", session: again, target_tokens: tight, deficit: 0, rows: rows(built.n) })
    check(
      "and its parts are not merged straight back under the same rows",
      !quiet.fold || !isRollup(quiet.fold),
      JSON.stringify(quiet.fold ?? null),
    )
    // A proposal that stands is offered again before anything new is planned, so the leaf
    // the quiet sync offered is given up here. Otherwise it, and not the merge, comes back.
    if (quiet.fold) {
      const dropped = await call({ version: 2, verb: "abandon", session: again, fold: quiet.fold.token })
      check("the leaf offered meanwhile can be given up", dropped.ok === true, JSON.stringify(dropped).slice(0, 160))
    }
    const grown = await call({ version: 2, verb: "sync", session: again, target_tokens: wide, deficit: 0, rows: rows(built.n + 1) })
    check(
      "a new row puts the parts back in front of the counter",
      Boolean(grown.fold) && isRollup(grown.fold),
      JSON.stringify(grown.fold ?? null),
    )
    if (grown.fold) {
      const reopened = await call({
        version: 2,
        verb: "commit",
        session: again,
        fold: grown.fold.token,
        summary: text(Math.max(Number(grown.fold.bound_tokens ?? 60), 1)),
      })
      check("and the merge is accepted", reopened.ok === true && reopened.accept === "committed", JSON.stringify(reopened).slice(0, 160))
      const after = await call({ version: 2, verb: "status", session: again })
      const parents = ((after.tiers ?? []) as Block[]).filter((block) => block.children.length === 2 && block.active)
      const tiers = new Map((after.tiers ?? []).map((block: Block) => [block.id, block.tier]))
      check(
        "with both children at the same tier below it",
        parents.length > 0 &&
          parents.every((parent) => {
            const childTiers = parent.children.map((child) => tiers.get(child))
            return childTiers.every((tier) => tier === parent.tier - 1)
          }),
        JSON.stringify(parents.slice(0, 2)),
      )
    }
  }
}

proc.kill()
rmSync(dir, { recursive: true, force: true })
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
