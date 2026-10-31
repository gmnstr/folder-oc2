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

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const dir = mkdtempSync(join(tmpdir(), "acp-restart-"))
const session = "ses_restart_checks"
const LIMIT = 1000

function daemon() {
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
  Array.from({ length: n }, (_, i) => row(i, i % 3 === 2 ? "assistant" : "user", `message ${i} ${"lorem ipsum dolor sit amet ".repeat(12)}`))

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const first = daemon()
const one = await first.call({ op: "sync", session, limit: LIMIT, rows: rows(12) })
check("the first daemon proposes a fold", Boolean(one.fold), `tokens=${one.tokens} fold=${one.fold?.id}`)
const committed = one.fold
  ? await first.call({ op: "commit", session, fold: one.fold.id, summary: "a short summary of the folded prefix" })
  : { op: "error" }
check("the first fold commits", committed.op === "ok", committed.detail ?? "")
await first.stop()

const second = daemon()
const two = await second.call({ op: "sync", session, limit: LIMIT, rows: rows(20) })
check("the restarted daemon still proposes a fold", Boolean(two.fold), `tokens=${two.tokens} fold=${two.fold?.id}`)
check(
  "the restarted daemon does not reuse the spent token",
  Boolean(two.fold) && two.fold.id !== one.fold?.id,
  `first=${one.fold?.id} second=${two.fold?.id}`,
)
const again = two.fold
  ? await second.call({ op: "commit", session, fold: two.fold.id, summary: "a second short summary" })
  : { op: "error" }
check("the fold after a restart commits", again.op === "ok", again.detail ?? "")
await second.stop()

rmSync(dir, { recursive: true, force: true })
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
