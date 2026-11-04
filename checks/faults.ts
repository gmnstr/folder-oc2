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

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const LIMIT = 1000
const BIG = 1000
const SMALL = 500
const FILLER = "lorem ipsum dolor sit amet "
const big = FILLER.repeat(120)

interface Daemon {
  call(request: unknown): Promise<any>
  kill(): void
}

function start(dir: string, fault?: string): Daemon {
  const proc = Bun.spawn([BIN, dir], {
    stdin: "pipe",
    stdout: "pipe",
    stderr: "inherit",
    env: fault ? { ...process.env, ACP_OC2_FAULT: fault } : process.env,
  })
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
    call(request: unknown) {
      return new Promise((resolve) => {
        waiting.push(resolve)
        ;(proc.stdin as any).write(`${JSON.stringify(request)}\n`)
        ;(proc.stdin as any).flush?.()
      })
    },
    kill() {
      proc.kill()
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
  Array.from({ length: n }, (_, i) => user(`${prefix}_${String(i).padStart(3, "0")}`, `message ${i} ${FILLER.repeat(12)}`))
const text = (tokens: number) => `S ${"detail ".repeat(tokens)}`.slice(0, tokens * 4)

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const summarySlots = (reply: any) =>
  (reply.projection ?? []).filter((entry: any) => entry.kind === "summary")
const isRollup = (fold: any) => String(fold?.prompt ?? "").startsWith("Merge the conversation summaries below")

// --- 1. A floor failure after an exclusion must not poison the next exclusion.
{
  const dir = mkdtempSync(join(tmpdir(), "acp-fault-exclude-"))
  const session = "ses_fault_exclude"
  const d = start(dir, "floor")
  // Two exchanges with real payload: the first one is excluded, the floor write
  // fails, and the second one has to be excludable afterwards.
  const rowsA = [
    user("msg_a0", `opening ${FILLER.repeat(12)}`),
    callRow("msg_a1", "call_a", big),
    resultRow("msg_a2", "call_a", big),
    callRow("msg_a3", "call_b", big),
    resultRow("msg_a4", "call_b", big),
    ...rows(12, "msg_tail"),
  ]
  const first = await d.call({ op: "sync", session, limit: LIMIT, rows: rowsA })
  // The move itself is made before the floor write: the sync fails, and what it
  // tells the caller is the floor, not a missing structural key.
  check("a crowded request stops at the floor", first.op === "error" && first.kind === "floor", `${first.op}/${first.kind ?? ""}`)
  check(
    "the exclusion went through before the floor failed",
    String(first.detail ?? "").includes("is applied"),
    String(first.detail ?? "").slice(0, 120),
  )
  const second = await d.call({ op: "sync", session, limit: LIMIT, rows: rowsA })
  check("the session still answers", second.op === "ok", String(second.kind ?? ""))
  check(
    "the next exclusion is committed under a fresh proposal id",
    second.structural?.kind === "exclude" && second.structural?.accept === "committed",
    JSON.stringify(second.structural ?? null),
  )
  d.kill()
  rmSync(dir, { recursive: true, force: true })
}

// --- 2. The same failure after a split must not poison the next split.
{
  const dir = mkdtempSync(join(tmpdir(), "acp-fault-split-"))
  const session = "ses_fault_split"
  const d = start(dir)
  // Two merges, so a failed split of the first leaves a second one to attempt.
  // A merge of two hundred-token leaves may be a hundred and eighty under the
  // wide window, which is what makes it oversized once the window shrinks to
  // five hundred (its ceiling is three hundred and seventy-five, a third of
  // that is a hundred and twenty-five).
  let merges = 0
  // The same snapshot is sent throughout: shrinking it would be a rewrite, and a
  // rewrite retires the blocks covering the rows it removed.
  let settled = rows(9)
  for (let n = 9; n <= 80 && merges < 3; n += 1) {
    settled = rows(n)
    const synced = await d.call({ op: "sync", session, limit: BIG, rows: settled })
    if (!synced.fold) continue
    const rollup = isRollup(synced.fold)
    const committed = await d.call({ op: "commit", session, fold: synced.fold.id, summary: text(rollup ? 180 : 100) })
    if (rollup && committed.op === "ok") merges += 1
  }
  check("three merges are built for the split fixture", merges === 3, String(merges))

  // Shrink the window until a merge has to be split. The first attempt is armed
  // to fail at the floor, after the kernel has already accepted the decompose.
  // `TIGHT` is small enough that one split cannot bring the projection under it:
  // three merged summaries of a hundred and eighty stand against a ceiling of
  // two hundred and sixty-two, and splitting one leaves two hundred plus one
  // hundred and eighty. So the retry has a split of its own to make, under a
  // fresh proposal id.
  const TIGHT = 350
  d.kill()
  const faulty = start(dir, "floor")
  const shrunk = await faulty.call({ op: "sync", session, limit: TIGHT, rows: settled })
  // Same shape as the exclusion case: the split is made, the floor write fails,
  // and the reply is the floor failure rather than the structural move.
  check("the shrunken window stops at the floor", shrunk.op === "error" && shrunk.kind === "floor", `${shrunk.op}/${shrunk.kind ?? ""}`)
  check(
    "the split went through before the floor failed",
    String(shrunk.detail ?? "").includes("is applied"),
    String(shrunk.detail ?? "").slice(0, 120),
  )
  // A split consumes the block it splits and leaves copies that hold no
  // children, so the session has no second split to offer. What it still has is
  // the proposal counter: the next structural move of any kind must be made
  // under a fresh id. A payload that arrives now gives it one.
  const crowded = [
    callRow("msg_late_1", "call_late", `read ${FILLER.repeat(4)}`),
    resultRow("msg_late_2", "call_late", `payload ${big}`),
    ...settled,
  ]
  const retried = await faulty.call({ op: "sync", session, limit: TIGHT, rows: crowded })
  check(
    "the next structural move after the failed split uses a fresh proposal id",
    retried.structural?.kind === "exclude" && retried.structural?.accept === "committed",
    `${JSON.stringify(retried.structural ?? null)} tokens=${retried.tokens}`,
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
  const first = await d.call({ op: "sync", session, limit: narrow, rows: base })
  check("a fold is offered before the structural move", Boolean(first.fold), JSON.stringify(first.fold ?? null))
  const stale = first.fold?.id
  // The payload arrives and is excluded in the same sync: the pending prompt
  // described a projection that no longer exists.
  const crowded = [callRow("msg_pay_1", "call_pay", big), resultRow("msg_pay_2", "call_pay", big), ...base]
  const moved = await d.call({ op: "sync", session, limit: narrow, rows: crowded })
  check("the payload is excluded", moved.structural?.kind === "exclude", JSON.stringify(moved.structural ?? null))
  const late = await d.call({ op: "commit", session, fold: stale, summary: "LATE" })
  check(
    "the pre-move proposal is not honoured",
    late.kind === "no_fold" || late.kind === "stale_fold",
    `${late.op}/${late.kind ?? ""}`,
  )
  d.kill()
  rmSync(dir, { recursive: true, force: true })
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
