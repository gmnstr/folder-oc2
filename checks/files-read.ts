// The `Files read:` index (item 6): the daemon computes the files its rows read and the line
// ranges the reads showed, and writes them into the stored summary under `Files read:`. The fold
// prompt does not list them; it says the context manager adds the list.
//
//   bun checks/files-read.ts     (needs project/target/debug/folder-oc2d)
//
// Reads come in both stored shapes: the assistant tool part, and the OpenCode 2.5.1
// `tool-result` part with a bare text result or a list of text parts. Their text comes in
// the 2.5.1 form (`Read file P, lines A-B`, then the numbered lines) or the tagged form. The rows hold one
// file read twice in overlapping ranges, one file with a gap, and one whose read is
// followed by a system-reminder. The daemon must list exactly:
//
//   - src/a.ts: lines 1-80           (1-50 and 40-80, merged)
//   - src/b.ts: lines 1-10, 20-30    (a gap stays a gap)
//   - src/c.ts: lines 1-5            (the reminder is not a line)
//
// in order of last read. The stored summary carries that list in front of its index, and a
// rollup over the two summaries stores the union of their lists.
//
// The fixture uses a purpose-built policy whose gates are one token, so a fold is offered
// at once; the shipped policy holds a fold back for growth (see expand-merged-handle.ts).
// The check runs against the real debug daemon and deletes its scratch directory.

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"

const SESSION = "ses_files_read"
const dir = mkdtempSync(join(tmpdir(), "acp-files-read-"))
const LIMIT = 1500
const CALL_TIMEOUT_MS = 10_000
const INTRO = 'Files read in this section (computed from the tool results; copy these lines into "Files read:"):'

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

const shipped = JSON.parse(readFileSync(`${import.meta.dir}/../project/settings-v3.json`, "utf8"))
const tuned = {
  ...shipped,
  nudge_growth_tokens: 1,
  min_growth_floor: 1,
  min_pressure_benefit_tokens: 1,
  tier_nudge_tokens: { t1: 1, t2: 1, t3: 1 },
}
const settingsPath = join(dir, "settings-fold-now.json")
writeFileSync(settingsPath, JSON.stringify(tuned))

const child = Bun.spawn(daemonArgv(dir, [], settingsPath), { stdin: "pipe", stdout: "pipe", stderr: "inherit" })
const reader = (child.stdout as ReadableStream<Uint8Array>).getReader()
const decoder = new TextDecoder()
let buffer = ""
const waiting: Array<{ settle(reply: any): void; fail(error: Error): void }> = []

void (async () => {
  for (;;) {
    const { done, value } = await reader.read()
    if (done) {
      for (const waiter of waiting.splice(0, waiting.length)) waiter.fail(new Error("the daemon closed its stdout"))
      return
    }
    buffer += decoder.decode(value, { stream: true })
    for (let nl = buffer.indexOf("\n"); nl >= 0; nl = buffer.indexOf("\n")) {
      const line = buffer.slice(0, nl)
      buffer = buffer.slice(nl + 1)
      if (!line.trim()) continue
      waiting.shift()?.settle(JSON.parse(line))
    }
  }
})()

function call(request: Record<string, unknown>): Promise<any> {
  return new Promise((resolve, reject) => {
    let done = false
    const timer = setTimeout(() => {
      if (done) return
      done = true
      reject(new Error(`the daemon did not answer ${String(request.verb)} within ${CALL_TIMEOUT_MS}ms`))
    }, CALL_TIMEOUT_MS)
    waiting.push({
      settle(reply) {
        if (done) return
        done = true
        clearTimeout(timer)
        resolve(reply)
      },
      fail(error) {
        if (done) return
        done = true
        clearTimeout(timer)
        reject(error)
      },
    })
    child.stdin.write(`${JSON.stringify({ version: 2, session: SESSION, ...request })}\n`)
    child.stdin.flush?.()
  })
}

// The numbered lines of a read. Line 5 of b.ts holds text that looks like a line number; only
// the leading number counts.
function numberedLines(path: string, first: number, last: number): string {
  let text = ""
  for (let line = first; line <= last; line += 1) {
    const body = path === "src/b.ts" && line === 5 ? "9: a number inside the text" : `code of ${path} line ${line}`
    text += `${line}: ${body}\n`
  }
  return text
}

// The tagged result text an older host stored: the path, the type, the numbered lines in a
// content block, and the note a read adds.
function readText(path: string, first: number, last: number, after = ""): string {
  const text = `<path>${path}</path>\n<type>file</type>\n<content>\n${numberedLines(path, first, last)}\n(Showing lines ${first}-${last} of 300. Use offset=${last + 1} to continue.)\n</content>`
  return text + after
}

// The OpenCode 2.5.1 result text, as the paid runs stored it: one header line, then the numbered
// lines, with no tags and no closing note.
function plainReadText(path: string, first: number, last: number, after = ""): string {
  return `Read file ${path}, lines ${first}-${last}\n${numberedLines(path, first, last).trimEnd()}${after}`
}

// Shape 1: the tool part of an assistant message, with the result in `state`.
function toolPartRow(id: string, path: string, first: number, last: number) {
  return {
    id,
    raw: {
      id,
      role: "assistant",
      content: [{ type: "tool", name: "read", state: { status: "completed", input: { path }, content: [{ type: "text", text: readText(path, first, last) }] } }],
    },
  }
}

// Shape 1 with the 2.5.1 result text: the same host can store either form.
function toolPartPlainRow(id: string, path: string, first: number, last: number) {
  return {
    id,
    raw: {
      id,
      role: "assistant",
      content: [{ type: "tool", name: "read", state: { status: "completed", input: { path }, content: [{ type: "text", text: plainReadText(path, first, last) }] } }],
    },
  }
}

// The assistant message that made a read call. A tool result without its call is not folded
// (the daemon holds it back), so each shape 2 result follows its call, as the host writes them.
function callRow(id: string, path: string) {
  return { id: `${id}_call`, raw: { id: `${id}_call`, role: "assistant", content: [{ type: "tool-call", id: `call_${id}`, name: "read", input: { path } }] } }
}

// Shape 2: the OpenCode 2.5.1 `tool-result` part on a `role: "tool"` row, bare text result.
function resultTextRow(id: string, path: string, first: number, last: number, after = "") {
  return {
    id,
    raw: { id, role: "tool", content: [{ type: "tool-result", id: `call_${id}`, name: "read", result: { type: "text", value: plainReadText(path, first, last, after) } }] },
  }
}

// Shape 2, the list form: `result` holds a list of text parts.
function resultListRow(id: string, path: string, first: number, last: number) {
  return {
    id,
    raw: {
      id,
      role: "tool",
      content: [{ type: "tool-result", id: `call_${id}`, name: "read", result: { type: "content", value: [{ type: "text", text: plainReadText(path, first, last) }] } }],
    },
  }
}

let emitted = 0
function filler(count: number) {
  const out: Array<{ id: string; raw: Record<string, unknown> }> = []
  for (let index = 0; index < count; index += 1) {
    const id = `msg_f_${String(emitted).padStart(3, "0")}`
    out.push({ id, raw: { id, role: index % 2 === 0 ? "user" : "assistant", content: [{ type: "text", text: `note ${emitted}: ${"the reader keeps going. ".repeat(12)}` }] } })
    emitted += 1
  }
  return out
}

let rows: Array<{ id: string; raw: Record<string, unknown> }> = [
  { id: "msg_u0", raw: { id: "msg_u0", role: "user", content: [{ type: "text", text: "read the three files and report" }] } },
  toolPartRow("msg_r1", "src/a.ts", 1, 50),
  toolPartRow("msg_r2", "src/b.ts", 1, 10),
  callRow("msg_r3", "src/a.ts"),
  resultTextRow("msg_r3", "src/a.ts", 40, 80),
  callRow("msg_r4", "src/b.ts"),
  resultListRow("msg_r4", "src/b.ts", 20, 30),
  callRow("msg_r5", "src/c.ts"),
  resultTextRow("msg_r5", "src/c.ts", 1, 5, "\n<system-reminder>\nThe file was read from disk.\n</system-reminder>"),
  ...filler(30),
]

let lastSync: any = null
async function proposal(): Promise<any> {
  const synced = await call({ verb: "sync", target_tokens: LIMIT, deficit: 0, rows })
  lastSync = synced
  return synced?.fold ?? null
}

/** The lines of the computed list in a prompt: the ones after its intro, up to the first other line. */
function listedLines(prompt: string): string[] {
  const at = prompt.indexOf(INTRO)
  if (at < 0) return []
  const lines: string[] = []
  for (const line of prompt.slice(at + INTRO.length).split("\n").slice(1)) {
    if (!line.startsWith("- ")) break
    lines.push(line)
  }
  return lines
}

const EXPECTED_FIRST = ["- src/a.ts: lines 1-80", "- src/b.ts: lines 1-10, 20-30", "- src/c.ts: lines 1-5"]
const EXPECTED_SECOND = ["- src/d.ts: lines 1-3", "- src/e.ts: lines 7-9"]
const EXPECTED_ROLLUP = [...EXPECTED_FIRST, ...EXPECTED_SECOND]
// The prompt of a fold or a rollup that the daemon writes the list for: it says so, and holds no list.
const daemonWritesList = (prompt: string) => prompt.includes("The context manager itself adds the list of files that were read")
const ROLLUP_ASK = "The context manager itself puts a Constraints block and a Files read list in front of your answer"

// A merge's file list is held to a share of what its summaries hold, so each index here is as long as a
// small real one; with two short lines the merge would leave files out.
const INDEX_PAD = `Index: ${"the review keeps each module in order and records its line. ".repeat(10)}`.trimEnd()

async function commit(fold: any, summary: string): Promise<any> {
  await call({ verb: "commit", fold: fold.token, summary })
  const after = await call({ verb: "sync", target_tokens: LIMIT, deficit: 0, rows })
  return Array.isArray(after?.projection) ? after.projection : []
}

/** The stored summary that holds `marker`, from the projection the daemon shows after a commit. */
async function storedWith(marker: string): Promise<string> {
  const synced: any = await call({ verb: "sync", target_tokens: LIMIT, deficit: 0, rows })
  const projection: any[] = Array.isArray(synced?.projection) ? synced.projection : []
  const found = projection.find((entry: any) => entry.kind === "summary" && typeof entry.text === "string" && entry.text.includes(marker))
  return typeof found?.text === "string" ? found.text : ""
}

try {
  // 1. The first fold: the list is computed from the rows, and the template asks for the section.
  let first: any = null
  for (let attempt = 0; attempt < 4 && first === null; attempt += 1) {
    first = await proposal()
    if (first === null) rows = [...rows, ...filler(20)]
  }
  if (first === null) throw new Error(`the daemon offered no fold over the read rows: ${JSON.stringify(lastSync).slice(0, 600)}`)
  const firstPrompt = String(first.prompt ?? "")
  check("a fold is offered over the read rows", !firstPrompt.startsWith("Merge"), `prompt=${firstPrompt.length} chars`)
  check("the fold prompt leaves the Files read list to the daemon, and holds no list", daemonWritesList(firstPrompt) && listedLines(firstPrompt).length === 0 && !firstPrompt.includes("Files read in this section"), JSON.stringify(listedLines(firstPrompt)))

  // 2. The model writes no list. The stored summary holds the computed list in front of its index.
  const SUMMARY_1 = ["Constraints:", "- none", "End constraints.", "", "Goal: index the files that were read", INDEX_PAD].join("\n")
  await commit(first, SUMMARY_1)
  const stored1 = await storedWith("Goal: index the files that were read")
  check(
    "the stored summary holds the exact computed list of files and ranges, after its Constraints block",
    stored1 ===
      ["Constraints:", "- none", "End constraints.", "", "Files read:", ...EXPECTED_FIRST, "", "Goal: index the files that were read", INDEX_PAD].join("\n"),
    JSON.stringify(stored1).slice(0, 300),
  )

  // 3. Second batch of reads, a second summary.
  rows = [
    ...rows,
    { id: "msg_u2", raw: { id: "msg_u2", role: "user", content: [{ type: "text", text: "now the next two files" }] } },
    callRow("msg_r6", "src/d.ts"),
    resultListRow("msg_r6", "src/d.ts", 1, 3),
    toolPartPlainRow("msg_r7", "src/e.ts", 7, 9),
    ...filler(30),
  ]
  let second: any = null
  for (let attempt = 0; attempt < 4 && second === null; attempt += 1) {
    const offered = await proposal()
    if (offered !== null && !String(offered.prompt ?? "").startsWith("Merge")) second = offered
    else rows = [...rows, ...filler(20)]
  }
  if (second === null) throw new Error("the daemon offered no second fold")
  const secondPrompt = String(second.prompt ?? "")
  check("the second fold's prompt leaves the Files read list to the daemon", daemonWritesList(secondPrompt) && listedLines(secondPrompt).length === 0)
  const SUMMARY_2 = ["Constraints:", "- none", "End constraints.", "", "Goal: the next two files", INDEX_PAD].join("\n")
  await commit(second, SUMMARY_2)
  const stored2 = await storedWith("Goal: the next two files")
  check(
    "the second stored summary holds exactly the list of its own rows' files",
    stored2 === ["Constraints:", "- none", "End constraints.", "", "Files read:", ...EXPECTED_SECOND, "", "Goal: the next two files", INDEX_PAD].join("\n"),
    JSON.stringify(stored2).slice(0, 300),
  )

  // 4. Two summaries stand, so a rollup is offered. Its prompt holds both summaries and asks for an index only.
  let rollup: any = null
  for (let attempt = 0; attempt < 6 && rollup === null; attempt += 1) {
    const offered = await proposal()
    if (offered !== null && String(offered.prompt ?? "").startsWith("Merge the conversation summaries below")) rollup = offered
    else rows = [...rows, ...filler(20)]
  }
  if (rollup === null) throw new Error("the daemon offered no rollup over the two summaries")
  const rollupPrompt = String(rollup.prompt ?? "")
  check("the rollup prompt says the daemon writes the Constraints block and the Files read list", rollupPrompt.includes(ROLLUP_ASK) && !rollupPrompt.includes("Files read in this section"))
  await commit(rollup, "Goal: the two summaries\nOpen objectives: none")
  const storedRollup = await storedWith("Goal: the two summaries")
  check(
    "the rollup stores the union of its two summaries' lists, every file and range",
    storedRollup === ["Constraints:", "- none", "End constraints.", "", "Files read:", ...EXPECTED_ROLLUP, "", "Goal: the two summaries", "Open objectives: none"].join("\n"),
    JSON.stringify(storedRollup).slice(0, 400),
  )
} catch (error) {
  failures += 1
  console.log(`FAIL the check itself reached the end (${error instanceof Error ? error.message : String(error)})`)
} finally {
  child.kill()
  rmSync(dir, { recursive: true, force: true })
}

console.log(`files-read: ${passed} ok, ${failures} failed`)
process.exit(failures === 0 ? 0 : 1)
