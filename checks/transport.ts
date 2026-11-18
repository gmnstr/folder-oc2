// Transport checks for `plugin/index.ts`.
//
// Run: bun checks/transport.ts
//
// `Backend.send` used to race `nextLine()` against a timeout: the timer rejected
// the promise, but the resolver it had already queued stayed in `waiters`. The
// daemon's late answer then resolved the *next* request's waiter, and every reply
// from then on belonged to the request before it. `stop()` and an unexpected
// child exit likewise left waiters queued forever.
//
// This drives all three faults against a stub backend that answers request 1
// after 300 ms, answers request 2 at once and dies on request 3.

import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const DIR = mkdtempSync(join(tmpdir(), "acp-transport-"))
const STUB = `${DIR}/stub.ts`

const stubSource = `#!/usr/bin/env bun
// Stub backend: reply order is the point, not the payload. Every reply
// carries the protocol version, because the shim refuses a line that states none.
const decoder = new TextDecoder()
let buffer = ""
const send = (reply: unknown) => process.stdout.write(JSON.stringify(reply) + "\\n")
const reader = Bun.stdin.stream().getReader()
for (;;) {
  const { done, value } = await reader.read()
  if (done) break
  buffer += decoder.decode(value, { stream: true })
  for (let nl = buffer.indexOf("\\n"); nl >= 0; nl = buffer.indexOf("\\n")) {
    const line = buffer.slice(0, nl)
    buffer = buffer.slice(nl + 1)
    if (!line.trim()) continue
    const seq = JSON.parse(line).seq
    if (seq === 1) setTimeout(() => send({ version: 2, ok: true, verb: "sync", seq: 1 }), 300)
    else if (seq === 2) send({ version: 2, ok: true, verb: "sync", seq: 2 })
    else if (seq === 3) process.exit(7)
    else if (seq === 5) {
      // A line that is not JSON poisons the stream, not just one request.
      process.stdout.write("this is not json\\n")
      setTimeout(() => send({ version: 2, ok: true, verb: "sync", seq: 55 }), 50)
    } else send({ version: 2, ok: true, verb: "sync", seq })
  }
}
`

writeFileSync(STUB, stubSource)
chmodSync(STUB, 0o755)

Bun.plugin({
  name: "stub-opencode-plugin",
  setup(build) {
    build.module("@opencode/plugin", () => ({
      loader: "object",
      exports: { Plugin: { define: (spec: unknown) => spec } },
    }))
  },
})

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

// O1: the third argument is the settings file the daemon is always started with.
// The stub ignores its argv, so the shipped file is passed for realism: a spawn
// shape that omits `--settings` is not one the shim can produce any more.
const SHIPPED = `${import.meta.dir}/../project/settings-v3.json`

const { Backend } = (await import("../plugin/index.ts")) as {
  Backend: new (bin: string, stateDir: string, settingsFile: string) => {
    call(request: unknown, timeoutMs: number): Promise<any>
    stop(): void
  }
}

const backend = new Backend(STUB, DIR, SHIPPED)

async function attempt(seq: number, timeoutMs: number) {
  try {
    return { ok: true as const, reply: await backend.call({ seq }, timeoutMs) }
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : String(error) }
  }
}

const first = await attempt(1, 100)
check(
  "a slow request times out with a clear error",
  !first.ok && first.error.includes("did not answer within 100ms"),
  first.ok ? JSON.stringify(first.reply) : first.error,
)

// The off-by-one: the daemon's late answer to request 1 must not be read as
// request 2's reply.
const second = await attempt(2, 2_000)
check(
  "the request after a timeout gets its own reply",
  second.ok && second.reply?.seq === 2,
  second.ok ? JSON.stringify(second.reply) : second.error,
)

const third = await attempt(3, 2_000)
check(
  "a child that exits fails the request instead of hanging",
  !third.ok && third.error.includes("exited"),
  third.ok ? JSON.stringify(third.reply) : third.error,
)

const fourth = await attempt(4, 2_000)
check(
  "the next request respawns the backend",
  fourth.ok && fourth.reply?.seq === 4,
  fourth.ok ? JSON.stringify(fourth.reply) : fourth.error,
)

const fifth = await attempt(5, 2_000)
check(
  "a line that is not JSON is a protocol error",
  !fifth.ok && fifth.error.includes("not JSON"),
  fifth.ok ? JSON.stringify(fifth.reply) : fifth.error,
)

const sixth = await attempt(6, 2_000)
check(
  "the stream is rebuilt after a protocol error",
  sixth.ok && sixth.reply?.seq === 6,
  sixth.ok ? JSON.stringify(sixth.reply) : sixth.error,
)

backend.stop()
rmSync(DIR, { recursive: true, force: true })
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
