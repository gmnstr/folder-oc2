// Safety: local read-only check using the debug daemon and registered fold_expand tool; no network or provider calls.
// Proves issue 116 (tool name only):
// 1. Shortened tool results and daemon digests print `fold_expand({ handle: "row:<seq>" })`.
// 2. Executing the registered `fold_expand` tool with the exact printed call returns the original text.
// 3. Size counts (estimated tokens removed and daemon projection token counts) match the longer text actually sent.

import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"
import { policyFile } from "./policy.ts"
import { shortenToolResults } from "../plugin/group-shortening.ts"
import { registerRetrieval } from "../plugin/retrieval.ts"
import { readSettings } from "../plugin/settings.ts"

const SHIPPED = join(import.meta.dir, "..", "project", "settings-v3.json")
const settings = await readSettings(SHIPPED)
const dir = mkdtempSync(join(tmpdir(), "acp-fold-expand-hint-"))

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

function parsePrintedFoldExpandCall(text: string): { tool: string; args: { handle: string } } | null {
  const m = /\b(fold_expand)\(\{\s*handle:\s*"(row:\d+)"\s*\}\)/.exec(text)
  if (!m) return null
  return { tool: m[1]!, args: { handle: m[2]! } }
}

const daemon = startDaemon(dir)
try {
  // Register the real retrieval tools (including fold_expand) against the live debug daemon.
  const registered: Array<{ name: string; execute: (input: unknown, context: unknown) => Promise<any> }> = []
  const fakeApi = {
    tool: {
      async transform(fn: (editor: { list: () => any[]; add: (spec: any) => void }) => void) {
        fn({
          list: () => registered,
          add: (spec: any) => { registered.push(spec) },
        })
      },
    },
  }
  await registerRetrieval(fakeApi, {
    backend: { call: (req: unknown) => daemon.call({ version: 2, ...(req as Record<string, unknown>) }) },
    timeoutMs: 10_000,
    maxTokens: 200_000,
  } as any)
  const foldExpandTool = registered.find((t) => t.name === "fold_expand")
  check("registered tool is named fold_expand", Boolean(foldExpandTool))

  // 1. Shortened tool result: sync a large tool row, shorten it, parse exact printed call,
  //    invoke registered fold_expand tool, verify original text and size counts.
  const sessionShort = "ses_hint_short"
  const originalBody = `HEAD_MARKER_${"alpha beta gamma ".repeat(2_800)}_TAIL_MARKER`
  const rows = [
    { id: "msg_u1", raw: { id: "msg_u1", role: "user", content: [{ type: "text", text: "inspect file" }] } },
    { id: "msg_a1", raw: { id: "msg_a1", role: "assistant", content: [{ type: "tool-call", id: "call_1", name: "read", input: { path: "big.log" } }] } },
    { id: "msg_t1", raw: { id: "msg_t1", role: "tool", content: [{ type: "tool-result", id: "call_1", name: "read", result: { type: "text", value: originalBody } }] } },
  ]
  const syncedShort = await daemon.call({ version: 2, verb: "sync", session: sessionShort, target_tokens: 200_000, deficit: 0, rows })
  check("shortening fixture synced cleanly", syncedShort.ok === true)

  const messages = rows.map((r) => r.raw)
  const estimate = (text: string) => Math.ceil(text.length / 4)
  const resolveRow = async (id: string, original: string): Promise<number | null> => {
    const reply = await daemon.call({ version: 2, verb: "expand", session: sessionShort, handle: id, depth: "full", max_tokens: 200_000 })
    const item = reply.items?.[0]
    const m = /^row:(\d+)$/.exec(String(item?.handle ?? ""))
    if (reply.ok === true && m && typeof item?.text === "string" && (item.text.includes(original) || item.text.includes(JSON.stringify(original)))) {
      return Number(m[1])
    }
    return null
  }
  const cut = await shortenToolResults(messages as any, resolveRow, () => false, estimate, settings)
  const shortenedText = String((cut.messages[2]?.content?.[0] as any)?.result?.value ?? "")
  const shortCall = parsePrintedFoldExpandCall(shortenedText)
  check(
    "shortened tool result prints fold_expand({ handle: \"row:<seq>\" }) and no bare expand(",
    shortCall !== null && !/(?<!_)expand\(/.test(shortenedText),
    shortenedText.slice(settings.digest_tool_head_chars, settings.digest_tool_head_chars + 120),
  )
  async function expandAllParts(handle: string, sessionID: string): Promise<string> {
    if (!foldExpandTool) return ""
    const first = await foldExpandTool.execute({ handle }, { sessionID })
    const parts = Number(first?.structured?.parts ?? 1)
    const digest = first?.structured?.digest as string | undefined
    const chunks = [String(first?.content?.[0]?.text ?? "")]
    for (let p = 2; p <= parts; p++) {
      const next = await foldExpandTool.execute({ handle, page: Number(first?.structured?.page ?? 1), part: p, digest }, { sessionID })
      chunks.push(String(next?.content?.[0]?.text ?? ""))
    }
    return chunks.join("\n")
  }

  const shortExpanded = shortCall ? await expandAllParts(shortCall.args.handle, sessionShort) : ""
  check(
    "exact printed call from shortened tool result returns original text via fold_expand",
    shortExpanded.includes("HEAD_MARKER_") && shortExpanded.includes("_TAIL_MARKER") && shortExpanded.includes(originalBody.slice(0, 200)),
    `len=${shortExpanded.length} handle=${shortCall?.args.handle ?? "none"}`,
  )
  check(
    "shortening size count matches actual longer sent text",
    cut.uses.length === 1 &&
      cut.uses[0]!.estimatedTokensRemoved === estimate(originalBody) - estimate(shortenedText) &&
      shortenedText.length < originalBody.length,
    `removed=${cut.uses[0]?.estimatedTokensRemoved} expected=${estimate(originalBody) - estimate(shortenedText)}`,
  )

  // 2. Daemon digest: sync an oversized row past the digest threshold, parse exact printed call,
  //    invoke registered fold_expand tool, verify original text and daemon token accounting.
  const sessionDigest = "ses_hint_digest"
  const digestBody = `DIGEST_START_${"delta epsilon zeta ".repeat(6_000)}_DIGEST_END`
  const digestRows = [
    {
      id: "msg_d0",
      type: "assistant",
      raw: {
        type: "assistant",
        content: [
          {
            type: "tool",
            name: "bash",
            state: { status: "completed", input: { command: "cat huge.log" }, content: [{ type: "text", text: digestBody }] },
          },
        ],
      },
    },
    { id: "msg_d1", type: "assistant", raw: { type: "assistant", content: [{ type: "text", text: "Read." }] } },
    { id: "msg_d2", type: "user", raw: { type: "user", text: "tail one" } },
    { id: "msg_d3", type: "user", raw: { type: "user", text: "tail two" } },
    { id: "msg_d4", type: "user", raw: { type: "user", text: "tail three" } },
  ]
  const syncedDigest = await daemon.call({ version: 2, verb: "sync", session: sessionDigest, target_tokens: 1_500, deficit: 0, rows: digestRows })
  const digestEntry = (syncedDigest.projection ?? []).find((e: any) => e.kind === "summary" && Array.isArray(e.covers) && e.covers.includes("msg_d0"))
  const digestText = String(digestEntry?.text ?? "")
  const digestCall = parsePrintedFoldExpandCall(digestText)
  check(
    "daemon digest prints retrieve: fold_expand({ handle: \"row:<seq>\" }) and no bare expand(",
    digestCall !== null && digestText.includes(`retrieve: fold_expand({ handle: "${digestCall.args.handle}" })`) && !/(?<!_)expand\(/.test(digestText),
    digestText.slice(0, 140),
  )
  const digestExpanded = digestCall ? await expandAllParts(digestCall.args.handle, sessionDigest) : ""
  check(
    "exact printed call from daemon digest returns original text via fold_expand",
    digestExpanded.includes("DIGEST_START_") && digestExpanded.includes("_DIGEST_END") && digestExpanded.includes(digestBody.slice(0, 200)),
    `len=${digestExpanded.length} handle=${digestCall?.args.handle ?? "none"}`,
  )
  const statusDigest = await daemon.call({ version: 2, verb: "status", session: sessionDigest })
  check(
    "daemon digest token count matches status and stays inside digest ceiling",
    typeof syncedDigest.tokens === "number" &&
      syncedDigest.tokens === statusDigest.tokens &&
      digestText.length <= settings.summary_row_chars,
    `sync_tokens=${syncedDigest.tokens} status_tokens=${statusDigest.tokens} digest_chars=${digestText.length}`,
  )
} finally {
  await daemon.stop()
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
