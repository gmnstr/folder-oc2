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

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const dir = mkdtempSync(join(tmpdir(), "acp-spans-"))
const LIMIT = 1000

let proc: any
proc = start(dir)

let buffer = ""
let waiting: ((value: any) => void)[] = []
const decoder = new TextDecoder()

function start(at: string) {
  const child = Bun.spawn([BIN, at], { stdin: "pipe", stdout: "pipe", stderr: "inherit" })
  const reader = (child.stdout as ReadableStream<Uint8Array>).getReader()
  void (async () => {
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
  proc = child
  return child
}

function call(request: unknown): Promise<any> {
  return new Promise((resolve) => {
    waiting.push(resolve)
    ;(proc.stdin as any).write(`${JSON.stringify(request)}\n`)
    ;(proc.stdin as any).flush?.()
  })
}

const filler = "lorem ipsum dolor sit amet "
const user = (id: string, text: string) => ({ id, type: "user", raw: { type: "user", text } })
const unnamed = (text: string) => ({ id: "", type: "user", raw: { type: "user", text } })
const plain = (id: string, n: number) => user(id, `message ${n} ${filler.repeat(12)}`)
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
  Number(reply?.budget?.ceiling ?? Math.floor((limit * 3) / 4))
const whole = (reply: any, a: string, b: string): boolean => covers(reply).includes(a) === covers(reply).includes(b)

// 1. The policy's prefix ends on a plain row, and an exchange sits inside it.
//
// Twelve rows with a window of 1000 keep four rows verbatim, so the prefix is
// rows 0..7. The call is at row 2 and its result at row 9: the prefix ends on a
// row that belongs to no group, so the old "does the last row continue" test saw
// nothing wrong, while the call inside the prefix would have been summarised
// with its result left in the request. Giving up rows from the end until the
// span is whole leaves the two rows in front of the call.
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
    result("msg_p_res", "call_p", "the file contents"),
    plain("msg_p_009", 9),
    plain("msg_p_010", 10),
    plain("msg_p_011", 11),
  ]
  const synced = await call({ op: "sync", session, limit: LIMIT, rows })
  check(
    "the interior-exchange case is over the window, so a span is owed",
    Number(synced.tokens ?? 0) > ceilingOf(synced, LIMIT),
    `tokens=${synced.tokens} ceiling=${ceilingOf(synced, LIMIT)}`,
  )
  check("a span is still offered over the rows in front of the call", Boolean(synced.fold), JSON.stringify(synced.fold ?? null))
  check(
    "the span stops before the call whose result stands in the tail",
    Number(synced.fold?.first_n ?? -1) === 2,
    `first_n=${synced.fold?.first_n}`,
  )
  const folded = synced.fold
    ? await call({ op: "commit", session, fold: synced.fold.id, summary: "SUMMARY-SPAN-PREFIX" })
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
  const synced = await call({ op: "sync", session, limit: LIMIT, rows })
  check("an exchange wholly inside the prefix is still folded", Boolean(synced.fold), JSON.stringify(synced.fold ?? null))
  check(
    "the whole prefix is the span when nothing in it is cut",
    Number(synced.fold?.first_n ?? -1) === 8,
    `first_n=${synced.fold?.first_n}`,
  )
  const folded = synced.fold
    ? await call({ op: "commit", session, fold: synced.fold.id, summary: "SUMMARY-SPAN-WHOLE" })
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
  const base = [
    plain("msg_h_000", 0),
    plain("msg_h_001", 1),
    plain("msg_h_002", 2),
    plain("msg_h_003", 3),
    plain("msg_h_004", 4),
    plain("msg_h_005", 5),
    plain("msg_h_006", 6),
    plain("msg_h_007", 7),
    call_("msg_h_call", "call_h", "read the file"),
    plain("msg_h_009", 9),
    plain("msg_h_010", 10),
    plain("msg_h_011", 11),
  ]
  const first = await call({ op: "sync", session, limit: LIMIT, rows: base })
  const leaf = first.fold
    ? await call({ op: "commit", session, fold: first.fold.id, summary: `SUMMARY-SPAN-HEAD ${"x".repeat(560)}` })
    : first
  check("a leaf is committed under the block", leaf.accept === "committed", String(leaf.accept))
  check(
    "the block stands and the call is still verbatim",
    summaries(leaf).length === 1 && ids(leaf).includes("msg_h_call"),
    `summaries=${summaries(leaf).length} ids=${JSON.stringify(ids(leaf))}`,
  )

  const narrow = 200
  const after = [...base, result("msg_h_res", "call_h", "the file contents")]
  const turned = await call({ op: "sync", session, limit: narrow, rows: after })
  check(
    "the narrow turn is over its window, so the block is tempted to grow",
    Number(turned.tokens ?? 0) > ceilingOf(turned, narrow),
    `tokens=${turned.tokens} ceiling=${ceilingOf(turned, narrow)}`,
  )
  check(
    "the block does not take a call whose result stands outside the kept tail",
    turned.fold === null || turned.fold === undefined,
    JSON.stringify(turned.fold ?? null),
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
  const synced = await call({ op: "sync", session, limit: LIMIT, rows })
  check("the wall case is answered normally", synced.op === "ok", String(synced.op))
  check(
    "the wall case is over the window too, so the refusal is not an under-budget pass",
    Number(synced.tokens ?? 0) > ceilingOf(synced, LIMIT),
    `tokens=${synced.tokens} ceiling=${ceilingOf(synced, LIMIT)}`,
  )
  check(
    "no span crosses the wall to fold half an exchange",
    synced.fold === null || synced.fold === undefined,
    JSON.stringify(synced.fold ?? null),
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
