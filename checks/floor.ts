// Rollback-floor failure checks for `acp-oc2d`.
//
// Run: bun checks/floor.ts
//
// The journal and the floor are written in that order: the host may only advance
// the rollback position once the state it describes is durable. When the floor
// write fails the state is already applied, so the reply has to say so and the
// daemon must not keep a cache describing the history the commit replaced. An
// earlier version returned the same error but left the row map on the old
// history, so the next sync compared the host's rows against rows that were no
// longer there.
//
// The floor is made unreadable by replacing the file with a directory: `advance`
// reads the floor before it writes, so the read fails and nothing else in the
// daemon's state changes. (The write step itself is injected in
// `checks/floor-retry.ts` with a directory at the floor's temp path.)

import { mkdirSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"
import { policyFile } from "./policy.ts"

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const LIMIT = 1000

function daemon(dir: string) {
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

// A row's `raw` is either the host's assistant shape (a `content` part list) or the
// plain user shape (a single `text`). The rewrite leg below appends a sentence to
// whatever the row carries, so both fields stay optional here instead of being a
// two-arm union that literal would fall outside of.
type RawRow = { type: string; text?: string; content?: { type: string; text: string }[] }
const row = (i: number, type: string, text: string): { id: string; type: string; raw: RawRow } => ({
  id: `msg_${String(i).padStart(3, "0")}`,
  type,
  raw: type === "assistant" ? { type, content: [{ type: "text", text }] } : { type, text },
})
const rows = (n: number) =>
  Array.from({ length: n }, (_, i) => row(i, i % 3 === 2 ? "assistant" : "user", `message ${i} ${"lorem ipsum dolor sit amet ".repeat(48)}`))

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

// A refusal arrives as a reply the caller can inspect — `{ok:false,
// error:{code,detail}}` (project/src/main.rs:435-448) — so `attempt` normally
// returns it untouched; the catch keeps a transport failure readable in the same
// shape. v2 publishes the code at `error.code`; there is no `kind`.
async function attempt(call: (request: unknown) => Promise<any>, request: Record<string, unknown>) {
  try {
    return await call(request)
  } catch (error: any) {
    const code = typeof error?.code === "string" ? error.code : "transport"
    const detail = String(error?.detail ?? error?.message ?? error)
    return { ok: false, detail, error: { code, detail } }
  }
}

// A floor that cannot be read: `advance` reads it before writing, and a read of a
// directory fails on every platform this runs on.
// The two kernel revisions pinned by the trees here reject the directory at
// different points of the same read: `f7c288a` reports the open/read error
// (`floor read failed: IsADirectory`), `3732412` checks the length from the metadata
// first (`floor has 4096 bytes, expected 40`). Both happen before `write_record`.
function readSide(detail: unknown): boolean {
  if (typeof detail !== "string") return false
  const named = detail.includes("floor read failed") || /floor has \d+ bytes, expected \d+/.test(detail)
  return named && !detail.includes("floor temp failed")
}

function blockFloor(dir: string, session: string) {
  const path = join(dir, `${session}.floor`)
  rmSync(path, { force: true })
  mkdirSync(path, { recursive: true })
  return path
}

function unblockFloor(dir: string, session: string) {
  rmSync(join(dir, `${session}.floor`), { recursive: true, force: true })
}

// --- A failed floor on a commit -------------------------------------------------
{
  const dir = mkdtempSync(join(tmpdir(), "acp-floor-commit-"))
  const session = "ses_floor_commit"
  const daemonOne = daemon(dir)
  const first = await daemonOne.call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: rows(12) })
  check("the session proposes a fold", Boolean(first.fold), `tokens=${first.tokens}`)
  const committed = first.fold
    ? await daemonOne.call({ version: 2, verb: "commit", session, fold: first.fold.token, summary: "a short summary" })
    : { ok: false, fold: null }
  check("the first fold commits", committed.ok === true, committed.detail ?? "")

  blockFloor(dir, session)
  // The first fold shrinks the projection, so a fixed row count may sit under the
  // budget again. Grow until a fold is due, and reuse that count for the replay.
  let grown = 16
  let sync: any = { ok: true }
  for (; grown <= 40 && !sync.fold; grown += 2) {
    sync = await daemonOne.call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: rows(grown) })
  }
  check("a later sync proposes a fold", Boolean(sync.fold), `rows=${grown} tokens=${sync.tokens}`)
  const blocked = sync.fold
    ? await attempt(daemonOne.call, { version: 2, verb: "commit", session, fold: sync.fold.token, summary: "a second short summary" })
    : { ok: false, fold: null }
  check("a commit whose floor cannot be read fails", blocked.ok === false, blocked.detail ?? "")
  check("the failure is reported as a floor failure", blocked.error?.code === "floor", `code=${blocked.error?.code} detail=${blocked.detail ?? ""}`)
  check(
    "the failure is the read step, not the write",
    readSide(blocked.detail),
    blocked.detail ?? "",
  )
  check(
    "the failure says the commit was applied",
    typeof blocked.detail === "string" && blocked.detail.includes("is applied"),
    blocked.detail ?? "",
  )

  const after = await daemonOne.call({ version: 2, verb: "status", session })
  check("the daemon still answers after a failed floor", after.ok === true, after.detail ?? "")

  // The fold is in the kernel, so the daemon must not present the spent token
  // again: a cleared pending fold yields a different id, or none at all.
  const resent = await daemonOne.call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: rows(grown) })
  check("the daemon does not re-propose the applied fold", resent.fold?.token !== sync.fold?.token, `was=${sync.fold?.token} now=${resent.fold?.token ?? "none"}`)

  unblockFloor(dir, session)
  const healed = await daemonOne.call({ version: 2, verb: "status", session })
  check("status works once the floor is writable again", healed.ok === true, healed.detail ?? "")
  await daemonOne.stop()
  rmSync(dir, { recursive: true, force: true })
}

// --- A failed floor on a rewrite ------------------------------------------------
{
  const dir = mkdtempSync(join(tmpdir(), "acp-floor-rewrite-"))
  const session = "ses_floor_rewrite"
  const daemonTwo = daemon(dir)
  const first = await daemonTwo.call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: rows(12) })
  check("the rewrite session proposes a fold", Boolean(first.fold), `tokens=${first.tokens}`)
  if (first.fold) {
    await daemonTwo.call({ version: 2, verb: "commit", session, fold: first.fold.token, summary: "a short summary" })
  }

  const changed = rows(12)
  changed[3] = {
    ...changed[3],
    raw: { ...changed[3].raw, text: `${changed[3].raw.text} and one more sentence about the same message` },
  }
  blockFloor(dir, session)
  const rewrite = await attempt(daemonTwo.call, { version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: changed })
  check("a rewrite whose floor cannot be read fails", rewrite.ok === false, rewrite.detail ?? "")
  check("the rewrite failure is a floor failure", rewrite.error?.code === "floor", `code=${rewrite.error?.code} detail=${rewrite.detail ?? ""}`)
  check(
    "the rewrite failure is the read step, not the write",
    readSide(rewrite.detail),
    rewrite.detail ?? "",
  )

  unblockFloor(dir, session)
  // The rewrite is applied, so replaying the same rows must not look like a second
  // rewrite: the daemon's id map has to describe the history that was written.
  const replay = await daemonTwo.call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: changed })
  check("the replay of a drifted history is not a rewrite", replay.rewrite === undefined, JSON.stringify(replay.rewrite ?? null))
  check("the replay still answers", replay.ok === true, replay.detail ?? "")
  await daemonTwo.stop()
  rmSync(dir, { recursive: true, force: true })
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
