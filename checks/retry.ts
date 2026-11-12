// Interrupted-transition replay checks for `acp-oc2d`.
//
// Run: bun checks/retry.ts
//
// A transition is not one write: the history is rewritten in memory, the kernel
// reconciles against it, the projection is re-committed, the floor advances — each
// one recorded separately. A crash between two of them used to leave a state no
// restart could describe: the journal had moved, the host's rows had not, and the
// next `sync` either reconciled a second time (renumbering, double-bumping the epoch)
// or refused to open at all.
//
// `ACP_OC2_FAULT` injects exactly one such failure per daemon process. This check
// drives a failed reconcile and a failed re-projection, then proves that the *next*
// daemon repairs the transition by replaying it — without `reset`, and with the rows
// settled afterwards.

import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"
import { policyFile } from "./policy.ts"

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const dir = mkdtempSync(join(tmpdir(), "acp-retry-"))
const session = "ses_retry_checks"

function daemon(fault?: string) {
  const env = { ...process.env }
  if (fault) env.ACP_OC2_FAULT = fault
  const proc = Bun.spawn(daemonArgv(dir, [], policyFile()), { stdin: "pipe", stdout: "pipe", stderr: "inherit", env })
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
const rows = (n: number, mark = "") =>
  Array.from({ length: n }, (_, i) =>
    row(i, i % 3 === 2 ? "assistant" : "user", `message ${i} ${mark}${"lorem ipsum dolor sit amet ".repeat(48)}`),
  )

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

// --- a failed reconcile -----------------------------------------------------
const LIMIT = 500_000
const base = rows(12)
const drifted = rows(12).map((item, index) =>
  index === 3 ? row(3, "user", `message 3 REWRITTEN ${"lorem ipsum dolor sit amet ".repeat(48)}`) : item,
)

const reconcileDaemon = daemon("reconcile")
const boot = await reconcileDaemon.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: base })
check("the first sync bootstraps", boot.ok === true && !boot.rewrite, boot.error?.detail ?? `ok=${boot.ok}`)
const broke = await reconcileDaemon.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: drifted })
check(
  "the injected reconcile failure surfaces",
  broke.ok === false && broke.error?.code === "reconcile",
  `ok=${broke.ok} code=${broke.error?.code} detail=${broke.error?.detail}`,
)
await reconcileDaemon.stop()

const reconcileReplay = daemon()
const repaired = await reconcileReplay.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: drifted })
check(
  "the next daemon repairs the interrupted rewrite by replaying it",
  repaired.ok === true && repaired.rewrite?.changed === 1,
  `ok=${repaired.ok} changed=${repaired.rewrite?.changed} epoch=${repaired.rewrite?.epoch}${
    repaired.ok === true ? "" : ` code=${repaired.error?.code} detail=${repaired.error?.detail}`
  }`,
)
const settled = await reconcileReplay.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: drifted })
check("the rows are settled after the replay", settled.ok === true && !settled.rewrite, `rewrite=${JSON.stringify(settled.rewrite ?? null)}`)
const repairedStatus = await reconcileReplay.call({ version: 2, verb: "status", session })
check("the repaired session answers status", repairedStatus.ok === true && repairedStatus.messages === 12, `messages=${repairedStatus.messages}`)
await reconcileReplay.stop()

// --- a failed re-projection -------------------------------------------------
const reprojectSession = "ses_retry_reproject"
const foldRows = rows(12)
const reprojectDaemon = daemon("reproject")
const folded = await reprojectDaemon.call({ version: 2, verb: "sync", session: reprojectSession, limit: 1000, rows: foldRows })
check("a fold is proposed before the fault", Boolean(folded.fold), `tokens=${folded.tokens} fold=${folded.fold?.token}`)
const committed = folded.fold
  ? await reprojectDaemon.call({ version: 2, verb: "commit", session: reprojectSession, fold: folded.fold.token, summary: "a short summary of the folded prefix" })
  : { ok: false, verb: "commit", error: { code: "no_fold", detail: "the sync proposed no fold" } }
check("the fold commits", committed.ok === true && committed.verb === "commit", committed.error?.detail ?? "")

// The rewrite drops the block that covered messages 0-8, which leaves those rows
// unaccounted until a re-projection runs. That is the step the fault kills.
const reprojectRows = foldRows.map((item, index) =>
  index === 3 ? row(3, "user", `message 3 REWRITTEN ${"lorem ipsum dolor sit amet ".repeat(48)}`) : item,
)
const reprojectBroke = await reprojectDaemon.call({ version: 2, verb: "sync", session: reprojectSession, limit: 1000, rows: reprojectRows })
check(
  "the injected re-projection failure surfaces",
  reprojectBroke.ok === false && reprojectBroke.error?.code === "reproject",
  `ok=${reprojectBroke.ok} code=${reprojectBroke.error?.code} detail=${reprojectBroke.error?.detail}`,
)
await reprojectDaemon.stop()

const reprojectReplay = daemon()
const reprojected = await reprojectReplay.call({ version: 2, verb: "sync", session: reprojectSession, limit: 1000, rows: reprojectRows })
check(
  "the next daemon finishes the interrupted transition",
  reprojected.ok === true && reprojected.rewrite?.reproject?.mode === "committed",
  `ok=${reprojected.ok} code=${reprojected.error?.code} detail=${reprojected.error?.detail} reproject=${JSON.stringify(
    reprojected.rewrite?.reproject ?? null,
  )}`,
)
const reprojectedAgain = await reprojectReplay.call({ version: 2, verb: "sync", session: reprojectSession, limit: 1000, rows: reprojectRows })
check(
  "the re-projection is not repeated on the settled rows",
  reprojectedAgain.ok === true && !reprojectedAgain.rewrite,
  `rewrite=${JSON.stringify(reprojectedAgain.rewrite ?? null)}`,
)
const resumed = await reprojectReplay.call({ version: 2, verb: "sync", session: reprojectSession, limit: 1000, rows: reprojectRows })
check(
  "folding resumes once the accounting is restored",
  resumed.ok === true && Boolean(resumed.fold),
  `ok=${resumed.ok} tokens=${resumed.tokens} fold=${resumed.fold?.token} detail=${resumed.error?.detail ?? ""}`,
)
const reprojectedStatus = await reprojectReplay.call({ version: 2, verb: "status", session: reprojectSession })
check(
  "the repaired session still answers status",
  reprojectedStatus.ok === true && reprojectedStatus.messages > 0,
  `messages=${reprojectedStatus.messages} blocks=${reprojectedStatus.blocks} commit_rev=${JSON.stringify(reprojectedStatus.commit_rev)}`,
)
await reprojectReplay.stop()

rmSync(dir, { recursive: true, force: true })
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
