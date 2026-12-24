// Standing-proposal checks for `folder-oc2d`.
//
// Run: bun checks/standing-proposal.ts
//
// A fold offered to the shim stands until a real end: its lease runs out, the shim
// abandons it, it is committed or refused, or the history it describes is rewritten.
// Rows appended while it stands do not replace it. A due turn offers it again with
// the same token and the same prompt, and writes no second record for it. These
// checks drive the real daemon over its wire protocol and read those answers back.

import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"
import { policyFile } from "./policy.ts"

const LIMIT = 1000
const CALL_TIMEOUT_MS = 10_000

function daemon(dir: string) {
  const proc = Bun.spawn(daemonArgv(dir, [], policyFile()), { stdin: "pipe", stdout: "pipe", stderr: "inherit" })
  const decoder = new TextDecoder()
  const reader = (proc.stdout as ReadableStream<Uint8Array>).getReader()
  const replies: Array<(line: string) => void> = []
  const lines: string[] = []
  let buffer = ""
  ;(async () => {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return
      buffer += decoder.decode(value, { stream: true })
      for (let nl = buffer.indexOf("\n"); nl >= 0; nl = buffer.indexOf("\n")) {
        const line = buffer.slice(0, nl)
        buffer = buffer.slice(nl + 1)
        if (!line.trim()) continue
        const waiter = replies.shift()
        if (waiter) waiter(line)
        else lines.push(line)
      }
    }
  })()
  const call = (request: Record<string, unknown>): Promise<any> =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`no answer to ${String(request.verb)} within ${CALL_TIMEOUT_MS}ms`)), CALL_TIMEOUT_MS)
      replies.push((line) => {
        clearTimeout(timer)
        resolve(JSON.parse(line))
      })
      proc.stdin.write(`${JSON.stringify(request)}\n`)
      proc.stdin.flush?.()
    })
  const stop = async () => {
    proc.kill()
    await proc.exited
  }
  return { call, stop }
}

// A row's `raw` is either the host's assistant shape (a `content` part list) or the
// plain user shape (a single `text`), as in `checks/floor.ts`.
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

const dir = mkdtempSync(join(tmpdir(), "standing-proposal-"))
const d = daemon(dir)
const sync = (session: string, n: number) =>
  d.call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: rows(n) })

// A standing proposal is offered again, verbatim, after rows are appended. Seventy
// rows put the history past the default band, so a fold is due.
{
  const session = "ses_standing_reoffer"
  const first = await sync(session, 70)
  const token = first.fold?.token
  check("a sync over seventy rows offers a fold", typeof token === "string", JSON.stringify(first.fold ?? null).slice(0, 200))
  const again = await sync(session, 71)
  check("a sync after an append re-offers the same token", again.fold?.token === token, `${again.fold?.token} vs ${token}`)
  check("the re-offer carries the same prompt", again.fold?.prompt === first.fold?.prompt)
  const committed = await d.call({ version: 2, verb: "commit", session, fold: token, summary: "a short summary standing for the offered rows" })
  check("the standing token still commits after the append", committed.ok === true && committed.applied === true, JSON.stringify(committed.error ?? null))
  check("the commit names its revision", typeof committed.commit_rev === "number", JSON.stringify(committed.commit_rev ?? null))
}

// An abandoned proposal is released: the next sync plans afresh.
{
  const session = "ses_standing_abandon"
  const first = await sync(session, 70)
  const token = first.fold?.token
  const dropped = await d.call({ version: 2, verb: "abandon", session, fold: token })
  check("the shim can abandon its standing proposal", dropped.dropped === true, JSON.stringify(dropped))
  const next = await sync(session, 71)
  check("after an abandon a new token is minted", typeof next.fold?.token === "string" && next.fold.token !== token, `${next.fold?.token} vs ${token}`)
}

await d.stop()
rmSync(dir, { recursive: true, force: true })
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
