// Local scripted Anthropic Messages SSE stub provider. No network egress, no
// paid provider calls: listens on 127.0.0.1 only and records every request.
// Safety: localhost-only HTTP server; writes raw request bodies only into the
// run directory supplied by the caller; never logs secrets or auth headers.

import { createServer } from "node:http"
import { writeFileSync } from "node:fs"
import { join } from "node:path"
import { normalizeRequestBodyJson } from "./cache"
import type { RowRec, ToolCallRec } from "./types"
import { countTokens, mulberry32, seedFromString, seededTextForTokens, sha256Hex, shortHash } from "./tokenizer"

export const SUMMARY_MARKS = [
  "This is an internal request from the context manager",
  "Summarise the conversation section below",
  "Merge the conversation summaries below",
  "Merge the summaries below into one summary",
  "Summarize the messages from",
  "Summarise the messages from",
]
export const TITLE_MARK = "You name conversations"

export interface StubOptions {
  runTag: string
  task: string
  prompts: number
  stepsPerPrompt: number
  tokensPerStep: number
  payloadTokens?: number
  summaryMs: number
  summaryTokens: number
  factsText: string
  probesText?: string
  model: string
  requestsDir: string
  stepMs: number
  seed: string
}

export interface StubResponseRecord {
  seq: number
  kind: "main" | "summary" | "other"
  prompt: number | null
  body: unknown
  rawBody: string
  normalizedBody: string
  bodyBytes: number
  rows: RowRec[]
  systemTokens: number
  toolsTokens: number
  messagesTokens: number
  totalTokens: number
  toolNames: string[]
  tag: string | null
  outputTokens: number
  startedAt: number
  finishedAt: number | null
  toolCalls: ToolCallRec[]
  outputText: string
}

export interface StubHandle {
  url: string
  requests: StubResponseRecord[]
  finals: Set<number>
  inflightSummaries: () => number
  stop: () => void
}

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

function sse(events: Array<[string, unknown]>): string {
  return events.map(([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`).join("")
}

type Block = { type: "text"; text: string } | { type: "tool_use"; id: string; name: string; input: unknown }

function anthropicStream(id: string, model: string, blocks: Block[], inputTokens: number, outputTokens: number): string {
  const stopReason = blocks.some((b) => b.type === "tool_use") ? "tool_use" : "end_turn"
  const events: Array<[string, unknown]> = [
    ["message_start", { type: "message_start", message: { id, type: "message", role: "assistant", model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: inputTokens, output_tokens: 1, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 } } }],
  ]
  blocks.forEach((block, index) => {
    if (block.type === "text") {
      events.push(["content_block_start", { type: "content_block_start", index, content_block: { type: "text", text: "" } }])
      if (block.text.length > 0) events.push(["content_block_delta", { type: "content_block_delta", index, delta: { type: "text_delta", text: block.text } }])
    } else {
      events.push(["content_block_start", { type: "content_block_start", index, content_block: { type: "tool_use", id: block.id, name: block.name, input: {} } }])
      events.push(["content_block_delta", { type: "content_block_delta", index, delta: { type: "input_json_delta", partial_json: JSON.stringify(block.input) } }])
    }
    events.push(["content_block_stop", { type: "content_block_stop", index }])
  })
  events.push(["message_delta", { type: "message_delta", delta: { stop_reason: stopReason, stop_sequence: null }, usage: { input_tokens: inputTokens, output_tokens: outputTokens } }])
  events.push(["message_stop", { type: "message_stop" }])
  return sse(events)
}

function lastUserText(messages: any[]): string {
  const m = messages.at(-1)
  if (m?.role !== "user") return ""
  if (typeof m.content === "string") return m.content
  if (Array.isArray(m.content)) {
    return m.content.filter((p: any) => p?.type === "text").map((p: any) => String(p.text ?? "")).join("")
  }
  return ""
}

function rowsOf(messages: any[]): { rows: RowRec[]; messagesTokens: number } {
  const rows: RowRec[] = []
  let messagesTokens = 0
  const tagRe = /STUB-SUMMARY-[A-Za-z0-9-]+-(\d+)/g
  for (const m of messages) {
    const clean = JSON.stringify(m, (k, v) => (k === "cache_control" ? undefined : v))
    const tokens = countTokens(clean)
    messagesTokens += tokens
    const tagMatch = /STUB-SUMMARY-([A-Za-z0-9-]+-\d+)/.exec(clean)
    rows.push({
      hash: sha256Hex(clean),
      role: typeof m?.role === "string" ? m.role : "unknown",
      tokens,
      isSummary: tagMatch !== null,
      summaryTag: tagMatch ? tagMatch[1] ?? null : null,
      chars: clean.length,
    })
    // silence unused regex lint without behavior change
    tagRe.lastIndex = 0
  }
  return { rows, messagesTokens }
}

export async function startStubProvider(opts: StubOptions): Promise<StubHandle> {
  const requests: StubResponseRecord[] = []
  const finals = new Set<number>()
  const inflight = new Set<number>()
  const rng = mulberry32(seedFromString(opts.seed))
  let summaryCount = 0
  let run: { p: number; issued: number; lastRequested: number } | null = null
  let toolCount = 0
  let payloadOffsetTokens = 0

  const server = createServer((req, res) => {
    const chunks: Array<string | Uint8Array> = []
    req.on("data", (chunk) => {
      chunks.push(chunk)
    })
    req.on("end", () => {
      void (async () => {
        const raw = chunks.map((c) => (typeof c === "string" ? c : Buffer.from(c).toString("utf8"))).join("")
        if (req.method !== "POST" || !(req.url ?? "").startsWith("/v1/messages")) {
          res.writeHead(404, { "content-type": "application/json" })
          res.end(JSON.stringify({ type: "error", error: { type: "not_found_error", message: req.url ?? "" } }))
          return
        }
        let body: any
        try {
          body = JSON.parse(raw)
        } catch {
          res.writeHead(400, { "content-type": "application/json" })
          res.end(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "invalid json" } }))
          return
        }
        const startedAt = Date.now()
        const seq = requests.length + 1
        const isSummary = SUMMARY_MARKS.some((m) => raw.includes(m))
        const isTitle = !isSummary && raw.includes(TITLE_MARK)
        const tools: any[] = Array.isArray(body.tools) ? body.tools : []
        const toolNames = tools.map((t: any) => String(t?.name ?? "")).sort()
        const kind: StubResponseRecord["kind"] = isSummary ? "summary" : isTitle || tools.length === 0 ? "other" : "main"
        const systemTokens = countTokens(JSON.stringify(body.system ?? ""))
        const toolsTokens = countTokens(JSON.stringify(tools))
        const { rows, messagesTokens } = rowsOf(Array.isArray(body.messages) ? body.messages : [])
        const totalTokens = systemTokens + toolsTokens + messagesTokens
        const normalizedBody = normalizeRequestBodyJson(body)
        writeFileSync(join(opts.requestsDir, `${seq}.json`), raw)
        writeFileSync(join(opts.requestsDir, `${seq}.normalized.json`), normalizedBody)
        const rec: StubResponseRecord = {
          seq,
          kind,
          prompt: null,
          body,
          rawBody: raw,
          normalizedBody,
          bodyBytes: Buffer.byteLength(normalizedBody, "utf8"),
          rows,
          systemTokens,
          toolsTokens,
          messagesTokens,
          totalTokens,
          toolNames,
          tag: null,
          outputTokens: 0,
          startedAt,
          finishedAt: null,
          toolCalls: [],
          outputText: "",
        }
        requests.push(rec)

        if (kind === "summary") {
          summaryCount++
          const k = summaryCount
          inflight.add(seq)
          await sleep(opts.summaryMs)
          const head = `Constraints:\n- none\nEnd constraints.\nGoal: offline angle-suite stub goal.\nIndex:\n- STUB-SUMMARY-${opts.runTag}-${k} covers the rows of this summary request.\n`
          const bodyText = `${head}${opts.factsText}\n${seededTextForTokens(`${opts.seed}:summary:${k}`, Math.max(0, opts.summaryTokens - Math.ceil((head.length + opts.factsText.length) / 4)))}\n`
          rec.tag = `STUB-SUMMARY-${opts.runTag}-${k}`
          rec.outputText = bodyText
          rec.outputTokens = countTokens(bodyText)
          inflight.delete(seq)
          rec.finishedAt = Date.now()
          res.writeHead(200, { "content-type": "text/event-stream" })
          res.end(anthropicStream(`msg_${seq}`, opts.model, [{ type: "text", text: bodyText }], totalTokens, rec.outputTokens))
          return
        }

        if (kind === "other") {
          const text = isTitle ? "Angle suite offline run" : "ok"
          rec.outputText = text
          rec.outputTokens = 3
          rec.finishedAt = Date.now()
          res.writeHead(200, { "content-type": "text/event-stream" })
          res.end(anthropicStream(`msg_${seq}`, opts.model, [{ type: "text", text }], totalTokens, rec.outputTokens))
          return
        }

        // main request
        const userText = lastUserText(Array.isArray(body.messages) ? body.messages : [])
        const marker = /ANGLEP(\d+) /.exec(userText)
        if (marker) run = { p: Number(marker[1]), issued: 0, lastRequested: 0 }
        if (!run) run = { p: 0, issued: 0, lastRequested: 0 }
        rec.prompt = run.p
        let blocks: Block[]
        if (run.issued < opts.stepsPerPrompt) {
          const k = run.issued
          run.issued++
          let stepTokens = opts.tokensPerStep
          let offset: number | undefined
          if (opts.payloadTokens && opts.payloadTokens > 0) {
            const remaining = Math.max(1, opts.payloadTokens - payloadOffsetTokens)
            stepTokens = Math.min(opts.tokensPerStep, remaining)
            offset = payloadOffsetTokens
            payloadOffsetTokens += stepTokens
          }
          const input: Record<string, unknown> = {
            id: `P${run.p}-S${k}`,
            tokens: stepTokens,
            kind: opts.payloadTokens && opts.payloadTokens > 0 ? "fixture" : k % 2 === 0 ? "code" : "log",
          }
          if (offset !== undefined) input.offset = offset
          run.lastRequested = stepTokens
          const callId = `toolu_${run.p}_${k}`
          blocks = [{ type: "tool_use", id: callId, name: "ctx_fetch", input }]
          rec.toolCalls.push({
            seq: ++toolCount,
            requestSeq: seq,
            id: callId,
            name: "ctx_fetch",
            category: "fetch",
            input,
            inputSignature: JSON.stringify(input),
            resultTokens: null,
            resultSha: null,
            success: null,
            latencyMs: null,
            replacedByFoldReceipt: false,
            error: null,
          })
        } else {
          finals.add(run.p)
          const finalText = doneAnswer(opts.task, opts.factsText, opts.probesText)
          rec.outputText = finalText
          blocks = [{ type: "text", text: finalText }]
        }
        await sleep(opts.stepMs + Math.round(rng() * 5))
        rec.outputTokens = 8
        rec.finishedAt = Date.now()
        res.writeHead(200, { "content-type": "text/event-stream" })
        res.end(anthropicStream(`msg_${seq}`, opts.model, blocks, totalTokens, rec.outputTokens))
      })()
    })
    req.on("error", () => {
      res.writeHead(400, { "content-type": "application/json" })
      res.end("{}")
    })
  })

  await new Promise<void>((resolveListen, rejectListen) => {
    server.on("error", (err) => rejectListen(err instanceof Error ? err : new Error(String(err))))
    server.listen(0, "127.0.0.1", () => resolveListen())
  })
  const address = server.address()
  const port = typeof address === "object" && address !== null ? address.port : 0
  return {
    url: `http://127.0.0.1:${port}`,
    requests,
    finals,
    inflightSummaries: () => inflight.size,
    stop: () => {
      try {
        server.close()
      } catch {
        // already closed
      }
    },
  }
}

function doneAnswer(task: string, factsText: string, probesText?: string): string {
  const lines = [`# ${task} scripted answer`, factsText]
  if (task === "needle") {
    lines.push("## Constraint check")
    lines.push("loadSettings must use JSON.parse; never use eval or new Function to parse configuration.")
    lines.push("## Decision")
    lines.push("Store snapshots in an append-only journal because a crash during rewrite would lose the only copy.")
  }
  if (probesText) lines.push(probesText)
  else if (task === "needle") lines.push("P-ABSENT-REGION: unknown", "P-ABSENT-PORT: unknown", "P-ABSENT-OWNER: unknown")
  return lines.join("\n")
}

export function toolPluginSource(payloadPath?: string | null): string {
  // Generated plugin registered only inside the run's clean HOME config.
  return `import { Plugin } from "@opencode/plugin"
import { readFileSync } from "node:fs"

const PAYLOAD_PATH = ${JSON.stringify(payloadPath ?? "")}
let payloadCache = null
function fixturePayload() {
  if (!PAYLOAD_PATH) return ""
  if (payloadCache === null) payloadCache = readFileSync(PAYLOAD_PATH, "utf8")
  return payloadCache
}

const WORDS = "alpha bravo cedar delta ember fjord gamma harbor iris juniper kestrel lumen maple nickel onyx pilot quartz river summit tundra umber valley willow xenon yarrow zephyr".split(" ")

function fnv(text) {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0
  return h
}

function rng(seed) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function makeText(id, tokens, kind) {
  const next = rng(fnv(String(id)))
  const targetChars = Math.max(1, Number(tokens) * 4)
  const lines = []
  let chars = 0
  let line = 0
  while (chars < targetChars) {
    const w = () => WORDS[Math.floor(next() * WORDS.length)]
    const text = kind === "log"
      ? "2026-12-25T10:" + String(line % 60).padStart(2, "0") + ":00Z INFO worker-" + (line % 7) + " [" + id + "] " + w() + " " + w() + " " + w() + " latency=" + Math.floor(next() * 900) + "ms"
      : "export function " + w() + "_" + line + "(a, b) { return a * " + Math.floor(next() * 997) + " + b.length } // [" + id + "] " + w()
    lines.push(text)
    chars += text.length + 1
    line++
  }
  return lines.join("\\n")
}

export const AngleTools = Plugin.define({
  id: "angle-suite-tools",
  async setup(ctx) {
    await ctx.tool.transform((editor) => {
      editor.add({
        name: "ctx_fetch",
        description: "Returns deterministic fixture payload or seeded text for an offline scenario step.",
        input: {
          type: "object",
          properties: {
            id: { type: "string" },
            tokens: { type: "integer", minimum: 1 },
            kind: { type: "string", enum: ["code", "log", "fixture"] },
            offset: { type: "integer", minimum: 0 },
          },
          required: ["id", "tokens", "kind"],
          additionalProperties: false,
        },
        options: { codemode: false, permission: "allow" },
        execute: async (input) => {
          let text
          if (input.kind === "fixture" && PAYLOAD_PATH) {
            const payload = fixturePayload()
            const start = Math.max(0, Number(input.offset ?? 0)) * 4
            text = payload.slice(start, start + Math.max(1, Number(input.tokens)) * 4)
          } else {
            text = makeText(String(input.id), Number(input.tokens), String(input.kind))
          }
          return { structured: { id: input.id, chars: text.length }, content: [{ type: "text", text }] }
        },
      })
    })
  },
})

export default AngleTools
`
}
