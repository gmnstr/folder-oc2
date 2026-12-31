// Range and scope continuity for the retrieval tools.
//
// Finding 14: a ranged expansion (startId/endId) must repeat both ends in every
// generated continuation, the next-page call and the next-part call, and the
// structured result must carry them. Otherwise the model follows the call and
// the daemon reads the whole block.
//
// Run: bun checks/retrieval-range.ts      (stub backend, no daemon needed)

import { EXPAND_TOOL, SEARCH_TOOL, registerRetrieval } from "../plugin/retrieval.ts"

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

const SESSION = "ses_range"
const row = (id: string, text: string) => ({ handle: `row:${id}`, kind: "row", tier: null, text, id })

/** A base for registerRetrieval whose backend answers from a queue and records each request. */
function base(replies: unknown[]) {
  const queue = [...replies]
  const requests: any[] = []
  return {
    requests,
    base: {
      timeoutMs: 1000,
      backend: {
        async call(request: unknown) {
          requests.push(request)
          const next = queue.shift()
          if (next === undefined) throw new Error("stub ran out of replies")
          return next
        },
      },
    },
  }
}

/** The tools as the plugin registers them, looked up by name. */
async function toolsFor(b: ReturnType<typeof base>["base"]) {
  const added: any[] = []
  const ctx = {
    tool: {
      transform: async (fn: (editor: unknown) => void) => {
        await fn({
          list: () => added.slice(),
          add: (spec: unknown) => {
            added.push(spec)
          },
        })
        return added
      },
    },
  }
  await registerRetrieval(ctx, b)
  return (name: string) => added.find((entry) => entry.name === name)
}

function textOf(result: any): string {
  const content = Array.isArray(result?.content) ? result.content : []
  return content.map((part: any) => (typeof part?.text === "string" ? part.text : "")).join("")
}

const context = { sessionID: SESSION }

// (14a) A ranged walk: the next-page call repeats both ends of the range.
{
  const stub = base([{ ok: true, items: [row("3", "alpha"), row("4", "bravo")], page: 1, pages: 2 }])
  const tool = (await toolsFor(stub.base))(EXPAND_TOOL)
  const result = await tool.execute({ handle: "blk:7", depth: "full", startId: "msg_002", endId: "msg_005" }, context)
  const text = textOf(result)
  check("the first ranged page sends start_id and end_id", stub.requests[0]?.start_id === "msg_002" && stub.requests[0]?.end_id === "msg_005", JSON.stringify(stub.requests[0]))
  check(
    "the next-page call repeats startId and endId",
    /Next page: call fold_expand with \{[^}]*startId: "msg_002"/.test(text) && /endId: "msg_005"[^}]*page: 2 \}/.test(text),
    text.slice(-220),
  )
  check(
    "the structured result carries startId and endId",
    result.structured?.startId === "msg_002" && result.structured?.endId === "msg_005",
    JSON.stringify(result.structured),
  )
}

// (14b) A ranged multipart page: the next-part call repeats the range, and following it works.
{
  // Over the 8,000-token part budget (40,000 characters is 10,000 tokens), so it is cut in two.
  const big = "x".repeat(40_000)
  const reply = { ok: true, items: [row("3", big)], page: 1, pages: 1 }
  const stub = base([reply, reply])
  const tool = (await toolsFor(stub.base))(EXPAND_TOOL)
  const args = { handle: "blk:7", depth: "full", startId: "msg_002", endId: "msg_005" }
  const first = await tool.execute(args, context)
  const match = textOf(first).match(/Continue with fold_expand\((\{.*?\})\)\./)
  const next = match ? JSON.parse(match[1]) : undefined
  check("the next-part call is generated", next !== undefined, textOf(first).slice(-200))
  check(
    "the next-part call repeats startId and endId",
    next?.startId === "msg_002" && next?.endId === "msg_005",
    JSON.stringify(next),
  )
  const second = await tool.execute(next ?? {}, context)
  check(
    "the generated next-part call is served, not refused",
    !textOf(second).startsWith("Expansion page changed") && !textOf(second).startsWith("Invalid expansion part"),
    textOf(second).slice(0, 120),
  )
  check("the next-part request keeps the range on the wire", stub.requests[1]?.start_id === "msg_002" && stub.requests[1]?.end_id === "msg_005", JSON.stringify(stub.requests[1]))
}

// (14c) An unranged walk is unchanged: the continuation names only the handle, depth and page.
{
  const stub = base([{ ok: true, items: [row("1", "alpha")], page: 1, pages: 2 }])
  const tool = (await toolsFor(stub.base))(EXPAND_TOOL)
  const result = await tool.execute({ handle: "blk:7", depth: "full" }, context)
  check(
    "an unranged next-page call names no range",
    textOf(result).includes('Next page: call fold_expand with { handle: "blk:7", depth: "full", page: 2 }.'),
    textOf(result).slice(-160),
  )
  check("an unranged result carries no range fields", result.structured?.startId === undefined && result.structured?.endId === undefined)
}

// (04) A behind-summary hit keeps the summary it stands behind: the model reads it in the
// text, and the structured result keeps the scope and the owning block.
{
  const behind = {
    ok: true,
    verb: "search",
    scope: "behind_summary",
    more: false,
    matches: [{ handle: "row:2", row: 2, excerpt: "message 2 lorem ipsum", tier: 0, block: "b2", scope: "behind_summary" }],
  }
  const stub = base([behind])
  const tool = (await toolsFor(stub.base))(SEARCH_TOOL)
  const result = await tool.execute({ query: "lorem", scope: "behind_summary" }, context)
  const text = textOf(result)
  check("the behind-summary request names its scope on the wire", stub.requests[0]?.scope === "behind_summary", JSON.stringify(stub.requests[0]))
  check(
    "the behind-summary text names the summary the row stands behind",
    text.includes("row:2") && /behind b2/.test(text) && text.includes("message 2 lorem ipsum"),
    JSON.stringify(text),
  )
  const hit = result.structured?.hits?.[0]
  check(
    "the structured result keeps the scope and the owning block",
    hit?.handle === "row:2" && hit?.block === "b2" && hit?.scope === "behind_summary",
    JSON.stringify(result.structured),
  )
}

// (04, regression) An ordinary hit keeps its format: no summary note, no hits list.
{
  const live = {
    ok: true,
    verb: "search",
    matches: [{ handle: "row:9", row: "msg_009", excerpt: "message 9 lorem", tier: null }],
    more: false,
  }
  const stub = base([live])
  const tool = (await toolsFor(stub.base))(SEARCH_TOOL)
  const result = await tool.execute({ query: "lorem" }, context)
  check("an ordinary hit keeps the handle and preview line", textOf(result) === "row:9  message 9 lorem", JSON.stringify(textOf(result)))
  check("an ordinary result carries no hits list", result.structured?.hits === undefined, JSON.stringify(result.structured))
}

console.log(`\n${passed} passed, ${failures} failed`)
process.exit(failures === 0 ? 0 : 1)
