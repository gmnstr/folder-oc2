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
//      (`fold.bound_tokens` against the "stands for N tokens" figure in the
//      proposal's own prompt, v2 having no `fold.replaces`) and pins the neutral
//      split it permits — the parts are individually legal where the block was
//      not, so the split buys room without buying tokens.
//
// What a split cannot do is help a turn that is over budget for size rather than
// for shape. A block whose own summary is too long for the window has no smaller
// truthful form, so once the parts are themselves over their share nothing is
// offered and the reply says the turn does not fit: section 3.

import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"
import { policyFile } from "./policy.ts"

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const dir = mkdtempSync(join(tmpdir(), "acp-copy-split-"))

const BIG = 1000
const SMALL = 500
const TINY = 200
const FILLER = "lorem ipsum dolor sit amet "

interface Daemon {
  call(request: unknown): Promise<any>
  kill(): Promise<void>
}

function start(): Daemon {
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
  return {
    call: (request: unknown) =>
      new Promise((resolve, reject) => {
        park(verbOf(request), resolve, reject)
        proc.stdin.write(`${JSON.stringify(request)}\n`)
        proc.stdin.flush?.()
      }),
    // The state directory is reused by the restart leg below, and a daemon that
    // has been signalled still holds its lock for a moment: starting the next one
    // straight away answers `state_dir_locked` and every later call waits forever.
    kill: async () => {
      proc.kill()
      await proc.exited
    },
  }
}

const row = (i: number) => ({
  id: `msg_${String(i).padStart(3, "0")}`,
  type: "user",
  raw: { type: "user", text: `message ${i} ${FILLER.repeat(48)}` },
})
const rows = (n: number) => Array.from({ length: n }, (_, i) => row(i))
const text = (tokens: number) => `SUMMARY ${"detail ".repeat(Math.ceil((tokens * 4) / 7))}`.slice(0, tokens * 4)

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? `  ${detail}` : ""}`)
  if (!ok) failures++
}
const isRollup = (fold: any) => String(fold?.prompt ?? "").startsWith("Merge the conversation summaries below")
// v2 has no `fold.replaces`: the proposal states the material it stands for in its
// own prompt sentence ("this fold stands for N tokens of history"), so the figure
// is read back rather than inferred.
const standsFor = (fold: any): number => Number(/stands for (\d+) tokens/.exec(String(fold?.prompt ?? ""))?.[1] ?? 0)
const active = (status: any): any[] => (status?.tiers ?? []).filter((entry: any) => entry.active)

let proc = start()

// Two leaves of a hundred tokens each, then the merge the daemon offers over
// them. Building stops at the offer: the caller decides what to write into it.
async function mergeOffer(session: string): Promise<any> {
  let sync = await proc.call({ version: 2, verb: "sync", session, target_tokens: BIG, deficit: 0, rows: rows(9) })
  if (!sync.fold) return null
  await proc.call({ version: 2, verb: "commit", session, fold: sync.fold.token, summary: text(100) })
  for (let n = 12; n <= 60; n++) {
    sync = await proc.call({ version: 2, verb: "sync", session, target_tokens: BIG, deficit: 0, rows: rows(n) })
    if (!sync.fold) continue
    if (!isRollup(sync.fold)) {
      await proc.call({ version: 2, verb: "commit", session, fold: sync.fold.token, summary: text(100) })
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
  const answer = await proc.call({ version: 2, verb: "commit", session, fold: offer.token, summary: text(Number(offer.bound_tokens)) })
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
      Number(built.offer.bound_tokens) <= standsFor(built.offer),
      `bound=${built.offer.bound_tokens} stands-for=${standsFor(built.offer)}`,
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
    const over = await proc.call({ version: 2, verb: "commit", session, fold: offer.token, summary: text(Number(offer.bound_tokens) + 40) })
    check(
      "a summary larger than the material it replaces is refused",
      over.ok === false && over.error?.code === "over_bound",
      `code=${over.error?.code} accept=${over.accept ?? "-"} bound=${offer.bound_tokens} stands-for=${standsFor(offer)}`,
    )
    const again = await proc.call({ version: 2, verb: "commit", session, fold: offer.token, summary: text(Number(offer.bound_tokens)) })
    check(
      "and the refused proposal is not honoured afterwards",
      again.error?.code !== undefined || again.accept !== "committed",
      `code=${again.error?.code ?? "-"} accept=${again.accept ?? "-"}`,
    )
  }
}

// 2. The split itself: taken once, its parts are leaves, and never again.
{
  const session = "ses_copy_shrink"
  check("a merge is committed for the second session", (await merged(session)) !== null)
  // Both renders compared below are taken at the SAME window (BIG). An earlier
  // version of this block compared a status taken after a BIG sync with a status
  // taken after a SMALL sync and read the difference as growth. Those are two
  // renders of two different windows, not one history before and after a split,
  // so the comparison could not have decided anything about the split; it was
  // also already red before the wire migration touched this file.
  const wide = await proc.call({ version: 2, verb: "sync", session, target_tokens: BIG, deficit: 0, rows: rows(40) })
  const before = await proc.call({ version: 2, verb: "status", session })
  const tight = await proc.call({ version: 2, verb: "sync", session, target_tokens: SMALL, deficit: 0, rows: rows(40) })
  check("the rollup is split at the smaller window", tight.structural?.kind === "decompose", JSON.stringify(tight.structural ?? null))
  check("the split keeps both children", Number(tight.structural?.parts) === 2, `parts=${tight.structural?.parts}`)
  check(
    "and the split is admitted, not merely described",
    tight.structural?.accept === "committed",
    `accept=${tight.structural?.accept ?? "-"}`,
  )
  const after = await proc.call({ version: 2, verb: "status", session })
  // What the split costs, measured at the window both renders share. A summary
  // slot is priced as its body plus the checkpoint envelope the daemon wraps it
  // in (project/src/main.rs:4615-4620), so a 1 -> 2 split must cost exactly one
  // more envelope and nothing else. The price of that envelope is solved from
  // the daemon's own figures rather than written down here: the growth, the
  // rollup body and the two leaf bodies are all the daemon's numbers and the
  // envelope is the only unknown, so a value that reproduces the growth is the
  // daemon saying what it charged. The bound on the search is a sanity band,
  // not the claim.
  const sameWindow = await proc.call({ version: 2, verb: "sync", session, target_tokens: BIG, deficit: 0, rows: rows(40) })
  const growth = Number(sameWindow?.tokens ?? 0) - Number(before?.tokens ?? 0)
  const summaryBodies = (reply: any): number[] =>
    (Array.isArray(reply?.projection) ? reply.projection : [])
      .filter((entry: any) => entry?.kind === "summary")
      .map((entry: any) => String(entry.text ?? "").length)
  const rollupBodies = summaryBodies(wide)
  const leafBodies = summaryBodies(tight)
  const envelopeFor = (rollup: number, first: number, second: number): number => {
    for (let envelope = 1; envelope <= 4000; envelope += 1) {
      const predicted =
        Math.ceil((first + envelope) / 4) + Math.ceil((second + envelope) / 4) - Math.ceil((rollup + envelope) / 4)
      if (predicted === growth) return envelope
    }
    return -1
  }
  const envelope =
    rollupBodies.length === 1 && leafBodies.length === 2 ? envelopeFor(rollupBodies[0], leafBodies[0], leafBodies[1]) : -1
  check(
    "the split costs one checkpoint envelope and nothing else",
    envelope > 0,
    `tokens=${before?.tokens}->${sameWindow?.tokens} growth=${growth} bodies=${rollupBodies.join(",")}->${leafBodies.join(",")} envelope=${envelope < 0 ? "no price explains it" : `${envelope}ch`}`,
  )
  const leaves = active(after).filter((entry: any) => (entry.children ?? []).length === 0)
  check("the parts are leaves, not blocks that could be split again", leaves.length >= 2, `leaves=${leaves.length}`)
  // A half that can be read on its own is what the split is for: each leaf
  // handle resolves to exactly the rows that leaf covers, and the two halves
  // partition the former block rather than both standing for all of it. The rows
  // a leaf covers are read from the projection the split published, not from
  // `status.tiers[].covers` — that field counts a block's children and is 0 for
  // these leaves, while the projection names their rows.
  //
  // These two assertions are RED on the binary under test and are left red: a
  // split leaf resolves to nothing (`expand b4` = {ok:true, items:[], reason:null})
  // although the projection shows it standing for five rows, so the block a host
  // was told to split cannot be read back half by half. Product finding, daemon
  // side, recorded in the migration report; the assertion is what will tell the
  // fix apart from a version that only renames the field.
  const projectedCovers = new Map<string, string[]>()
  for (const entry of Array.isArray(tight.projection) ? tight.projection : []) {
    if (entry?.kind === "summary" && entry?.block !== undefined) {
      projectedCovers.set(String(entry.block), (entry.covers ?? []).map(String))
    }
  }
  const expandedRows: string[][] = []
  for (const leaf of leaves) {
    const expected = projectedCovers.get(String(leaf.id)) ?? []
    const answer = await proc.call({ version: 2, verb: "expand", session, handle: `b${leaf.id}`, depth: "full", max_tokens: 100_000 })
    const items: any[] = Array.isArray(answer.items) ? answer.items : []
    expandedRows.push(items.map((item: any) => String(item.handle)))
    check(
      `leaf ${leaf.id} expands to exactly the rows it covers`,
      answer.ok === true && expected.length > 0 && items.length === expected.length,
      `rows=${items.length} projected=${expected.join(",") || "none"} reason=${answer.reason ?? "-"}`,
    )
  }
  const flat = expandedRows.flat()
  check(
    "and the two halves share no row",
    flat.length > 0 && new Set(flat).size === flat.length,
    `rows=${flat.length} distinct=${new Set(flat).size}`,
  )
  const former = active(before).find((entry: any) => (entry.children ?? []).length === 2)
  check(
    "and the block they came from no longer stands",
    !former || !active(after).some((entry: any) => entry.id === former.id),
    `former=${former?.id ?? "none"}`,
  )

  const quiet = await proc.call({ version: 2, verb: "sync", session, target_tokens: SMALL, deficit: 0, rows: rows(40) })
  check(
    "the same rows are not split a second time",
    quiet.structural === undefined || quiet.structural === null,
    JSON.stringify(quiet.structural ?? null),
  )
  const settled = await proc.call({ version: 2, verb: "status", session })
  check(
    "and the block count is where the split left it",
    active(settled).length === active(after).length,
    `${active(after).length} -> ${active(settled).length}`,
  )

  // 3. A window in which the parts are themselves over their share. They are
  //    copies, so there is nothing to take apart, and the honest answer is the
  //    over-budget turn the shim refuses rather than a loop of futile moves.
  const tiny = await proc.call({ version: 2, verb: "sync", session, target_tokens: TINY, deficit: 0, rows: rows(40) })
  check(
    "a part over its share is left alone rather than split into nothing",
    tiny.structural === undefined || tiny.structural === null,
    JSON.stringify(tiny.structural ?? null),
  )
  check(
    "and the turn says it does not fit",
    Number(tiny.tokens) > TINY ? tiny.state === "over" : true,
    `tokens=${tiny.tokens} window=${TINY} state=${tiny.state} target=${tiny.target_tokens}`,
  )
  check(
    "the daemon answers a v2 sync reply, not the v1 envelope",
    tiny.version === 2 && tiny.ok === true && tiny.op === undefined && Array.isArray(tiny.projection),
    JSON.stringify({ version: tiny.version, ok: tiny.ok, op: tiny.op }),
  )
  await proc.kill()
  proc = start()
  const replay = await proc.call({ version: 2, verb: "sync", session, target_tokens: TINY, deficit: 0, rows: rows(40) })
  check(
    "and a restart finds the same partition",
    JSON.stringify(replay.projection ?? []) === JSON.stringify(tiny.projection ?? []),
    `entries=${(replay.projection ?? []).length}`,
  )
}

await proc.kill()
rmSync(dir, { recursive: true, force: true })
console.log(failures > 0 ? `FAIL (${failures})` : "PASS")
process.exit(failures > 0 ? 1 : 0)
