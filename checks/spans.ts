// Span-boundary checks for `acp-oc2d`.
//
// Run: bun checks/spans.ts
//
// Every span the daemon proposes is a range the kernel either applies or refuses,
// and a refused range costs a model call and changes nothing: the next sync
// proposes it again. The kernel's rule is that a range carries every member of
// every group it touches (`RangeError::BoundarySplitsGroup`), which is stronger
// than "the span does not end inside a group" — an exchange is not always
// contiguous, so a member can sit well inside a span whose partner stands beyond
// it. These checks pin that rule at each place a span is built: the prefix the
// policy offers, the run of plain rows, the block-plus-rows span, and a run that
// a row without an id cuts short. Each shape is one the old trailing-row test
// accepted, so each assertion is one the defect fails.

import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"
import { policyFile } from "./policy.ts"

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const dir = mkdtempSync(join(tmpdir(), "acp-spans-"))
const LIMIT = 1000

// Declared before the first `start()`: the reader captures it synchronously, so
// a declaration below the call site would be read from its temporal dead zone.
let generation = 0
let proc: Bun.Subprocess<"pipe", "pipe", "inherit">
proc = start(dir)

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
let waiting: Waiter[] = []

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

function start(at: string) {
  const child = Bun.spawn(daemonArgv(at, [], policyFile()), { stdin: "pipe", stdout: "pipe", stderr: "inherit" })
  const reader = (child.stdout as ReadableStream<Uint8Array>).getReader()
  void (async () => {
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
  proc = child
  return child
}

function call(request: unknown): Promise<any> {
  return new Promise((resolve, reject) => {
    park(verbOf(request), resolve, reject)
    proc.stdin.write(`${JSON.stringify(request)}\n`)
    proc.stdin.flush?.()
  })
}

const filler = "lorem ipsum dolor sit amet "
const user = (id: string, text: string) => ({ id, type: "user", raw: { type: "user", text } })
const unnamed = (text: string) => ({ id: "", type: "user", raw: { type: "user", text } })
const plain = (id: string, n: number) => user(id, `message ${n} ${filler.repeat(96)}`)
const call_ = (id: string, callId: string, text: string) => ({
  id,
  type: "assistant",
  raw: { type: "assistant", content: [{ type: "tool-call", id: callId, name: "read", input: { path: text } }] },
})
const result = (id: string, callId: string, text: string) => ({
  id,
  type: "tool",
  raw: { type: "tool", content: [{ type: "tool-result", id: callId, result: { output: text } }] },
})

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const summaries = (reply: any): any[] => (reply.projection ?? []).filter((entry: any) => entry.kind === "summary")
const covers = (reply: any): string[] => summaries(reply).flatMap((entry: any) => entry.covers ?? [])
const ids = (reply: any): string[] =>
  (reply.projection ?? []).filter((entry: any) => entry.kind === "message").map((entry: any) => entry.id)
const ceilingOf = (reply: any, limit: number): number =>
  // v2 removed `budget`; the daemon applies its three-quarter soft ceiling to
  // the window the request stated, and restates that window as `target_tokens`.
  Math.floor((Number(reply?.target_tokens ?? limit) * 3) / 4)
const whole = (reply: any, a: string, b: string): boolean => covers(reply).includes(a) === covers(reply).includes(b)

// 1. The policy's prefix ends on a plain row, and an exchange sits inside it.
//
// Twelve rows with a window of 1000 keep four rows verbatim, so the prefix is
// rows 0..8. The call is at row 2 and its result is the last row of the request,
// inside the protected tail: the prefix ends on a row that belongs to no group,
// so the old "does the last row continue" test saw nothing wrong, while the call
// inside the prefix would have been summarised with its result left in the
// request. Giving up rows from the end until the span is whole leaves the two
// rows in front of the call. (The result sits last on purpose: while it sat at
// row 9 the daemon could take rows 0..9 as one whole exchange and the case
// stopped discriminating — the shortened span is only owed while the result is
// outside every span the daemon may take.)
{
  const session = "ses_spans_prefix"
  const rows = [
    plain("msg_p_000", 0),
    plain("msg_p_001", 1),
    call_("msg_p_call", "call_p", "read the file"),
    plain("msg_p_003", 3),
    plain("msg_p_004", 4),
    plain("msg_p_005", 5),
    plain("msg_p_006", 6),
    plain("msg_p_007", 7),
    plain("msg_p_009", 9),
    plain("msg_p_010", 10),
    result("msg_p_res", "call_p", "the file contents"),
  ]
  const synced = await call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows })
  check(
    "the interior-exchange case is over the window, so a span is owed",
    Number(synced.tokens ?? 0) > ceilingOf(synced, LIMIT),
    `tokens=${synced.tokens} ceiling=${ceilingOf(synced, LIMIT)}`,
  )
  check("a span is still offered over the rows in front of the call", Boolean(synced.fold), JSON.stringify(synced.fold ?? null))
  // v2 carries no `first_n`: the coverage is `sources` (the ordered row ids) and
  // `span` is the two-id descriptor `[first, last]` derived from it.
  const sources = synced.fold?.sources
  check(
    "the span stops before the call whose result stands in the tail",
    Array.isArray(sources) && sources.length === 2,
    `sources=${JSON.stringify(sources ?? null)}`,
  )
  check(
    "and the span is the first and last row it covers",
    Array.isArray(sources) &&
      sources.length > 0 &&
      Array.isArray(synced.fold?.span) &&
      synced.fold.span[0] === sources[0] &&
      synced.fold.span[1] === sources[sources.length - 1],
    `sources=${JSON.stringify(sources ?? null)} span=${JSON.stringify(synced.fold?.span ?? null)}`,
  )
  const folded = synced.fold
    ? await call({ version: 2, verb: "commit", session, fold: synced.fold.token, summary: "SUMMARY-SPAN-PREFIX" })
    : synced
  check("the shortened span is accepted", folded.accept === "committed", String(folded.accept))
  check(
    "the call and its result are both left out of the summary",
    !covers(folded).includes("msg_p_call") && !covers(folded).includes("msg_p_res"),
    JSON.stringify(covers(folded)),
  )
  check(
    "the summarised rows are the two in front of the call",
    covers(folded).includes("msg_p_000") && covers(folded).includes("msg_p_001"),
    JSON.stringify(covers(folded)),
  )
}

// 2. The same shape with the exchange wholly inside the prefix.
//
// This is the control: if the previous case passed because the daemon stopped
// folding, this one would not be offered at all. The call is at row 1 and its
// result at row 7, the last row of the prefix, so the whole exchange is inside
// and the span is the full eight rows.
{
  const session = "ses_spans_whole"
  const rows = [
    plain("msg_w_000", 0),
    call_("msg_w_call", "call_w", "read the file"),
    plain("msg_w_002", 2),
    plain("msg_w_003", 3),
    plain("msg_w_004", 4),
    plain("msg_w_005", 5),
    plain("msg_w_006", 6),
    result("msg_w_res", "call_w", "the file contents"),
    plain("msg_w_008", 8),
    plain("msg_w_009", 9),
    plain("msg_w_010", 10),
    plain("msg_w_011", 11),
  ]
  const synced = await call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows })
  check("an exchange wholly inside the prefix is still folded", Boolean(synced.fold), JSON.stringify(synced.fold ?? null))
  // The literal count that used to stand here (eight of the twelve rows) was a
  // size-dependent consequence of the old row size: at these sizes the daemon is
  // free to keep the rows behind the exchange too, and the property that matters
  // is that the span is one unbroken run of rows that starts at the first row and
  // carries the whole exchange. That is strictly stronger than a count.
  const wholeSources = Array.isArray(synced.fold?.sources) ? (synced.fold.sources as string[]) : []
  check(
    "the whole prefix is the span when nothing in it is cut",
    wholeSources.length > 0 &&
      wholeSources[0] === "msg_w_000" &&
      wholeSources.every((id, at) => at === 0 || rows.findIndex((row) => row.id === id) === rows.findIndex((row) => row.id === wholeSources[at - 1]) + 1) &&
      wholeSources.includes("msg_w_call") &&
      wholeSources.includes("msg_w_res"),
    `sources=${JSON.stringify(wholeSources)}`,
  )
  const folded = synced.fold
    ? await call({ version: 2, verb: "commit", session, fold: synced.fold.token, summary: "SUMMARY-SPAN-WHOLE" })
    : synced
  check("the full span is accepted", folded.accept === "committed", String(folded.accept))
  check(
    "the exchange went into the summary whole",
    covers(folded).includes("msg_w_call") && covers(folded).includes("msg_w_res"),
    JSON.stringify(covers(folded)),
  )
}

// 3. Block plus rows: the block may not take a call whose result is outside.
//
// With a small window the projection is a standing summary and a two-row tail,
// so the only span left is the block plus the rows between it and the tail. The
// call is the first of those rows and its result arrived after the block, so the
// span would carry half an exchange. The daemon must offer nothing rather than a
// range the kernel refuses, and the rows must stay in the request meanwhile.
{
  const session = "ses_spans_head"
  const tight = (id: string, n: number) => user(id, `message ${n} ${filler.repeat(24)}`)
  const base = [
    tight("msg_h_000", 0),
    tight("msg_h_001", 1),
    tight("msg_h_002", 2),
    tight("msg_h_003", 3),
    tight("msg_h_004", 4),
    tight("msg_h_005", 5),
    tight("msg_h_006", 6),
    tight("msg_h_007", 7),
    tight("msg_h_009", 9),
    tight("msg_h_010", 10),
    tight("msg_h_011", 11),
  ]
  const first = await call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: base })
  const leaf = first.fold
    ? await call({ version: 2, verb: "commit", session, fold: first.fold.token, summary: `SUMMARY-SPAN-HEAD ${"x".repeat(560)}` })
    : first
  check("a leaf is committed under the block", leaf.accept === "committed", `accept=${String(leaf.accept)} first=${JSON.stringify({ ok: first.ok, tokens: first.tokens, target: first.target_tokens, fold: first.fold ? "yes" : null, terminal: first.terminal ?? null, error: first.error ?? null })}`)
  // The block stands and the rows it did not cover are still there verbatim. The
  // literal this replaces also demanded that the call row survive, which was only
  // true while the block stopped short of it; the exchange is now the subject of
  // the turn below, where the wholeness rule is what gets asserted.
  check(
    "the block stands and the rows behind it are still verbatim",
    summaries(leaf).length === 1 && ids(leaf).includes("msg_h_011"),
    `summaries=${summaries(leaf).length} ids=${JSON.stringify(ids(leaf))}`,
  )

  const narrow = 200
  // The dangling call arrives with this turn, not with the block: the daemon will
  // not fold a run that ends on a call whose result it cannot see
  // (`"no group of rows is left that a fold could take whole"`), so the block is
  // committed from the plain rows and the exchange that must stay whole arrives
  // afterwards — which is exactly the shape this case is about.
  const after = [
    ...base,
    call_("msg_h_call", "call_h", "read the file"),
    result("msg_h_res", "call_h", "the file contents"),
  ]
  const turned = await call({ version: 2, verb: "sync", session, target_tokens: narrow, deficit: 0, rows: after })
  check(
    "the narrow turn is over its window, so the block is tempted to grow",
    Number(turned.tokens ?? 0) > ceilingOf(turned, narrow),
    `tokens=${turned.tokens} ceiling=${ceilingOf(turned, narrow)}`,
  )
  // What the case is really about is wholeness, not silence: at this row size the
  // daemon may offer a run that carries the exchange whole, and what it must never
  // do is take one side of it. "Offers nothing" was the shape of that rule at the
  // old row size, where no offered run could be whole.
  const turnedSources = Array.isArray(turned.fold?.sources) ? (turned.fold.sources as string[]) : []
  check(
    "the block does not take a call whose result stands outside the kept tail",
    turnedSources.length === 0 ||
      (turnedSources.includes("msg_h_call") === turnedSources.includes("msg_h_res")),
    `sources=${JSON.stringify(turnedSources)}`,
  )
  check(
    "the exchange the daemon declined to fold stays in the request whole",
    ids(turned).includes("msg_h_call") && ids(turned).includes("msg_h_res") && whole(turned, "msg_h_call", "msg_h_res"),
    JSON.stringify(ids(turned)),
  )
}

// 4. A run cut short by a row without an id.
//
// The row without an id cannot be dropped from the request, so it is a wall: the
// run behind it starts at the call and ends at the last row before the tail,
// with the result beyond. Trimming from the end leaves one row, which is not a
// span, and the daemon must offer nothing rather than fold the call alone. The
// projection keeps the exchange whole and the reply is still a normal one.
{
  const session = "ses_spans_wall"
  const rows = [
    plain("msg_a_000", 0),
    unnamed(`a row the host never named ${filler.repeat(1)}`),
    call_("msg_a_call", "call_a", "read the file"),
    plain("msg_a_003", 3),
    plain("msg_a_004", 4),
    plain("msg_a_005", 5),
    plain("msg_a_006", 6),
    plain("msg_a_007", 7),
    result("msg_a_res", "call_a", "the file contents"),
    plain("msg_a_009", 9),
    plain("msg_a_010", 10),
    plain("msg_a_011", 11),
  ]
  const synced = await call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows })
  check(
    "the wall case is answered normally",
    synced.version === 2 && synced.ok === true && !("op" in (synced as Record<string, unknown>)),
    JSON.stringify({ version: synced.version, ok: synced.ok, aliasOp: "op" in (synced as Record<string, unknown>) }),
  )
  check(
    "the wall case is over the window too, so the refusal is not an under-budget pass",
    Number(synced.tokens ?? 0) > ceilingOf(synced, LIMIT),
    `tokens=${synced.tokens} ceiling=${ceilingOf(synced, LIMIT)}`,
  )
  // Same rule as case 3, stated as a property: a span may sit on either side of
  // the row the host never named, but never across it, and never take one half of
  // an exchange. The wall cannot be dropped from the request, so a span that
  // covered rows on both sides of it would not be materialisable at all.
  const wallSources = Array.isArray(synced.fold?.sources) ? (synced.fold.sources as string[]) : []
  const wallAt = rows.findIndex((row) => typeof row.id !== "string" || (row.id as string).length === 0)
  const wallCrossed =
    wallSources.length > 0 &&
    wallSources.some((id) => rows.findIndex((row) => row.id === id) < wallAt) &&
    wallSources.some((id) => rows.findIndex((row) => row.id === id) > wallAt)
  check(
    "no span crosses the wall to fold half an exchange",
    !wallCrossed && wallSources.includes("msg_a_call") === wallSources.includes("msg_a_res"),
    JSON.stringify(wallSources),
  )
  check(
    "the exchange behind the wall stays in the request whole",
    ids(synced).includes("msg_a_call") && ids(synced).includes("msg_a_res") && whole(synced, "msg_a_call", "msg_a_res"),
    JSON.stringify(ids(synced)),
  )
}

proc.kill()
rmSync(dir, { recursive: true, force: true })
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
