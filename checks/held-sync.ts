// F1 / O5: a full row list is never a suffix, and a second sync is still accepted.
//
//   bun checks/held-sync.ts            (needs project/target/debug/folder-oc2d)
//
// The daemon may be told how many leading rows it already holds (`held: {count,
// digest}`, PROTOCOL-V2 C10a) and then answers with the rows it *does* hold plus
// the rows it was sent. A shim that sends the complete row list and also claims a
// prefix therefore asks the daemon to append a copy of everything it already has:
// from the second turn on, two rows answered to each host id and every sync was
// refused `id_gap` — the session stopped being managed on its second request and
// was refused for good once the history outgrew the window.
//
// `checks/incremental.ts` covers the daemon's half of the protocol (a claimed
// prefix is verified, a mismatch answers `resync`, full and incremental agree byte
// for byte). It never goes through the shim, so it could not see the shim's
// mistake. This check is the shim's half: the requests below are the ones the shim
// builds — the full list, and no claim.

import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"

const SESSION = "ses_held_sync"
const dir = mkdtempSync(join(tmpdir(), "acp-held-sync-"))
const CALL_TIMEOUT_MS = 10_000

let failures = 0
let passed = 0
function check(name: string, ok: boolean, detail = "") {
  if (ok) {
    passed += 1
    console.log(`ok   ${name}${detail ? ` ${detail}` : ""}`)
  } else {
    failures += 1
    console.log(`FAIL ${name}${detail ? ` ${detail}` : ""}`)
  }
}

let buffer = ""
const waiting: Array<{ settle(reply: any): void; fail(error: Error): void; done: boolean }> = []

function dead(reason: string): void {
  for (const waiter of waiting.splice(0, waiting.length)) waiter.fail(new Error(reason))
}

const child = Bun.spawn(daemonArgv(dir), { stdin: "pipe", stdout: "pipe", stderr: "inherit" })
const reader = (child.stdout as ReadableStream<Uint8Array>).getReader()
const decoder = new TextDecoder()
void (async () => {
  for (;;) {
    const { done, value } = await reader.read()
    if (done) {
      dead("the daemon closed its stdout")
      return
    }
    buffer += decoder.decode(value, { stream: true })
    for (let nl = buffer.indexOf("\n"); nl >= 0; nl = buffer.indexOf("\n")) {
      const line = buffer.slice(0, nl)
      buffer = buffer.slice(nl + 1)
      if (!line.trim()) continue
      const next = waiting.shift()
      if (next !== undefined) next.settle(JSON.parse(line))
    }
  }
})()

function call(request: Record<string, unknown>): Promise<any> {
  return new Promise((resolve, reject) => {
    let done = false
    const timer = setTimeout(() => {
      if (done) return
      done = true
      reject(new Error(`the daemon did not answer ${String(request.verb)} within ${CALL_TIMEOUT_MS}ms`))
    }, CALL_TIMEOUT_MS)
    waiting.push({
      settle(reply) {
        if (done) return
        done = true
        clearTimeout(timer)
        resolve(reply)
      },
      fail(error) {
        if (done) return
        done = true
        clearTimeout(timer)
        reject(error)
      },
      done: false,
    })
    child.stdin.write(`${JSON.stringify({ version: 2, session: SESSION, ...request })}\n`)
    child.stdin.flush?.()
  })
}

const row = (n: number) => ({
  id: `msg_h_${String(n).padStart(3, "0")}`,
  type: "user",
  raw: { type: "user", text: `row ${n} of a session the shim keeps managed` },
})
const rows = Array.from({ length: 6 }, (_, n) => row(n))

try {
  // 1. The shim's request: the whole list, nothing claimed.
  const first = await call({ verb: "sync", target_tokens: 100_000, deficit: 0, rows })
  check("the first full sync is accepted", first?.ok === true, `code=${String(first?.error?.code ?? "none")}`)
  check(
    "the daemon names the prefix it holds",
    first?.held?.count === rows.length && typeof first?.held?.digest === "string",
    `held=${JSON.stringify(first?.held)}`,
  )

  // 2. The next turn repeats the list, exactly as a shim with no prefix claim does.
  const second = await call({ verb: "sync", target_tokens: 100_000, deficit: 0, rows })
  check(
    "a second full sync is accepted, not refused id_gap",
    second?.ok === true,
    `code=${String(second?.error?.code ?? "none")} detail=${String(second?.error?.detail ?? "none")}`,
  )
  check(
    "the prefix the daemon holds is still the whole list, not a doubled one",
    second?.held?.count === rows.length,
    `held=${JSON.stringify(second?.held)}`,
  )
  check(
    "the session stays managed: the projection names each row once",
    Array.isArray(second?.projection) &&
      second.projection.filter((entry: any) => entry?.kind === "message").length === rows.length,
    `entries=${Array.isArray(second?.projection) ? second.projection.length : "none"}`,
  )

  // 3. A third turn, so the failure cannot be a one-shot grace.
  const third = await call({ verb: "sync", target_tokens: 100_000, deficit: 0, rows })
  check("a third full sync is accepted too", third?.ok === true, `code=${String(third?.error?.code ?? "none")}`)

  // 4. The claim the shim must not make. Reported, not asserted: the daemon's
  // treatment of a claimed prefix over a full list is the daemon's own decision
  // (it should answer `resync`), and this shim never sends it either way.
  const claimed = await call({
    verb: "sync",
    target_tokens: 100_000,
    deficit: 0,
    rows,
    held: { count: third?.held?.count ?? rows.length, digest: third?.held?.digest ?? "" },
  })
  console.log(
    `note a claimed prefix over a full list answers ok=${String(claimed?.ok)} code=${String(
      claimed?.error?.code ?? "none",
    )} resync=${String(claimed?.resync ?? "none")}`,
  )
} finally {
  child.kill()
  rmSync(dir, { recursive: true, force: true })
}

console.log(`held-sync: ${passed} ok, ${failures} failed`)
process.exit(failures === 0 ? 0 : 1)
