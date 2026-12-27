import type { Message } from "./projection"
import type { Settings } from "./settings"

// Provider-only last-resort shortening. The caller must resolve each body to
// its exact daemon row and persist the returned use records before dispatch.
export interface GroupShorteningUse {
  readonly messageIndex: number
  readonly partIndex: number
  readonly row: number
  readonly route: string
  readonly charsRemoved: number
  readonly estimatedTokensRemoved: number
  readonly tokenBasis: "estimate"
}

type Body = { text: string; replace: (text: string) => Record<string, unknown> }

// Only rewrite the output payload. Preserve the part's identity, arguments,
// metadata and any other fields, including fields on a structured result.
function bodyOf(part: Record<string, unknown>): Body | null {
  for (const key of ["result", "output", "content", "error"] as const) {
    const value = part[key]
    if (typeof value === "string") {
      return { text: value, replace: (text) => ({ ...part, [key]: text }) }
    }
    if (key === "result" && value !== null && typeof value === "object" && !Array.isArray(value)) {
      const result = value as Record<string, unknown>
      if (typeof result.output === "string") {
        return { text: result.output, replace: (text) => ({ ...part, result: { ...result, output: text } }) }
      }
      // OpenCode 2.5.x host shapes: a short result is `{type:"text", value}`;
      // a host-truncated result is `{type:"content", value:[bodyItem, noteItem]}`.
      // Only the first item is the body; the host's truncation note and every
      // other item stay verbatim.
      if (result.type === "text" && typeof result.value === "string") {
        return {
          text: result.value,
          replace: (text) => ({ ...part, result: { ...result, value: text } }),
        }
      }
      if (result.type === "content" && Array.isArray(result.value) && result.value.length > 0) {
        const items = result.value
        const first = items[0]
        if (first !== null && typeof first === "object" && !Array.isArray(first)) {
          const item = first as Record<string, unknown>
          if (item.type === "text" && typeof item.text === "string") {
            const rest = items.slice(1)
            return {
              text: item.text,
              replace: (text) => ({
                ...part,
                result: {
                  ...result,
                  value: [ { ...item, text }, ...rest ],
                },
              }),
            }
          }
        }
      }
    }
    // A present, unsupported primary payload is not permission to change
    // a secondary field that may have a different meaning.
    if (value !== undefined && value !== null) return null
  }
  return null
}

// Message indexes to try, in order. With `seenNewestFirst` only the messages
// before the last assistant message are candidates (the model has seen them),
// newest first. Without it every message is tried oldest first.
function messageOrder(messages: readonly Message[], seenNewestFirst: boolean): number[] {
  if (!seenNewestFirst) return messages.map((_, index) => index)
  let lastAssistant = -1
  for (let index = messages.length - 1; index >= 0; index--) {
    if (messages[index]?.role === "assistant") { lastAssistant = index; break }
  }
  const order: number[] = []
  for (let index = lastAssistant - 1; index >= 0; index--) order.push(index)
  return order
}

export async function shortenToolResults(
  messages: readonly Message[],
  resolveRow: (id: string, original: string) => Promise<number | null>,
  shouldStop: (candidate: Message[]) => boolean,
  estimate: (text: string) => number,
  settings: Pick<Settings, "summary_row_chars" | "digest_tool_head_chars" | "digest_tool_tail_chars">,
  options: { seenNewestFirst?: boolean } = {},
): Promise<{ messages: Message[]; uses: GroupShorteningUse[] }> {
  let candidate = messages.slice()
  const uses: GroupShorteningUse[] = []
  const newestFirst = options.seenNewestFirst === true
  for (const mi of messageOrder(messages, newestFirst)) {
    if (shouldStop(candidate)) break
    const message = candidate[mi]
    if (message?.role !== "tool" || !Array.isArray(message.content)) continue
    const partCount = message.content.length
    for (let step = 0; step < partCount; step++) {
      if (shouldStop(candidate)) break
      const pi = newestFirst ? partCount - 1 - step : step
      const part = message.content[pi]
      if (!part || part.type !== "tool-result" || typeof part.id !== "string" || !part.id) continue
      const body = bodyOf(part)
      if (!body) continue
      const chars = Array.from(body.text)
      if (chars.length <= settings.summary_row_chars) continue
      // Lowered results may lack a message id. The resolver must verify the
      // exact original body against the daemon row before accepting either id.
      const id = typeof message.id === "string" && message.id ? message.id : part.id
      let row: number | null
      try { row = await resolveRow(id, body.text) } catch { continue }
      if (row === null || !Number.isSafeInteger(row) || row < 0) continue
      const head = settings.digest_tool_head_chars
      const tail = settings.digest_tool_tail_chars
      const removed = chars.length - head - tail
      if (removed <= 0) continue
      const route = `fold_expand({ handle: "row:${row}" })`
      const shortened = chars.slice(0, head).join("") +
        `…[${removed} characters left out; ${route} returns the original]…` +
        chars.slice(chars.length - tail).join("")
      const before = estimate(body.text)
      const after = estimate(shortened)
      if (!Number.isFinite(before) || !Number.isFinite(after) || before < after) continue
      const content = candidate[mi].content.slice()
      content[pi] = body.replace(shortened)
      candidate = candidate.slice()
      candidate[mi] = { ...candidate[mi], content }
      uses.push({ messageIndex: mi, partIndex: pi, row, route, charsRemoved: removed,
        estimatedTokensRemoved: before - after, tokenBasis: "estimate" })
    }
  }
  return { messages: candidate, uses }
}
