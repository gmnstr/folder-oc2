// Split / remerge checks for `acp-oc2d`.
//
// Run: bun checks/review_split_remerge.ts
//
// A split must not be undone by the merge that recreates it, and the rule must
// outlive the process. These checks drive the daemon end to end: a merge is
// committed, the window shrinks until the block is oversized, the splitter takes
// it apart, and from then on — across a restart, and for a second block split in
// the same history — no merge is offered again until the rows change. The last
// section loads a record that is already at its cap, seeded into the lineage
// file, and requires the daemon to offer no merge and to keep the projection
// over its known budget, which is the state the harness hook refuses. Two
// failure windows are exercised separately: a record that cannot be written (the
// lineage path is a directory) leaves the block whole and says so, and a record
// that was written just before the process died is honoured on recovery while the
// rows and the block it names are all still there.

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"

// The last section feeds the daemon's own reply to the plugin's hook, so the
// hook has to load with its host module stubbed.
Bun.plugin({
  name: "stub-opencode-plugin",
  setup(build) {
    build.module("@opencode/plugin", () => ({
      loader: "object",
      exports: { Plugin: { define: (spec: unknown) => spec } },
    }))
  },
})

const { handleContext } = (await import("../plugin/index.ts")) as typeof import("../plugin/index.ts")
const { readSettings } = await import("../plugin/settings.ts")

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const dir = mkdtempSync(join(tmpdir(), "acp-split-remerge-"))
const WIDE = 1000
const TIGHT = 200
const FILLER = "lorem ipsum dolor sit amet "
const CAP = 64

// Every wait is bounded and every waiter carries the child it was issued on, so a
// request whose reply never arrives fails the suite by name inside the bound
// instead of hanging it (R26), and this suite restarts the daemon on purpose: a
// reply from a replaced child is never read as the answer to a request aimed at
// its successor. The shape is the plugin's own (R22 sweep, plugin/index.ts:440-471).
const BOUND_MS = 15_000
type Waiter = {
  generation: number
  verb: string
  settle: (reply: any) => void
  fail: (error: Error) => void
}

let proc: Bun.Subprocess<"pipe", "pipe", "inherit">
let generation = 0
let waiting: Waiter[] = []
const children = new Map<number, any>()
const decoder = new TextDecoder()

function failOutstanding(gen: number, why: string): void {
  const [doomed, rest] = [waiting.filter((waiter) => waiter.generation === gen), waiting.filter((waiter) => waiter.generation !== gen)]
  waiting = rest
  if (doomed.length === 0) return
  const verbs = doomed.map((waiter) => waiter.verb).join(", ")
  for (const waiter of doomed) {
    waiter.fail(new Error(`${why}: ${doomed.length} request(s) outstanding (${verbs}) on child ${gen}`))
  }
}

function start(): Bun.Subprocess<"pipe", "pipe", "inherit"> {
  if (proc !== undefined) failOutstanding(generation, "the daemon was replaced before it answered")
  generation += 1
  const mine = generation
  const child = Bun.spawn(daemonArgv(dir), { stdin: "pipe", stdout: "pipe", stderr: "inherit" })
  children.set(mine, child)
  // The decoder buffer belongs to this child: a leftover partial line from a
  // replaced daemon must never be joined to the next child's first reply.
  let text = ""
  waiting = []
  const reader = (child.stdout as ReadableStream<Uint8Array>).getReader()
  void (async () => {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) {
        failOutstanding(mine, "the daemon exited")
        return
      }
      text += decoder.decode(value, { stream: true })
      for (let nl = text.indexOf("\n"); nl >= 0; nl = text.indexOf("\n")) {
        const line = text.slice(0, nl)
        text = text.slice(nl + 1)
        if (!line.trim()) continue
        const waiter = waiting.shift()
        if (waiter === undefined) continue
        try {
          waiter.settle(JSON.parse(line))
        } catch (error) {
          waiter.fail(new Error(`the daemon's reply to "${waiter.verb}" is not JSON: ${String(error)}`))
        }
      }
    }
  })()
  return child
}

// R38: "kill, then sleep 120 ms" stood in for "the old daemon has finished
// writing". The exit is the fact, not the delay: wait for it, so that a lineage
// read or a spawn on the same directory can never race a dying writer.
async function killThenWait(): Promise<void> {
  const dying = proc
  if (dying === undefined) return
  try {
    dying.kill()
  } catch {
    // Already gone: the exit below is the whole of what this waits for.
  }
  try {
    await dying.exited
  } catch {
    // A killed child exits by signal; its failure is reported by its reader.
  }
}

function call(request: unknown, boundMs = BOUND_MS): Promise<any> {
  const gen = generation
  const verb = String((request as any)?.verb ?? "request")
  return new Promise((resolve, reject) => {
    let settled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const waiter: Waiter = {
      generation: gen,
      verb,
      settle: (reply) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolve(reply)
      },
      fail: (error) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        reject(error)
      },
    }
    timer = setTimeout(() => {
      // A timeout is fatal to the transport, never just to this request: the
      // child would still write its answer and a later request would read it.
      failOutstanding(gen, `the daemon did not answer "${verb}" within ${boundMs} ms`)
      children.get(gen)?.kill()
    }, boundMs)
    waiting.push(waiter)
    try {
      // Protocol v2: the version is stated once, here, and the envelope carries
      // `verb` — the v1 `op` field is gone.
      proc.stdin.write(`${JSON.stringify({ version: 2, ...(request as Record<string, unknown>) })}\n`)
      const flushed = proc.stdin.flush?.()
      if (flushed instanceof Promise) {
        void flushed.catch((error: unknown) =>
          waiter.fail(new Error(`the daemon's stdin refused a "${verb}" request: ${String(error)}`)),
        )
      }
    } catch (error) {
      waiter.fail(new Error(`the daemon's stdin refused a "${verb}" request: ${String(error)}`))
    }
  })
}

const row = (i: number) => ({
  id: `msg_${String(i).padStart(3, "0")}`,
  type: "user",
  raw: { type: "user", text: `message ${i} ${FILLER.repeat(12)}` },
})
const rows = (n: number, from = 0) => Array.from({ length: n }, (_, i) => row(from + i))

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const text = (tokens: number) => `SUMMARY ${"detail ".repeat(Math.ceil((tokens * 4) / 7))}`.slice(0, tokens * 4)
const isRollup = (fold: any) => String(fold?.prompt ?? "").startsWith("Merge the conversation summaries below")
// Protocol v2 removed the `budget` block, so the ceiling is the window rule the
// daemon applies: three quarters of the target. (`budget.ceiling` was the v1
// carrier of the same number.)
const ceilingOf = (_reply: any, limit: number) => Math.floor((limit * 3) / 4)
// Block counts live in the `status` reply only: a `sync` or `commit` reply
// describes the projection, not the store, and reading a missing field there
// would compare 0 with 0 and pass on an empty session.
const blocksOf = async (session: string) => Number((await call({ verb: "status", session })).active_blocks ?? 0)
const projectionOf = (reply: any): any[] => (Array.isArray(reply?.projection) ? reply.projection : [])
// Every row the projection will send, in order: a message names itself and a
// summary names the rows it stands for. Comparing this with the rows the host
// actually holds is the no-loss, no-duplication claim.
const namedIds = (reply: any): string[] => {
  const ids: string[] = []
  for (const entry of projectionOf(reply)) {
    if (entry.kind === "message") ids.push(entry.id)
    else for (const id of entry.covers ?? []) ids.push(id)
  }
  return ids
}
const expectedIds = (n: number, from = 0) => rows(n, from).map((item) => item.id)

// Protocol v2 writes the lineage as a record log, not as one JSON object: a
// header line `{"format":"acp-oc2-lineage","version":2}`, then one record per
// change. `kind:"state"` and `kind:"rewrite"` records carry the remembered sets
// (`merge_memory`), and a later record overrides an earlier one, so the
// effective state is the last record that names each field. A v1 lineage was a
// single object, which is what the bare `JSON.parse` here used to assume.
const lineageRecords = (path: string): Record<string, any>[] => {
  const lines = readFileSync(path, "utf8")
    .split("\n")
    .filter((line) => line.trim().length > 0)
  if (lines.length === 0) return []
  const first = JSON.parse(lines[0]) as Record<string, any>
  if (first.format !== "acp-oc2-lineage") return [first]
  return lines.slice(1).map((line) => JSON.parse(line) as Record<string, any>)
}
const lineageState = (path: string): Record<string, any> => {
  const state: Record<string, any> = {}
  for (const record of lineageRecords(path)) Object.assign(state, record)
  return state
}
// The rows the log names, in the order the kernel minted them: `append` records
// add rows and `rewrite` records state them under `put`.
const lineageItemIds = (path: string): number[] => {
  const ids: number[] = []
  const seen = new Set<number>()
  for (const record of lineageRecords(path)) {
    const entries = record.kind === "append" ? record.items : record.kind === "rewrite" ? record.put : null
    for (const entry of Array.isArray(entries) ? entries : []) {
      const id = Number(Array.isArray(entry) ? entry[0] : NaN)
      if (Number.isFinite(id) && !seen.has(id)) {
        seen.add(id)
        ids.push(id)
      }
    }
  }
  return ids
}
// Appends the state the next boot must read, in the form the daemon itself
// writes: `rev` and `next_id` never go backwards, and only the fields the record
// names are applied on replay.
const writeLineageState = (path: string, patch: Record<string, any>) => {
  const records = lineageRecords(path)
  const last = records[records.length - 1] ?? {}
  const text = readFileSync(path, "utf8")
  const line = JSON.stringify({ kind: "state", rev: last.rev, next_id: last.next_id, ...patch })
  writeFileSync(path, `${text}${text.endsWith("\n") ? "" : "\n"}${line}\n`)
}

// Commit whatever the daemon offers until it offers a merge, then commit that:
// the result is one standing block for the rows folded so far. The row count
// grows by one each step and a step with nothing to fold keeps growing: one leaf
// frees far more than one row costs, so the projection drops under the ceiling
// after every commit and the daemon proposes nothing until new rows arrive —
// returning there would end the build with a single leaf standing. `n` comes back
// as the count the last step used, and every later sync in a section passes that
// same count so the rows stay unchanged (the suppression is keyed by them).
async function buildBlock(session: string, n: number, from = 0) {
  let last: any = null
  let used = n
  for (let step = 0; step < 48; step++) {
    used = n + step
    last = await call({ verb: "sync", session, limit: WIDE, rows: rows(used, from) })
    if (!last.fold) continue
    const merged = isRollup(last.fold)
    const answer = await call({ verb: "commit", session, fold: last.fold.token, summary: text(merged ? last.fold.bound_tokens : Math.min(last.fold.bound_tokens, 60)) })
    if (answer.ok === false) return { last, merged: false, error: answer, n: used }
    last = answer
    if (merged) return { last, merged: true, n: used }
  }
  return { last, merged: false, n: used }
}

// Started after the state it touches is declared: `start()` reinitialises the
// waiter list and the decoder buffer, and a call placed above their `let`
// bindings reads them in the temporal dead zone.
proc = start()

async function splitOnce(session: string, n: number, from = 0) {
  const reply = await call({ verb: "sync", session, limit: TIGHT, rows: rows(n, from) })
  return reply
}

// 1. A merge is committed, then split when the window shrinks; after that no
//    merge is offered while the rows are unchanged.
const s1 = "ses_split_merge"
const built = await buildBlock(s1, 12)
check("a merge is committed before the window shrinks", built.merged, JSON.stringify(built.last?.structural ?? built.last?.fold ?? null))

const tight = await splitOnce(s1, built.n)
check("the oversized block is split", tight.structural?.kind === "decompose", JSON.stringify(tight.structural ?? null))
const afterSplit = await call({ verb: "sync", session: s1, limit: TIGHT, rows: rows(built.n) })
// v1 asserted `fold === null` here. In v2 the daemon does offer an ordinary leaf
// fold over the rows the split freed (its sources are row ids `msg_011…msg_014`,
// not block handles), and that fold is not a re-merge of the split block. The
// claim this check states is the one its section makes — no merge is offered
// while the rows are unchanged — so it is asserted in v2 terms: a merge names
// block handles, so any fold that names a non-row id would be the merge back.
const isRowId = (id: unknown) => typeof id === "string" && /^msg_/.test(id)
check(
  "the split block is not merged back",
  !isRollup(afterSplit.fold) && (afterSplit.fold?.sources ?? []).every(isRowId),
  JSON.stringify(afterSplit.fold ?? null),
)
check(
  "the refusal is a decision, not an under-budget pass",
  Number(afterSplit.tokens) > ceilingOf(afterSplit, TIGHT),
  `tokens=${afterSplit.tokens} ceiling=${ceilingOf(afterSplit, TIGHT)}`,
)
const heldBlocks = await blocksOf(s1)

// 2. The rule survives a restart: the record is written before the parts exist
//    and read back when the process comes up again.
await killThenWait()
proc = start()
const restarted = await call({ verb: "sync", session: s1, limit: TIGHT, rows: rows(built.n) })
check(
  "a restart does not offer the split block's merge again",
  !isRollup(restarted.fold),
  JSON.stringify(restarted.fold ?? null),
)
check("the restarted daemon holds the same blocks", (await blocksOf(s1)) === heldBlocks, `${await blocksOf(s1)} vs ${heldBlocks}`)

// 3. New rows end the rule: the suppression was about a history, not a process.
const grown = await call({ verb: "sync", session: s1, limit: TIGHT, rows: rows(built.n + 1) })
check("new rows end the suppression", grown.ok === true && grown.verb === "sync" && Boolean(grown.fold), JSON.stringify(grown.fold ?? grown.error?.detail ?? null))

// 4. What keeps the split parts apart is the record, not the state: with the
//    record in place the parts are not merged back, and with the record removed
//    the very same rows offer the merge again. The parts carry block ids the
//    original never had, which is why the record is keyed by the rows.
const s2 = "ses_record_control"
const built2 = await buildBlock(s2, 8)
check("a merge is committed before the record is dropped", built2.merged, `${built2.merged}`)
const splitSecond = await splitOnce(s2, built2.n)
check("the merged block is split", splitSecond.structural?.kind === "decompose", JSON.stringify(splitSecond.structural ?? null))
const suppressed2 = await call({ verb: "sync", session: s2, limit: TIGHT, rows: rows(built2.n) })
check(
  "the split block is not merged back",
  !isRollup(suppressed2.fold),
  JSON.stringify(suppressed2.fold ?? null),
)
const twoPath = join(dir, `${s2}.lineage`)
const sidecar = lineageState(twoPath)
check(
  "the remembered set is the histories own rows",
  (sidecar.merge_memory?.covers ?? []).length === 1 &&
    (sidecar.merge_memory.covers[0] ?? []).every((id: number) => id > 0),
  JSON.stringify(sidecar.merge_memory ?? null),
)
await killThenWait()
writeLineageState(twoPath, { merge_memory: { ...sidecar.merge_memory, covers: [] } })
proc = start()
const forgetful = await call({ verb: "sync", session: s2, limit: TIGHT, rows: rows(built2.n) })
check("without the record the same rows offer the merge again", isRollup(forgetful.fold), JSON.stringify(forgetful.fold ?? null))

// 5. A record that is already at its cap offers no merge at all, and the turn
//    stays over its known budget — the state the harness hook refuses. The
//    record is seeded into the file rather than grown to sixty-four splits,
//    because what is under test here is the saturated state and its load path,
//    not the cost of reaching it; the cap's own refusal is a unit test.
const s3 = "ses_split_cap"
const capBuild = await buildBlock(s3, 6)
await call({ verb: "sync", session: s3, limit: TIGHT, rows: rows(capBuild.n) })
await killThenWait()
const capPath = join(dir, `${s3}.lineage`)
const capFile = lineageState(capPath)
const next = Number(capFile.next_id)
const rowIds: number[] = lineageItemIds(capPath)
const seeded: number[][] = []
for (let pattern = 1; pattern <= CAP; pattern++) {
  const set: number[] = []
  for (let bit = 0; bit < rowIds.length && set.length < 4; bit++) {
    const id = rowIds[(pattern * 7 + bit * 3) % rowIds.length]
    if (id > 0 && id < next && !set.includes(id)) set.push(id)
  }
  if (set.length > 0) seeded.push(set)
}
// `len` is the history length the record is keyed by, and the file carries it as
// `items.length` — a record with no `len` fails validation and the session does
// not open at all.
writeLineageState(capPath, {
  merge_memory: { epoch: capFile.epoch, len: rowIds.length, covers: seeded.slice(0, CAP) },
})
proc = start()
const capped = await call({ verb: "sync", session: s3, limit: TIGHT, rows: rows(capBuild.n) })
check("the seeded record loads", capped.ok === true && capped.verb === "sync", JSON.stringify(capped).slice(0, 200))
check("a full record offers no merge", !isRollup(capped.fold), JSON.stringify(capped.fold ?? null))
check("a full record takes no structural move", capped.structural === undefined, JSON.stringify(capped.structural ?? null))
check(
  "the capped turn is over its known budget",
  Number(capped.tokens) > ceilingOf(capped, TIGHT),
  `tokens=${capped.tokens} ceiling=${ceilingOf(capped, TIGHT)}`,
)
// Protocol v2 removed the `budget` block, and with it the daemon-side
// `dispatch: "unsafe"` verdict: under v2 the shim admits on its own count of the
// array it would dispatch (R8), so no reply field states "this turn must not be
// dispatched". What the daemon still says about this turn is that it sits over
// its window (`state`); the refusal itself is asserted below, where the real
// hook declines to dispatch.
check("and it reports the turn over its window", capped.state === "over", JSON.stringify(capped.state ?? null))

// The block the split could not record is still whole: nothing moved, and the
// cap refused the record before any part was prepared.
const cappedBlocks = await blocksOf(s3)
const cappedAgain = await call({ verb: "sync", session: s3, limit: TIGHT, rows: rows(capBuild.n) })
check("the block the cap refused to record is intact", (await blocksOf(s3)) === cappedBlocks, `${await blocksOf(s3)} vs ${cappedBlocks}`)

// Recovery keeps every remembered set, not just the newest one.
await killThenWait()
proc = start()
const recovered = await call({ verb: "sync", session: s3, limit: TIGHT, rows: rows(capBuild.n) })
const recoveredFile = lineageState(capPath)
check("recovery keeps every remembered set", (recoveredFile.merge_memory?.covers?.length ?? 0) === CAP, `${recoveredFile.merge_memory?.covers?.length ?? 0}`)
check("and the recovered daemon still offers no merge", !isRollup(recovered.fold), JSON.stringify(recovered.fold ?? null))

// The real hook refuses that turn: the projection still measures over the
// window, so the request is not sent. (v1 asked the daemon for a
// `budget.dispatch: "unsafe"` verdict; v2 has no such field — see the note on
// the assertion below.)
{
  const hostMessages = rows(capBuild.n).map((item: any) => ({
    id: item.id,
    role: "user",
    content: [{ type: "text", text: item.raw.text }],
  }))
  let asked = 0
  const request: any = {
    backend: {
      calls: [],
      async call() {
        asked += 1
        return capped
      },
    },
    ctx: {
      session: { context: async () => hostMessages },
      generate: { text: () => Promise.resolve({ text: "SUMMARY" }) },
    },
    // The shim reads the policy before it will talk to a daemon, and the shipped
    // file is the one every other check hands it (checks/settings.ts pins it).
    settings: await readSettings(`${import.meta.dir}/../project/settings-v2.json`),
    // Under v2 the shim admits on its own count of the array it dispatches (the
    // daemon's `state` is advisory), so the window this fixture states is what
    // makes the turn over budget, exactly as it does in production.
    options: { contextLimit: TIGHT },
    windows: new Map(),
    callTimeoutMs: 1_000,
    summaryTimeoutMs: 1_000,
  }
  const event: any = {
    sessionID: s3,
    model: { providerID: "prov", id: "model" },
    messages: hostMessages,
    system: [],
  }
  let refused: Error | null = null
  try {
    await handleContext(request, event)
  } catch (error) {
    refused = error as Error
  }
  check("the hook refuses the capped turn rather than dispatch it", refused instanceof Error, String(refused))
  check(
    "the refusal is about the window, with the size attached",
    Boolean(refused && /-token window/.test(refused.message)),
    refused?.message ?? "",
  )
  // v1 measured this turn by asking the daemon and reading `budget.dispatch`;
  // v2 measures the array the shim would dispatch (R8), so the refusal comes
  // from the shim's own over-window count. What must still hold is that the turn
  // was refused and that nothing was dispatched for it.
  check("and nothing was dispatched for the refused turn", asked === 0, `asked=${asked}`)
}

// A record that cannot be written is not a split: the block stays whole and the
// sync says why. The lineage path is replaced with a directory, which even a
// root writer cannot rename a file over.
const s5 = "ses_split_unwritable"
const writeFail = await buildBlock(s5, 6)
check("a block stands before the write failure", writeFail.merged, `${writeFail.merged}`)
const beforeFail = await call({ verb: "status", session: s5 })
check("the session holds its block before the write failure", Number(beforeFail.active_blocks) >= 1, `${beforeFail.active_blocks}`)
const failPath = join(dir, `${s5}.lineage`)
const savedLineage = readFileSync(failPath, "utf8")
rmSync(failPath)
mkdirSync(failPath)
const failed = await call({ verb: "sync", session: s5, limit: TIGHT, rows: rows(writeFail.n) })
check("a split with no durable record reports the failure", failed.ok === false && failed.verb === "sync", JSON.stringify(failed.error ?? failed).slice(0, 200))
rmSync(failPath, { recursive: true, force: true })
writeFileSync(failPath, savedLineage)
const intact = await call({ verb: "status", session: s5 })
check(
  "the block is whole after the failed record",
  Number(intact.active_blocks) === Number(beforeFail.active_blocks),
  `${intact.active_blocks} vs ${beforeFail.active_blocks}`,
)
const retried = await call({ verb: "sync", session: s5, limit: TIGHT, rows: rows(writeFail.n) })
check("and the split goes through once the record can be written", retried.structural?.kind === "decompose", JSON.stringify(retried.structural ?? null))

// 6. Crash after the record was written but before the parts existed: the
//    lineage says "this set was taken apart" while the block it names is still
//    whole. Recovery must keep the block, keep every row, and offer no merge —
//    the record is about the set, not about what the state happens to look like.
{
  const s6 = "ses_crash_window"
  const built6 = await buildBlock(s6, 6)
  check("the crash-window session holds one merged block", built6.merged, `${built6.merged}`)
  const settled = await call({ verb: "sync", session: s6, limit: WIDE, rows: rows(built6.n) })
  const whole = projectionOf(settled).find((entry: any) => entry.kind === "summary")
  check("the merged block covers the rows it was built from", Array.isArray(whole?.covers) && whole.covers.length >= 2, JSON.stringify(whole?.covers ?? null))
  check("nothing is lost while the block stands", namedIds(settled).join(",") === expectedIds(built6.n).join(","), namedIds(settled).join(","))

  await killThenWait()
  const crashPath = join(dir, `${s6}.lineage`)
  const crashIds = lineageItemIds(crashPath)
  const crashEpoch = Number(lineageState(crashPath).epoch ?? 0)
  const coveredIds: string[] = whole?.covers ?? []
  // The projection names rows `msg_<index>`; the lineage names them by the id
  // the kernel minted for them, which is what a remembered set must hold.
  const asId = (id: string) => {
    const index = Number(String(id).replace(/^msg_/, ""))
    return Number(crashIds[index] ?? index + 1)
  }
  writeLineageState(crashPath, {
    merge_memory: {
      epoch: crashEpoch,
      len: crashIds.length,
      covers: [coveredIds.map(asId)],
    },
  })
  proc = start()

  const afterCrash = await call({ verb: "sync", session: s6, limit: WIDE, rows: rows(built6.n) })
  check("a recorded set with the block still whole offers no merge", !isRollup(afterCrash.fold), JSON.stringify(afterCrash.fold ?? null))
  const survived = projectionOf(afterCrash).find((entry: any) => entry.kind === "summary")
  check("the block is still there after the crash window", survived?.block === whole?.block, `${survived?.block} vs ${whole?.block}`)
  check("and every row is still carried once", namedIds(afterCrash).join(",") === expectedIds(built6.n).join(","), namedIds(afterCrash).join(","))

  // The record does not freeze the state: the split the crash interrupted still
  // happens, and the rows survive it too.
  const resumed = await call({ verb: "sync", session: s6, limit: TIGHT, rows: rows(built6.n) })
  check("the interrupted split still runs after recovery", resumed.structural?.kind === "decompose", JSON.stringify(resumed.structural ?? null))
  check("every row survives the split", namedIds(resumed).join(",") === expectedIds(built6.n).join(","), namedIds(resumed).join(","))
  check(
    "and no row is named twice after the split",
    new Set(namedIds(resumed)).size === namedIds(resumed).length,
    `${new Set(namedIds(resumed)).size} of ${namedIds(resumed).length}`,
  )
}

// 7. A fresh session under the same window is not suppressed: the control.
const s4 = "ses_split_control"
const controlBuild = await buildBlock(s4, 12)
check("a fresh session still merges", controlBuild.merged, `${controlBuild.merged}`)
const controlTight = await call({ verb: "sync", session: s4, limit: TIGHT, rows: rows(controlBuild.n) })
check("and still splits under the tight window", controlTight.structural?.kind === "decompose", JSON.stringify(controlTight.structural ?? null))

proc.kill()
rmSync(dir, { recursive: true, force: true })
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
