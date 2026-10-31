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

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const LIMIT = 100_000
const session = "ses_recovery_checks"

function daemon(dir: string) {
  const proc = Bun.spawn([BIN, dir], { stdin: "pipe", stdout: "pipe", stderr: "inherit" })
  let buffer = ""
  const waiting: ((value: any) => void)[] = []
  const decoder = new TextDecoder()
  const reader = (proc.stdout as ReadableStream<Uint8Array>).getReader()
  const pump = (async () => {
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
  const call = (request: unknown): Promise<any> =>
    new Promise((resolve) => {
      waiting.push(resolve)
      ;(proc.stdin as any).write(`${JSON.stringify(request)}\n`)
      ;(proc.stdin as any).flush?.()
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
  Array.from({ length: n }, (_, i) => row(i, i % 3 === 2 ? "assistant" : "user", `turn ${i}: ${"detail ".repeat(20)}`))

const sync = (call: (request: unknown) => Promise<any>, payload: unknown[]) =>
  call({ op: "sync", session, limit: LIMIT, rows: payload })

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
  check("a fresh directory bootstraps", opened.op === "ok" && opened.drop.length === 0, opened.detail ?? "")
  check("the journal is written", statSync(journal).size > 0, String(statSync(journal).size))
  check("the identity is written", statSync(meta).size > 0, String(statSync(meta).size))
  const folded = await d.call({ op: "sync", session, limit: 40, rows: rows(12) })
  const committed = await d.call({ op: "commit", session, fold: folded.fold?.id, summary: "RECOVERY-SUMMARY" })
  check("a fold commits before the corruption", committed.op === "ok", committed.detail ?? "")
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
  check("a corrupt journal is reported as a recovery failure", reply.op === "error" && reply.kind === "recovery", JSON.stringify(reply))
  check("the detail names the unreadable journal", String(reply.detail ?? "").includes("journal unreadable"), String(reply.detail ?? ""))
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
  check("a missing identity is a recovery failure", reply.op === "error" && reply.kind === "recovery", JSON.stringify(reply))
  check("the detail names the missing identity", String(reply.detail ?? "").includes("identity missing"), String(reply.detail ?? ""))
  check("no stale side file is created for it", stale(dir).length === 0, JSON.stringify(stale(dir)))
  check("no fresh store is bootstrapped over the journal", bytes(journal)?.toString("utf8") === corruptJournal)
  await d.stop()
}

// --- reset is the explicit way out

{
  const d = daemon(dir)
  const before = stale(dir).length
  const reply = await d.call({ op: "reset", session, rows: rows(4) })
  check("reset is accepted", reply.op === "ok" && reply.ok === true, JSON.stringify(reply))
  check("reset names the retired journal", String(reply.stale ?? "").includes(".stale-"), String(reply.stale ?? ""))
  check("the old journal appears under a stale name", stale(dir).length === before + 1, JSON.stringify(stale(dir)))
  check("reset reports the seeded rows", reply.messages === 4, String(reply.messages))
  const revived = await sync(d.call, rows(4))
  check("a sync after reset succeeds", revived.op === "ok", JSON.stringify(revived))
  check("the session is usable again", Array.isArray(revived.keep) && revived.keep.length === 4, JSON.stringify(revived.keep ?? null))
  await d.stop()
}

rmSync(dir, { recursive: true, force: true })

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
