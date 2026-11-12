// Restart checks for `acp-oc2d`.
//
// Run: bun checks/restart.ts
//
// The live trace lost every fold after the first one: each `opencode run
// --standalone` starts its own server, so the plugin spawns a fresh daemon, and
// the proposal counter restarted at 1. The kernel keeps its receipts in the
// journal and refuses a reused token (`Fault::TokenReused`), so the second fold
// after a restart was rejected until the counter resumed above them.
//
// This drives exactly that shape: fold, stop the daemon, start another one on the
// same state directory, fold again.

import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"
import { policyFile } from "./policy.ts"

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const dir = mkdtempSync(join(tmpdir(), "acp-restart-"))
const session = "ses_restart_checks"
const LIMIT = 1000

function daemon() {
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
      // Protocol v2: the version is stated once, here, and the envelope carries
      // `verb` — the v1 `op` field is gone.
      proc.stdin.write(`${JSON.stringify({ version: 2, ...(request as Record<string, unknown>) })}\n`)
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
  Array.from({ length: n }, (_, i) => row(i, i % 3 === 2 ? "assistant" : "user", `message ${i} ${"lorem ipsum dolor sit amet ".repeat(48)}`))

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const first = daemon()
const one = await first.call({ verb: "sync", session, limit: LIMIT, rows: rows(12) })
check("the first daemon proposes a fold", one.ok === true && one.verb === "sync" && Boolean(one.fold), `tokens=${one.tokens} fold=${one.fold?.token}`)
const committed = one.fold
  ? await first.call({ verb: "commit", session, fold: one.fold.token, summary: "a short summary of the folded prefix" })
  : { ok: false, verb: "commit", error: { code: "no_fold", detail: "the sync proposed no fold" } }
check("the first fold commits", committed.ok === true && committed.verb === "commit", committed.error?.detail ?? `ok=${committed.ok}`)
await first.stop()

const second = daemon()
const two = await second.call({ verb: "sync", session, limit: LIMIT, rows: rows(20) })
check("the restarted daemon still proposes a fold", two.ok === true && two.verb === "sync" && Boolean(two.fold), `tokens=${two.tokens} fold=${two.fold?.token}`)
check(
  "the restarted daemon does not reuse the spent token",
  Boolean(two.fold) && two.fold.token !== one.fold?.token,
  `first=${one.fold?.token} second=${two.fold?.token}`,
)
const again = two.fold
  ? await second.call({ verb: "commit", session, fold: two.fold.token, summary: "a second short summary" })
  : { ok: false, verb: "commit", error: { code: "no_fold", detail: "the sync proposed no fold" } }
check("the fold after a restart commits", again.ok === true && again.verb === "commit", again.error?.detail ?? `ok=${again.ok}`)
await second.stop()

rmSync(dir, { recursive: true, force: true })
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
