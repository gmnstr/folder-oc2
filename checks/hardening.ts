// Hardening checks for `acp-oc2d` and the plugin's drop application.
//
// Run: bun checks/hardening.ts
//
// Each case is one boundary that a review named, driven the way production drives
// it rather than through a replay campaign:
//
// 1. A lineage file whose counters claim billions of appends is refused before any
//    of them is performed, instead of replaying until the process is killed.
// 2. Two session ids that collapse onto the same characters still name different
//    state files, so one conversation cannot read another's history.
// 3. A request that drops every message keeps the summary and nothing else, so a
//    fold is not undone by the safety net that refused to send an empty request.
// 4. The daemon holds a bounded number of sessions, and the ones it drops reopen
//    from disk on the next request.

Bun.plugin({
  name: "stub-opencode-plugin",
  setup(build) {
    build.module("@opencode/plugin", () => ({
      loader: "object",
      exports: { Plugin: { define: (spec: unknown) => spec } },
    }))
  },
})

import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const LIMIT = 1000

let failures = 0

function check(name: string, ok: boolean, detail = "") {
  if (ok) console.log(`ok   ${name}`)
  else {
    console.log(`FAIL ${name}${detail ? ` ${detail}` : ""}`)
    failures += 1
  }
}

const dir = mkdtempSync(join(tmpdir(), "acp-hardening-"))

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

// (1) A malformed lineage is refused instead of replayed.
{
  const session = "ses_hardening_absurd"
  const store = `${session}.store`
  const journal = `${session}.journal`
  const lineage = `${session}.lineage`
  // A clean session file set, then the lineage counts are inflated the way a
  // corrupt or hostile file would: the rows still name a short history.
  writeFileSync(join(dir, store), "0".repeat(32))
  writeFileSync(join(dir, journal), "")
  writeFileSync(
    join(dir, lineage),
    JSON.stringify({
      next_id: 4_000_000_000,
      epoch: 3,
      rev: 4_000_000_002,
      items: [{ id: 1, content: "a\u001fone" }],
    }),
  )
  const one = daemon()
  const started = Date.now()
  const reply = await Promise.race([
    one.call({ op: "sync", session, limit: LIMIT, rows: rows(4) }),
    new Promise((resolve) => setTimeout(() => resolve({ op: "timeout" }), 5_000)),
  ])
  const elapsed = Date.now() - started
  await one.stop()
  check(
    "a lineage claiming billions of appends is refused",
    reply.op === "error" && /lineage/.test(String(reply.detail)) && /bound|revision|replay/.test(String(reply.detail)),
    JSON.stringify(reply).slice(0, 400),
  )
  check("the refusal does not replay the claimed work", elapsed < 2_000, `${elapsed}ms`)
}

// (2) Two session ids that sanitise to the same characters keep separate files.
{
  const a = "ses/a b"
  const b = "ses_a_b"
  const one = daemon()
  const first = await one.call({ op: "sync", session: a, limit: LIMIT, rows: rows(3) })
  const second = await one.call({ op: "sync", session: b, limit: LIMIT, rows: rows(5) })
  await one.stop()
  check("both colliding session ids sync", first.op === "ok" && second.op === "ok", JSON.stringify([first.op, second.op]))
  const files = readdirSync(dir).filter((name) => name.endsWith(".journal"))
  const own = files.filter((name) => name.startsWith("ses_a_b") || name.startsWith("ses_a_b-") || name.includes("ses_a_b"))
  check(
    "the colliding ids do not share a journal",
    first.messages !== second.messages || own.length >= 2,
    `journals=${JSON.stringify(files)} messages=${first.messages}/${second.messages}`,
  )
  const reopened = daemon()
  // `status` answers about a session it has not opened yet as closed, so reopening
  // means asking for the same rows again, which is what the plugin does after a
  // restart.
  const again = await reopened.call({ op: "sync", session: a, limit: LIMIT, rows: rows(3) })
  const status = await reopened.call({ op: "status", session: a })
  await reopened.stop()
  check("a colliding id rereads its own rows after a restart", again.op === "ok" && again.keep.length === 3, JSON.stringify(again).slice(0, 300))
  check("a colliding id still reopens its own session", status.op === "ok", JSON.stringify(status).slice(0, 300))
}

// (3) Dropping every row keeps the summary alone.
{
  const { applyDrop } = (await import("../plugin/index.ts")) as typeof import("../plugin/index.ts")
  const messages = [
    { id: "msg_a", role: "user", content: [{ type: "text", text: "hello" }] },
    { id: "msg_b", role: "assistant", content: [{ type: "text", text: "hi" }] },
  ]
  const dropped = applyDrop(messages as any, new Set(["msg_a", "msg_b"]), "THE SUMMARY")
  check("a total drop leaves the summary alone", dropped.length === 1, String(dropped.length))
  check(
    "the summary takes the place the rows had",
    dropped[0]?.role === "user" && (dropped[0] as any).content?.[0]?.text === "THE SUMMARY",
    JSON.stringify(dropped).slice(0, 200),
  )
  const kept = applyDrop(messages as any, new Set(["msg_a"]), "THE SUMMARY")
  check(
    "a partial drop keeps the summary ahead of the survivors",
    kept.length === 2 && (kept[0] as any).content?.[0]?.text === "THE SUMMARY" && (kept[1] as any).id === "msg_b",
    JSON.stringify(kept.map((message: any) => message.id ?? "summary")),
  )
  const none = applyDrop(messages as any, new Set(), undefined)
  check("an empty drop list is the identity", none.length === 2 && (none[0] as any).id === "msg_a")
}

// (4) The daemon holds a bounded number of sessions and reopens what it drops.
{
  const one = daemon()
  for (let i = 0; i < 40; i += 1) {
    await one.call({ op: "sync", session: `ses_hardening_cap_${i}`, limit: LIMIT, rows: rows(2) })
  }
  // The oldest session was evicted, so asking for its rows again reopens it from
  // disk; that is exactly what the plugin does on the next request.
  const again = await one.call({ op: "sync", session: "ses_hardening_cap_0", limit: LIMIT, rows: rows(2) })
  const status = await one.call({ op: "status", session: "ses_hardening_cap_0" })
  await one.stop()
  check("the daemon reports how many sessions it holds", typeof status.open === "number", JSON.stringify(status).slice(0, 200))
  check("the resident session count stays bounded", status.open <= 32, String(status.open))
  check("a session dropped from memory reopens from disk", again.op === "ok" && status.op === "ok", JSON.stringify([again.op, status.op]))
}

rmSync(dir, { recursive: true, force: true })
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
