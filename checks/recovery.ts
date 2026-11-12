// Recovery checks for `acp-oc2d`.
//
// Run: bun checks/recovery.ts
//
// Opening a session used to collapse every recovery failure into "nothing here
// yet": a corrupt journal, a missing `.store` or a genuine binding divergence all
// retired the journal (renaming it to `<name>.stale-<millis>`) and bootstrapped a
// fresh store. The durable record of the failure was destroyed and the operator
// never learned which step had failed.
//
// Now only a directory with no journal bootstraps on its own. Anything else fails
// closed with `kind: "recovery"` and a detail naming the failed step, leaving the
// journal, the floor and the identity untouched. `reset` is the explicit verb that
// retires a journal — and the only one.

import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"
import { policyFile } from "./policy.ts"

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const LIMIT = 100_000
const session = "ses_recovery_checks"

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

const row = (i: number, type: string, text: string) => ({
  id: `msg_${String(i).padStart(3, "0")}`,
  type,
  raw: type === "assistant" ? { type, content: [{ type: "text", text }] } : { type, text },
})
const rows = (n: number) =>
  Array.from({ length: n }, (_, i) => row(i, i % 3 === 2 ? "assistant" : "user", `turn ${i}: ${"detail ".repeat(60)}`))

const sync = (call: (request: unknown) => Promise<any>, payload: unknown[]) =>
  call({ version: 2, verb: "sync", session, limit: LIMIT, rows: payload })

const stale = (dir: string) => readdirSync(dir).filter((name) => name.includes(".stale-"))

const bytes = (path: string): Buffer | null => {
  try {
    return readFileSync(path)
  } catch {
    return null
  }
}

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const dir = mkdtempSync(join(tmpdir(), "acp-recovery-"))
const journal = join(dir, `${session}.journal`)
const floor = join(dir, `${session}.floor`)
const meta = join(dir, `${session}.store`)

// --- an empty directory bootstraps on its own

{
  const d = daemon(dir)
  const opened = await sync(d.call, rows(4))
  check("a fresh directory bootstraps", opened.ok === true && opened.verb === "sync" && opened.drop.length === 0, opened.error?.detail ?? "")
  check("the journal is written", statSync(journal).size > 0, String(statSync(journal).size))
  check("the identity is written", statSync(meta).size > 0, String(statSync(meta).size))
  const folded = await d.call({ version: 2, verb: "sync", session, limit: 40, rows: rows(12) })
  const committed = await d.call({ version: 2, verb: "commit", session, fold: folded.fold?.token, summary: "RECOVERY-SUMMARY" })
  check("a fold commits before the corruption", committed.ok === true && committed.verb === "commit", committed.error?.detail ?? "")
  check("the floor is written after a commit", statSync(floor).size > 0, String(statSync(floor).size))
  await d.stop()
}

// --- a corrupt journal fails closed and leaves every file alone

const corruptJournal = "this is not a journal line\n"
const corruptFloorCopy = readFileSync(floor)
writeFileSync(journal, corruptJournal)

{
  const d = daemon(dir)
  const reply = await sync(d.call, rows(4))
  check("a corrupt journal is reported as a recovery failure", reply.ok === false && reply.error?.code === "recovery", JSON.stringify(reply))
  check("the detail names the unreadable journal", String(reply.error?.detail ?? "").includes("journal unreadable"), String(reply.error?.detail ?? ""))
  check("the journal is left untouched", bytes(journal)?.toString("utf8") === corruptJournal)
  check("the floor is left untouched", bytes(floor)?.equals(corruptFloorCopy) === true)
  check("no stale side file is created", stale(dir).length === 0, JSON.stringify(stale(dir)))
  await d.stop()
}

// --- a journal without its identity fails closed instead of starting fresh

writeFileSync(journal, corruptJournal)
rmSync(meta, { force: true })

{
  const d = daemon(dir)
  const reply = await sync(d.call, rows(4))
  check("a missing identity is a recovery failure", reply.ok === false && reply.error?.code === "recovery", JSON.stringify(reply))
  check("the detail names the missing identity", String(reply.error?.detail ?? "").includes("identity missing"), String(reply.error?.detail ?? ""))
  check("no stale side file is created for it", stale(dir).length === 0, JSON.stringify(stale(dir)))
  check("no fresh store is bootstrapped over the journal", bytes(journal)?.toString("utf8") === corruptJournal)
  await d.stop()
}

// --- reset is the explicit way out

{
  const d = daemon(dir)
  const before = stale(dir).length
  const reply = await d.call({ version: 2, verb: "reset", session, rows: rows(4) })
  check("reset is accepted", reply.ok === true && reply.verb === "reset", JSON.stringify(reply))
  check("reset names the retired journal", String(reply.stale ?? "").includes(".stale-"), String(reply.stale ?? ""))
  check("the old journal appears under a stale name", stale(dir).length === before + 1, JSON.stringify(stale(dir)))
  check("reset reports the seeded rows", reply.messages === 4, String(reply.messages))
  const revived = await sync(d.call, rows(4))
  check("a sync after reset succeeds", revived.ok === true && revived.verb === "sync", JSON.stringify(revived))
  check("the session is usable again", Array.isArray(revived.keep) && revived.keep.length === 4, JSON.stringify(revived.keep ?? null))
  await d.stop()
}

rmSync(dir, { recursive: true, force: true })

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
