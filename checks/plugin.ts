// Projection-materialisation checks for the OpenCode shim.
//
// Run: bun checks/plugin.ts
//
// The daemon answers with an ordered projection, and the shim turns it into the
// request. That step decides three things the daemon cannot check for it: where a
// summary stands, which unnamed rows keep their place, and whether a tool result
// could survive without its call. A mistake in any of them changes the request
// silently — a summary hoisted to the head reads as standing instruction, a notice
// dropped at the wrong offset shifts every later row, and an orphaned result is
// refused by the provider outright.
//
// This check drives `applyProjection` directly: it needs no backend and no
// OpenCode runtime, which is why the function lives in `plugin/projection.ts`.

import { applyProjection } from "../plugin/projection"

type Message = Parameters<typeof applyProjection>[0][number]
type Entry = Parameters<typeof applyProjection>[1][number]

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const user = (id: string, text: string): Message => ({
  id,
  role: "user",
  content: [{ type: "text", text }],
})
const assistant = (id: string, call: string, path: string): Message => ({
  id,
  role: "assistant",
  content: [{ type: "tool-call", id: call, name: "read", input: { path } }],
})
const notice = (text: string): Message => ({ role: "user", content: [{ type: "text", text }] })
const result = (call: string, output: string): Message => ({
  role: "tool",
  content: [{ type: "tool-result", id: call, result: { output } }],
})
const message = (id: string): Entry => ({ kind: "message", id })
const summary = (text: string, covers: string[], block = 1): Entry => ({
  kind: "summary",
  block,
  text,
  covers,
})

// 1. A summary stands where its rows stood, not at the head.
{
  const rows = [user("m1", "one"), user("m2", "two"), user("m3", "three"), user("m4", "four")]
  const out = applyProjection(rows, [message("m1"), summary("SUM", ["m2", "m3"]), message("m4")])
  check("a summary lands between the rows that frame it", out.length === 3, `length ${out.length}`)
  check(
    "the rows before it stay before it",
    (out[0]?.content?.[0] as any)?.text === "one",
    JSON.stringify((out[0]?.content?.[0] as any)?.text),
  )
  check(
    "the summary takes the position its rows held",
    (out[1]?.content?.[0] as any)?.text === "SUM",
    JSON.stringify((out[1]?.content?.[0] as any)?.text),
  )
  check(
    "a summary is a user message",
    out[1]?.role === "user",
    String(out[1]?.role),
  )
  check(
    "the rows after it stay after it",
    (out[2]?.content?.[0] as any)?.text === "four",
    JSON.stringify((out[2]?.content?.[0] as any)?.text),
  )
  check(
    "the covered rows are not sent twice",
    out.filter((row) => ["two", "three"].includes(String((row.content?.[0] as any)?.text))).length === 0,
  )
}

// 2. A row the projection does not mention is not sent.
{
  const rows = [user("m1", "one"), user("m2", "two"), user("m3", "three")]
  const out = applyProjection(rows, [message("m1"), message("m3")])
  check("an unnamed row is dropped", out.length === 2, `length ${out.length}`)
  check(
    "the named rows keep their order",
    out.map((row) => row.id).join(",") === "m1,m3",
    out.map((row) => row.id).join(","),
  )
}

// 3. Id-less rows keep their place, in order, one empty entry each.
{
  const rows = [user("m1", "one"), notice("checkpoint"), result("call_1", "file"), user("m2", "two")]
  const out = applyProjection(rows, [
    message("m1"),
    message(""),
    message(""),
    message("m2"),
  ])
  check("id-less rows are carried in order", out.length === 4, `length ${out.length}`)
  check(
    "the first empty entry takes the first id-less row",
    out[1]?.role === "user" && (out[1]?.content?.[0] as any)?.text === "checkpoint",
    JSON.stringify(out[1]?.content?.[0]),
  )
  check(
    "the second empty entry takes the second",
    out[2]?.role === "tool",
    String(out[2]?.role),
  )
}

// 4. No projection means no change: the shim hands the request back as it arrived.
{
  const rows = [user("m1", "one"), notice("checkpoint")]
  const out = applyProjection(rows, [])
  check("an empty projection leaves the request alone", out === (rows as unknown), String(out.length))
}

// 5. A result whose call did not survive is a request the provider refuses, so the
//    whole projection is refused and the original request goes out instead.
{
  const rows = [user("m1", "one"), assistant("m2", "call_1", "a.ts"), result("call_1", "file")]
  const out = applyProjection(rows, [message("m1"), message("")])
  check(
    "an orphaned result refuses the projection",
    out === (rows as unknown),
    `length ${out.length}`,
  )
  check("the refusal keeps the call and the result", out.length === 3, `length ${out.length}`)
}

// 6. A result whose owner a summary stands for is replaced on purpose: the result
//    goes with its call and the projection stands.
{
  const rows = [user("m1", "one"), assistant("m2", "call_1", "a.ts"), result("call_1", "file")]
  const out = applyProjection(rows, [summary("SUM", ["m2"]), message("")])
  check("a covered owner does not orphan its result", out.length === 1, `length ${out.length}`)
  check(
    "the result does not outlive its call",
    out.every((row) => row.role !== "tool"),
    out.map((row) => row.role).join(","),
  )
  check(
    "the summary is what remains",
    (out[0]?.content?.[0] as any)?.text === "SUM",
    JSON.stringify((out[0]?.content?.[0] as any)?.text),
  )
}

// 7. Blank summary text is a position, not a message: it is not sent and it does
//    not shift the rows around it.
{
  const rows = [user("m1", "one"), user("m2", "two")]
  const out = applyProjection(rows, [summary("   ", ["m1"]), message("m2")])
  check("a blank summary is not sent", out.length === 1, `length ${out.length}`)
  check("the row after it is still there", out[0]?.id === "m2", String(out[0]?.id))
}

// 8. A projection that would send nothing is not a request: the original stands.
{
  const rows = [user("m1", "one"), user("m2", "two")]
  const out = applyProjection(rows, [{ kind: "message", id: "" }])
  check("a projection that names nothing sent keeps the request", out === (rows as unknown), `length ${out.length}`)
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
