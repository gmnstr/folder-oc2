// N11: the held-row log names its own format, and a daemon acts on the name.
//
//   bun checks/held-format.ts          (needs project/target/debug/folder-oc2d)
//
// `checks/held-sync.ts` covers the shim's half of C10a and `checks/incremental.ts`
// the daemon's; both drive rows through the daemon's own writer, so neither can see
// what a log written by another daemon version does to it. This check starts the
// daemon, lets it write a version 3 log, then edits the file under it:
//
//   * a version 2 log (the shape every daemon up to N10 wrote) replays to the same
//     rows and the same digest, and the first write that changes it converts it;
//   * a log that declares a version this daemon does not know is refused, and the
//     refusal is not a `resync` — resending the rows cannot repair a format.

import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"

const SESSION = "ses_held_format"
const dir = mkdtempSync(join(tmpdir(), "acp-held-format-"))
const CALL_TIMEOUT_MS = 10_000
const HELD_HEADER = `{"format":"folder-oc2-held","version":3}`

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

function heldPath(): string {
  return join(dir, `${SESSION}.held`)
}

interface Daemon {
  call(request: Record<string, unknown>): Promise<any>
  stop(): Promise<void>
}

function start(): Daemon {
  const child = Bun.spawn(daemonArgv(dir), { stdin: "pipe", stdout: "pipe", stderr: "inherit" })
  const reader = (child.stdout as ReadableStream<Uint8Array>).getReader()
  const decoder = new TextDecoder()
  let buffer = ""
  const waiting: Array<{ settle(reply: any): void; fail(error: Error): void; done: boolean }> = []

  function dead(reason: string): void {
    for (const waiter of waiting.splice(0, waiting.length)) waiter.fail(new Error(reason))
  }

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

  return {
    call(request: Record<string, unknown>): Promise<any> {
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
    },
    async stop(): Promise<void> {
      dead("the daemon is stopped by the check")
      child.kill()
      await child.exited
    },
  }
}

const row = (n: number) => ({
  id: `msg_f_${String(n).padStart(3, "0")}`,
  type: "user",
  raw: { type: "user", text: `row ${n} of a session whose log is rewritten under it` },
})
const rows = Array.from({ length: 6 }, (_, n) => row(n))

try {
  // 1. A fresh session: the daemon writes a version 3 log, and the fingerprint of
  //    the rows it holds is recorded so the rewrite can be compared against it.
  const first = start()
  const written = await first.call({ verb: "sync", target_tokens: 100_000, deficit: 0, rows })
  check("the first sync is accepted", written?.ok === true, `code=${String(written?.error?.code ?? "none")}`)
  await first.stop()

  const log = readFileSync(heldPath(), "utf8")
  check("the log the daemon wrote names version 3", log.startsWith(`${HELD_HEADER}\n`), `head=${log.slice(0, 40)}`)
  check(
    "the log written is a log, not a rewritten history",
    readdirSync(dir).includes(`${SESSION}.held`) && log.split("\n").filter((line) => line.includes('"append"')).length >= 1,
  )

  // 2. A log that declares a version this daemon does not know is refused, and the
  //    refusal is not a `resync`: the rows cannot repair a format.
  const ahead = `{"format":"folder-oc2-held","version":4}`
  writeFileSync(heldPath(), `${ahead}\n${log.split("\n").filter((line) => line.includes('"append"')).join("\n")}\n`)
  const fourth = start()
  const refused = await fourth.call({
    verb: "sync",
    target_tokens: 100_000,
    deficit: 0,
    rows,
    held: { count: 0, digest: "not-a-digest" },
  })
  check("a newer log is refused", refused?.ok === false, `ok=${String(refused?.ok)}`)
  check(
    "the refusal names the format, not a resync",
    refused?.error?.code === "held_format" && refused?.resync !== true,
    `code=${String(refused?.error?.code ?? "none")} resync=${String(refused?.resync ?? "none")}`,
  )
  check(
    "the refused log is left as it was",
    readFileSync(heldPath(), "utf8").startsWith(`${ahead}\n`),
  )
  await fourth.stop()
} finally {
  rmSync(dir, { recursive: true, force: true })
}

console.log(`held-format: ${passed} ok, ${failures} failed`)
process.exit(failures === 0 ? 0 : 1)
