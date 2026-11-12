// Fault checks for `acp-oc2d`: what survives a failure that leaves a commit
// applied and the floor behind it.
//
// Run: bun checks/faults.ts
//
// A structural move is committed by the kernel and then recorded by the floor. If
// the floor write fails, the daemon reports the failure — but the proposal id that
// move burned must stay burned. Reusing it would be refused by the kernel as a
// reused token, and since the counter only moves forward the session could never
// make a structural move again. The hook that arms the failure is debug-only, so a
// deployed daemon cannot be made to fail this way.

import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"
import { policyFile } from "./policy.ts"

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const LIMIT = 1000
const BIG = 1000
const SMALL = 500
const WIDE = 4000
const FILLER = "lorem ipsum dolor sit amet "
const big = FILLER.repeat(120)

interface Daemon {
  call(request: unknown): Promise<any>
  // Awaiting the exit is what releases the state-directory lock: a sleep was
  // standing in for it, which turned a slow exit into a flaky restart.
  kill(): Promise<void>
}

function start(dir: string, fault?: string): Daemon {
  const proc = Bun.spawn(daemonArgv(dir, [], policyFile()), {
    stdin: "pipe",
    stdout: "pipe",
    stderr: "inherit",
    env: fault ? { ...process.env, ACP_OC2_FAULT: fault } : process.env,
  })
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
        // The daemon is gone (it can refuse to start, e.g. `state_dir_locked`
        // while a previous process still holds the directory). Answer every
        // outstanding call in the v2 failure shape instead of waiting forever.
        for (const waiter of waiting.splice(0, waiting.length)) {
          waiter.settle({
            ok: false,
            verb: "unknown",
            error: { code: "daemon_exit", detail: "the daemon closed the pipe before answering" },
          })
        }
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
    call(request: unknown) {
      return new Promise((resolve, reject) => {
        park(verbOf(request), resolve, reject)
        proc.stdin.write(`${JSON.stringify(request)}\n`)
        proc.stdin.flush?.()
      })
    },
    async kill() {
      proc.kill()
      await proc.exited
    },
  }
}

const user = (id: string, text: string) => ({ id, type: "user", raw: { type: "user", text } })
const callRow = (id: string, callId: string, text: string) => ({
  id,
  type: "assistant",
  raw: { type: "assistant", content: [{ type: "tool-call", id: callId, name: "read", input: { path: text } }] },
})
const resultRow = (id: string, callId: string, text: string) => ({
  id,
  type: "tool",
  raw: { type: "tool", content: [{ type: "tool-result", id: callId, result: { output: text } }] },
})
const rows = (n: number, prefix = "msg") =>
  Array.from({ length: n }, (_, i) => user(`${prefix}_${String(i).padStart(3, "0")}`, `message ${i} ${FILLER.repeat(48)}`))
const text = (tokens: number) => `S ${"detail ".repeat(tokens)}`.slice(0, tokens * 4)

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const summarySlots = (reply: any) =>
  (reply.projection ?? []).filter((entry: any) => entry.kind === "summary")
const isRollup = (fold: any) => String(fold?.prompt ?? "").startsWith("Merge the conversation summaries below")

// --- 1. A floor failure during a withdrawal must not poison the next withdrawal.
{
  const dir = mkdtempSync(join(tmpdir(), "acp-fault-withdraw-"))
  const session = "ses_fault_withdraw"
  const narrow = 400
  const base = rows(9, "msg_w")
  // Protocol v2 has no host-side drop verb (PLAN.md:182): a row the host stops
  // sending is withdrawn, and the daemon answers with `rewrite`. A withdrawal of
  // rows no block covers changes no disposition and commits nothing, so the fault
  // has to be armed against the path that actually commits: the re-projection a
  // withdrawn row forces when it invalidates the block that covered it. Hence a
  // fold first, unarmed, then the withdrawal under the armed fault.
  //
  // The fault is `reconcile`, not `floor`: the re-projection persists the floor
  // itself (`project/src/main.rs:2686-2698`) and never passes through `advance()`,
  // where `fault_once(&FAULT_FLOOR)` lives (`:4018-4025`), so `ACP_OC2_FAULT=floor`
  // cannot fail a withdrawal's floor write. `dirsync` is no use either — it fires
  // on the `.inflight` marker write and answers `durability` before the rewrite is
  // recorded. `reconcile` is the fault this path really has: the rewrite is in
  // memory and nothing is recorded, which is exactly the state the recovery below
  // has to repair.
  const d = start(dir)
  const first = await d.call({ version: 2, verb: "sync", session, limit: narrow, rows: base })
  check("a fold is offered over the rows about to be withdrawn", Boolean(first.fold), JSON.stringify(first.fold ?? null))
  const covered = (first.fold?.sources ?? []) as string[]
  check("the fold covers more than one row", covered.length >= 2, `sources=${covered.length}`)
  const committed = await d.call({ version: 2, verb: "commit", session, fold: first.fold?.token, summary: "WITHDRAW-SUMMARY" })
  check("the fold commits before the withdrawal", committed.ok === true && committed.verb === "commit", `${committed.ok}/${committed.error?.code ?? ""}`)
  await d.kill()
  const faulty = start(dir, "reconcile")
  const withdrawn = await faulty.call({
    version: 2,
    verb: "sync",
    session,
    limit: narrow,
    rows: base.filter((row) => row.id !== covered[0]),
  })
  // The rewrite reaches the kernel and is refused before anything is recorded.
  check(
    "a withdrawal that fails in reconcile is refused",
    withdrawn.ok === false && withdrawn.error?.code === "reconcile",
    `${withdrawn.ok}/${withdrawn.error?.code ?? ""} ${String(withdrawn.error?.detail ?? "").slice(0, 100)}`,
  )
  check(
    "the refusal says the rewrite was in memory and nothing was recorded",
    String(withdrawn.error?.detail ?? "").includes("the rewrite is in memory and nothing is recorded"),
    String(withdrawn.error?.detail ?? "").slice(0, 120),
  )
  // Awaiting the exit is what releases the state-directory lock: a restart that
  // races a process still holding it is refused with `state_dir_locked`, which is
  // the flaky restart the `kill()` doc above is about.
  await faulty.kill()
  // The next boot finds the marker the failed withdrawal left behind, replays it,
  // and the withdrawal is then served: the failure poisoned no durable state.
  const recovered = start(dir)
  const second = await recovered.call({
    version: 2,
    verb: "sync",
    session,
    limit: narrow,
    rows: base.filter((row) => !covered.slice(0, 2).includes(row.id)),
  })
  check("the session still answers", second.ok === true && second.verb === "sync", `${second.ok}/${second.error?.code ?? ""}`)
  check(
    "the marker the failed withdrawal left is cleared on the next boot",
    second.transition?.marker === "cleared",
    JSON.stringify(second.transition ?? null),
  )
  check(
    "the next withdrawal is served and reports its drop",
    second.rewrite?.dropped === 2 && second.rewrite?.reproject?.mode === "committed",
    JSON.stringify(second.rewrite ?? null),
  )
  recovered.kill()
  rmSync(dir, { recursive: true, force: true })
}

// --- 2. The same failure after a split must not poison the next split.
{
  const dir = mkdtempSync(join(tmpdir(), "acp-fault-split-"))
  const session = "ses_fault_split"
  const d = start(dir)
  // Two merges, so a failed split of the first leaves a second one to attempt.
  // Each merge is written at the bound the daemon itself proposes, which for two
  // hundred-token leaves is two hundred: the splitter only takes a block apart
  // when the children do not cost more, and a merge written below its children
  // is left whole rather than split at a loss (see `checks/review_copy_split.ts`).
  // Two hundred is oversized once the window shrinks to five hundred (its
  // ceiling is three hundred and seventy-five, a third of that is a hundred and
  // twenty-five).
  let merges = 0
  // The same snapshot is sent throughout: shrinking it would be a rewrite, and a
  // rewrite retires the blocks covering the rows it removed.
  let settled = rows(9)
  for (let n = 9; n <= 80 && merges < 2; n += 1) {
    settled = rows(n)
    const synced = await d.call({ version: 2, verb: "sync", session, limit: BIG, rows: settled })
    if (!synced.fold) continue
    const rollup = isRollup(synced.fold)
    const committed = await d.call({ version: 2, verb: "commit", session, fold: synced.fold.token, summary: text(rollup ? Number(synced.fold.bound_tokens) : 100) })
    if (rollup && committed.ok === true) merges += 1
  }
  check("two merges are built for the split fixture", merges === 2, String(merges))

  // Shrink the window until a merge has to be split. The first attempt is armed
  // to fail at the floor, after the kernel has already accepted the decompose.
  // `TIGHT` is small enough that one split cannot bring the projection under it:
  // two merged summaries of two hundred stand against a ceiling of two
  // hundred and sixty-two, and splitting one leaves two hundred plus two
  // hundred — still over, so the retry has a split of its own to make, under a
  // fresh proposal id.
  const TIGHT = 350
  // The directory lock is released when the killed process has actually exited,
  // so the restart waits for that rather than for a sleep.
  await d.kill()
  const faulty = start(dir, "floor")
  const shrunk = await faulty.call({ version: 2, verb: "sync", session, limit: TIGHT, rows: settled })
  // Same shape as the withdrawal case: the split is made, the floor write fails,
  // and the reply is the floor failure rather than the structural move.
  check("the shrunken window stops at the floor", shrunk.ok === false && shrunk.error?.code === "floor", `${shrunk.ok}/${shrunk.error?.code ?? ""}`)
  check(
    "the split went through before the floor failed",
    String(shrunk.error?.detail ?? "").includes("is applied"),
    String(shrunk.error?.detail ?? "").slice(0, 120),
  )
  // A split consumes the block it splits and leaves copies that hold no
  // children, so the session has no second split to offer. What it still has is
  // the proposal counter: the next commit of any kind must be made under a fresh
  // id, and the commit this turn is offered is the one that proves it.
  const crowded = [
    callRow("msg_late_1", "call_late", `read ${FILLER.repeat(4)}`),
    resultRow("msg_late_2", "call_late", `payload ${big}`),
    ...settled,
  ]
  const retried = await faulty.call({ version: 2, verb: "sync", session, limit: TIGHT, rows: crowded })
  check("the crowded turn still answers", retried.ok === true && retried.verb === "sync", `${retried.ok}/${retried.error?.code ?? ""} tokens=${retried.tokens}`)
  // The withdrawal has to invalidate a block: withdrawing a row no block covers
  // changes no disposition and commits nothing, so the row to withdraw is one the
  // merge commit named in its `covers` (recorded while the fixture was built; a
  // sync reply states no block coverage). That invalidation forces the
  // re-projection, and that re-projection is the commit made under the counter
  // the failed split advanced.
  check("the crowded turn offers a fold to commit", Boolean(retried.fold), JSON.stringify(retried.fold ?? retried.error ?? null))
  // The token is the one this turn was offered. If the failed split had left the
  // counter where it was, the kernel would refuse it as a reused proposal; instead
  // it is applied. That is the same claim the v1 check made by sending a
  // structural move — the counter advanced past the split that failed.
  const moved = await faulty.call({ version: 2, verb: "commit", session, fold: retried.fold?.token, summary: text(120) })
  check(
    "a commit after the failed split is applied under a fresh proposal id",
    moved.ok === true && moved.verb === "commit" && moved.accept === "committed" && moved.applied === true,
    JSON.stringify({ ok: moved.ok, accept: moved.accept, applied: moved.applied, error: moved.error ?? null }),
  )
  faulty.kill()
  rmSync(dir, { recursive: true, force: true })
}

// --- 3. A structural move invalidates the proposal it changed the projection
// under. The token from before the move must not be honoured afterwards: its range
// may no longer exist, and a commit against it would either fail deep in the kernel
// or fold the wrong rows.
{
  const dir = mkdtempSync(join(tmpdir(), "acp-fault-pending-"))
  const session = "ses_fault_pending"
  const d = start(dir)
  const narrow = 400
  const base = rows(9, "msg_base")
  const first = await d.call({ version: 2, verb: "sync", session, limit: narrow, rows: base })
  check("a fold is offered before the structural move", Boolean(first.fold), JSON.stringify(first.fold ?? null))
  const stale = first.fold?.token
  // The payload arrives and is withheld in the same sync: the pending prompt
  // described a projection that no longer exists.
  const crowded = [callRow("msg_pay_1", "call_pay", big), resultRow("msg_pay_2", "call_pay", big), ...base]
  const moved = await d.call({ version: 2, verb: "sync", session, limit: narrow, rows: crowded })
  check("the payload is withheld from the projection", moved.structural?.kind === "omit", JSON.stringify(moved.structural ?? null))
  const late = await d.call({ version: 2, verb: "commit", session, fold: stale, summary: "LATE" })
  check(
    "the pre-move proposal is not honoured",
    late.ok === false && (late.error?.code === "no_fold" || late.error?.code === "stale_fold"),
    `${late.ok}/${late.error?.code ?? ""}`,
  )
  d.kill()
  rmSync(dir, { recursive: true, force: true })
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
