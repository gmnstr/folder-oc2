// Safety: local read-only check using the debug daemon and the registered fold_expand tool; no network or provider calls.
// Issue 99: a cut in a digested row is never silent. The daemon digests a large tool row;
// the digest's marker states the exact count it cut (head + count + tail is the whole
// rendering), prints the fold_expand call, and that call, followed through every
// continuation, returns the whole row with the middle the digest cut.
//
// Part 2 retrieves a mixed row at the shipped 8,000-token expansion budget. The row is stored
// whole, so this is a guard on retrieval, not a test of the digest change.
//
// Two things this check does not cover, and why:
// - The planner's digest candidate filter (project/src/main.rs digest_oversized) never takes
//   an assistant row that carries text beside a tool part, so the daemon never digests a mixed
//   row, and this check digests a tool-only row. Mixed rows are covered by the unit tests in
//   project/src/digest.rs (head/tail cut with both kinds named).
// - A fold prompt cutting a row over summary_row_chars is reached through the daemon's planner
//   only when the row is not withheld as a tool exchange, which the shipped policy does not
//   allow for these shapes. That cut is covered in-process by a_fold_prompt_states_the_exact_count_it_cut_from_a_long_row
//   (project/src/main.rs), which runs the same sync the daemon runs.

import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"
import { policyFile } from "./policy.ts"
import { registerRetrieval } from "../plugin/retrieval.ts"

const dir = mkdtempSync(join(tmpdir(), "acp-mixed-row-elision-"))

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

function startDaemon(stateDir: string) {
  const proc = Bun.spawn(daemonArgv(stateDir, [], policyFile()), { stdin: "pipe", stdout: "pipe", stderr: "inherit" })
  let buffer = ""
  const waiting: Array<{ resolve(v: any): void; reject(e: Error): void }> = []
  const pump = (async () => {
    const reader = (proc.stdout as ReadableStream<Uint8Array>).getReader()
    const dec = new TextDecoder()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) {
        for (const w of waiting.splice(0)) w.reject(new Error("daemon stdout closed"))
        return
      }
      buffer += dec.decode(value, { stream: true })
      for (let nl = buffer.indexOf("\n"); nl >= 0; nl = buffer.indexOf("\n")) {
        const line = buffer.slice(0, nl)
        buffer = buffer.slice(nl + 1)
        if (!line.trim()) continue
        waiting.shift()?.resolve(JSON.parse(line))
      }
    }
  })()
  return {
    call(request: unknown): Promise<any> {
      return new Promise((resolve, reject) => {
        waiting.push({ resolve, reject })
        ;(proc.stdin as any).write(`${JSON.stringify(request)}\n`)
        ;(proc.stdin as any).flush?.()
      })
    },
    async stop() {
      proc.kill()
      await pump
    },
  }
}

/** The fold_expand call the text prints for a handle, as the model would copy it. */
function printedCall(text: string): string | null {
  const m = /fold_expand\(\{ handle: "(row:\d+)" \}\)/.exec(text)
  return m ? m[1]! : null
}

/** The text the digest's cut leaves out: the rendering minus its head and tail. */
function cutOf(digest: string): { head: string; count: number; tail: string; marker: string } | null {
  const headerEnd = digest.indexOf("\n", digest.indexOf("sha256: ")) + 1
  const body = digest.slice(headerEnd)
  const at = body.search(/\[… \d+ characters (?:of tool output )?left out/)
  if (at < 0) return null
  const end = body.indexOf("…]", at) + "…]".length
  const count = Number(/\[… (\d+) characters/.exec(body.slice(at))?.[1] ?? NaN)
  return {
    head: body.slice(0, at).replace(/\n$/, ""),
    count,
    tail: body.slice(end).replace(/^\n/, ""),
    marker: body.slice(at, end),
  }
}

const daemon = startDaemon(dir)
try {
  // Registers the real retrieval tools against the daemon at the given expansion budget.
  async function registerWith(maxTokens: number): Promise<{ name: string; execute: (input: unknown, context: unknown) => Promise<any> } | undefined> {
    const tools: Array<{ name: string; execute: (input: unknown, context: unknown) => Promise<any> }> = []
    const api = {
      tool: {
        async transform(fn: (editor: { list: () => any[]; add: (spec: any) => void }) => void) {
          fn({ list: () => tools, add: (spec: any) => { tools.push(spec) } })
        },
      },
    }
    await registerRetrieval(api, {
      backend: { call: (req: unknown) => daemon.call({ version: 2, ...(req as Record<string, unknown>) }) },
      timeoutMs: 10_000,
      maxTokens,
    } as any)
    return tools.find((t) => t.name === "fold_expand")
  }
  const foldExpand = await registerWith(200_000)
  check("registered tool is named fold_expand", Boolean(foldExpand))

  async function expandAll(handle: string, sessionID: string, tool = foldExpand): Promise<string> {
    if (!tool) return ""
    const first = await tool.execute({ handle }, { sessionID })
    const parts = Number(first?.structured?.parts ?? 1)
    const digest = first?.structured?.digest as string | undefined
    const chunks = [String(first?.content?.[0]?.text ?? "")]
    for (let p = 2; p <= parts; p++) {
      const next = await tool.execute({ handle, page: Number(first?.structured?.page ?? 1), part: p, digest }, { sessionID })
      chunks.push(String(next?.content?.[0]?.text ?? ""))
    }
    // Each part opens with a header line and closes with a footer line, neither of
    // which is part of the row: the row is the parts' content joined end to end.
    return chunks
      .map((chunk) => chunk.replace(/^\[Expansion part \d+\/\d+: [^\n]*?\]\n\n/, "").replace(/\n\n\[Expansion part \d+\/\d+; [^\n]*?\]$/, ""))
      .join("")
  }

  // Part 1: a large tool row, digested. The middle token sits well inside the cut.
  const session1 = "ses_mixed_elision_tool"
  const middle = "MIDDLE_TOKEN_OMEGA"
  const body1 = `HEAD_TOKEN_ALPHA ${"alpha beta gamma ".repeat(3_000)}${middle} ${"delta epsilon zeta ".repeat(3_000)}TAIL_TOKEN_ZETA`
  const toolPart = { type: "tool", name: "bash", state: { status: "completed", input: { command: "cat huge.log" }, content: [{ type: "text", text: body1 }] } }
  // The daemon sorts object keys, so a tool output's content renders as {"text":…,"type":"text"}.
  const rendering1 = `[tool bash completed] ${JSON.stringify({ command: "cat huge.log" })} ${JSON.stringify([{ text: body1, type: "text" }])}`
  const rows1 = [
    { id: "msg_d0", type: "assistant", raw: { type: "assistant", content: [toolPart] } },
    { id: "msg_d1", type: "user", raw: { type: "user", text: "read it" } },
    { id: "msg_d2", type: "user", raw: { type: "user", text: "tail one" } },
    { id: "msg_d3", type: "user", raw: { type: "user", text: "tail two" } },
    { id: "msg_d4", type: "user", raw: { type: "user", text: "tail three" } },
  ]
  const synced1 = await daemon.call({ version: 2, verb: "sync", session: session1, target_tokens: 1_500, deficit: 0, rows: rows1 })
  const entry1 = (synced1.projection ?? []).find((e: any) => e.kind === "summary" && Array.isArray(e.covers) && e.covers.includes("msg_d0"))
  const digest1 = String(entry1?.text ?? "")
  check("the oversized tool row is digested", digest1.startsWith("digest — original retained"), digest1.slice(0, 80))
  const cut1 = cutOf(digest1)
  check("the cut names its exact count and the call", cut1 !== null && cut1.count > 0 && /fold_expand\(\{ handle: "row:\d+" \}\) returns the row; a long row comes in parts/.test(cut1.marker), cut1?.marker ?? digest1.slice(0, 200))
  check(
    "head, count and tail are the whole rendering, exactly",
    cut1 !== null && rendering1.startsWith(cut1.head) && rendering1.endsWith(cut1.tail) && cut1.head.length + cut1.count + cut1.tail.length === rendering1.length,
    cut1 ? `head=${cut1.head.length} count=${cut1.count} tail=${cut1.tail.length} rendering=${rendering1.length}` : "",
  )
  check("the cut middle is not in the projection", !digest1.includes(middle))
  const handle1 = printedCall(digest1)
  check("the marker prints the fold_expand call", handle1 !== null, handle1 ?? digest1.slice(0, 160))
  const expanded1 = handle1 ? await expandAll(handle1, session1) : ""
  check(
    "the printed call, followed through every continuation, returns the whole row with its middle",
    expanded1 === rendering1,
    `len=${expanded1.length}`,
  )
  // Part 2: retrieval of a row made of prose and two large tool outputs, at the shipped
  // expansion budget (8,000 tokens). The row is stored whole, so the expansion must equal the
  // whole rendering, with the unique middle prose in it and no text missing.
  const session3 = "ses_mixed_retrieval"
  const kappa = "UNIQUE_MIDDLE_TOKEN_KAPPA"
  const toolA = "abcdefghij".repeat(6_500)
  const toolB = "klmnopqrst".repeat(6_500)
  const proseHead = "R_PROSE_HEAD: the first sentence of the row."
  const proseMid = `${kappa}: the sentence that sits between the two outputs.`
  const proseTail = "R_PROSE_TAIL: the closing sentence of the row."
  const row3 = {
    type: "assistant",
    content: [
      { type: "text", text: proseHead },
      { type: "tool", name: "bash", state: { status: "completed", input: { command: "cat a.log" }, content: [{ type: "text", text: toolA }] } },
      { type: "text", text: proseMid },
      { type: "tool", name: "bash", state: { status: "completed", input: { command: "cat b.log" }, content: [{ type: "text", text: toolB }] } },
      { type: "text", text: proseTail },
    ],
  }
  const rendering3 = [
    proseHead,
    `[tool bash completed] ${JSON.stringify({ command: "cat a.log" })} ${JSON.stringify([{ text: toolA, type: "text" }])}`,
    proseMid,
    `[tool bash completed] ${JSON.stringify({ command: "cat b.log" })} ${JSON.stringify([{ text: toolB, type: "text" }])}`,
    proseTail,
  ].join("\n")
  const synced3 = await daemon.call({
    version: 2,
    verb: "sync",
    session: session3,
    target_tokens: 200_000,
    deficit: 0,
    rows: [
      { id: "msg_r0", type: "assistant", raw: row3 },
      { id: "msg_r1", type: "user", raw: { type: "user", text: "next" } },
    ],
  })
  check("the mixed row is stored", synced3.ok === true)
  const resolved3 = await daemon.call({ version: 2, verb: "expand", session: session3, handle: "msg_r0", depth: "full", max_tokens: 200_000 })
  const rowHandle3 = String(resolved3.items?.[0]?.handle ?? "")
  check("the row's handle is a row:<seq>", /^row:\d+$/.test(rowHandle3), rowHandle3)
  const tool8k = await registerWith(8_000)
  check("the shipped 8,000-token retrieval tool is registered", Boolean(tool8k))
  const whole3 = await expandAll(rowHandle3, session3, tool8k)
  check(
    "fold_expand at 8,000 tokens, following every continuation, returns the whole row",
    whole3 === rendering3,
    `len=${whole3.length} rendering=${rendering3.length}`,
  )
  check("the unique middle prose is in the retrieved row", whole3.includes(kappa))
} finally {
  await daemon.stop()
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
