// Retrieval parts are bounded by tokens, the daemon's unit, not by characters (item 2).
//
//   bun checks/expand-token-parts.ts          (needs project/target/debug/folder-oc2d)
//
// `fold_expand` cuts an answer into parts so the host's tool-result cut never truncates
// it. The daemon pages by `expand_max_tokens` (8,000 tokens, code points / 4 rounded up),
// and the plugin used to cut each page at 8,000 CHARACTERS, so one daemon page cost the
// model four calls. This check drives the real daemon and the registered tools, and pins:
//
//   a. a page of several rows near 8,000 tokens comes back as ONE part, with no heading;
//   b. one row of about 80,000 ASCII characters is cut into parts that each hold at most
//      8,000 tokens plus their overhead, and the number of parts is the token count / 8,000
//      rounded up, not the character count / 8,000;
//   c. multi-byte text and 5,000 short lines stay under 51,200 bytes and 2,000 lines per
//      tool output, and join back exactly;
//   d. a smaller budget (1,000 tokens) makes smaller parts;
//   e. `fold_search` answers in one text block of previews of at most 200 characters,
//      never the payload.
//
// Scratch state only: the daemon runs on a temporary directory, removed at the end.

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"
import { checkpointHandle } from "../plugin/projection.ts"
import { expand, registerRetrieval } from "../plugin/retrieval.ts"

const CALL_TIMEOUT_MS = 20_000
const dir = mkdtempSync(join(tmpdir(), "acp-expand-token-parts-"))
const FOLD_SESSION = "ses_token_parts_fold"
const SEARCH_SESSION = "ses_token_parts_search"

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

// Folding needs the gates the shipped policy holds back, so the fold runs under an explicit
// one-token policy (the same arrangement as checks/expand-pages.ts), never by omission.
const shipped = JSON.parse(readFileSync(`${import.meta.dir}/../project/settings-v3.json`, "utf8"))
const settingsPath = join(dir, "settings-fold-now.json")
writeFileSync(
  settingsPath,
  JSON.stringify({
    ...shipped,
    nudge_growth_tokens: 1,
    min_growth_floor: 1,
    min_pressure_benefit_tokens: 1,
    tier_nudge_tokens: { t1: 1, t2: 1, t3: 1 },
  }),
)

const child = Bun.spawn(daemonArgv(dir, [], settingsPath), { stdin: "pipe", stdout: "pipe", stderr: "inherit" })
let buffer = ""
const waiting: Array<(reply: any) => void> = []
void (async () => {
  const reader = (child.stdout as ReadableStream<Uint8Array>).getReader()
  const decoder = new TextDecoder()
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

function call(request: Record<string, unknown>): Promise<any> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no answer to ${String(request.verb)} within ${CALL_TIMEOUT_MS}ms`)), CALL_TIMEOUT_MS)
    waiting.push((reply) => {
      clearTimeout(timer)
      resolve(reply)
    })
    child.stdin.write(`${JSON.stringify({ version: 2, ...request })}\n`)
    child.stdin.flush?.()
  })
}

/** A registered tool, reached through the same registration path the plugin uses. */
function toolsFor(maxTokens: number) {
  const registered: Array<{ name: string; execute: (input: unknown, context: unknown) => Promise<any> }> = []
  const api = {
    tool: {
      async transform(fn: (editor: { list: () => any[]; add: (spec: any) => void }) => void) {
        fn({ list: () => registered, add: (spec: any) => registered.push(spec) })
      },
    },
  }
  return {
    api,
    registered,
    ready: registerRetrieval(api, { backend: { call }, timeoutMs: CALL_TIMEOUT_MS, maxTokens } as any),
  }
}

const tokensOf = (text: string) => Math.ceil([...text].length / 4)
const bytesOf = (text: string) => Buffer.byteLength(text, "utf8")
const linesOf = (text: string) => text.split("\n").length

/** Fold the rows into one block on the given session, and return that block's handle. */
async function foldRows(session: string, rows: Array<{ id: string; type: string; raw: unknown }>, summary: string): Promise<string> {
  const synced = await call({ verb: "sync", session, target_tokens: 1000, deficit: 0, rows })
  if (synced?.fold) await call({ verb: "commit", session, fold: synced.fold.token, summary })
  const after = await call({ verb: "sync", session, target_tokens: 1000, deficit: 0, rows })
  const entry = (Array.isArray(after?.projection) ? after.projection : []).find((e: any) => e.kind === "summary")
  if (typeof entry?.block !== "number") {
    throw new Error(`no block folded on ${session}: sync=${JSON.stringify(synced).slice(0, 400)} after=${JSON.stringify(after).slice(0, 400)}`)
  }
  return checkpointHandle(entry.block)
}

/** Small rows that make the fold worth committing, after the rows under test. */
const fillers = (prefix: string) =>
  Array.from({ length: 24 }, (_, n) => ({
    id: `${prefix}_${String(n).padStart(3, "0")}`,
    type: "user",
    raw: { type: "user", text: `filler ${n}: ${"the page a caller walks is the page the daemon served. ".repeat(4)}` },
  }))

/** Strip a part's heading and continuation line, keeping the page text it carries. */
function contentOf(text: string, parts: number): string {
  if (parts <= 1) return text
  const headEnd = text.indexOf("\n\n")
  const tail = text.lastIndexOf("\n\n[Expansion part ")
  return text.slice(headEnd + 2, tail)
}

/** Every page of a handle through the registered tool, each part followed by the digest
 * the daemon printed. Returns one entry per page: its parts' text, and the part outputs. */
async function readPages(tool: any, handle: string, sessionID: string) {
  const pages: Array<{ page: number; outputs: string[]; parts: number; joined: string }> = []
  const first = await tool.execute({ handle, depth: "full" }, { sessionID })
  const pageCount = Number(first?.structured?.pages ?? 1)
  for (let page = 1; page <= pageCount; page++) {
    const head = page === 1 ? first : await tool.execute({ handle, depth: "full", page }, { sessionID })
    const parts = Number(head?.structured?.parts ?? 1)
    const digest = head?.structured?.digest as string | undefined
    const outputs = [String(head?.content?.[0]?.text ?? "")]
    let joined = contentOf(outputs[0]!, parts)
    for (let part = 2; part <= parts; part++) {
      // The continuation the tool printed is followed, not rebuilt.
      const printed = /Continue with fold_expand\((\{.*?\})\)\./.exec(outputs[part - 2]!)
      const args = printed ? JSON.parse(printed[1]!) : { handle, depth: "full", page, part, digest }
      const next = await tool.execute(args, { sessionID })
      const text = String(next?.content?.[0]?.text ?? "")
      outputs.push(text)
      joined += contentOf(text, parts)
    }
    pages.push({ page, outputs, parts, joined })
  }
  return pages
}

try {
  const tool8k = toolsFor(8000)
  await tool8k.ready
  const expandTool = tool8k.registered.find((t) => t.name === "fold_expand")
  if (!expandTool) throw new Error("fold_expand not registered")

  // (a) several rows, about 30,000 characters (about 7,500 tokens): one page, one part.
  const near = Array.from({ length: 6 }, (_, n) => ({
    id: `msg_near_${n}`,
    type: "user",
    raw: { type: "user", text: `row ${n} ${"near eight thousand tokens ".repeat(Math.ceil(5000 / 26))}` },
  }))
  const nearText = near.map((r) => r.raw.text).join("")
  const nearHandle = await foldRows(FOLD_SESSION, near, "SUMMARY-NEAR")
  const nearAnswer = await expandTool.execute({ handle: nearHandle, depth: "full" }, { sessionID: FOLD_SESSION })
  check(
    "(a) a page near 8,000 tokens comes back as one part with no part heading",
    nearText.length >= 28_000 &&
      nearAnswer?.structured?.parts === undefined &&
      !String(nearAnswer?.content?.[0]?.text ?? "").includes("[Expansion part"),
    `chars=${nearText.length} pages=${nearAnswer?.structured?.pages} parts=${nearAnswer?.structured?.parts ?? 1}`,
  )

  // (b) one row of about 80,000 ASCII characters (about 20,000 tokens): parts hold tokens,
  // not characters. The daemon refuses to fold one row of 100,000 characters (its fold source
  // cap sits between about 21,500 and 25,000 estimated tokens), so 80,000 is the largest
  // single row that reaches a block.
  const bigText = `BIG_HEAD ${"abcdefghij ".repeat(Math.ceil(80_000 / 12))}BIG_TAIL`
  const big = [{ id: "msg_big", type: "user", raw: { type: "user", text: bigText } }, ...fillers("msg_big_fill")]
  const bigSession = "ses_token_parts_big"
  const bigHandle = await foldRows(bigSession, big, "SUMMARY-BIG")
  const bigTarget = { session: bigSession, timeoutMs: CALL_TIMEOUT_MS, backend: { call }, maxTokens: 8000 }
  const bigPages = await readPages(expandTool, bigHandle, bigSession)
  let joinOk = true
  let partsOk = true
  const detail: string[] = []
  for (const p of bigPages) {
    const o = await expand(bigTarget, bigHandle, "full", p.page)
    if (!o.ok) throw new Error(`page ${p.page} expansion failed`)
    const overhead = Math.max(0, tokensOf(o.text) - o.items.reduce((s, i) => s + tokensOf(i.text), 0))
    const budget = 8000 + overhead
    const expected = Math.ceil(tokensOf(o.text) / budget)
    joinOk = joinOk && p.joined === o.text
    partsOk = partsOk && p.parts === expected && p.outputs.length === p.parts
    detail.push(`page${p.page}:parts=${p.parts}/expected=${expected}/tokens=${tokensOf(o.text)}`)
  }
  check(
    "(b) an 80,000-character row joins back exactly, page by page",
    joinOk && bigPages.length >= 1,
    `chars=${bigText.length} pages=${bigPages.length}`,
  )
  check(
    "(b) each page is cut into ceil(tokens / 8,000 + overhead) parts, not characters / 8,000",
    partsOk,
    `${detail.join(" ")} char_parts_would_be=${Math.ceil(bigText.length / 8000)}`,
  )

  // (c) multi-byte text and 5,000 short lines: each tool output stays under the host cut.
  const multi = [
    { id: "msg_multi", type: "user", raw: { type: "user", text: `MB_HEAD ${"€".repeat(20_000)} MB_TAIL` } },
    {
      id: "msg_lines",
      type: "user",
      raw: { type: "user", text: Array.from({ length: 5000 }, (_, n) => `l${n}`).join("\n") },
    },
    ...fillers("msg_multi_fill"),
  ]
  const multiHandle = await foldRows("ses_token_parts_multi", multi, "SUMMARY-MULTI")
  const multiTarget = { session: "ses_token_parts_multi", timeoutMs: CALL_TIMEOUT_MS, backend: { call }, maxTokens: 8000 }
  const multiPages = await readPages(expandTool, multiHandle, "ses_token_parts_multi")
  const outputs = multiPages.flatMap((p) => p.outputs)
  const withinHost = outputs.every((o) => bytesOf(o) < 51_200 && linesOf(o) < 2000)
  let multiJoined = true
  for (const p of multiPages) {
    const o = await expand(multiTarget, multiHandle, "full", p.page)
    if (!o.ok || o.text !== p.joined) multiJoined = false
  }
  check(
    "(c) multi-byte text and 5,000 short lines stay under 51,200 bytes and 2,000 lines per output and join back exactly",
    withinHost && multiJoined,
    `outputs=${outputs.length} max_bytes=${Math.max(...outputs.map(bytesOf))} max_lines=${Math.max(...outputs.map(linesOf))}`,
  )

  // (d) a smaller budget makes smaller parts.
  const tool1k = toolsFor(1000)
  await tool1k.ready
  const smallTool = tool1k.registered.find((t) => t.name === "fold_expand")!
  const smallPages = await readPages(smallTool, bigHandle, bigSession)
  const smallTarget = { ...bigTarget, maxTokens: 1000 }
  let smallJoinOk = true
  let smallBudgetOk = true
  let maxSmall = 0
  const smallDetail: string[] = []
  for (const p of smallPages) {
    const o = await expand(smallTarget, bigHandle, "full", p.page)
    if (!o.ok) throw new Error(`page ${p.page} expansion failed at 1,000 tokens`)
    const overhead = Math.max(0, tokensOf(o.text) - o.items.reduce((s, i) => s + tokensOf(i.text), 0))
    const budget = 1000 + overhead
    const partTokens = p.outputs.map((out) => tokensOf(contentOf(out, p.parts)))
    maxSmall = Math.max(maxSmall, ...partTokens)
    smallJoinOk = smallJoinOk && p.joined === o.text
    smallBudgetOk = smallBudgetOk && partTokens.every((t) => t <= budget)
    smallDetail.push(`page${p.page}:parts=${p.parts}/budget=${budget}`)
  }
  check(
    "(d) a 1,000-token budget makes smaller parts, each within 1,000 tokens plus that page's overhead",
    smallBudgetOk && smallPages.length > 0 && smallPages.reduce((s, p) => s + p.parts, 0) > bigPages.reduce((s, p) => s + p.parts, 0),
    `${smallDetail.join(" ")} max_part_tokens=${maxSmall} big_parts=${bigPages.reduce((s, p) => s + p.parts, 0)}`,
  )
  check(
    "(d) the 1,000-token pages join back exactly, page by page",
    smallJoinOk,
    `pages=${smallPages.length}`,
  )

  // (e) fold_search: previews only, one answer, never the payload.
  const needle = "NEEDLE_TOKEN_PARTS"
  const payload = `${needle} ${"searchable payload ".repeat(1200)}`
  await call({ verb: "sync", session: SEARCH_SESSION, target_tokens: 200_000, deficit: 0, rows: [{ id: "msg_s1", type: "user", raw: { type: "user", text: payload } }] })
  const searchTool = tool8k.registered.find((t) => t.name === "fold_search")
  if (!searchTool) throw new Error("fold_search not registered")
  const found = await searchTool.execute({ query: needle }, { sessionID: SEARCH_SESSION })
  const answer = String(found?.content?.[0]?.text ?? "")
  const lines = answer.split("\n").filter((l) => l.length > 0)
  const previewsOk = lines.every((line) => {
    const cut = line.indexOf("  ")
    return cut >= 0 && [...line.slice(cut + 2)].length <= 200
  })
  check(
    "(e) fold_search answers in one text block of previews of at most 200 characters, never the payload",
    (found?.structured?.matches ?? 0) >= 1 && found?.content?.length === 1 && previewsOk && answer.length < 2000 && !answer.includes("[Expansion part"),
    `matches=${found?.structured?.matches} answer_chars=${answer.length}`,
  )
} catch (error) {
  failures++
  console.log(`FAIL ${error instanceof Error ? error.message : String(error)}`)
} finally {
  child.kill()
  rmSync(dir, { recursive: true, force: true })
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
