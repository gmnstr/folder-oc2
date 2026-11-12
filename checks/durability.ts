// Durability checks for `acp-oc2d`.
//
// Run: bun checks/durability.ts
//
// Two edges of the same question — was this write durable when the call returned?
//
// 1. `write_atomic` flushes the file, renames it, then flushes the directory. The
//    last step is the one that makes the new name survive a crash; leaving it out
//    meant a successful call could describe a file the next boot never sees. The
//    daemon now reports it as `error.code: "durability"`, distinct from the `io`
//    failures that mean nothing was replaced.
//
// 2. A rewrite writes the `.inflight` marker, commits, writes the lineage, then
//    removes the marker. A crash in the last two steps leaves a marker whose
//    transition is already recorded; replaying it rewrote the same history again,
//    costing an epoch and a journal commit per restart. Recovery now clears it when
//    the journal and the lineage agree — and still replays it when they do not.

import { copyFileSync, existsSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const session = "ses_durability_checks"
const LIMIT = 1000

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  if (!ok) failures += 1
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` (${detail})` : ""}`)
}

function daemon(env: Record<string, string> = {}) {
  return (dir: string) => {
    const proc = Bun.spawn(daemonArgv(dir), {
      stdin: "pipe",
      stdout: "pipe",
      stderr: "inherit",
      env: { ...process.env, ...env },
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
const drifted = () => {
  const out = rows(6)
  out[3] = { ...out[3], raw: { type: "user", text: "message 3 REWRITTEN AT THE FOOT" } }
  return out
}
const marker = (dir: string) => join(dir, `${session}.inflight`)

// 1. A directory that cannot be synced is a failed write, not a quiet one.
{
  const dir = mkdtempSync(join(tmpdir(), "acp-durability-dir-"))
  const faulty = daemon({ ACP_OC2_FAULT: "dirsync" })(dir)
  const failed = await faulty.call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: rows(6) })
  await faulty.stop()
  check("a write whose directory cannot be synced fails the call", failed?.ok === false, JSON.stringify(failed))
  check("the failure is a durability failure", failed?.error?.code === "durability", JSON.stringify(failed?.error ?? null))
  check(
    "the failure says the file was already replaced",
    String(failed?.error?.detail).includes("was replaced and its directory was not synced"),
    String(failed?.error?.detail),
  )

  // The rename happened, so the file is there. What was not established is that a
  // crash would keep it; the next open has to be able to tell that apart from a
  // half-written store, and it does: no journal exists yet, so this bootstraps.
  const clean = daemon()(dir)
  const reopened = await clean.call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: rows(6) })
  await clean.stop()
  check("the directory still opens on a clean run", reopened?.ok === true, JSON.stringify(reopened))
  // The shape itself: a v1 daemon answers `{"op":"ok",...}` and this file would
  // then read `ok` as undefined and pass the line above by accident on a
  // refusal. Stated here so the file cannot be satisfied by the old envelope.
  check(
    "and the answer is a v2 sync reply, not the v1 envelope",
    reopened?.version === 2 && reopened?.ok === true && !("op" in (reopened ?? {})) && Array.isArray(reopened?.projection),
    JSON.stringify({ version: reopened?.version, ok: reopened?.ok, hasOp: "op" in (reopened ?? {}), keys: Object.keys(reopened ?? {}) }),
  )
}

// 2. A marker left by a completed transition must not replay it.
{
  const dir = mkdtempSync(join(tmpdir(), "acp-durability-marker-"))
  const first = daemon()(dir)
  await first.call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: rows(6) })
  // The lineage as it stood before the rewrite: the control below needs a copy of a
  // file that no longer describes the journal.
  copyFileSync(join(dir, `${session}.lineage`), join(dir, "before.lineage"))
  const written = await first.call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: drifted() })
  check("a changed row is a rewrite", written?.rewrite !== undefined && written.rewrite.changed === 1, JSON.stringify(written?.rewrite))
  await first.stop()

  // The crash this checks: the lineage was written, the marker removal was not.
  writeFileSync(marker(dir), '{"stage":"rewrite"}')
  const second = daemon()(dir)
  const after = await second.call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: drifted() })
  check("a recorded transition is not replayed", after?.rewrite === undefined, JSON.stringify(after?.rewrite))
  check("the stale marker is reported", after?.transition?.marker === "cleared", JSON.stringify(after?.transition))
  check("the stale marker is gone", !existsSync(marker(dir)))
  const settled = await second.call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: drifted() })
  check("the next sync is not a rewrite either", settled?.rewrite === undefined, JSON.stringify(settled?.rewrite))
  await second.stop()

  // The control: the same marker over a lineage that never caught up with the
  // journal. That marker is not stale — the rewrite it announced is recorded but the
  // lineage does not describe it — so recovery rebuilds from the journal's binding
  // and the sync still goes through the rewrite path.
  copyFileSync(join(dir, "before.lineage"), join(dir, `${session}.lineage`))
  writeFileSync(marker(dir), '{"stage":"rewrite"}')
  const third = daemon()(dir)
  const replayed = await third.call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: drifted() })
  check("a marker whose lineage never caught up is replayed", replayed?.rewrite !== undefined, JSON.stringify(replayed?.rewrite))
  check(
    "the replay opens a new epoch and reports no changed rows",
    replayed?.rewrite?.changed === 0 && replayed?.rewrite?.epoch === 3,
    JSON.stringify(replayed?.rewrite),
  )
  check("the marker is gone after the replay", !existsSync(marker(dir)))
  await third.stop()
}

console.log(failures === 0 ? "PASS" : `${failures} FAILED`)
process.exit(failures === 0 ? 0 : 1)
