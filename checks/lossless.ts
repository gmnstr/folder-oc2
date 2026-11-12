// Lossless-transport checks for `acp-oc2d`.
//
// Run: bun checks/lossless.ts
//
// The shim used to flatten every row into text before sending it: a tool result was
// `JSON.stringify`d and cut at 4 000 characters, reasoning parts rendered as the
// empty string, and the file list became its length (`[files: 2]`). The daemon then
// compared those renderings, so a change past the cap, a changed reasoning step or a
// swap of one attachment for another was invisible: no rewrite, no invalidation, a
// projection still served from bytes nobody had seen.
//
// This check sends the row as OC2 holds it and mutates it past the old cap, inside a
// reasoning part, and in the files list at equal length. Each must be drift.

import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const dir = mkdtempSync(join(tmpdir(), "acp-lossless-"))
const session = "ses_lossless_checks"
// Large enough that nothing folds: this check is about what drift sees, and a fold
// would replace the rows under test with a summary.
const LIMIT = 500_000

function daemon() {
  const proc = Bun.spawn(daemonArgv(dir), { stdin: "pipe", stdout: "pipe", stderr: "inherit" })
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

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

// A tool result of 6 000 characters: the old shim kept the first 4 000 and dropped
// the rest, so everything from index 4 000 on was invisible to drift.
const LONG = "A".repeat(6000)
const PAYLOAD_CHANGED_AT = 5000

const userRow = { id: "msg_user", type: "user", raw: { type: "user", text: "look at these" } }

const filesRow = (files: string[]) => ({
  id: "msg_files",
  type: "user",
  raw: { type: "user", text: "and these attachments", files },
})

const toolRow = (payload: string) => ({
  id: "msg_tool",
  type: "assistant",
  raw: {
    type: "assistant",
    content: [
      { type: "text", text: "reading the file" },
      {
        type: "tool",
        name: "read",
        state: { status: "completed", input: { path: "/src/a.ts" }, content: payload },
      },
    ],
  },
})

const reasonRow = (thinking: string) => ({
  id: "msg_reason",
  type: "assistant",
  raw: {
    type: "assistant",
    content: [
      { type: "reasoning", text: thinking },
      { type: "text", text: "done" },
    ],
  },
})

const THINKING = "consider the alternatives carefully. ".repeat(160)
const rows = (tool: string, thinking: string, files: string[]) => [userRow, toolRow(tool), reasonRow(thinking), filesRow(files)]

const one = daemon()
const boot = await one.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: rows(LONG, THINKING, ["a.ts"]) })
check("the first sync bootstraps without a rewrite", boot.ok === true && boot.verb === "sync" && !boot.rewrite, boot.error?.detail ?? `ok=${boot.ok}`)

const same = await one.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: rows(LONG, THINKING, ["a.ts"]) })
check("an unchanged resend is not drift", same.ok === true && same.verb === "sync" && !same.rewrite, `rewrite=${JSON.stringify(same.rewrite ?? null)}`)

// One character past the old 4 000-character clip.
const changedPayload = `${LONG.slice(0, PAYLOAD_CHANGED_AT)}B${LONG.slice(PAYLOAD_CHANGED_AT + 1)}`

// Control: under the old transport both payloads rendered to the same 4 000-character
// clip, so the row the daemon compared was byte-identical. The change was not missed by
// the comparison — it never reached it.
const clip = (value: unknown) => {
  const text = JSON.stringify(value)
  return text.length > 4000 ? `${text.slice(0, 4000)}…` : text
}
const clippedBefore = clip(LONG)
const clippedAfter = clip(changedPayload)
check(
  "control: the old clipped rendering cannot tell the two payloads apart",
  clippedBefore === clippedAfter,
  `rendered ${clippedBefore.length} chars, change at ${PAYLOAD_CHANGED_AT}`,
)
const beyond = await one.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: rows(changedPayload, THINKING, ["a.ts"]) })
check(
  "a tool result changed past the old 4 000-character cap is drift",
  beyond.ok === true && beyond.verb === "sync" && beyond.rewrite?.changed === 1,
  `changed=${beyond.rewrite?.changed} epoch=${beyond.rewrite?.epoch} (was 0 with the clipped rendering)`,
)

// A reasoning part is content the model reads, so a change inside it is drift too —
// and it costs budget, which the clipped transport never counted.
const grownThinking = `${THINKING.slice(0, 4000)}REVISED THINKING${THINKING.slice(4000)}`
const reasoned = await one.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: rows(changedPayload, grownThinking, ["a.ts"]) })
check(
  "a change inside a reasoning part is drift",
  reasoned.ok === true && reasoned.verb === "sync" && reasoned.rewrite?.changed === 1,
  `changed=${reasoned.rewrite?.changed}`,
)
check(
  "reasoning is counted in the token accounting",
  typeof reasoned.tokens === "number" && reasoned.tokens > beyond.tokens,
  `tokens ${beyond.tokens} -> ${reasoned.tokens}`,
)

// Same number of attachments, different attachment: the old `[files: 1]` note could
// not tell these apart.
const swapped = await one.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: rows(changedPayload, grownThinking, ["b.ts"]) })
check(
  "swapping one attachment for another at equal count is drift",
  swapped.ok === true && swapped.verb === "sync" && swapped.rewrite?.changed === 1,
  `changed=${swapped.rewrite?.changed}`,
)

const settled = await one.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: rows(changedPayload, grownThinking, ["b.ts"]) })
check("the settled rows are not drift again", settled.ok === true && settled.verb === "sync" && !settled.rewrite, `rewrite=${JSON.stringify(settled.rewrite ?? null)}`)

await one.stop()

// The provider receives the tool result whole, so budgeting has to measure the whole
// row. Measuring the display rendering instead would clip at 4 000 characters and bill
// a 40 000-character output as a 4 000-character one, which is how a request that is
// already past the window gets reported `safe`.
const BUDGET = "ses_lossless_budget"
const BIG = "B".repeat(80_000)
const big = daemon()
const bigTokens = (await big.call({ version: 2, verb: "sync", session: BUDGET, limit: LIMIT, rows: rows(BIG, THINKING, ["a.ts"]) })).tokens
await big.stop()
const small = daemon()
const smallTokens = (await small.call({ version: 2, verb: "sync", session: BUDGET, limit: LIMIT, rows: rows(LONG, THINKING, ["a.ts"]) })).tokens
await small.stop()
// The threshold sits below the chars/4 expectation (~18 500 for 74 000 extra
// characters) so the check tolerates a rounding change in the estimator and still
// fails loudly if one is introduced that bills the displayed clip.
check(
  "a tool result past the display cap is billed in full",
  typeof bigTokens === "number" && bigTokens - smallTokens > 16_000,
  `tokens ${smallTokens} -> ${bigTokens} (a 4 000-character clip would show no difference)`,
)

// A part the renderer does not know still reaches the provider, so billing it as
// nothing would report `safe` for a request the provider refuses.
const ODD = "O".repeat(80_000)
const oddRow = {
  id: "msg_odd",
  type: "assistant",
  raw: { type: "assistant", content: [{ type: "image", source: { data: ODD } }] },
}
const odd = daemon()
const oddTokens = (await odd.call({ version: 2, verb: "sync", session: "ses_lossless_odd", limit: LIMIT, rows: [userRow, oddRow] })).tokens
await odd.stop()
const plain = daemon()
const plainTokens = (await plain.call({ version: 2, verb: "sync", session: "ses_lossless_odd", limit: LIMIT, rows: [userRow, { id: "msg_odd", type: "assistant", raw: { type: "assistant", content: [] } }] })).tokens
await plain.stop()
check(
  "a part the renderer does not know is still billed",
  typeof oddTokens === "number" && oddTokens - plainTokens > 16_000,
  `tokens ${plainTokens} -> ${oddTokens} (an unrendered part must not cost zero)`,
)

rmSync(dir, { recursive: true, force: true })
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
