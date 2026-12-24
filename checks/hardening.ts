// Hardening checks for `folder-oc2d` and the plugin's drop application.
//
// Run: bun checks/hardening.ts
//
// Each case is one boundary that a review named, driven the way production drives
// it rather than through a replay campaign:
//
// 1. A lineage file whose counters claim billions of appends is refused before any
//    of them is performed, instead of replaying until the process is killed.
// 2. Unsafe and ambiguous legacy session IDs are refused before accessing state.
// 3. A request that drops every message keeps the summary and nothing else, so a
//    fold is not undone by the safety net that refused to send an empty request.
// 4. Pending folds survive eviction pressure; inactive sessions reopen from disk,
//    and new sessions are refused when all resident sessions have pending folds.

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
import { daemonArgv } from "./daemon-args.ts"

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

// Every wait is bounded and every waiter carries the child it was issued on, so a
// request whose reply never arrives fails the suite by name inside the bound
// instead of hanging it (R26), and a reply from a replaced child is never read as
// the answer to a later request. The shape is the plugin's own (R22 sweep,
// plugin/index.ts:440-471).
const BOUND_MS = 15_000
let generations = 0
type Waiter = {
  generation: number
  verb: string
  settle: (reply: any) => void
  fail: (error: Error) => void
}

function daemon() {
  const generation = ++generations
  const proc = Bun.spawn(daemonArgv(dir), { stdin: "pipe", stdout: "pipe", stderr: "inherit" })
  let buffer = ""
  let waiting: Waiter[] = []
  const decoder = new TextDecoder()
  const reader = (proc.stdout as ReadableStream<Uint8Array>).getReader()
  const failOutstanding = (why: string) => {
    const doomed = waiting
    waiting = []
    if (doomed.length === 0) return
    const verbs = doomed.map((waiter) => waiter.verb).join(", ")
    for (const waiter of doomed) {
      waiter.fail(new Error(`${why}: ${doomed.length} request(s) outstanding (${verbs}) on child ${generation}`))
    }
  }
  const pump = (async () => {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) {
        failOutstanding("the daemon exited")
        return
      }
      buffer += decoder.decode(value, { stream: true })
      for (let nl = buffer.indexOf("\n"); nl >= 0; nl = buffer.indexOf("\n")) {
        const line = buffer.slice(0, nl)
        buffer = buffer.slice(nl + 1)
        if (!line.trim()) continue
        const waiter = waiting.shift()
        if (waiter === undefined) continue
        try {
          waiter.settle(JSON.parse(line))
        } catch (error) {
          waiter.fail(new Error(`the daemon's reply to "${waiter.verb}" is not JSON: ${String(error)}`))
        }
      }
    }
  })()
  const call = (request: unknown, boundMs = BOUND_MS): Promise<any> => {
    const verb = String((request as any)?.verb ?? "request")
    return new Promise((resolve, reject) => {
      let settled = false
      let timer: ReturnType<typeof setTimeout> | undefined
      const waiter: Waiter = {
        generation,
        verb,
        settle: (reply) => {
          if (settled) return
          settled = true
          clearTimeout(timer)
          resolve(reply)
        },
        fail: (error) => {
          if (settled) return
          settled = true
          clearTimeout(timer)
          reject(error)
        },
      }
      timer = setTimeout(() => {
        // A timeout is fatal to the transport, never just to this request: the
        // child would still write its answer and a later request would read it.
        failOutstanding(`the daemon did not answer "${verb}" within ${boundMs} ms`)
        proc.kill()
      }, boundMs)
      waiting.push(waiter)
      try {
        proc.stdin.write(`${JSON.stringify(request)}\n`)
        const flushed = proc.stdin.flush?.()
        if (flushed instanceof Promise) {
          void flushed.catch((error: unknown) =>
            waiter.fail(new Error(`the daemon's stdin refused a "${verb}" request: ${String(error)}`)),
          )
        }
      } catch (error) {
        waiter.fail(new Error(`the daemon's stdin refused a "${verb}" request: ${String(error)}`))
      }
    })
  }
  const stop = async () => {
    failOutstanding("the daemon was stopped")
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
    one.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: rows(4) }),
    new Promise((resolve) => setTimeout(() => resolve({ ok: false, verb: "sync", error: { code: "timeout", detail: "the daemon did not answer within 5 000 ms" } }), 5_000)),
  ])
  const elapsed = Date.now() - started
  await one.stop()
  check(
    "a lineage claiming billions of appends is refused",
    reply.ok === false && /lineage/.test(String(reply.error?.detail)) && /bound|revision|replay/.test(String(reply.error?.detail)),
    JSON.stringify(reply).slice(0, 400),
  )
  check("the refusal does not replay the claimed work", elapsed < 2_000, `${elapsed}ms`)
}

// Recovery restores the recorded counters and replays nothing, so a record of 100,000 rewrites is
// answered at once. Its journal is empty, so the answer is a refusal.
{
  const session = "ses_replay_intermediate"
  writeFileSync(join(dir, `${session}.store`), "0".repeat(32))
  writeFileSync(join(dir, `${session}.journal`), "")
  writeFileSync(join(dir, `${session}.lineage`), JSON.stringify({next_id:100001, epoch:100000, rev:199999, items:[]}))
  const one = daemon()
  const reply = await Promise.race([one.call({version:2, verb:"sync", session, limit:LIMIT, rows:rows(2)}), new Promise<any>(resolve => setTimeout(() => resolve({ok:false, verb:"sync", error:{code:"timeout", detail:"the daemon did not answer within 2 000 ms"}}), 2000))])
  check("a record of 100,000 rewrites is answered without replaying them", reply.ok === false && reply.error?.code === "recovery", JSON.stringify(reply))
  await one.stop()
}

// (2) Ambiguous legacy names fail closed before either can open shared state.
{
  const a = "ses/a b"
  const b = "ses_a_b-a34bdc5f8042feac"
  const one = daemon()
  const first = await one.call({ version: 2, verb: "sync", session: a, limit: LIMIT, rows: rows(3) })
  const second = await one.call({ version: 2, verb: "sync", session: b, limit: LIMIT, rows: rows(5) })
  await one.stop()
  check("unsafe legacy id is refused", first.ok === false && first.error?.code === "invalid_session", JSON.stringify(first))
  check("ambiguous legacy filename is refused", second.ok === false && second.error?.code === "invalid_session", JSON.stringify(second))
  check("neither creates shared state", !readdirSync(dir).some(name => name.startsWith(b)), JSON.stringify(readdirSync(dir)))
}

// A pending fold must survive pressure from unrelated sessions.
{
  const one = daemon()
  const session = "ses_pending_pressure"
  const proposed = await one.call({version:2, verb:"sync", session, limit:LIMIT, rows:rows(12)})
  for (let i = 0; i < 40; i++) await one.call({version:2, verb:"sync", session:`ses_pressure_${i}`, limit:LIMIT, rows:rows(2)})
  const result = await one.call({version:2, verb:"commit", session, fold:proposed.fold?.token, summary:"A short summary"})
  check("pending fold survives eviction pressure", Boolean(proposed.fold) && result.ok === true && result.verb === "commit", JSON.stringify(result))
  await one.stop()
}

{
  const one = daemon()
  let pending = true
  let firstFold: string | undefined
  for (let i = 0; i < 32; i++) {
    const r = await one.call({version:2, verb:"sync", session:`ses_pending_full_${i}`, limit:LIMIT, rows:rows(12)})
    if (i === 0) firstFold = r.fold?.token
    pending &&= Boolean(r.fold)
  }
  const overflow = await one.call({version:2, verb:"sync", session:"ses_pending_overflow", limit:LIMIT, rows:rows(2)})
  const committed = await one.call({version:2, verb:"commit", session:"ses_pending_full_0", fold:firstFold, summary:"A short summary"})
  check("capacity fails closed when every session has a pending fold", pending && overflow.ok === false && overflow.error?.code === "session_capacity", JSON.stringify(overflow))
  check("capacity refusal leaves existing pending fold intact", committed.ok === true && committed.verb === "commit", JSON.stringify(committed))
  await one.stop()
}

// Looking is not using: a status request must not evict a live session.
{
  const one = daemon()
  for (let i = 0; i < 32; i++) await one.call({version:2, verb:"sync", session:`ses_look_${i}`, limit:LIMIT, rows:rows(2)})
  const before = await one.call({version:2, verb:"status", session:"ses_look_0"})
  const peek = await one.call({version:2, verb:"status", session:"ses_look_absent"})
  const after = await one.call({version:2, verb:"status", session:"ses_look_0"})
  const synced = await one.call({version:2, verb:"sync", session:"ses_look_absent", limit:LIMIT, rows:rows(2)})
  check("a status request at capacity is refused, not served by eviction", peek.ok === false && peek.error?.code === "session_capacity", JSON.stringify(peek).slice(0, 200))
  check("the refusal leaves the resident count where it was", before.open === 32 && after.open === 32, `${before.open} -> ${after.open}`)
  check("a sync may still take the slot", synced.ok === true && synced.verb === "sync", JSON.stringify(synced).slice(0, 200))
  await one.stop()
}

// (3) The projection is the request: order and identity survive materialisation.
{
  const { applyProjection } = (await import("../plugin/index.ts")) as typeof import("../plugin/index.ts")
  const messages = [
    { id: "msg_a", role: "user", content: [{ type: "text", text: "hello" }] },
    { id: "msg_b", role: "assistant", content: [{ type: "text", text: "hi" }] },
  ]
  const dropped = applyProjection(messages as any, [
    { kind: "summary", block: 1, text: "THE SUMMARY", at: "msg_a", covers: ["msg_a", "msg_b"] },
  ])
  check("a total drop leaves the summary alone", dropped.length === 1, String(dropped.length))
  check(
    "the summary takes the place the rows had",
    dropped[0]?.role === "user" && (dropped[0] as any).content?.[0]?.text === "THE SUMMARY",
    JSON.stringify(dropped).slice(0, 200),
  )
  const kept = applyProjection(messages as any, [
    { kind: "summary", block: 1, text: "THE SUMMARY", at: "msg_a", covers: ["msg_a"] },
    { kind: "message", id: "msg_b" },
  ])
  check(
    "a partial projection keeps the summary where the rows it covers stood",
    kept.length === 2 && (kept[0] as any).content?.[0]?.text === "THE SUMMARY" && (kept[1] as any).id === "msg_b",
    JSON.stringify(kept.map((message: any) => message.id ?? "summary")),
  )
  const tail = applyProjection(messages as any, [
    { kind: "message", id: "msg_a" },
    { kind: "summary", block: 1, text: "THE SUMMARY", at: "msg_b", covers: ["msg_b"] },
  ])
  check(
    "a summary covering the tail stands after the rows it did not cover",
    tail.length === 2 && (tail[0] as any).id === "msg_a" && (tail[1] as any).content?.[0]?.text === "THE SUMMARY",
    JSON.stringify(tail.map((message: any) => message.id ?? "summary")),
  )
  const none = applyProjection(messages as any, [
    { kind: "message", id: "msg_a" },
    { kind: "message", id: "msg_b" },
  ])
  check("an all-message projection is the identity", none.length === 2 && (none[0] as any).id === "msg_a")
  const withNotice = applyProjection(
    [
      { id: "msg_a", role: "user", content: [{ type: "text", text: "hello" }] },
      { role: "user", content: [{ type: "text", text: "a notice" }] },
      { id: "msg_b", role: "assistant", content: [{ type: "text", text: "hi" }] },
    ] as any,
    [{ kind: "message", id: "msg_a" }, { kind: "message", id: "msg_b" }],
  )
  check(
    "an id-less notice keeps its place between named rows",
    withNotice.length === 3 && (withNotice[1] as any).content?.[0]?.text === "a notice",
    JSON.stringify(withNotice).slice(0, 200),
  )
}

// (4) The daemon holds a bounded number of sessions and reopens what it drops.
{
  const one = daemon()
  for (let i = 0; i < 40; i += 1) {
    await one.call({ version: 2, verb: "sync", session: `ses_hardening_cap_${i}`, limit: LIMIT, rows: rows(2) })
  }
  // The oldest session was evicted, so asking for its rows again reopens it from
  // disk; that is exactly what the plugin does on the next request.
  const again = await one.call({ version: 2, verb: "sync", session: "ses_hardening_cap_0", limit: LIMIT, rows: rows(2) })
  const status = await one.call({ version: 2, verb: "status", session: "ses_hardening_cap_0" })
  await one.stop()
  check("the daemon reports how many sessions it holds", typeof status.open === "number", JSON.stringify(status).slice(0, 200))
  check("the resident session count stays bounded", status.open <= 32, String(status.open))
  check("a session dropped from memory reopens from disk", again.ok === true && again.verb === "sync" && status.ok === true && status.verb === "status", JSON.stringify([again.error ?? again.ok, status.error ?? status.ok]))
}

rmSync(dir, { recursive: true, force: true })
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
