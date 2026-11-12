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
import { daemonArgv } from "./daemon-args.ts"
import { policyFile } from "./policy.ts"

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const dir = mkdtempSync(join(tmpdir(), "acp-structure-"))
const session = "ses_structure_checks"
// Nine rows of filler are a little over three quarters of this window, which is
// where `ceiling` folds. A summary may be a quarter of what it replaces (and
// never more than the material itself), so the leaves below are a hundred tokens
// each and the merge is two hundred: exactly its two children together, which
// is the largest a merge of them can be, because the commit bound prices a
// rollup at the summaries it restates. Taking it apart is therefore neutral, not
// a saving, and a neutral split is the honest one — the parts are individually
// legal at this window while the block is not. A merge that could never be
// split without growth is impossible by that same bound; see
// `checks/review_copy_split.ts` for the invariant and for the fact that a split's
// parts are copies, which cannot be split again.
const BIG = 1000
// Shrinking the window below the rollup's own size is what makes the split
// necessary: at this limit the working window is its ceiling, three quarters of
// the limit (375), and a block may only be a third of that — 125 tokens, not the
// 166 a third of 500 would suggest.
const SMALL = 500
const FILLER = "lorem ipsum dolor sit amet "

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
    proc.stdin.write(`${JSON.stringify(request)}\n`)
    proc.stdin.flush?.()
  })
}

const row = (i: number) => ({
  id: `msg_${String(i).padStart(3, "0")}`,
  type: "user",
  raw: { type: "user", text: `message ${i} ${FILLER.repeat(32)}` },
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
let last = await call({ version: 2, verb: "sync", session, target_tokens: BIG, deficit: 0, rows: rows(n) })
check(
  "the daemon answers a v2 sync reply, not the v1 envelope",
  last.version === 2 && last.ok === true && last.op === undefined && Array.isArray(last.projection),
  JSON.stringify({ version: last.version, ok: last.ok, op: last.op }),
)
check("a leaf is proposed", Boolean(last.fold) && !isRollup(last.fold), JSON.stringify(last.fold ?? last.terminal ?? null))
if (!last.fold) {
  proc.kill()
  rmSync(dir, { recursive: true, force: true })
  console.log(`FAIL (${failures + 1}) no proposal to drive the structural checks with`)
  process.exit(1)
}
last = await call({ version: 2, verb: "commit", session, fold: last.fold.token, summary: text(100) })
let leaves = 1
let merged = false
for (n = 12; n <= 60; n++) {
  const synced = await call({ version: 2, verb: "sync", session, target_tokens: BIG, deficit: 0, rows: rows(n) })
  if (!synced.fold) {
    last = synced
    continue
  }
  if (isRollup(synced.fold)) {
    merged = true
    check("a rollup is proposed once two leaves stand", leaves >= 2, `leaves=${leaves}`)
    // v2 has no `fold.parent` flag: identity is `fold.sources`, and a rollup's
    // material is blocks rather than rows, so none of its sources may be a row id
    // this check sent. The daemon currently publishes an empty source list here
    // (product finding, recorded in the migration report: a host cannot tell which
    // blocks a rollup replaces); the ruling on it is that the daemon will emit one
    // block handle per child and `span` `[first, last]`. This assertion is
    // deliberately left in the reading that holds both before and after that
    // change — no source is ever a row this check sent — and it becomes
    // discriminating once the handles land: a daemon that regressed to naming rows
    // for a merge fails it, and so does one that answers `{}`.
    const rowIds = new Set(rows(n).map((entry) => entry.id))
    check(
      "the rollup does not read a row again",
      Array.isArray(synced.fold.sources) && !synced.fold.sources.some((source: any) => rowIds.has(String(source))),
      `sources=${JSON.stringify(synced.fold.sources)} span=${JSON.stringify(synced.fold.span)}`,
    )
    // The bound a merge is held to is the same number the splitter calls
    // oversized: a third of the working window, not a third of the material. A
    // merge accepted above it would be split on the next sync and offered again,
    // so the two numbers are asserted here rather than only in the unit test.
    const window = Math.floor((Number(synced.target_tokens ?? BIG) * 3) / 4)
    check(
      "the rollup's bound is the splitter's own threshold",
      Number(synced.fold.bound_tokens) <= Math.floor(window / 3),
      `bound=${synced.fold.bound_tokens} ceiling=${window}`,
    )
    last = await call({ version: 2, verb: "commit", session, fold: synced.fold.token, summary: text(200) })
    check("the rollup is accepted", last.accept === "committed", String(last.accept))
    break
  }
  last = await call({ version: 2, verb: "commit", session, fold: synced.fold.token, summary: text(100) })
  leaves++
}
check("two leaves were built before the merge", leaves >= 2, `leaves=${leaves}`)
check("a rollup was offered by the end of the ladder", merged, `leaves=${leaves} last=${JSON.stringify(last?.fold ?? null)}`)

// 2. Shrinking the window below the rollup's own size splits it back into its
//    children instead of unfolding it into rows.
const beforeSplit = await call({ version: 2, verb: "status", session })
const shrunk = await call({ version: 2, verb: "sync", session, target_tokens: SMALL, deficit: 0, rows: rows(40) })
check("a rollup larger than its bound is split", shrunk.structural?.kind === "decompose", JSON.stringify(shrunk.structural ?? null))
check("the split keeps both children", shrunk.structural?.parts === 2, `parts=${shrunk.structural?.parts}`)
check(
  "the split is accepted as a committed transaction",
  shrunk.structural?.accept === "committed",
  String(shrunk.structural?.accept),
)
if (shrunk.structural?.kind === "decompose") {
  const afterSplit = await call({ version: 2, verb: "status", session })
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

// 2b. A split is not undone by the merge that would rebuild it. The splitter
//     records the rows it took apart before the parts exist, and while the host
//     still holds those rows that coverage is never offered for merging again, so
//     the two moves cannot chase each other. `checks/review_split_remerge.ts`
//     pins the rule, its cap and its restart behaviour; the claim here is the
//     silence on this turn, asserted twice so it is not one turn's accident.
{
  const quiet = await call({ version: 2, verb: "sync", session, target_tokens: SMALL, deficit: 0, rows: rows(40) })
  check(
    "a split's rows are not offered for merging again",
    !quiet.fold || !isRollup(quiet.fold),
    JSON.stringify(quiet.fold?.prompt ?? null).slice(0, 40),
  )
  const again = await call({ version: 2, verb: "sync", session, target_tokens: SMALL, deficit: 0, rows: rows(40) })
  check(
    "and the next turn does not offer it either",
    !again.fold || !isRollup(again.fold),
    JSON.stringify(again.fold?.prompt ?? null).slice(0, 40),
  )
}

// 3. A fold that cannot fit its own bound is refused, and that refusal is
//    remembered: the same proposal is not offered again while the pressure holds.
//    Under the shrunken window the daemon may offer a leaf rather than a merge —
//    the refusal path is the same one, sized by `Plan::bound`, so the check does
//    not require which of the two it is; it requires that a fold is offered.
const offered = await call({ version: 2, verb: "sync", session, target_tokens: SMALL, deficit: 0, rows: rows(40) })
check(
  "a fold that cannot fit its bound is offered",
  Boolean(offered.fold),
  JSON.stringify(offered.fold?.prompt ?? null).slice(0, 40),
)
{
  const refused = await call({ version: 2, verb: "commit", session, fold: offered.fold?.token, summary: text(10_000) })
  check("an over-bound summary is refused", refused.ok === false && refused.error?.code === "over_bound", String(refused.error?.code ?? refused.ok))
  // The refusal drops the proposal, whatever kind it was. A merge is additionally
  // remembered as an obligation of the history (`Suppression`, written ahead to the
  // lineage as `merge_memory`), which `checks/review_split_remerge.ts` pins; here the
  // claim is the one that holds for every plan: the spent token cannot be used again.
  const after = await call({ version: 2, verb: "commit", session, fold: offered.fold?.token, summary: text(10) })
  check("the refused proposal cannot be committed afterwards", after.ok === false && after.error?.code === "no_fold", String(after.error?.code ?? after.ok))
}

// 4. The control for 2b. A history with no split behind it stops at nothing: the
//    same window, the same rows, the same merge, and the split runs. That is what
//    separates "the daemon declined this coverage" from "the daemon cannot split".
{
  const control = "ses_structure_control"
  let reached = false
  for (let step = 0; step < 40; step++) {
    const built = await call({ version: 2, verb: "sync", session: control, target_tokens: BIG, deficit: 0, rows: rows(9 + step) })
    if (!built.fold) continue
    const merge = isRollup(built.fold)
    const answer = await call({ version: 2, verb: "commit", session: control, fold: built.fold.token, summary: text(merge ? 200 : 100) })
    if (merge && answer.accept === "committed") {
      reached = true
      break
    }
  }
  check("a fresh session reaches a merge", reached, reached ? "" : "no merge was committed")
  const tight = await call({ version: 2, verb: "sync", session: control, target_tokens: SMALL, deficit: 0, rows: rows(40) })
  check(
    "and that merge is split at the window the other session went quiet at",
    tight.structural?.kind === "decompose" && Number(tight.structural?.parts) === 2,
    JSON.stringify(tight.structural ?? null),
  )
}

// 5. A turn that decides nothing does not pay for a view. `views` counts the
//    render views this session has asked the kernel for; a quiet sync — rows that
//    fit the window, nothing due — leaves it where it was, while the same rows
//    under a window they overflow move it. The second half is the control: a
//    counter that never moves would pass the first on its own.
{
  const quiet = "ses_structure_quiet"
  // Two rows, not six: the case is about a turn with nothing to decide, and the
  // shipped release floor (1024 tokens) means a six-row fixture at this row size is
  // already over the ceiling — a pressured turn, which legitimately prepares a view.
  const small = await call({ version: 2, verb: "sync", session: quiet, target_tokens: BIG, deficit: 0, rows: rows(2) })
  const before = Number(small.views ?? -1)
  const again = await call({ version: 2, verb: "sync", session: quiet, target_tokens: BIG, deficit: 0, rows: rows(2) })
  check("the wire reports how many views the session has taken", before >= 0, String(small.views))
  check("a quiet turn issues no view", before >= 0 && Number(again.views) === before, `${before} -> ${again.views}`)
  check("and it offers nothing to commit", !again.fold, JSON.stringify(again.fold ?? null))
  const loaded = await call({ version: 2, verb: "sync", session: quiet, target_tokens: SMALL, deficit: 0, rows: rows(40) })
  check("a turn that has to decide issues one", Number(loaded.views) > before, `${before} -> ${loaded.views}`)
}

proc.kill()
rmSync(dir, { recursive: true, force: true })
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
