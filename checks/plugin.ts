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
const summary = (text: string, covers: string[], block = 1, at = covers[0]): Entry => ({
  kind: "summary",
  block,
  text,
  at,
  covers,
});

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

// 3. Id-less rows keep the place they arrived in. The projection can only name
//    rows, and an id-less message never was one, so it is carried — dropping it
//    would change the input on a guess.
{
  const rows = [user("m1", "one"), notice("checkpoint"), result("call_1", "file"), user("m2", "two")]
  const out = applyProjection(rows, [message("m1"), message("m2")])
  check("id-less rows are carried", out.length === 4, `length ${out.length}`)
  check(
    "the first keeps its place behind the row it followed",
    (out[1]?.content?.[0] as any)?.text === "checkpoint",
    JSON.stringify(out[1]?.content?.[0]),
  )
  check("the second keeps its place before the last row", out[2]?.role === "tool", String(out[2]?.role))
  check("the pair is not reordered", out[3]?.id === "m2", String(out[3]?.id))
}

// 3b. A summary lands in the leading summary zone (`at: 0`), ahead of unfolded
//     rows and id-less notices, so carried id-less rows follow it in arrival order.
{
  const rows = [notice("before"), user("m1", "one"), notice("after")]
  const out = applyProjection(rows, [summary("SUM", ["m1"])])
  check("all three entries survive in the rendered output", out.length === 3, `length ${out.length}`)
  check(
    "the summary lands in the leading summary zone ahead of the carried rows",
    (out[0]?.content?.[0] as any)?.text === "SUM" &&
      (out[1]?.content?.[0] as any)?.text === "before" &&
      (out[2]?.content?.[0] as any)?.text === "after",
    out.map((row) => String((row.content?.[0] as any)?.text)).join(","),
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
  const out = applyProjection(rows, [message("m1")])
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
  const out = applyProjection(rows, [summary("SUM", ["m2"])])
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

// 7. Blank summary text is not a summary: the rows it covers would vanish without
//    a trace, so the projection is refused and the request goes out as it arrived.
{
  const rows = [user("m1", "one"), user("m2", "two")]
  const out = applyProjection(rows, [summary("   ", ["m1"]), message("m2")])
  check("a blank summary refuses the projection", out === (rows as unknown), `length ${out.length}`)
  check("neither row is lost to it", out.map((m) => m.id).join(",") === "m1,m2", out.map((m) => m.id).join(","))
}

// 8. An entry naming a row this request does not carry is a projection half of
//    which cannot be materialised: refuse it whole rather than send the half.
{
  const rows = [user("m1", "one"), user("m2", "two")]
  const out = applyProjection(rows, [message("m1"), message("msg_gone")])
  check(
    "an unknown id refuses the projection",
    out === (rows as unknown),
    `length ${out.length}`,
  )
}

// 9. An empty id names nothing at all — the positional channel the old projection
//    used is gone, and an empty id is a projection this adapter cannot serve.
{
  const rows = [user("m1", "one"), notice("checkpoint")]
  const out = applyProjection(rows, [message("m1"), message("")])
  check("an empty id refuses the projection", out === (rows as unknown), `length ${out.length}`)
}

// 10. A projection that would send nothing is not a request: the original stands.
{
  const rows = [user("m1", "one"), user("m2", "two")]
  const out = applyProjection(rows, [])
  check("a projection that names nothing sent keeps the request", out === (rows as unknown), `length ${out.length}`)
}

// 11. Ambiguity fails closed: an id the request carries twice is a position the
// projection did not give, so the whole projection is refused rather than served
// by guessing which copy was meant.
{
  const rows = [user("m1", "one"), user("m1", "another one"), user("m2", "two")]
  const out = applyProjection(rows, [message("m1"), message("m2")])
  check("an id the request carries twice refuses the projection", out === (rows as unknown), `length ${out.length}`)

  const unique = applyProjection(rows.slice(0, 1).concat(rows.slice(2)), [message("m1"), message("m2")])
  check("the same projection is served when the id is unique", unique.length === 2, `length ${unique.length}`)
}

// 12. An unnamed row is carried, never addressed: the projection cannot name it,
// so omitting it from the entries keeps it right after the leading summary zone.
{
  const rows = [user("m1", "one"), notice("checkpoint"), user("m2", "two")]
  const out = applyProjection(rows, [summary("OLD", ["m1"]), summary("SUM", ["m2"])])
  check("an unnamed row is not removed by naming its neighbours", out.length === 3, `length ${out.length}`)
  check(
    "it follows the leading summary zone",
    out[0]?.content?.[0]?.text === "OLD" &&
      out[1]?.content?.[0]?.text === "SUM" &&
      out[2]?.content?.[0]?.text === "checkpoint",
    JSON.stringify(out),
  )
}

// 13. A blank summary would drop the rows it covers without naming them: the
// kernel refuses one at commit, so a blank entry means the wire is already
// broken. Refuse the projection rather than lose the rows silently.
{
  const rows = [user("m1", "one"), user("m2", "two"), user("m3", "three")]
  const out = applyProjection(rows, [summary("   ", ["m1", "m2"]), message("m3")])
  check("a blank summary refuses the projection", out === (rows as unknown), `length ${out.length}`)
  check("the rows it covered are still there", out.map((m) => m.content?.[0]?.text).join(",") === "one,two,three")
}

// 14. A summary stands at the block's first covered row. That row must be in the
// request: if it is not, the true anchor is somewhere the request cannot show and
// anchoring on a later row would move id-less material across the summary. A later
// cover may be absent — a lowered checkpoint arrives without an id and cannot be
// attributed — and the summary still stands where its first row stood.
{
  const rows = [user("m1", "one"), notice("checkpoint"), user("m2", "two"), user("m3", "three")]
  const all = applyProjection(rows, [summary("OLD", ["m1", "m2"]), message("m3")])
  check("a summary whose rows are all carried is served", all.length === 3, `length ${all.length}`)
  check("the id-less row stays inside its range", all[1]?.content?.[0]?.text === "checkpoint", JSON.stringify(all[1]))

  const missingTail = applyProjection(rows, [summary("OLD", ["m1", "gone"]), message("m3")])
  check("a missing later cover still serves the summary", missingTail.length === 3, `length ${missingTail.length}`)
  check("it stands at the first row this request carries", missingTail[0]?.content?.[0]?.text === "OLD", JSON.stringify(missingTail[0]))

  const missingHead = applyProjection(rows, [summary("OLD", ["gone", "m2"]), message("m3")])
  check("a missing earliest cover refuses the projection", missingHead === (rows as unknown), `length ${missingHead.length}`)

  const noCovers = applyProjection(rows, [summary("OLD", []), message("m3")])
  check("a summary with no rows at all refuses the projection", noCovers === (rows as unknown), `length ${noCovers.length}`)

  // Under the leading summary zone rule, summaries placed ahead of any
  // unfolded row land at `at: 0` in front of id-less notices and unfolded rows,
  // regardless of which covered row `at` names (while `at` must still belong to
  // `covers`).
  const later = applyProjection(rows, [summary("OLD", ["m1", "m2", "m3"], 1, "m2"), message("m3")])
  check("the summary stands at the row it names", later.length === 3, `length ${later.length}`)
  check(
    "it lands in the leading summary zone ahead of id-less notices and unfolded rows",
    (later[0] as Message | undefined)?.content?.[0]?.text === "OLD" &&
      (later[1] as Message | undefined)?.content?.[0]?.text === "checkpoint" &&
      (later[2] as Message | undefined)?.id === "m3",
    JSON.stringify(later),
  )
  const earlier = applyProjection(rows, [summary("OLD", ["m1", "m2", "m3"], 1, "m1"), message("m3")])
  check(
    "the same covers placed at the earlier row move the summary in front of it",
    (earlier[0] as Message | undefined)?.content?.[0]?.text === "OLD",
    JSON.stringify(earlier),
  )

  const unstated = applyProjection(rows, [
    { kind: "summary", block: 1, text: "OLD", covers: ["m1", "m2"] } as Entry,
    message("m3"),
  ])
  check("a summary that does not name its position is refused", unstated === (rows as unknown), `length ${unstated.length}`)

  // The anchors must climb. A projection that names rows out of order, or names
  // one position twice, cannot say which side an unnamed row falls on — and the
  // unnamed rows are placed from these anchors, so a bad one is refused rather
  // than guessed around.
  const backwards = applyProjection(rows, [message("m3"), message("m1")])
  check("a projection that names rows out of order is refused", backwards === (rows as unknown), `length ${backwards.length}`)
  const doubled = applyProjection(rows, [
    summary("A", ["m1"], 1, "m1"),
    summary("B", ["m2"], 2, "m2"),
    summary("C", ["m1"], 3, "m1"),
  ])
  check("two entries at one position are refused", doubled === (rows as unknown), `length ${doubled.length}`)

  // A summary may only stand at a row it says it replaced: anything else would
  // place it at a row that is still in the request — the same span described twice.
  const elsewhere = applyProjection(rows, [summary("OLD", ["m1", "m3"], 1, "m2"), message("m3")])
  check("an anchor outside its own covers is refused", elsewhere === (rows as unknown), `length ${elsewhere.length}`)

  // A duplicated id is an ambiguous position, not a name: `at` would have to mean
  // one of two copies and the shim has no way to say which.
  const twins = [user("t1", "one"), user("t1", "again"), user("t2", "two")]
  const ambiguous = applyProjection(twins, [summary("OLD", ["t1"], 1, "t1"), message("t2")])
  check("an anchor the request carries twice is refused", ambiguous === (twins as unknown), `length ${ambiguous.length}`)
}

// 15. The orphan rule is about the result, not about whether the row had a name.
// A named tool row whose call was dropped leaves the provider the same broken
// request an id-less one does, and a row carrying two results is two chances to
// leave one behind.
{
  const namedResult = (id: string, calls: string[]): Message => ({
    id,
    role: "tool",
    content: calls.map((call) => ({ type: "tool-result" as const, id: call, result: { output: "x" } })),
  })
  const rows = [user("m1", "one"), assistant("m2", "call_1", "a.ts"), namedResult("m4", ["call_1"])]

  const orphan = applyProjection(rows, [message("m1"), message("m4")])
  check("a named result whose call was dropped refuses the projection", orphan === (rows as unknown), `length ${orphan.length}`)

  const coveredOwner = applyProjection(rows, [summary("SUM", ["m2"], 1, "m2"), message("m4")])
  check("a named result whose owner a summary stands for goes with it", coveredOwner.length === 1, `length ${coveredOwner.length}`)

  const mixed = [
    user("m1", "one"),
    assistant("m2", "call_1", "a.ts"),
    assistant("m3", "call_2", "b.ts"),
    namedResult("m4", ["call_1", "call_2"]),
  ]
  const halfStranded = applyProjection(mixed, [message("m1"), message("m2"), message("m4")])
  check(
    "one stranded result among several refuses the projection",
    halfStranded === (mixed as unknown),
    `length ${halfStranded.length}`,
  )

  const bothPresent = applyProjection(mixed, [message("m1"), message("m2"), message("m3"), message("m4")])
  check("a row whose calls are all present is served", bothPresent.length === 4, `length ${bothPresent.length}`)
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
