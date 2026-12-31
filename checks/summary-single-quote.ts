#!/usr/bin/env bun
// A covered row is quoted once in a summary request on the session route. The conversation the
// request carries already shows the rows a fold covers, so the fold prompt names them by id and
// quotes none of them again; without the handoff, or without the view, the prompt quotes them all.
//
// The fold offers come from the real `folder-oc2d` daemon. The summary call goes through the
// plugin's `summaryWork` against a stub host. Each covered row carries one unique sentence in its
// middle, and the check counts that sentence in the captured request.
//
// Run: bun checks/summary-single-quote.ts        Exits non-zero on a fault.

import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { createHash } from "node:crypto"
import { daemonArgv } from "./daemon-args.ts"
import { policyFile } from "./policy.ts"
import { throughResponseHook } from "./support/provider-response.ts"

Bun.plugin({
  name: "stub-opencode-plugin",
  setup(build) {
    build.module("@opencode/plugin", () => ({
      loader: "object",
      exports: { Plugin: { define: (spec: unknown) => spec } },
    }))
  },
})

const { wireSummaryRoute, wireHandoff, summaryWork } = (await import("../plugin/index.ts")) as any

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

// ---- The daemon ------------------------------------------------------------------------------

// The fixture of `checks/budget.ts`: a window at which one leaf fold is due after a few rows.
const LIMIT = 1600
const dir = mkdtempSync(join(tmpdir(), "acp-single-quote-"))
const proc = Bun.spawn(daemonArgv(dir, [], policyFile({}, "single-quote")), { stdin: "pipe", stdout: "pipe", stderr: "inherit" })
const decoder = new TextDecoder()
const waiting: Array<(line: string) => void> = []
let buffer = ""
void (async () => {
  const reader = (proc.stdout as ReadableStream<Uint8Array>).getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return
    buffer += decoder.decode(value, { stream: true })
    for (let nl = buffer.indexOf("\n"); nl >= 0; nl = buffer.indexOf("\n")) {
      const line = buffer.slice(0, nl)
      buffer = buffer.slice(nl + 1)
      if (line.trim()) waiting.shift()?.(line)
    }
  }
})()
function call(request: unknown): Promise<any> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("the daemon did not answer")), 10_000)
    waiting.push((line) => {
      clearTimeout(timer)
      resolve(JSON.parse(line))
    })
    proc.stdin.write(`${JSON.stringify(request)}\n`)
    proc.stdin.flush?.()
  })
}

// ---- Rows ------------------------------------------------------------------------------------

const LOREM = "lorem ipsum dolor sit amet ".repeat(16)
const quoted = (i: number) => `QUOTE-${i}-ZQ`
const textOf = (i: number) => `message ${i} ${LOREM}${quoted(i)} ${LOREM}`
const idOf = (i: number) => `msg_${String(i).padStart(3, "0")}`
/** The rows as the daemon is sent them. */
const daemonRows = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: idOf(i),
    type: i % 3 === 2 ? "assistant" : "user",
    raw: i % 3 === 2 ? { type: "assistant", content: [{ type: "text", text: textOf(i) }] } : { type: "user", text: textOf(i) },
  }))
/** The same rows as the plugin's host holds them. */
const hostMessages = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: idOf(i), role: i % 3 === 2 ? "assistant" : "user", content: [{ type: "text", text: textOf(i) }] }))

// ---- Stub host -------------------------------------------------------------------------------

const SID = "s-single-quote"
const HIGH = { providerID: "p", id: "m", variant: "high" }
const LOW = { providerID: "p", id: "m", variant: "low" }
const TOOLS = { read: { description: "Read a file", input: { type: "object" } } }
/** The line the plugin appends to every summary prompt on the session route. */
const NO_TOOLS = "\nDo not use any tools; only the summary text is wanted."

/** A host whose session request carries the conversation `messages` and the prompt. */
function host(messages: any[], options: { fail?: boolean; answers?: string[] } = {}) {
  const hooks = new Map<string, (event: any) => any>()
  const sent: any[] = []
  const stateless: any[] = []
  const answers = [...(options.answers ?? [])]
  const ctx: any = {
    model: { list: async () => [{ providerID: "p", id: "m", limit: { output: 64_000 } }] },
    session: {
      hook: async (name: string, fn: (event: any) => any) => {
        hooks.set(name, fn)
        return name === "http.response" ? { dispose: async () => hooks.delete(name) } : undefined
      },
      generate: async (input: { prompt: string }) => {
        if (options.fail === true) throw new Error("the session refused the request")
        const event: any = {
          sessionID: SID,
          model: HIGH,
          agent: "build",
          system: ["You are an agent."],
          tools: { ...TOOLS },
          options: {},
          messages: [...messages, { id: "prompt", role: "user", content: [{ type: "text", text: input.prompt }] }],
        }
        hooks.get("generate")?.(event)
        sent.push(event)
        // The provider's response is shown to the watch the plugin set up, as in `checks/summary-route.ts`.
        const answer = { text: answers.length > 0 ? (answers.shift() as string) : "A summary.", tokens: { input: 900, output: 40, reasoning: 5, cache: { read: 700, write: 0 } }, cost: 0.002 }
        await throughResponseHook(hooks.get("http.response"), SID, answer.text, {})
        return answer
      },
    },
    generate: { text: async (arg: any) => (stateless.push(arg), { text: "A stateless summary." }) },
  }
  return { ctx, sent, stateless }
}

/** The request a summary call sent, as the text of its messages. */
const requestText = (event: any) => JSON.stringify(event?.messages ?? [])
const countOf = (text: string, needle: string) => text.split(needle).length - 1
const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 16)

/** Runs one summary call for a fold on the real plugin, and returns what the request carried. */
async function summarise(fold: any, options: { handoff: boolean; rows: number; projection?: unknown[]; hidden?: string; fail?: boolean; messages?: any[]; answers?: string[] }) {
  const base = options.messages ?? hostMessages(options.rows)
  const stub = host(base, { fail: options.fail, answers: options.answers })
  const deps: any = { backend: {}, ctx: stub.ctx, outputs: new Map() }
  await wireSummaryRoute(deps, stub.ctx)
  let view: { prompt: string; sources: string[] } | undefined
  if (options.handoff) {
    await wireHandoff(deps, stub.ctx)
    deps.handoffState.routes.add(SID)
    // The view is the projection the daemon's sync reply carried, over the host's messages.
    const messages = base.filter((message) => message.id !== options.hidden)
    deps.handoffState.last.set(SID, { anchor: { rowIds: [] }, entries: options.projection ?? [], messages, fits: () => true })
    if (typeof fold.prompt_in_view === "string") view = { prompt: fold.prompt_in_view, sources: fold.sources ?? [] }
  }
  const answer = await summaryWork(deps, SID, fold.prompt, LOW, HIGH, { live: true }, fold.output_allowance_tokens, view)
  const [request] = stub.sent
  const last = request?.messages?.at(-1)?.content?.[0]?.text ?? ""
  return { answer, request, sent: stub.sent, stateless: stub.stateless, last, text: requestText(request), usedView: view !== undefined }
}

// ---- The daemon's folds ----------------------------------------------------------------------

const session = "ses_single_quote"
/** A leaf fold offered with the in-view flag, and its projection. */
let leaf: any
let leafRows = 0
let leafProjection: unknown[] = []
for (let n = 3; n <= 9 && leaf === undefined; n++) {
  const synced = await call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: daemonRows(n), prompt_in_view: true })
  if (synced.fold !== undefined && synced.fold !== null) {
    leaf = synced.fold
    leafRows = n
    leafProjection = synced.projection ?? []
    break
  }
}
if (leaf === undefined) {
  console.log("FAIL the daemon offered no fold for the fixture")
  process.exit(1)
}
const covered: string[] = leaf.sources ?? []
check("the daemon offers a leaf fold with the in-view prompt", typeof leaf.prompt_in_view === "string", `sources=${covered.length}`)
check("the in-view prompt is shorter than the full prompt", (leaf.prompt_in_view?.length ?? 0) < leaf.prompt.length)

// ---- (a) handoff on, the view shows the rows ------------------------------------------------

{
  const { request, text, last } = await summarise(leaf, { handoff: true, rows: leafRows, projection: leafProjection })
  check("(a) the summary request carries the in-view prompt", last === leaf.prompt_in_view + NO_TOOLS, `request messages=${request?.messages?.length}`)
  const once = covered.every((id) => countOf(text, quoted(Number(id.slice(4)))) === 1)
  check("(a) each covered row is in the request exactly once, in the view", once, covered.map((id) => countOf(text, quoted(Number(id.slice(4))))).join(","))
  const named = covered.every((id) => leaf.prompt_in_view?.includes(id) === true)
  check("(a) the prompt names each covered row by id", named)
}

// ---- (b) handoff on, one covered row is not shown in the view ------------------------------

{
  const hidden = covered[0]
  const { last, text } = await summarise(leaf, { handoff: true, rows: leafRows, projection: leafProjection, hidden })
  check("(b) the full prompt is used when a covered row is not in the view", last === leaf.prompt + NO_TOOLS, `last ${last.length} chars`)
  check("(b) the hidden row is still in the request, quoted in full", countOf(text, quoted(Number(hidden.slice(4)))) >= 1 && last.includes(quoted(Number(hidden.slice(4)))))
}

// ---- (c) handoff off: once, in the prompt, and the same request as before ------------------

{
  const synced = await call({ version: 2, verb: "sync", session: "ses_single_quote_off", target_tokens: LIMIT, deficit: 0, rows: daemonRows(leafRows) })
  const fold = synced.fold
  check("(c) without the flag the offer carries no in-view prompt, and the reply is unchanged", fold !== undefined && fold !== null && fold.prompt_in_view === undefined)
  const { request, text, last } = await summarise(fold, { handoff: false, rows: leafRows })
  const everyOnce = covered.every((id) => countOf(text, quoted(Number(id.slice(4)))) === 1)
  check("(c) with the handoff off each covered row is in the request once", everyOnce)
  check("(c) the request is the full prompt alone", request?.messages?.length === 1 && last.startsWith(fold.prompt), `messages=${request?.messages?.length}`)
  console.log(`info (c) request digest ${digest(request?.messages)}`)
}

// ---- (d) the session fails: the stateless route gets the full prompt ----------------------

{
  const { stateless, sent } = await summarise(leaf, { handoff: true, rows: leafRows, projection: leafProjection, fail: true })
  const [call0] = stateless
  const text = String(call0?.prompt ?? "")
  check("(d) the fallback goes to the stateless route", sent.length === 0 && stateless.length === 1)
  check("(d) the fallback carries the full prompt, with each covered row once", text.startsWith(leaf.prompt) && covered.every((id) => countOf(text, quoted(Number(id.slice(4)))) === 1))
}

// ---- (e) a rollup with the handoff on: each child summary once -----------------------------
// The leaf summaries committed below are longer than their pointer, as a real summary is. A shorter
// one is quoted as it is, so it would be in the request twice by design.

{
  // Leaves are committed until the daemon offers a merge of their summaries.
  let rollup: any
  let rollupRows = 0
  let rollupProjection: any[] = []
  for (let n = leafRows; n <= 40 && rollup === undefined; n++) {
    const synced = await call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: daemonRows(n), prompt_in_view: true })
    if (synced.fold === undefined || synced.fold === null) continue
    if (String(synced.fold.prompt).startsWith("Merge the conversation summaries below")) {
      rollup = synced.fold
      rollupRows = n
      rollupProjection = synced.projection ?? []
      break
    }
    await call({ version: 2, verb: "commit", session, fold: synced.fold.token, summary: `summary after ${n} messages ${LOREM.slice(0, 300)} SUMMARY-${n}-ZQ ${LOREM.slice(0, 300)}` })
  }
  if (rollup === undefined) {
    check("(e) the daemon offers a rollup over the fixture", false, "no merge offered within 40 rows")
  } else {
    const children = (rollup.sources as string[]).filter((source) => /^b\d+$/.test(source))
    const childText = (source: string) => {
      const block = Number(source.slice(1))
      const entry = rollupProjection.find((item: any) => item.kind === "summary" && item.block === block)
      return typeof entry?.text === "string" ? entry.text : ""
    }
    const { text, last } = await summarise(rollup, { handoff: true, rows: rollupRows, projection: rollupProjection })
    check("(e) the rollup request carries the in-view prompt", last === rollup.prompt_in_view + NO_TOOLS)
    const counts = children.map((source) => countOf(text, childText(source)))
    check("(e) each child summary is in the request once", children.length > 0 && counts.every((count) => count === 1), `children=${children.length} counts=${counts.join(",")}`)
  }
}

// ---- (f) an id-less tool result, covered through its call -----------------------------------

// A call row with an id and the result it made, which the host sends as an id-less `tool` message.
// The result is several thousand characters, with the unique sentence in its middle.
const CALL = "msg_001"
const CALL_ID = "toolu_1"
const RESULT_QUOTE = "QUOTE-RESULT-ZQ"
const RESULT_TEXT = `result ${"alpha ".repeat(600)}${RESULT_QUOTE} ${"omega ".repeat(600)}`
const toolDaemonRows = (n: number) => [
  ...daemonRows(1),
  { id: CALL, type: "assistant", raw: { type: "assistant", content: [{ type: "tool-call", id: CALL_ID, name: "read", input: {} }] } },
  { id: "", type: "tool", raw: { role: "tool", content: [{ type: "tool-result", id: CALL_ID, name: "read", result: { type: "text", value: RESULT_TEXT } }] } },
  ...Array.from({ length: Math.max(0, n - 3) }, (_, i) => daemonRows(i + 4)[i + 3]),
]
const toolHostMessages = (n: number) => [
  ...hostMessages(1),
  { id: CALL, role: "assistant", content: [{ type: "tool-call", id: CALL_ID, name: "read", input: {} }] },
  { role: "tool", content: [{ type: "tool-result", id: CALL_ID, name: "read", result: { type: "text", value: RESULT_TEXT } }] },
  ...Array.from({ length: Math.max(0, n - 3) }, (_, i) => hostMessages(i + 4)[i + 3]),
]
let toolFold: any
let toolRows = 0
let toolProjection: unknown[] = []
for (let n = 3; n <= 12 && toolFold === undefined; n++) {
  const synced = await call({ version: 2, verb: "sync", session: "ses_single_quote_tool", target_tokens: LIMIT, deficit: 0, rows: toolDaemonRows(n), prompt_in_view: true })
  if (synced.fold !== undefined && synced.fold !== null && (synced.fold.sources ?? []).includes(CALL)) {
    toolFold = synced.fold
    toolRows = n
    toolProjection = synced.projection ?? []
  }
}
if (toolFold === undefined) {
  check("(f) the daemon offers a fold covering the call row", false)
} else {
  check("(f) the fold covers the call row, and its result is covered through it", true, `sources=${toolFold.sources.length}`)
  {
    const { text, last } = await summarise(toolFold, { handoff: true, rows: toolRows, projection: toolProjection, messages: toolHostMessages(toolRows) })
    check("(f) the in-view prompt is used, and the result is named by a pointer", last === toolFold.prompt_in_view + NO_TOOLS, `last ${last.length} chars`)
    check("(f) the result sentence is in the request exactly once, in the view", countOf(text, RESULT_QUOTE) === 1, `count=${countOf(text, RESULT_QUOTE)}`)
  }
  {
    const { last, text } = await summarise(toolFold, { handoff: true, rows: toolRows, projection: toolProjection, messages: toolHostMessages(toolRows), hidden: CALL })
    check("(f) with the call hidden from the view the result is quoted in the prompt", countOf(last, RESULT_QUOTE) >= 1, `count=${countOf(last, RESULT_QUOTE)} request=${countOf(text, RESULT_QUOTE)}`)
  }
}

// ---- (g) the retry: the same in-view prompt, each covered row once in each request -----------

{
  const { sent } = await summarise(leaf, { handoff: true, rows: leafRows, projection: leafProjection, answers: ["", "A summary."] })
  const [first, second] = sent
  check("(g) an empty first answer is asked again over the session", sent.length === 2)
  check("(g) both session requests carry the same in-view prompt", sent.length === 2 && first.messages.at(-1).content[0].text === second.messages.at(-1).content[0].text && first.messages.at(-1).content[0].text === leaf.prompt_in_view + NO_TOOLS)
  check("(g) each covered row is once in each session request", sent.length === 2 && covered.every((id) => [first, second].every((request) => countOf(requestText(request), quoted(Number(id.slice(4)))) === 1)))
}

// ---- (h) an empty projection, the view in the prompt, and the rows changed after planning ----
// The view was planned over the host rows of `leafRows`. The rows sent differ: a covered row is either
// gone or edited. The in-view prompt must not go out then, because the covered row would be in neither
// the request nor the prompt. The call falls back to the full prompt, which quotes each covered row once.

async function sentAfterPlanning(sendMessages: any[]) {
  const stub = host(sendMessages)
  const deps: any = { backend: {}, ctx: stub.ctx, outputs: new Map() }
  await wireSummaryRoute(deps, stub.ctx)
  await wireHandoff(deps, stub.ctx)
  deps.handoffState.routes.add(SID)
  // The planned rows: each host row's id with a digest of its content, as the plugin's `rowsAnchor` names them.
  const planned = hostMessages(leafRows)
  const rowIds = planned.map((message) => `${message.id}#${digest(message)}`)
  deps.handoffState.last.set(SID, { anchor: { rowIds }, entries: [], messages: planned, fits: () => true })
  const view = { prompt: leaf.prompt_in_view, sources: covered }
  await summaryWork(deps, SID, leaf.prompt, LOW, HIGH, { live: true }, leaf.output_allowance_tokens, view)
  const finalText = stub.sent.length > 0 ? requestText(stub.sent.at(-1)) : String(stub.stateless[0]?.prompt ?? "")
  return { sent: stub.sent.length, stateless: stub.stateless.length, finalText }
}
const coveredIndex = Number(covered[0].slice(4))
{
  const removed = hostMessages(leafRows).filter((message) => message.id !== covered[0])
  const r = await sentAfterPlanning(removed)
  check("(h) a covered row removed after planning: the call falls back to the full prompt", r.sent === 0 && r.stateless === 1, `sent=${r.sent} stateless=${r.stateless}`)
  check("(h) a covered row removed after planning: the final request quotes every covered row once", covered.every((id) => countOf(r.finalText, quoted(Number(id.slice(4)))) === 1))
}
{
  const edited = hostMessages(leafRows).map((message) =>
    message.id === covered[0]
      ? { ...message, content: [{ type: "text", text: textOf(coveredIndex).replace(quoted(coveredIndex), `EDITED-${coveredIndex}-ZQ`) }] }
      : message,
  )
  const r = await sentAfterPlanning(edited)
  check("(h) a covered row edited after planning: the call falls back to the full prompt", r.sent === 0 && r.stateless === 1, `sent=${r.sent} stateless=${r.stateless}`)
  check("(h) a covered row edited after planning: the final request quotes every covered row once", covered.every((id) => countOf(r.finalText, quoted(Number(id.slice(4)))) === 1))
}

proc.kill()
rmSync(dir, { recursive: true, force: true })
console.log(failures === 0 ? "all checks passed" : `${failures} check(s) failed`)
process.exit(failures === 0 ? 0 : 1)
