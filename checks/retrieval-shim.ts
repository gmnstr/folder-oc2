// Retrieval-tool checks (WP8).
// Run: bun checks/retrieval-shim.ts
//
// The tools are driven through the plugin's real setup and the real `Backend`,
// against a shell stub that answers one JSON line per request. So what is
// asserted here is what a model would call and what actually crosses the wire —
// the `"version": 2` envelope included — not a helper that shares their names.
import { chmodSync, mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"

Bun.plugin({
  name: "stub-opencode-plugin",
  setup(build) {
    build.module("@opencode/plugin", () => ({
      loader: "object",
      exports: { Plugin: { define: (spec: unknown) => spec } },
    }))
  },
})

const { FolderOpenCode } = (await import("../plugin/index.ts")) as typeof import("../plugin/index.ts")
const { EXPAND_TOOL, PREVIEW_CHARS, SEARCH_TOOL, expand: expandCall, search: searchCall, registerRetrieval } =
  await import("../plugin/retrieval.ts")
const { LEDGER_TOOL } = await import("../plugin/checkpoint.ts")

// DECISIONS.md D6, verbatim, held here as a literal on purpose: comparing the
// registered description against the module's own constant would pass even if
// that constant were reworded. The operator owns this text.
//
// Amended once with operator approval (C1/C4, m01865): the registered tool is
// named, both depths are separated by what they answer, and both handle forms are
// stated. The amendment is a name and a distinction, not a re-description.
//
// Amended again at the operator's direction (2026-11-14): a search does not match
// text a fold moved into a checkpoint, so a model that reads a miss as "this was
// never said" is wrong about the record. The sentence names that blind spot and
// the call that reads the material. No other wording moves.
const D6_EXPAND =
  'Read back what a condensed conversation record replaced. `handle` is the identifier shown in the record: `blk:<n>` for a checkpoint, `row:<n>` for a withheld-exchange marker. Without `depth`, or with `depth:"up"`, the answer is one level of detail up — the next summary rung, not the original text. With `depth:"full"` it is the original rows underneath that handle, in full, as text, however deeply the record is stacked, cut into pages by a token budget; each answer names the page it served, the number of pages, and the call that fetches the next one. Read-only: it does not change conversation state.'
const D6_SEARCH =
  "Find where earlier material was condensed. Returns handles and a short location line; use `fold_expand` to read them. Rows already folded into a checkpoint are not matched by search — read that material with `fold_expand` on the checkpoint's handle. To search them too, set `scope` to `behind_summary`. Read-only."

const SHIPPED = `${import.meta.dir}/../project/settings-v3.json`
const SESSION = "ses_retrieval"
const PREVIEW_FIXTURE = "x".repeat(400)

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  if (ok) console.log(`ok   ${name}`)
  else {
    console.log(`FAIL ${name}${detail ? ` ${detail}` : ""}`)
    failures += 1
  }
}

const root = mkdtempSync(join(tmpdir(), "acp-retrieval-"))
const stateDir = join(root, "state")

/** Write a stub daemon that answers by substring of the request line and
 * records every request it received. Replies must be apostrophe-free: they are
 * embedded in single quotes for the shell. */
async function daemon(name: string, table: Array<[string, unknown]>): Promise<{ bin: string; marker: string }> {
  const bin = join(root, name)
  const marker = `${bin}.calls`
  const cases = table
    .map(([needle, reply]) => `    *'"${needle}"'*) printf '%s\\n' '${JSON.stringify(reply)}' ;;`)
    .join("\n")
  const body = [
    "#!/bin/sh",
    `marker="${marker}"`,
    "while IFS= read -r line; do",
    '  printf \'%s\\n\' "$line" >> "$marker"',
    '  case "$line" in',
    cases,
    `    *) printf '%s\\n' '{"version":2,"ok":false,"verb":"sync","error":{"code":"unknown_verb","detail":"the stub has no answer"}}' ;;`,
    "  esac",
    "done",
    "",
  ].join("\n")
  await Bun.write(bin, body)
  chmodSync(bin, 0o755)
  return { bin, marker }
}

/** The plugin's own setup, with a fake host context: no rows, not folded. */
async function setUp(backendPath: string) {
  const added: any[] = []
  const ctx = {
    options: { backend: backendPath, stateDir, settingsFile: SHIPPED },
    config: { get: async () => ({ compaction: { auto: false } }) },
    model: { list: async () => [] },
    session: { hook: async () => undefined, context: async () => [] },
    tool: {
      transform: async (fn: (value: unknown) => unknown) => {
        await fn({
          list: () => added.slice(),
          get: (name: string) => added.find((entry) => entry.name === name),
          namespace: () => undefined,
          add: (spec: any) => {
            added.push(spec)
            return spec
          },
          update: () => undefined,
          remove: () => undefined,
        })
        return added
      },
    },
  }
  await FolderOpenCode.setup(ctx)
  return {
    ctx,
    added,
    expand: added.find((entry) => entry.name === EXPAND_TOOL),
    search: added.find((entry) => entry.name === SEARCH_TOOL),
  }
}

function textOf(result: any): string {
  const content = Array.isArray(result?.content) ? result.content : []
  return content.map((part: any) => (typeof part?.text === "string" ? part.text : "")).join("")
}

function sentLines(marker: string): any[] {
  if (!existsSync(marker)) return []
  const text = readFileSync(marker, "utf8").trim()
  if (text.length === 0) return []
  return text
    .split("\n")
    .map((line) => {
      try {
        return JSON.parse(line)
      } catch {
        return { unreadable: line }
      }
    })
}

// (a) The tool answers with the body; the request crosses the wire as v2.
{
  const { bin, marker } = await daemon("d-expand", [
    ["verb\":\"expand", { version: 2, ok: true, verb: "expand", items: [{ handle: "blk:1", kind: "block", tier: 0, text: "ORIGINAL ROW TEXT" }], page: 1, pages: 1 }],
  ])
  const { expand } = await setUp(bin)
  check("the expand tool is registered", expand !== undefined)
  const result = await expand.execute({ handle: "blk:1" }, { sessionID: SESSION })
  check("expand returns the body text", textOf(result) === "ORIGINAL ROW TEXT", textOf(result))
  const [sent] = sentLines(marker)
  check("the expand request crosses the wire as version 2", sent?.version === 2, JSON.stringify(sent).slice(0, 120))
  check(
    "the expand request names the verb, the handle and the session",
    sent?.verb === "expand" && sent?.handle === "blk:1" && sent?.session === SESSION,
    JSON.stringify(sent).slice(0, 160),
  )
  check("expand asks for the policy token budget", sent?.max_tokens === 8000, String(sent?.max_tokens))
}

// (b) A retired handle is an answer, not an exception.
{
  const { bin, marker } = await daemon("d-unavailable", [
    ["handle\":\"blk:404", { version: 2, ok: true, verb: "expand", items: [], reason: "no longer available: unknown" }],
  ])
  const { expand } = await setUp(bin)
  let threw = false
  let result: any = null
  try {
    result = await expand.execute({ handle: "blk:404" }, { sessionID: SESSION })
  } catch {
    threw = true
  }
  check("an unavailable handle does not throw", !threw)
  check("an unavailable handle answers with the typed sentence", textOf(result) === "no longer available: unknown", textOf(result))
  check("an unavailable handle is flagged in the structured result", result?.structured?.unavailable === true, JSON.stringify(result?.structured))
  check("the unavailable expand still asked the daemon", sentLines(marker).length === 1, String(sentLines(marker).length))
}

// (c) Search locates; it never carries the payload.
{
  const { bin, marker } = await daemon("d-search", [
    ["verb\":\"search", { version: 2, ok: true, verb: "search", matches: [{ handle: "row:12", tier: 2, row: 12, excerpt: PREVIEW_FIXTURE, score: 3 }] }],
  ])
  const { search } = await setUp(bin)
  const result = await search.execute({ query: "original" }, { sessionID: SESSION })
  const text = textOf(result)
  check("search returns the handle", text.includes("row:12"), text.slice(0, 120))
  check("search returns a preview, not the payload", !text.includes(PREVIEW_FIXTURE.slice(0, PREVIEW_CHARS + 20)), `${text.length} chars`)
  check("the preview is bounded", text.length <= PREVIEW_CHARS + 40, String(text.length))
  const [sent] = sentLines(marker)
  check("search sends the query it was given", sent?.query === "original", JSON.stringify(sent).slice(0, 120))
  check("search asks for at most ten results", sent?.max_results === 10, String(sent?.max_results))
}

// (d) An empty query is answered locally.
{
  const { bin, marker } = await daemon("d-empty", [["verb\":\"search", { version: 2, ok: true, verb: "search", matches: [] }]])
  const { search } = await setUp(bin)
  const result = await search.execute({ query: "   " }, { sessionID: SESSION })
  check("an empty query is refused", textOf(result) === "empty query", textOf(result))
  check("an empty query never reaches the daemon", sentLines(marker).length === 0, String(sentLines(marker).length))
}

// (e) A dead daemon is a sentence from both tools; setup stays idempotent.
{
  const missing = join(root, "no-such-daemon")
  const { added, ctx, expand, search } = await setUp(missing)
  await FolderOpenCode.setup(ctx)
  const names = added.map((entry) => entry.name).sort()
  check(
    "a second setup registers nothing twice",
    JSON.stringify(names) === JSON.stringify([EXPAND_TOOL, LEDGER_TOOL, SEARCH_TOOL].sort()),
    names.join(","),
  )
  let threw = false
  let expandText = ""
  let searchText = ""
  try {
    expandText = textOf(await expand.execute({ handle: "blk:1" }, { sessionID: SESSION }))
    searchText = textOf(await search.execute({ query: "anything" }, { sessionID: SESSION }))
  } catch {
    threw = true
  }
  check("a dead daemon does not throw out of expand", !threw)
  check("a dead daemon answers expand with a plain error", /^the daemon could not be asked: /.test(expandText), expandText)
  check("a dead daemon answers search with a plain error", /^the daemon could not be asked: /.test(searchText), searchText)
}

// (f) The descriptions are the operator's text, byte for byte.
{
  const { bin } = await daemon("d-idle", [])
  const { expand, search } = await setUp(bin)
  check("the expand description is DECISIONS.md D6 verbatim", expand.description === D6_EXPAND, JSON.stringify(expand.description?.slice(0, 60)))
  check("the search description is DECISIONS.md D6 verbatim", search.description === D6_SEARCH, JSON.stringify(search.description?.slice(0, 60)))
  check("the tools are named as the protocol names them", expand.name === "fold_expand" && search.name === "fold_search", `${expand.name},${search.name}`)
  check(
    "both tools are read-only and non-codemode",
    expand.options?.codemode === false && search.options?.codemode === false && expand.options?.permission === "allow",
    JSON.stringify([expand.options, search.options]),
  )
}

// (g) A daemon error is a failure, not retired material (D2). At the module
// boundary the reply is raw, so this is where the branch belongs: the real
// `Backend` above turns `ok:false` into a throw, which is why the tool-surface
// half of this case is a guard rather than the red one.
{
  const failing = { version: 2, ok: false, verb: "expand", error: { code: "bad_request", detail: "malformed handle" } }
  const outcome = await expandCall(
    { backend: { call: async () => failing }, session: SESSION, timeoutMs: 1_000 },
    "blk:1",
  )
  check("an ok:false reply is not reported as retired material", outcome.ok === false, JSON.stringify(outcome))
  check(
    "an ok:false reply carries the daemon's own failure",
    outcome.ok === false && !("unavailable" in outcome && outcome.unavailable === true) &&
      /bad_request/.test(String((outcome as any).error)) && /malformed handle/.test(String((outcome as any).error)),
    String((outcome as any).error),
  )
  const badSearch = await searchCall(
    { backend: { call: async () => ({ ...failing, verb: "search" }) }, session: SESSION, timeoutMs: 1_000 },
    "anything",
  )
  check("search does not read an ok:false reply as an empty match list", badSearch.ok === false, JSON.stringify(badSearch))

  const { bin } = await daemon("d-refused", [
    ["verb\":\"expand", { version: 2, ok: false, verb: "expand", error: { code: "bad_request", detail: "malformed handle" } }],
  ])
  const { expand } = await setUp(bin)
  const refused = textOf(await expand.execute({ handle: "blk:1" }, { sessionID: SESSION }))
  check("a refused expand is not rendered as unavailable", !/no longer available/.test(refused), refused)
  check("a refused expand names the daemon's failure", /^the daemon could not be asked: .*bad_request/.test(refused), refused)
}

// (h) The page reported is the page delivered (D3, N6).
//
// The daemon states paging once on the reply (`{items, page, pages}`), not on each
// item. A shim that reads it off the first item finds nothing, defaults to 1/1, and
// tells a caller who asked for page two that they received page one of one — the caller then never asks for page
// three, which is how 46 of 89 folded rows were unreachable in the investigation.
{
  const { bin } = await daemon("d-page", [
    ["verb\":\"expand", { version: 2, ok: true, verb: "expand", items: [{ handle: "blk:1", kind: "block", tier: 0, text: "PAGE TWO BODY" }], page: 2, pages: 3 }],
  ])
  const { expand } = await setUp(bin)
  const result = await expand.execute({ handle: "blk:1", page: 2 }, { sessionID: SESSION })
  check(
    "the page the reply served is the page reported",
    result?.structured?.page === 2,
    JSON.stringify(result?.structured),
  )
  check(
    "the page count the reply states is the page count reported",
    result?.structured?.pages === 3,
    JSON.stringify(result?.structured),
  )
  check(
    "the page that was asked for is not echoed back as an answer",
    result?.structured?.page !== 3,
    JSON.stringify(result?.structured),
  )
}

// (h2) A reply that states no paging reports one page of one — and a reply that
// carries the fields the way an older daemon did is still read, so the fix does not
// break a daemon that predates the reply-level form.
{
  const { bin } = await daemon("d-page-old", [
    ["verb\":\"expand", { version: 2, ok: true, verb: "expand", items: [{ handle: "blk:1", kind: "block", tier: 0, text: "PAGE BODY" }] }],
  ])
  const { expand } = await setUp(bin)
  const result = await expand.execute({ handle: "blk:1", page: 3 }, { sessionID: SESSION })
  check("a reply with no paging reports page 1", result?.structured?.page === 1, JSON.stringify(result?.structured))
  check("a reply with no paging reports one page", result?.structured?.pages === 1, JSON.stringify(result?.structured))

  const legacy = await daemon("d-page-item", [
    ["verb\":\"expand", { version: 2, ok: true, verb: "expand", items: [{ handle: "blk:1", kind: "block", tier: 0, text: "PAGE THREE BODY", page: 3, pages: 4 }] }],
  ])
  const older = await setUp(legacy.bin)
  const fromItem = await older.expand.execute({ handle: "blk:1", page: 3 }, { sessionID: SESSION })
  check(
    "item-level paging is still read when the reply states none",
    fromItem?.structured?.page === 3 && fromItem?.structured?.pages === 4,
    JSON.stringify(fromItem?.structured),
  )
}

// (i) No session id is a local refusal (D4).
{
  const calls: unknown[] = []
  const target = {
    backend: { call: async (request: unknown) => { calls.push(request); return { version: 2, ok: true, verb: "expand", items: [] } } },
    session: "",
    timeoutMs: 1_000,
  }
  const outcome = await expandCall(target, "blk:1")
  check("an expand without a session is refused locally", outcome.ok === false, JSON.stringify(outcome))
  check(
    "the local refusal names the missing session",
    outcome.ok === false && /session/i.test(String((outcome as any).error)),
    String((outcome as any).error),
  )
  check("a session-less expand never reaches the daemon", calls.length === 0, String(calls.length))
  const searched = await searchCall({ ...target, backend: { call: async (request: unknown) => { calls.push(request); return { version: 2, ok: true, verb: "search", matches: [] } } } }, "anything")
  check("a session-less search is refused locally", searched.ok === false && calls.length === 0, JSON.stringify(searched))

  const { bin, marker } = await daemon("d-nosession", [
    ["verb\":\"expand", { version: 2, ok: true, verb: "expand", items: [{ handle: "blk:1", text: "BODY" }], page: 1, pages: 1 }],
  ])
  const { expand } = await setUp(bin)
  const fromTool = textOf(await expand.execute({ handle: "blk:1" }, {}))
  check("the tool refuses a context with no session id", /session/i.test(fromTool), fromTool)
  check("a context with no session id never reaches the daemon", sentLines(marker).length === 0, String(sentLines(marker).length))
}

// (j) The item count and the body are the same fact (D6).
{
  const { bin } = await daemon("d-blank", [
    ["verb\":\"expand", { version: 2, ok: true, verb: "expand", items: [{ handle: "blk:1", tier: 0, text: "REAL ROW TEXT" }, { handle: "blk:2", tier: 0, text: "" }], page: 1, pages: 1 }],
  ])
  const { expand } = await setUp(bin)
  const result = await expand.execute({ handle: "blk:1" }, { sessionID: SESSION })
  const count = typeof result?.structured?.items === "number" ? result.structured.items : -1
  check("an empty item contributes to neither the count nor the body", count === 1, `${count} items`)
  check("the body and the count agree", textOf(result) === "REAL ROW TEXT" && count === 1, `${count} items, ${JSON.stringify(textOf(result))}`)
}

// (k) L4: an editor shape the shim does not know is not a registration.
// Registration is what `add` did. A host that hands the callback something
// without one has registered nothing, and marking the record anyway would make
// the second setup call return early and leave the tools absent for good.
{
  const added: any[] = []
  let editor: "unexpected" | "known" = "unexpected"
  const record = {
    tool: {
      transform: async (fn: (value: unknown) => unknown) => {
        if (editor === "known") {
          await fn({
            list: () => added.slice(),
            add: (spec: any) => {
              added.push(spec)
              return spec
            },
          })
          return added
        }
        // No `add`: the shape this shim does not recognise.
        await fn({ list: () => [] })
        return []
      },
    },
  }
  const base = { backend: { call: async () => ({ ok: false, error: "unused" }) }, timeoutMs: 1_000 }
  await registerRetrieval(record, base)
  check("L4: an unexpected editor shape registers nothing", added.length === 0, String(added.length))
  editor = "known"
  await registerRetrieval(record, base)
  const names = added.map((entry) => entry?.name).join(",")
  check("L4: a later setup call still registers the tools", added.length === 2, names)
  check("L4: the retry registers both tools by name", added.some((entry) => entry?.name === EXPAND_TOOL) && added.some((entry) => entry?.name === SEARCH_TOOL), names)
  await registerRetrieval(record, base)
  check("L4: a settled registration is not repeated a third time", added.length === 2, String(added.length))
}

rmSync(root, { recursive: true, force: true })
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
