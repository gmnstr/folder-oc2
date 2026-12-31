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

import {
  applyProjection,
  forgetSummaryToolSession,
  registerSummaryLookup,
  SUMMARY_TOOL,
  summaryLookupId,
  summaryToolRegistryFor,
} from "../plugin/projection"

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
// The synthetic arm is opt-in (FCT-5a): a placement whose two gates hold renders
// each summary as a `summary_lookup` pair (+1 message per summary). Cases that
// pass it below exercise that rendering; cases that omit it exercise the baseline
// `user(summary)` path production ships while the flag is off.
const synthetic = (registry: Map<string, string> = new Map()) => ({ registry, registered: true, declared: true })
// The text a row renders, in either shape: a baseline summary's `text` part or a
// pair's tool-result `value`. Used only where the exact text is still asserted.
const shown = (row: Message | undefined): string => {
  const part = (row?.content?.[0] ?? {}) as any
  return String(part.result?.value ?? part.text ?? "")
}
const message = (id: string): Entry => ({ kind: "message", id })
const summary = (text: string, covers: string[], block = 1, at = covers[0]): Entry => ({
  kind: "summary",
  block,
  text,
  at,
  covers,
});

// 1. A summary stands where its rows stood, not at the head. Under the synthetic
//    arm it stands there as a pair: the assistant call naming the block, then the
//    tool result carrying the summary text (+1 message vs the baseline `user`).
{
  const rows = [user("m1", "one"), user("m2", "two"), user("m3", "three"), user("m4", "four")]
  const registry = new Map<string, string>()
  const out = applyProjection(rows, [message("m1"), summary("SUM", ["m2", "m3"]), message("m4")], synthetic(registry))
  check("a summary lands between the rows that frame it", out.length === 4, `length ${out.length}`)
  check(
    "the rows before it stay before it",
    (out[0]?.content?.[0] as any)?.text === "one",
    JSON.stringify((out[0]?.content?.[0] as any)?.text),
  )
  check(
    "the summary takes the position its rows held",
    out[1]?.role === "assistant" && shown(out[2]) === "SUM",
    `${String(out[1]?.role)},${JSON.stringify(shown(out[2]))}`,
  )
  const call = out[1]?.content?.[0] as any
  const resultPart = out[2]?.content?.[0] as any
  check(
    "the pair names the tool and the block",
    out[1]?.role === "assistant" &&
      call?.type === "tool-call" &&
      call?.name === SUMMARY_TOOL &&
      call?.input?.block === 1 &&
      String(call?.id).startsWith("fct-summary-1-"),
    JSON.stringify(call),
  )
  check(
    "the pair result carries the summary under the same id",
    out[2]?.role === "tool" &&
      resultPart?.type === "tool-result" &&
      resultPart?.name === SUMMARY_TOOL &&
      resultPart?.id === call?.id &&
      resultPart?.result?.type === "text" &&
      resultPart?.result?.value === "SUM",
    JSON.stringify(resultPart),
  )
  check(
    "the placed pair is registered for summary_lookup",
    registry.get(call?.id) === "SUM",
    JSON.stringify([...registry.keys()]),
  )
  check(
    "the rows after it stay after it",
    (out[3]?.content?.[0] as any)?.text === "four",
    JSON.stringify((out[3]?.content?.[0] as any)?.text),
  )
  check(
    "the covered rows are not sent twice",
    out.filter((row) => ["two", "three"].includes(shown(row))).length === 0,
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
  const out = applyProjection(rows, [summary("SUM", ["m1"])], synthetic())
  check("all three entries survive in the rendered output", out.length === 4, `length ${out.length}`)
  check(
    "the summary lands in the leading summary zone ahead of the carried rows",
    shown(out[1]) === "SUM" &&
      (out[2]?.content?.[0] as any)?.text === "before" &&
      (out[3]?.content?.[0] as any)?.text === "after",
    out.map((row) => shown(row)).join(","),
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
  const out = applyProjection(rows, [summary("SUM", ["m2"])], synthetic())
  check("a covered owner does not orphan its result", out.length === 2, `length ${out.length}`)
  check(
    "the result does not outlive its call",
    out.every((row) => !row.content?.some((part) => (part as any)?.id === "call_1" || (part as any)?.result?.output === "file")),
    out.map((row) => row.role).join(","),
  )
  check(
    "the summary pair is what remains",
    out[0]?.role === "assistant" && out[1]?.role === "tool" && shown(out[1]) === "SUM",
    JSON.stringify(out.map((row) => [row.role, shown(row)])),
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
  const out = applyProjection(rows, [summary("OLD", ["m1"]), summary("SUM", ["m2"])], synthetic())
  check("an unnamed row is not removed by naming its neighbours", out.length === 5, `length ${out.length}`)
  check(
    "it follows the leading summary zone",
    shown(out[1]) === "OLD" &&
      shown(out[3]) === "SUM" &&
      out[4]?.content?.[0]?.text === "checkpoint",
    JSON.stringify(out.map((row) => [row.role, shown(row) || (row.content?.[0] as any)?.text])),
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
  const all = applyProjection(rows, [summary("OLD", ["m1", "m2"]), message("m3")], synthetic())
  check("a summary whose rows are all carried is served", all.length === 4, `length ${all.length}`)
  check("the id-less row stays inside its range", all[2]?.content?.[0]?.text === "checkpoint", JSON.stringify(all[2]))

  const missingTail = applyProjection(rows, [summary("OLD", ["m1", "gone"]), message("m3")], synthetic())
  check("a missing later cover still serves the summary", missingTail.length === 4, `length ${missingTail.length}`)
  check("it stands at the first row this request carries", missingTail[0]?.role === "assistant" && shown(missingTail[1]) === "OLD", JSON.stringify(missingTail[1]))

  const missingHead = applyProjection(rows, [summary("OLD", ["gone", "m2"]), message("m3")])
  check("a missing earliest cover refuses the projection", missingHead === (rows as unknown), `length ${missingHead.length}`)

  const noCovers = applyProjection(rows, [summary("OLD", []), message("m3")])
  check("a summary with no rows at all refuses the projection", noCovers === (rows as unknown), `length ${noCovers.length}`)

  // Under the leading summary zone rule, summaries placed ahead of any
  // unfolded row land at `at: 0` in front of id-less notices and unfolded rows,
  // regardless of which covered row `at` names (while `at` must still belong to
  // `covers`).
  const later = applyProjection(rows, [summary("OLD", ["m1", "m2", "m3"], 1, "m2"), message("m3")], synthetic())
  check("the summary stands at the row it names", later.length === 4, `length ${later.length}`)
  check(
    "it lands in the leading summary zone ahead of id-less notices and unfolded rows",
    shown(later[1]) === "OLD" &&
      (later[2] as Message | undefined)?.content?.[0]?.text === "checkpoint" &&
      (later[3] as Message | undefined)?.id === "m3",
    JSON.stringify(later),
  )
  const earlier = applyProjection(rows, [summary("OLD", ["m1", "m2", "m3"], 1, "m1"), message("m3")], synthetic())
  check(
    "the same covers placed at the earlier row move the summary in front of it",
    earlier[0]?.role === "assistant" && shown(earlier[1]) === "OLD",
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

  const coveredOwner = applyProjection(rows, [summary("SUM", ["m2"], 1, "m2"), message("m4")], synthetic())
  check("a named result whose owner a summary stands for goes with it", coveredOwner.length === 2, `length ${coveredOwner.length}`)
  check(
    "the covering summary stands as its pair",
    coveredOwner[0]?.role === "assistant" && coveredOwner[1]?.role === "tool" && shown(coveredOwner[1]) === "SUM",
    JSON.stringify(coveredOwner.map((row) => [row.role, shown(row)])),
  )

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

// 16. The synthetic arm is gated, never ambient: without registration, without
//     this turn's declaration, or on the summariser route, the summary keeps the
//     baseline `user` rendering — and baseline cases above (2, 4, 5, 7-11, 13)
//     already pin that omitted-placement path.
{
  const rows = [user("m1", "one"), user("m2", "two"), user("m3", "three"), user("m4", "four")]
  const projection = [message("m1"), summary("SUM", ["m2", "m3"]), message("m4")]
  const unregistered = applyProjection(rows, projection, { registry: new Map(), registered: false, declared: true })
  check("an unregistered arm renders the baseline user summary", unregistered.length === 3 && unregistered[1]?.role === "user" && shown(unregistered[1]) === "SUM", `length ${unregistered.length},${String(unregistered[1]?.role)}`)

  const undeclared = applyProjection(rows, projection, { registry: new Map(), registered: true, declared: false })
  check("an undeclared arm renders the baseline user summary", undeclared.length === 3 && undeclared[1]?.role === "user" && shown(undeclared[1]) === "SUM", `length ${undeclared.length},${String(undeclared[1]?.role)}`)

  const summariser = applyProjection(rows, projection, { registry: new Map(), registered: true, declared: true, summariser: true })
  check("the summariser route renders the baseline user summary", summariser.length === 3 && summariser[1]?.role === "user" && shown(summariser[1]) === "SUM", `length ${summariser.length},${String(summariser[1]?.role)}`)
}

// 17. Registration follows the retrieval discipline, ids are deterministic, and
//     `execute` answers only for pairs this walk placed — in this session
//     (FCT-8.10: registries are per-session, so the calls below name their
//     session exactly as the host's execute context will; a context naming no
//     session fails closed — section 18).
{
  const rows = [user("m1", "one"), user("m2", "two"), user("m3", "three"), user("m4", "four")]
  check("the call id is a pure function of the summary identity", summaryLookupId(1, ["m2", "m3"], "m2") === summaryLookupId(1, ["m2", "m3"], "m2") && summaryLookupId(1, ["m2"], "m2") !== summaryLookupId(1, ["m2", "m3"], "m2"))
  check("a host without tool.transform registers nothing", (await registerSummaryLookup({}, new Map<string, Map<string, string>>())) === 0)

  const specs: any[] = []
  const ctx = {
    tool: {
      transform: async (fn: (editor: any) => void) => {
        fn({ list: () => [], add: (spec: any) => specs.push(spec) })
      },
    },
  }
  const registries = new Map<string, Map<string, string>>()
  const registry = summaryToolRegistryFor(registries, "s17")
  const added = await registerSummaryLookup(ctx, registries)
  check("registration adds summary_lookup once", added === 1 && specs.length === 1 && specs[0].name === SUMMARY_TOOL, `added ${added}, specs ${specs.length}`)
  check("a second registration over the same context adds nothing", (await registerSummaryLookup(ctx, registries)) === 0 && specs.length === 1)

  const execute = specs[0].execute as (input: unknown, context: unknown) => Promise<any>
  const here = { sessionID: "s17" }
  const placed = applyProjection(rows, [message("m1"), summary("SUM", ["m2", "m3"]), message("m4")], {
    registry,
    registered: added > 0,
    declared: true,
  })
  const call = placed[1]?.content?.[0] as any
  check("execute answers by id with the placed text", ((await execute({ id: call?.id }, here))?.content?.[0]?.text ?? "") === "SUM")
  check("execute answers by block with the placed text", ((await execute({ block: 1 }, here))?.content?.[0]?.text ?? "") === "SUM")
  const unknownId = (await execute({ id: "fct-summary-9-nope" }, here))?.content?.[0]?.text ?? ""
  check("execute refuses an unknown id explicitly", String(unknownId).startsWith("summary_lookup unavailable:"), String(unknownId))
  const noKey = (await execute({}, here))?.content?.[0]?.text ?? ""
  check("execute refuses a keyless call explicitly", String(noKey).startsWith("summary_lookup unavailable:"), String(noKey))
}

// 18. FCT-8.10: the declaration gate accepts both `tools` shapes the host
//     sends, and a session's registrations are never served to another
//     session, to a context naming no session, or after the session is
//     forgotten — while its own calls still resolve by id and by block.
{
  Bun.plugin({
    name: "stub-opencode-plugin",
    setup(build) {
      build.module("@opencode/plugin", () => ({
        loader: "object",
        exports: { Plugin: { define: (value: unknown) => value } },
      }))
    },
  })
  const { summaryToolDeclared } = (await import("../plugin/index.ts")) as {
    summaryToolDeclared: (event: unknown) => boolean
  }

  check("gate 2: array of name strings declares the tool", summaryToolDeclared({ tools: ["read", SUMMARY_TOOL] }) === true)
  check("gate 2: array of {name} specs declares the tool", summaryToolDeclared({ tools: [{ name: "read" }, { name: SUMMARY_TOOL }] }) === true)
  check("gate 2: name-keyed record declares the tool", summaryToolDeclared({ tools: { read: {}, [SUMMARY_TOOL]: {} } }) === true)
  check("gate 2: absent tools does not declare", summaryToolDeclared({}) === false)
  check("gate 2: array without the tool does not declare", summaryToolDeclared({ tools: ["read", { name: "write" }] }) === false)
  check("gate 2: record without the key does not declare", summaryToolDeclared({ tools: { read: {} } }) === false)
  check("gate 2: null event does not declare", summaryToolDeclared(null) === false)
  check("gate 2: primitive event does not declare", summaryToolDeclared("tools") === false)
  check("gate 2: primitive tools does not declare", summaryToolDeclared({ tools: SUMMARY_TOOL }) === false)
  check("gate 2: inherited record key does not declare", summaryToolDeclared({ tools: Object.create({ [SUMMARY_TOOL]: {} }) }) === false)

  const rows = [user("n1", "one"), user("n2", "two"), user("n3", "three"), user("n4", "four")]
  const specs: any[] = []
  const ctx = {
    tool: {
      transform: async (fn: (editor: any) => void) => {
        fn({ list: () => [], add: (spec: any) => specs.push(spec) })
      },
    },
  }
  const registries = new Map<string, Map<string, string>>()
  const added = await registerSummaryLookup(ctx, registries)
  const execute = specs[0].execute as (input: unknown, context: unknown) => Promise<any>
  const textOf = async (input: unknown, context: unknown): Promise<string> =>
    String((await execute(input, context))?.content?.[0]?.text ?? "")

  const placeIn = (session: string, text: string, block = 1): string => {
    const placed = applyProjection(rows, [message("n1"), summary(text, ["n2", "n3"], block), message("n4")], {
      registry: summaryToolRegistryFor(registries, session),
      registered: added > 0,
      declared: true,
    })
    return String((placed[1]?.content?.[0] as any)?.id ?? "")
  }
  const idA = placeIn("sA", "SUM-A")
  const idB = placeIn("sB", "SUM-B")
  const idOnlyA = placeIn("sA", "SUM-A2", 2)
  // Same deterministic id in both sessions (a pure function of the summary
  // identity): the session map, not the id, is what keeps the texts apart.
  check("per-session: each session's pair was placed under the deterministic id", idA.length > 0 && idA === idB && idOnlyA.length > 0 && idOnlyA !== idA, `${idA} ${idB} ${idOnlyA}`)

  check("per-session: the owning session resolves by id", (await textOf({ id: idA }, { sessionID: "sA" })) === "SUM-A")
  check("per-session: the owning session resolves by nested session.id", (await textOf({ id: idA }, { session: { id: "sA" } })) === "SUM-A")
  check("per-session: the same id in the other session resolves that session's own text", (await textOf({ id: idA }, { sessionID: "sB" })) === "SUM-B")
  check("per-session: another session is refused an id it never placed", String(await textOf({ id: idOnlyA }, { sessionID: "sB" })).startsWith("summary_lookup unavailable:"))
  check("per-session: another session cannot reach the text by block either", String(await textOf({ block: 2 }, { sessionID: "sB" })).startsWith("summary_lookup unavailable:"))
  check("per-session: a context naming no session fails closed", String(await textOf({ id: idA }, undefined)).startsWith("summary_lookup unavailable:"))
  check("per-session: an empty session id fails closed", String(await textOf({ id: idA }, { sessionID: "" })).startsWith("summary_lookup unavailable:"))
  check("per-session: same session still resolves by block after the other placed", (await textOf({ block: 1 }, { sessionID: "sA" })) === "SUM-A")
  check("per-session: the other session resolves its own text by block", (await textOf({ block: 1 }, { sessionID: "sB" })) === "SUM-B")

  forgetSummaryToolSession(registries, "sA")
  check("per-session: forget drops the session's map whole", registries.has("sA") === false && registries.has("sB") === true)
  check("per-session: a forgotten session is refused thereafter", String(await textOf({ id: idA }, { sessionID: "sA" })).startsWith("summary_lookup unavailable:"))
  check("per-session: forget leaves the other session serving", (await textOf({ id: idB }, { sessionID: "sB" })) === "SUM-B")
}

// 19. FCT-8.10 wiring: the placement `index.ts` makes through `handleContext`
//     and the `summary_lookup` execute meet under the sessionID key. Round 1
//     keyed both by the model key, so a placement and the lookup for it never
//     shared a map and the arm served nothing with the flag on; section 18's
//     direct `summaryToolRegistryFor` calls could not see that. Here the pair
//     is placed by the real wiring (record-shaped `tools`, so gate 2's record
//     arm is exercised end to end), the registry key is the sessionID and
//     never the model key, and execute answers the placed id only for the
//     placing session. The forget hook is wired with no handoff state at all
//     — `wireHandoff` never runs in the default `handoff: "off"` setup, so
//     this is the teardown a forgotten session actually gets.
{
  // `handleContext`/`wireSummaryToolForget` come from `plugin/index.ts`; the
  // `@opencode/plugin` stub was registered in section 18 above.
  const { handleContext, wireSummaryToolForget } = (await import("../plugin/index.ts")) as typeof import("../plugin/index.ts")
  const { readSettings } = await import("../plugin/settings.ts")
  const shipped = await readSettings(`${import.meta.dir}/../project/settings-v3.json`)
  const settings = { ...shipped, models: {}, output_reserve_floor: 0, admission_margin: 0, output_floor_tokens: 1, max_context_pressure: 1 }
  const SESSION = "ses_wire19"
  const MODEL_KEY = "prov19/model19"
  const registries = new Map<string, Map<string, string>>()
  const rows = [
    { id: "m1", role: "user", content: [{ type: "text", text: "one" }] },
    { id: "m2", role: "assistant", content: [{ type: "text", text: "two" }] },
  ]
  // The sync reply carries the projection itself (the daemon's folded-history
  // reply), so the placement runs at `runContext`'s materialisation site —
  // the site whose registry key this section exists to pin.
  const replies: any[] = [
    {
      ok: true,
      projection: [
        { kind: "summary", block: 1, text: "WIRED TEXT", at: "m1", covers: ["m1"] },
        { kind: "message", id: "m2" },
      ],
    },
  ]
  let cursor = 0
  const deps: any = {
    backend: {
      call() {
        const next = replies[cursor++] ?? {}
        return { version: 2, ok: true, verb: "sync", ...next }
      },
    },
    ctx: {
      session: { context: async () => rows },
      generate: {
        text: async () => ({ text: "the commit summary" }),
      },
    },
    options: { contextLimit: 100_000 },
    windows: new Map([[MODEL_KEY, 100_000]]),
    settings,
    summaryToolRegistry: registries,
    summaryToolRegistered: true,
  }
  process.env.FOLDER_OC2_SUMMARY_TOOL = "1"
  // `handleContext` rewrites the event in place (as the host's hook does).
  const ev: any = {
    sessionID: SESSION,
    model: { providerID: "prov19", id: "model19" },
    messages: rows,
    options: { maxTokens: 1024 },
    system: [],
    tools: { [SUMMARY_TOOL]: {} },
  }
  await handleContext(deps, ev)
  delete process.env.FOLDER_OC2_SUMMARY_TOOL
  check("the wiring placed a summary pair for this session", ev.messages.length === 3, `length ${ev.messages.length}`)
  const placedCall = ev.messages.flatMap((m: any) => m.content ?? []).find((p: any) => p.type === "tool-call")
  const placedId = String(placedCall?.id ?? "")
  check("the placed pair names the summary tool", placedCall?.name === SUMMARY_TOOL, JSON.stringify(placedCall?.name))
  check(
    "the registry is keyed by the sessionID, never the model key",
    registries.has(SESSION) && !registries.has(MODEL_KEY),
    [...registries.keys()].join(","),
  )
  const ownText = registries.get(SESSION)?.get(placedId) ?? ""
  check("the session's own map holds the placed pair's text", ownText.includes("WIRED TEXT"), JSON.stringify(ownText))

  const specs19: any[] = []
  const added19 = await registerSummaryLookup(
    {
      tool: {
        transform: async (fn: (editor: any) => void) => {
          fn({ list: () => [], add: (spec: any) => specs19.push(spec) })
        },
      },
    },
    registries,
  )
  const execute19 = specs19[0]?.execute as (input: unknown, context: unknown) => Promise<any>
  check("the lookup registered over the wiring's registries", added19 === 1, String(added19))
  const textOf19 = async (input: unknown, context: unknown): Promise<string> =>
    String((await execute19(input, context))?.content?.[0]?.text ?? "")
  const answered = await textOf19({ id: placedId }, { sessionID: SESSION })
  check("execute answers the placed pair for its own session", answered.includes("WIRED TEXT"), JSON.stringify(answered))
  const byModelKey = await textOf19({ id: placedId }, { sessionID: MODEL_KEY })
  check(
    "execute refuses the pair under the model key",
    byModelKey.startsWith("summary_lookup unavailable:") && !byModelKey.includes("WIRED TEXT"),
    JSON.stringify(byModelKey),
  )

  // The unconditional forget hook: wired on bare deps (no handoff state —
  // the `handoff: "off"` default never calls `wireHandoff`), it drops a
  // forgotten session's map whole and leaves other sessions answerable.
  const hooks19 = new Map<string, (event: any) => void>()
  const bareDeps: any = { summaryToolRegistry: registries }
  await wireSummaryToolForget(bareDeps, {
    session: {
      hook: async (name: string, fn: (event: any) => void) => {
        hooks19.set(name, fn)
      },
    },
  })
  check("the forget hook is registered without any handoff wiring", hooks19.has("session.deleted"), [...hooks19.keys()].join(","))
  const onDeleted = hooks19.get("session.deleted")!
  registries.set("ses_other19", new Map([["fct-summary-9-x", "OTHER TEXT"]]))
  onDeleted({ sessionID: SESSION })
  check("session.deleted drops the forgotten session's map", !registries.has(SESSION), [...registries.keys()].join(","))
  check("another session's map survives the forget", registries.get("ses_other19")?.get("fct-summary-9-x") === "OTHER TEXT")
  onDeleted({})
  check("a session.deleted naming no session drops nothing", registries.has("ses_other19"))
  onDeleted({ session: { id: "ses_other19" } })
  check("the nested session.id shape forgets too", !registries.has("ses_other19"), [...registries.keys()].join(","))
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
