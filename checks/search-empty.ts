// What `fold_search` answers when nothing matches.
//
// Run: bun checks/search-empty.ts
//
// A search that matched nothing used to return the text block `formatHits` makes
// of an empty hit list: `""`. The tool then answered with one empty content part,
// so the model saw no output at all and could not tell "nothing in this projection
// matches" from "the tool is broken" — live run 6's agent reported exactly that
// ambiguity and could not tell the operator how many rows it had searched.
//
// The empty case now names itself, with the query echoed and nothing claimed
// about where the text might be. The non-empty formatting is unchanged, so both
// halves are pinned here: an exact single line for no matches, and the exact
// `handle  preview` line per hit otherwise.
//
// The tool is driven through `registerRetrieval` and the spec it registers, with a
// stub backend: no daemon, no provider.

import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

Bun.plugin({
  name: "stub-opencode-plugin",
  setup(build) {
    build.module("@opencode/plugin", () => ({
      loader: "object",
      exports: { Plugin: { define: (spec: unknown) => spec } },
    }))
  },
})

const { PREVIEW_CHARS, SEARCH_TOOL, registerRetrieval } = await import("../plugin/retrieval.ts")

const DIR = mkdtempSync(join(tmpdir(), "acp-search-empty-"))
const SESSION = "ses_search_empty"

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

/** The registered `fold_search` spec, against a backend that answers with `reply`. */
async function toolFor(reply: unknown) {
  const added: any[] = []
  const ctx = {
    tool: {
      transform: async (fn: (editor: any) => unknown) => {
        await fn({
          list: async () => [],
          get: async () => undefined,
          namespace: async () => ({}),
          add: async (spec: any) => {
            added.push(spec)
            return spec
          },
          update: async () => undefined,
          remove: async () => undefined,
        })
        return added
      },
    },
  }
  await registerRetrieval(ctx as any, {
    backend: {
      call: async () => reply,
    },
    timeoutMs: 1_000,
    maxTokens: 8_000,
    maxResults: 10,
  })
  const search = added.find((spec) => spec.name === SEARCH_TOOL)
  if (search === undefined) throw new Error("fold_search was not registered")
  return search
}

function textOf(result: any): string {
  return (result?.content ?? []).map((part: any) => part?.text ?? "").join("")
}

function hit(handle: string, excerpt: string) {
  return { handle, tier: "row", excerpt, score: 1 }
}

// ---------------------------------------------------------------------------
// 1: no matches answers one explicit line, and says nothing about the record.
// ---------------------------------------------------------------------------
{
  const search = await toolFor({ version: 2, ok: true, verb: "search", matches: [] })
  const result = await search.execute({ query: "anything" }, { sessionID: SESSION })
  const text = textOf(result)
  check(
    "a search with no matches answers one line naming the query",
    text === 'no matches for "anything" in this projection',
    JSON.stringify(text),
  )
  check("the empty answer is not an empty text block", text.length > 0)
  check(
    "the structured count is unchanged at zero",
    JSON.stringify(result.structured) === JSON.stringify({ matches: 0 }),
    JSON.stringify(result.structured),
  )
  check(
    "the empty answer claims nothing about where the text is",
    !/fold|checkpoint|expand|never|probably|maybe/i.test(text),
    JSON.stringify(text),
  )
}

// ---------------------------------------------------------------------------
// 2: the query is echoed, not spliced: quoting follows the query's own text.
// ---------------------------------------------------------------------------
{
  const search = await toolFor({ version: 2, ok: true, verb: "search", matches: [] })
  const query = 'he said "hi" \\ then left'
  const text = textOf(await search.execute({ query }, { sessionID: SESSION }))
  check(
    "a query with quotes and a backslash is echoed as data",
    text === `no matches for ${JSON.stringify(query)} in this projection`,
    JSON.stringify(text),
  )
}

// ---------------------------------------------------------------------------
// 3: a match formats exactly as it did before: handle, two spaces, preview.
// ---------------------------------------------------------------------------
{
  const excerpt = "y".repeat(PREVIEW_CHARS + 40)
  const search = await toolFor({
    version: 2,
    ok: true,
    verb: "search",
    matches: [hit("row:12", excerpt), hit("blk:3", "a short line")],
  })
  const result = await search.execute({ query: "anything" }, { sessionID: SESSION })
  const text = textOf(result)
  const lines = text.split("\n")
  const expected = `row:12  ${"y".repeat(PREVIEW_CHARS - 1)}…`
  check("one line per match", lines.length === 2, JSON.stringify(lines))
  check("a long preview is cut to the preview length", lines[0] === expected, `${lines[0]?.length} chars`)
  check("a short preview is not padded", lines[1] === "blk:3  a short line", JSON.stringify(lines[1]))
  check(
    "the structured count follows the hit list",
    JSON.stringify(result.structured) === JSON.stringify({ matches: 2 }),
    JSON.stringify(result.structured),
  )
}

rmSync(DIR, { recursive: true, force: true })
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
