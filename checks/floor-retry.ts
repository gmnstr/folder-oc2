// The floor failure of a commit, and what happens after it.
//
// Run: bun checks/floor-retry.ts
//
// `checks/floor.ts` proves a commit whose floor cannot be read is reported as
// a floor failure that says the commit was applied. This check asks the next
// questions, which are the ones a retry and a restart depend on:
//
//   * the spent fold token cannot be replayed into a second commit;
//   * a retry does not roll the accepted commit back;
//   * a daemon started on the same directory while the floor still lags the
//     journal recovers the accepted state instead of refusing to open;
//   * the lag heals on the next commit, and it heals cleanly — the same sequence
//     with the floor writable is the control that shows the failure above came
//     from the injection and not from the sequence itself.
//
// The fault is injected in the filesystem, not in the daemon, and the two floor
// steps it can reach are different failures:
//
//   * `advance` reads the floor before it writes, so a directory at the floor
//     path fails the read (`floor read failed: IsADirectory`) and `write_record`
//     is never entered — that is the first block;
//   * `write_record` creates `<floor>.tmp` with `create_new`, so a directory at
//     that temp path fails the write (`floor temp failed: AlreadyExists`) while
//     the floor itself still reads cleanly — that is the second block.
//
// Both end in the same `persist_floor` branch with the accepted commit applied,
// which is what the retry and restart questions below depend on. The rename and
// directory-sync steps are not exercised here (see the second block's note), and
// there is no test-only protocol op and no production hook — the daemon's
// `FloorFile::inject` is never reached from the wire, and this check does not
// need it.

import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"

// The binary under test. `ACP_OC2_BIN` lets a mutant or a second build be run
// against this same check without editing it.
const BIN = process.env.ACP_OC2_BIN ?? `${import.meta.dir}/../project/target/debug/acp-oc2d`
const LIMIT = 1000

function daemon(dir: string) {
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
  const pump = (async () => {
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
  const call = (request: unknown): Promise<any> =>
    new Promise((resolve, reject) => {
      park(verbOf(request), resolve, reject)
      proc.stdin.write(`${JSON.stringify(request)}\n`)
      proc.stdin.flush?.()
    })
  const stop = async () => {
    proc.kill()
    await pump
  }
  return { call, stop }
}

const row = (i: number, type: string, text: string) => ({
  id: `msg_${String(i).padStart(3, "0")}`,
  type,
  raw: type === "assistant" ? { type, content: [{ type: "text", text }] } : { type, text },
})
const rows = (n: number) =>
  Array.from({ length: n }, (_, i) =>
    row(i, i % 3 === 2 ? "assistant" : "user", `message ${i} ${"lorem ipsum dolor sit amet ".repeat(12)}`),
  )

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const floorPath = (dir: string, session: string) => join(dir, `${session}.floor`)

// A floor whose *read* fails: a directory where the floor file should be.
// `advance` reads before it writes, so this fails at `read` and never reaches
// `write_record` — the write step needs the injection below instead.
// Which step of `persist_floor` a failure came from, as the two kernel revisions the
// trees here pin name it. Both reject the directory while reading the floor and
// before `write_record` runs, but `f7c288a` reports the open/read error
// (`floor read failed: IsADirectory`) while `3732412` checks the length from the
// metadata first and reports `floor has 4096 bytes, expected 40`. Asserting the
// step means accepting both spellings; asserting one spelling would tie the check
// to a revision.
function readSide(detail: unknown): boolean {
  if (typeof detail !== "string") return false
  const named = detail.includes("floor read failed") || /floor has \d+ bytes, expected \d+/.test(detail)
  return named && !detail.includes("floor temp failed")
}

function blockFloor(dir: string, session: string) {
  const path = floorPath(dir, session)
  rmSync(path, { force: true, recursive: true })
  mkdirSync(path, { recursive: true })
  mkdirSync(join(path, "occupied"), { recursive: true })
}

function unblockFloor(dir: string, session: string) {
  rmSync(floorPath(dir, session), { force: true, recursive: true })
}

// A floor whose *write* fails while the floor itself still reads: `write_record`
// creates `<floor>.tmp` with `create_new`, so a directory at that exact path makes
// the temp create fail at the `temp` step, after `advance` has already read the
// floor successfully. This is the write half of `persist_floor`, which the read
// injection above cannot reach.
function blockFloorWrite(dir: string, session: string) {
  const temp = `${floorPath(dir, session)}.tmp`
  rmSync(temp, { force: true, recursive: true })
  mkdirSync(temp, { recursive: true })
}

function unblockFloorWrite(dir: string, session: string) {
  rmSync(`${floorPath(dir, session)}.tmp`, { force: true, recursive: true })
}

// Sync until the projection is big enough for a fold, the same way `floor.ts`
// does: after a commit the same row count may sit under the ceiling again.
async function foldDue(call: (request: unknown) => Promise<any>, session: string) {
  for (let grown = 12; grown <= 44; grown += 2) {
    const sync = await call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: rows(grown) })
    if (sync.fold) return { sync, grown }
  }
  return { sync: { ok: false, fold: null }, grown: 0 }
}

/** A refusal arrives as a reply the caller can inspect — `{ok:false,
 * error:{code,detail}}` — so `attempt` normally returns it untouched; the catch
 * keeps a transport failure readable in the same shape. v2 publishes the code at
 * `error.code`; there is no `kind`. */
async function attempt(call: (request: unknown) => Promise<any>, request: Record<string, unknown>) {
  try {
    return await call(request)
  } catch (error: any) {
    const code = typeof error?.code === "string" ? error.code : "transport"
    const detail = String(error?.detail ?? error?.message ?? error)
    return { ok: false, detail, error: { code, detail } }
  }
}

// --- A commit whose floor is written, then one whose floor is not ---------------
{
  const dir = mkdtempSync(join(tmpdir(), "acp-floor-retry-"))
  const session = "ses_floor_retry"
  const one = daemon(dir)

  const first = await foldDue(one.call, session)
  check("the session proposes a fold", Boolean(first.sync.fold), `rows=${first.grown} tokens=${first.sync.tokens}`)
  const committed = first.sync.fold
    ? await one.call({ version: 2, verb: "commit", session, fold: first.sync.fold.token, summary: "a short summary" })
    : { ok: false, fold: null }
  check("the first fold commits with its floor written", committed.ok === true && committed.accept === "committed", JSON.stringify({ ok: committed.ok, accept: committed.accept }))
  check("the floor file exists after a committed fold", existsSync(floorPath(dir, session)))
  const before = await one.call({ version: 2, verb: "status", session })
  check("status answers after the first commit", before.ok === true, before.detail ?? "")

  const second = await foldDue(one.call, session)
  check("a later sync proposes a fold", Boolean(second.sync.fold), `rows=${second.grown} tokens=${second.sync.tokens}`)

  // The injection: the commit is accepted, then the floor write fails.
  blockFloor(dir, session)
  const blocked = second.sync.fold
    ? await attempt(one.call, { version: 2, verb: "commit", session, fold: second.sync.fold.token, summary: "a second short summary" })
    : { ok: false, fold: null }
  check("the commit whose floor cannot be read fails", blocked.ok === false, blocked.detail ?? "")
  check("the failure is a floor failure", blocked.error?.code === "floor", `code=${blocked.error?.code} detail=${blocked.detail ?? ""}`)
  // Discriminating: a directory at the floor path fails `advance`'s read, so the
  // detail must name that step and the OS error. Without this the check would pass
  // on any failure at all, including one from the write step it does not claim.
  check(
    "the failure is the read step, not the write",
    readSide(blocked.detail),
    blocked.detail ?? "",
  )
  // The reply's own properties, not a remembered sentence: it names the revision
  // whose floor could not be advanced (`CommitRev(n)`) and says the accepted
  // commit is applied while the floor lags it (project/src/main.rs:4204-4211).
  check(
    "the failure names the commit and says it was applied while the floor lags",
    typeof blocked.detail === "string" &&
      /CommitRev\(\d+\)/.test(blocked.detail) &&
      /the commit \(\w+\) is applied and the floor lags it/.test(blocked.detail),
    blocked.detail ?? "",
  )

  const applied = await one.call({ version: 2, verb: "status", session })
  check("the daemon answers while the floor lags", applied.ok === true, applied.detail ?? "")
  check(
    "the accepted commit moved the revision",
    typeof applied.commit_rev === "number" && applied.commit_rev > before.commit_rev,
    `before=${before.commit_rev} after=${applied.commit_rev}`,
  )

  // Retry of the spent token: the fold is already in the journal, so the daemon
  // must refuse it as spent rather than committing the same rows twice.
  const retried = second.sync.fold
    ? await one.call({ version: 2, verb: "commit", session, fold: second.sync.fold.token, summary: "the same fold again" })
    : { ok: true }
  // Protocol v2 answers a replay from committed state instead of refusing it:
  // `applied:false` says nothing was written again, and `reconciliation.applied`
  // says the fold is in the journal. The assertion is the same one — a spent token
  // must not apply twice — stated in the vocabulary v2 publishes.
  check(
    "a retry of the spent token is refused",
    retried.applied === false && retried.reconciliation?.applied === true,
    JSON.stringify({ applied: retried.applied, reconciliation: retried.reconciliation, detail: retried.detail }),
  )
  const afterRetry = await one.call({ version: 2, verb: "status", session })
  check(
    "the refused retry did not roll the commit back",
    afterRetry.ok === true && afterRetry.commit_rev === applied.commit_rev && afterRetry.messages === applied.messages,
    JSON.stringify({ rev: afterRetry.commit_rev, was: applied.commit_rev, messages: afterRetry.messages, wasMessages: applied.messages }),
  )

  // The crash shape: the journal holds the commit and the floor was never
  // written, so the file is absent — not damaged. Remove the injection and stop
  // the daemon; the next process has to recover the accepted state.
  unblockFloor(dir, session)
  check("the floor is absent while it lags", !existsSync(floorPath(dir, session)))
  await one.stop()

  const two = daemon(dir)
  const reopened = await two.call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: rows(second.grown) })
  check("a daemon started on a lagging floor still answers", reopened.ok === true, reopened.detail ?? "")
  const recovered = await two.call({ version: 2, verb: "status", session })
  check("the accepted commit survived the restart", recovered.ok === true && recovered.commit_rev === applied.commit_rev, JSON.stringify({ rev: recovered.commit_rev, was: applied.commit_rev }))
  check(
    "the recovered history is the one the commit produced",
    recovered.ok === true && recovered.messages === applied.messages,
    `messages=${recovered.messages} was=${applied.messages}`,
  )
  check("the restart did not re-propose the spent fold", recovered.pending_fold === null, `pending=${recovered.pending_fold ?? "none"}`)

  // The lag heals on the next commit: the floor is derived from the journal, so
  // it catches up to the revision it missed.
  const healed = await foldDue(two.call, session)
  check("a fold is due again after recovery", Boolean(healed.sync.fold), `rows=${healed.grown} tokens=${healed.sync.tokens}`)
  const caughtUp = healed.sync.fold
    ? await two.call({ version: 2, verb: "commit", session, fold: healed.sync.fold.token, summary: "a third short summary" })
    : { ok: false, fold: null }
  check("the next commit writes the floor again", caughtUp.ok === true && caughtUp.accept === "committed" && existsSync(floorPath(dir, session)), JSON.stringify({ ok: caughtUp.ok, accept: caughtUp.accept, floor: existsSync(floorPath(dir, session)) }))
  const final = await two.call({ version: 2, verb: "status", session })
  check(
    "the revision advanced past the one that lagged",
    final.ok === true && final.commit_rev > applied.commit_rev,
    `rev=${final.commit_rev} was=${applied.commit_rev}`,
  )
  await two.stop()
  rmSync(dir, { recursive: true, force: true })
}

// --- The same contract, reached through the write step --------------------------
//
// The block above fails at `read`. This one keeps the floor readable and fails the
// write, so the branch that actually writes and renames is the one that errors.
// The rename itself is not tested: this check has no way to make a rename fail
// that is known to reach it, because a rename only needs a writable directory and
// the obvious filesystem change — a read-only state directory — fails the journal
// append first, on a different path. What this reaches is everything up to the
// rename; the rename's own error path is left to the kernel's unit tests.
{
  const dir = mkdtempSync(join(tmpdir(), "acp-floor-write-"))
  const session = "ses_floor_write"
  const one = daemon(dir)

  const first = await foldDue(one.call, session)
  const committed = first.sync.fold
    ? await one.call({ version: 2, verb: "commit", session, fold: first.sync.fold.token, summary: "a short summary" })
    : { ok: false, fold: null }
  check(
    "the write block starts from a committed floor",
    committed.ok === true && committed.accept === "committed" && existsSync(floorPath(dir, session)),
    JSON.stringify({ ok: committed.ok, accept: committed.accept, floor: existsSync(floorPath(dir, session)) }),
  )
  const before = await one.call({ version: 2, verb: "status", session })

  const second = await foldDue(one.call, session)
  check("the write block has a fold to spend", Boolean(second.sync.fold), `rows=${second.grown}`)

  blockFloorWrite(dir, session)
  check("the floor file still reads while the write is blocked", existsSync(floorPath(dir, session)))
  const blocked = second.sync.fold
    ? await attempt(one.call, { version: 2, verb: "commit", session, fold: second.sync.fold.token, summary: "a second short summary" })
    : { ok: false, fold: null }
  check("the commit whose floor cannot be written fails", blocked.ok === false && blocked.error?.code === "floor", JSON.stringify({ ok: blocked.ok, code: blocked.error?.code, detail: blocked.detail }))
  check(
    "the failure is the write step, not the read",
    typeof blocked.detail === "string"
      && blocked.detail.includes("floor temp failed")
      && !readSide(blocked.detail),
    blocked.detail ?? "",
  )
  check(
    "the failure names the commit and says it was applied while the floor lags",
    typeof blocked.detail === "string" &&
      /CommitRev\(\d+\)/.test(blocked.detail) &&
      /the commit \(\w+\) is applied and the floor lags it/.test(blocked.detail),
    blocked.detail ?? "",
  )

  const applied = await one.call({ version: 2, verb: "status", session })
  check(
    "the accepted commit moved the revision past the floor",
    applied.ok === true && applied.commit_rev > before.commit_rev,
    `before=${before.commit_rev} after=${applied.commit_rev}`,
  )

  const retried = second.sync.fold
    ? await one.call({ version: 2, verb: "commit", session, fold: second.sync.fold.token, summary: "the same fold again" })
    : { ok: true }
  check(
    "a retry of the spent token is refused after a write failure",
    retried.applied === false && retried.reconciliation?.applied === true,
    JSON.stringify({ applied: retried.applied, reconciliation: retried.reconciliation }),
  )

  // The floor still holds the older revision, so a restart reads a floor that lags
  // the journal — the same shape the read failure leaves behind.
  unblockFloorWrite(dir, session)
  await one.stop()

  const two = daemon(dir)
  const reopened = await two.call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: rows(second.grown) })
  check("a daemon started on a written-behind floor still answers", reopened.ok === true, reopened.detail ?? "")
  const recovered = await two.call({ version: 2, verb: "status", session })
  check(
    "the accepted commit survived the restart",
    recovered.ok === true && recovered.commit_rev === applied.commit_rev && recovered.messages === applied.messages,
    JSON.stringify({ rev: recovered.commit_rev, was: applied.commit_rev }),
  )

  const healed = await foldDue(two.call, session)
  const caughtUp = healed.sync.fold
    ? await two.call({ version: 2, verb: "commit", session, fold: healed.sync.fold.token, summary: "a third short summary" })
    : { ok: false, fold: null }
  check(
    "the next commit writes the floor again",
    caughtUp.ok === true && caughtUp.accept === "committed" && existsSync(floorPath(dir, session)),
    JSON.stringify({ ok: caughtUp.ok, accept: caughtUp.accept }),
  )
  await two.stop()
  rmSync(dir, { recursive: true, force: true })
}

// --- Control: the same sequence with the floor writable --------------------------
{
  const dir = mkdtempSync(join(tmpdir(), "acp-floor-control-"))
  const session = "ses_floor_control"
  const control = daemon(dir)

  const first = await foldDue(control.call, session)
  check(
    "the control's first turn offers a fold",
    Boolean(first.sync.fold?.token),
    JSON.stringify({ fold: first.sync.fold?.token ?? null }),
  )
  const opened = first.sync.fold
    ? await control.call({ version: 2, verb: "commit", session, fold: first.sync.fold.token, summary: "a short summary" })
    : { ok: false, fold: null }
  check(
    "the control's first commit succeeds",
    opened.ok === true && opened.accept === "committed",
    JSON.stringify({ ok: opened.ok, accept: opened.accept }),
  )
  const second = await foldDue(control.call, session)
  const committed = second.sync.fold
    ? await control.call({ version: 2, verb: "commit", session, fold: second.sync.fold.token, summary: "a second short summary" })
    : { ok: false, fold: null }
  check(
    "the control commits a second fold cleanly",
    committed.ok === true && committed.accept === "committed" && existsSync(floorPath(dir, session)),
    JSON.stringify({ ok: committed.ok, accept: committed.accept, floor: existsSync(floorPath(dir, session)) }),
  )
  await control.stop()
  rmSync(dir, { recursive: true, force: true })
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
