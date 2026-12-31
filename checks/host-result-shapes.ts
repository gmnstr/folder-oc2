// Last-resort group shortening on the real OpenCode 2.5.1 tool-result shapes.
//
// Run: bun checks/host-result-shapes.ts
//
// The fixture is one `context` hook event captured from a real OpenCode v2.5.1
// host request driven by a localhost stub model (no paid provider call). It
// carries the two result shapes the host actually sends:
//
//   * a text result: { type: "text", value: string }
//   * a host-truncated result: { type: "content", value: [
//       { type: "text", text: <51,200-character body> },
//       { type: "text", text: <236-character host note> }] }
//
// Shortening must rewrite only the result payload. For the truncated pair it
// shortens the first item's body and leaves the 236-character host note
// verbatim. Identity, arguments, metadata, the 40,000-char threshold, oldest-
// first order, the marker and the exact-original resolver guard all stay intact.

import { readFileSync } from "node:fs"
import { join } from "node:path"
import { shortenToolResults } from "../plugin/group-shortening"
import type { Message } from "../plugin/projection"
import { DEFAULT_PROFILE, parseSettings, profileFile } from "../plugin/settings"

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T
const fixturePath = join(
  import.meta.dir,
  "fixtures",
  "captures",
  "host-2.5.1-tool-result",
  "hook-host-2.5.1-tool-result.jsonl",
)
const fixture = JSON.parse(readFileSync(fixturePath, "utf8").trim()) as { messages: Message[] }
const captured: Message[] = clone(fixture.messages)
const settings = parseSettings(JSON.parse(readFileSync(profileFile(DEFAULT_PROFILE), "utf8")))

const textPart = captured[3]?.content?.[0] as Record<string, any>
const contentPart = captured[4]?.content?.[0] as Record<string, any>
const textBody = String(textPart?.result?.value)
const contentValue = contentPart?.result?.value as Array<{ type: string; text: string }>
const contentBody = String(contentValue?.[0]?.text)
const hostNote = String(contentValue?.[1]?.text)

// Fixture sanity: the real captured shapes, the exact 51,200 + 236 split.
check(
  "captured host fixture carries both real v2.5.1 result shapes",
  textPart?.result?.type === "text" &&
    typeof textPart?.result?.value === "string" &&
    textPart.result.value.length === 50_000 &&
    contentPart?.result?.type === "content" &&
    Array.isArray(contentPart?.result?.value) &&
    contentValue.length === 2 &&
    contentBody.length === 51_200 &&
    hostNote.length === 236,
  `text=${textPart?.result?.type}(${textBody.length}) content=${contentPart?.result?.type}(${contentValue?.map((item) => item?.text?.length)} note=${hostNote.length})`,
)
check(
  "captured host fixture is a single assistant call followed by three id-less tool results",
  captured.length === 5 &&
    captured[1]?.role === "assistant" &&
    captured[2]?.role === "tool" &&
    captured[3]?.role === "tool" &&
    captured[4]?.role === "tool" &&
    captured[2]?.content?.[0]?.id === "toolu_small" &&
    textPart?.id === "toolu_text_large" &&
    contentPart?.id === "toolu_large" &&
    captured[2]?.id === undefined &&
    captured[3]?.id === undefined &&
    captured[4]?.id === undefined,
)
check(
  "shipped shortening settings are unchanged",
  settings.summary_row_chars === 40_000 &&
    settings.digest_tool_head_chars === 1_200 &&
    settings.digest_tool_tail_chars === 600,
  `row=${settings.summary_row_chars} head=${settings.digest_tool_head_chars} tail=${settings.digest_tool_tail_chars}`,
)

const originals = new Map<string, { row: number; original: string }>([
  ["toolu_text_large", { row: 0, original: textBody }],
  ["toolu_large", { row: 1, original: contentBody }],
])
const resolverCalls: Array<{ id: string; original: string }> = []
const resolveRow = async (id: string, original: string) => {
  resolverCalls.push({ id, original })
  const entry = originals.get(id)
  return entry && entry.original === original ? entry.row : null
}
const estimate = (text: string) => Math.ceil(text.length / 4)

const run = await shortenToolResults(
  captured,
  resolveRow,
  () => false,
  estimate,
  settings,
)
const messages = run.messages
const uses = run.uses

// RED on 05104439: bodyOf only accepts result.output / string result fields, so
// neither real shape is shortened and uses is empty.
check(
  "both real host shapes are shortened with use records",
  uses.length === 2,
  `uses=${JSON.stringify(uses)}`,
)
check(
  "shortening resolves the exact original bodies, oldest parallel result first",
  resolverCalls.length === 2 &&
    resolverCalls[0]?.id === "toolu_text_large" &&
    resolverCalls[0]?.original === textBody &&
    resolverCalls[1]?.id === "toolu_large" &&
    resolverCalls[1]?.original === contentBody,
  `resolver=${JSON.stringify(resolverCalls.map((c) => [c.id, c.original.length]))}`,
)
check(
  "use records carry row, route, removed chars and token estimate in parallel order",
  uses.length === 2 &&
    uses[0]?.messageIndex === 3 &&
    uses[0]?.partIndex === 0 &&
    uses[0]?.row === 0 &&
    uses[0]?.route === 'fold_expand({ handle: "row:0" })' &&
    uses[0]?.charsRemoved === textBody.length - settings.digest_tool_head_chars - settings.digest_tool_tail_chars &&
    uses[0]?.tokenBasis === "estimate" &&
    Number.isFinite(uses[0]?.estimatedTokensRemoved) &&
    (uses[0]?.estimatedTokensRemoved ?? 0) > 0 &&
    uses[1]?.messageIndex === 4 &&
    uses[1]?.partIndex === 0 &&
    uses[1]?.row === 1 &&
    uses[1]?.route === 'fold_expand({ handle: "row:1" })' &&
    uses[1]?.charsRemoved === contentBody.length - settings.digest_tool_head_chars - settings.digest_tool_tail_chars &&
    uses[1]?.tokenBasis === "estimate" &&
    Number.isFinite(uses[1]?.estimatedTokensRemoved) &&
    (uses[1]?.estimatedTokensRemoved ?? 0) > 0,
  JSON.stringify(uses),
)

const outText = messages[3]?.content?.[0] as Record<string, any>
const outContent = messages[4]?.content?.[0] as Record<string, any>
const outSmall = messages[2]?.content?.[0] as Record<string, any>
const textShortened = String(outText?.result?.value ?? "")
const contentOutValue = outContent?.result?.value as Array<{ type: string; text: string }> | undefined
const bodyShortened = String(contentOutValue?.[0]?.text ?? "")
const noteKept = String(contentOutValue?.[1]?.text ?? "")

const textMarker = /…\[(\d+) characters left out; fold_expand\(\{ handle: "row:(\d+)" \}\) returns the original\]…/.exec(textShortened)
const contentMarker = /…\[(\d+) characters left out; fold_expand\(\{ handle: "row:(\d+)" \}\) returns the original\]…/.exec(bodyShortened)
const head = settings.digest_tool_head_chars
const tail = settings.digest_tool_tail_chars

check(
  "text shape: result.type stays text and only value is rewritten",
  outText?.result?.type === "text" &&
    Object.keys(outText?.result ?? {}).sort().join(",") === "type,value" &&
    textShortened.length < textBody.length &&
    textShortened.startsWith(textBody.slice(0, head)) &&
    textShortened.endsWith(textBody.slice(-tail)) &&
    Boolean(textMarker) &&
    Number(textMarker?.[1]) === textBody.length - head - tail &&
    textMarker?.[2] === "0",
  `len=${textShortened.length} marker=${JSON.stringify(textMarker?.[0])}`,
)
check(
  "content shape: body item shortened while the 236-char host note stays verbatim",
  outContent?.result?.type === "content" &&
    Array.isArray(contentOutValue) &&
    contentOutValue.length === 2 &&
    contentOutValue[0]?.type === "text" &&
    contentOutValue[1]?.type === "text" &&
    noteKept === hostNote &&
    noteKept.length === 236 &&
    bodyShortened.length < contentBody.length &&
    bodyShortened.startsWith(contentBody.slice(0, head)) &&
    bodyShortened.endsWith(contentBody.slice(-tail)) &&
    Boolean(contentMarker) &&
    Number(contentMarker?.[1]) === contentBody.length - head - tail &&
    contentMarker?.[2] === "1",
  `body=${bodyShortened.length} note=${noteKept.length} equal=${noteKept === hostNote} marker=${JSON.stringify(contentMarker?.[0])}`,
)
check(
  "small text result is untouched and part identity/metadata survive",
  outSmall?.result?.type === "text" &&
    outSmall?.result?.value === "small-body-12345" &&
    JSON.stringify(outSmall) === JSON.stringify(captured[2]?.content?.[0]) &&
    outText?.id === textPart?.id &&
    outText?.name === textPart?.name &&
    outText?.providerExecuted === textPart?.providerExecuted &&
    outContent?.id === contentPart?.id &&
    outContent?.name === contentPart?.name &&
    outContent?.providerExecuted === contentPart?.providerExecuted &&
    captured[2]?.content?.[0] &&
    JSON.stringify(captured[2]?.content?.[0]) !== "{}",
  `small=${JSON.stringify(outSmall)}`,
)
check(
  "marker rows expand to the exact captured originals",
  (() => {
    if (!textMarker || !contentMarker) return false
    const row0 = originals.get("toolu_text_large")
    const row1 = originals.get("toolu_large")
    const expanded0 = row0?.row === Number(textMarker[2]) ? row0.original : ""
    const expanded1 = row1?.row === Number(contentMarker[2]) ? row1.original : ""
    return expanded0 === textBody && expanded1 === contentBody && expanded1.length === 51_200 && expanded1 !== noteKept
  })(),
)
check(
  "caller messages and note item are not mutated in place",
  JSON.stringify(captured) === JSON.stringify(fixture.messages) &&
    JSON.stringify(contentOutValue?.[1]) === JSON.stringify(contentValue?.[1]),
)

// Exact-original resolver guard: a row whose body does not match must leave the
// shaped part unshortened, even with an unsupported result payload present.
{
  const stored = new Map([["toolu_text_large", "some-other-daemon-row-text"], ["toolu_large", "some-other-daemon-row-text"]])
  const wrongResolve = async (id: string, original: string) =>
    stored.get(id) === original ? 7 : null
  const guarded = await shortenToolResults(captured, wrongResolve, () => false, estimate, settings)
  check(
    "exact-original guard refuses a mismatched row and leaves both shapes intact",
    guarded.uses.length === 0 &&
      (guarded.messages[3]?.content?.[0] as any)?.result?.value === textBody &&
      JSON.stringify((guarded.messages[4]?.content?.[0] as any)?.result) === JSON.stringify(contentPart?.result),
    `uses=${guarded.uses.length}`,
  )
}

// Threshold stays 40,000 chars: a text shape at exactly 40,000 is not eligible,
// and at 40,001 it is.
{
  const atLimit = "X".repeat(40_000)
  const overLimit = "X".repeat(40_001)
  const build = (value: string): Message[] => [
    { role: "tool", content: [{ type: "tool-result", id: "toolu_text_large", name: "capture_text_large", result: { type: "text", value }, providerExecuted: false }] },
  ]
  const at = await shortenToolResults(build(atLimit), async (id, original) => (original === atLimit ? 0 : null), () => false, estimate, settings)
  const over = await shortenToolResults(build(overLimit), async (id, original) => (original === overLimit ? 0 : null), () => false, estimate, settings)
  check(
    "40,000-char threshold is unchanged at the boundary",
    at.uses.length === 0 &&
      (at.messages[0]?.content?.[0] as any)?.result?.value === atLimit &&
      over.uses.length === 1 &&
      over.uses[0]?.charsRemoved === 40_001 - head - tail,
    `at=${at.uses.length} over=${over.uses.length}`,
  )
}

// Eleven parallel host-truncated results in one turn: every eligible result is
// shortened oldest-first, each marker points at its own row, and each note
// stays verbatim. This mirrors the 11-read-per-step shape that used to stop
// with zero shortenings.
{
  const parallel: Message[] = []
  const bodies: string[] = []
  const note = hostNote
  for (let i = 0; i < 11; i++) {
    const body = "B".repeat(51_200 - 4) + String(i).padStart(4, "0")
    bodies.push(body)
    parallel.push({
      role: "tool",
      content: [{ type: "tool-result", id: `toolu_p_${i}`, name: "ctx_fetch", result: { type: "content", value: [{ type: "text", text: body }, { type: "text", text: note }] }, providerExecuted: false }],
    })
  }
  const calls: Array<{ id: string; row: number }> = []
  const parallelResolve = async (id: string, original: string) => {
    const match = /^toolu_p_(\d+)$/.exec(id)
    const index = match ? Number(match[1]) : -1
    if (index < 0 || bodies[index] !== original) return null
    calls.push({ id, row: index })
    return index
  }
  const out = await shortenToolResults(parallel, parallelResolve, () => false, estimate, settings)
  const rows = out.uses.map((u) => u.row)
  const order = rows.every((row, i) => row === i && out.uses[i]?.messageIndex === i && out.uses[i]?.route === `fold_expand({ handle: "row:${row}" })`)
  const notes = out.messages.every((message, i) => {
    const part = message.content?.[0] as any
    const value = part?.result?.value
    return (
      part?.result?.type === "content" &&
      Array.isArray(value) &&
      value.length === 2 &&
      value[0]?.type === "text" &&
      value[1]?.type === "text" &&
      value[1]?.text === note &&
      String(value[0]?.text).includes(`fold_expand({ handle: "row:${i}" })`) &&
      String(value[0]?.text).includes(bodies[i].slice(0, head)) &&
      String(value[0]?.text).includes(bodies[i].slice(-tail))
    )
  })
  check(
    "eleven parallel content results shorten oldest-first, row per result, notes verbatim",
    out.uses.length === 11 &&
      calls.length === 11 &&
      calls.every((call, i) => call.id === `toolu_p_${i}` && call.row === i) &&
      order &&
      notes,
    `uses=${out.uses.length} rows=${JSON.stringify(rows)} calls=${JSON.stringify(calls.map((c) => c.id))}`,
  )
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
