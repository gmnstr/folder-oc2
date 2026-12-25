// Provider-reported cache usage, read from the response, never inferred.
//
// "The cache hit" is a claim only the provider can make, and the shapes it makes
// it in are not uniform: Anthropic reports cache reads and cache *writes* and
// splits writes by TTL; OpenAI-reasoning-style routes report a cached subset of
// the prompt and nothing about writes. Recording "cache: 0" for a route that has
// no cache field would be a fabricated verdict, so absent and zero stay distinct
// here: a field the provider did not send is `null`, and the parser names the
// dialect it read so the report can say which one a row came from.
//
// A streamed response reports usage in events, not in one body. `usageFromSse`
// walks the events and merges them, because Anthropic sends prompt-side counts in
// `message_start` and the output count in `message_delta`, and a capture that read
// only the first event would report zero output tokens on every turn.

export type UsageDialect = "anthropic" | "openai-chat" | "openai-responses" | "unknown"

export interface CacheUsage {
  /** Prompt tokens the provider billed as fresh input (uncached). */
  readonly input: number | null
  readonly output: number | null
  /** Prompt tokens served from the cache: the hit the probe is measuring. */
  readonly cache_read: number | null
  /** Prompt tokens written into the cache on this request. */
  readonly cache_write: number | null
  /** Anthropic's split of `cache_write` by TTL, when it sent one. */
  readonly cache_write_5m: number | null
  readonly cache_write_1h: number | null
  readonly total: number | null
  readonly dialect: UsageDialect
}

export const NO_USAGE: CacheUsage = {
  input: null,
  output: null,
  cache_read: null,
  cache_write: null,
  cache_write_5m: null,
  cache_write_1h: null,
  total: null,
  dialect: "unknown",
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null)
const obj = (v: unknown): Record<string, unknown> | null =>
  v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null

/** One `usage` object, in whichever dialect it is written. */
export function readUsage(usage: unknown): CacheUsage {
  const u = obj(usage)
  if (u === null) return NO_USAGE

  // Anthropic Messages: input_tokens / output_tokens / cache_*_input_tokens.
  if ("input_tokens" in u || "cache_read_input_tokens" in u || "cache_creation_input_tokens" in u) {
    const split = obj(u.cache_creation)
    const input = num(u.input_tokens)
    const output = num(u.output_tokens)
    const read = num(u.cache_read_input_tokens)
    const write = num(u.cache_creation_input_tokens)
    const all = [input, output, read, write].filter((v): v is number => v !== null)
    return {
      input,
      output,
      cache_read: read,
      cache_write: write,
      cache_write_5m: split === null ? null : num(split.ephemeral_5m_input_tokens),
      cache_write_1h: split === null ? null : num(split.ephemeral_1h_input_tokens),
      // Anthropic's own total, when it sent one, else the sum of what it did send.
      total: num(u.total_tokens) ?? (all.length === 0 ? null : all.reduce((a, b) => a + b, 0)),
      dialect: "anthropic",
    }
  }

  // OpenAI chat completions: prompt/completion, cached detail nested.
  if ("prompt_tokens" in u || "completion_tokens" in u) {
    const details = obj(u.prompt_tokens_details)
    return {
      input: num(u.prompt_tokens),
      output: num(u.completion_tokens),
      cache_read: details === null ? null : num(details.cached_tokens),
      cache_write: null,
      cache_write_5m: null,
      cache_write_1h: null,
      total: num(u.total_tokens),
      dialect: "openai-chat",
    }
  }

  // OpenAI responses: input/output, cached detail nested.
  if ("input_tokens" in u || "output_tokens" in u) {
    const details = obj(u.input_tokens_details)
    return {
      input: num(u.input_tokens),
      output: num(u.output_tokens),
      cache_read: details === null ? null : num(details.cached_tokens),
      cache_write: null,
      cache_write_5m: null,
      cache_write_1h: null,
      total: num(u.total_tokens),
      dialect: "openai-responses",
    }
  }

  return NO_USAGE
}

/** Usage from a non-streamed response body (JSON bytes, or its parsed form). */
export function usageFromJson(body: unknown): CacheUsage {
  const root = obj(body)
  if (root === null) return NO_USAGE
  // Anthropic nests under the message; chat/responses carry it at the top.
  return readUsage(root.usage ?? obj(root.message)?.usage)
}

/** Usage from a server-sent-event stream, merged across the events that carry it.
 *
 * Late events win for the fields they state and never erase fields an earlier
 * event already set: `message_delta` states the final output count and repeats no
 * prompt count, and a merge that replaced the object would lose the cache read
 * the capture exists to record. */
export function usageFromSse(text: string): CacheUsage {
  let merged: CacheUsage = NO_USAGE
  const seen: string[] = []
  for (const event of sseData(text)) {
    seen.push(event)
    let parsed: unknown
    try {
      parsed = JSON.parse(event)
    } catch {
      continue
    }
    const root = obj(parsed)
    if (root === null) continue
    const candidate = readUsage(root.usage ?? obj(root.message)?.usage)
    if (candidate.dialect === "unknown") continue
    merged = {
      input: candidate.input ?? merged.input,
      output: candidate.output ?? merged.output,
      cache_read: candidate.cache_read ?? merged.cache_read,
      cache_write: candidate.cache_write ?? merged.cache_write,
      cache_write_5m: candidate.cache_write_5m ?? merged.cache_write_5m,
      cache_write_1h: candidate.cache_write_1h ?? merged.cache_write_1h,
      total: candidate.total ?? merged.total,
      dialect: candidate.dialect,
    }
  }
  return merged
}

/** Every `data:` payload in a stream, in order, stopping at `[DONE]`. */
export function sseData(text: string): string[] {
  const out: string[] = []
  for (const line of text.split("\n")) {
    if (!line.startsWith("data:")) continue
    const payload = line.slice(5).trim()
    if (payload.length === 0) continue
    if (payload === "[DONE]") break
    out.push(payload)
  }
  return out
}

/** The dialect a request body is written in, from its own shape.
 *
 * The proxy records this beside the bytes because the same bytes are billed by
 * different cache rules on different routes, and a reader that had to guess from
 * the path would be wrong on the gateways that rewrite it. */
export function readDialect(body: unknown): UsageDialect {
  const root = obj(body)
  if (root === null) return "unknown"
  if (typeof root.system !== "undefined" || Array.isArray(root.messages) === false) {
    if (typeof root.system !== "undefined" || typeof root.max_tokens !== "undefined") return "anthropic"
  }
  if (typeof root.input !== "undefined") return "openai-responses"
  if (Array.isArray(root.messages)) {
    // Anthropic messages carry content blocks; chat messages carry a string.
    const first = obj(root.messages[0])
    if (first !== null && (Array.isArray(first.content) || typeof first.role === "string")) {
      if (typeof root.system !== "undefined" || typeof root.anthropic_version !== "undefined") return "anthropic"
      if (Array.isArray(first.content) === false) return "openai-chat"
      return "anthropic"
    }
  }
  return "unknown"
}

/** How the request declares cache boundaries, which is what the stub honours and
 * what a live reader needs to interpret a miss. */
export interface CachePlacement {
  /** Objects carrying a `cache_control` marker, by their position in the array walk. */
  readonly markers: number
  /** The TTLs named by those markers, in order. */
  readonly ttls: ReadonlyArray<string>
  /** Total marked characters, a size proxy for the cached prefix. */
  readonly marked_chars: number
}

export function readPlacement(body: unknown): CachePlacement {
  const ttls: string[] = []
  let markers = 0
  let markedChars = 0
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (const item of node) walk(item)
      return
    }
    const o = obj(node)
    if (o === null) return
    const control = obj(o.cache_control)
    if (control !== null) {
      markers += 1
      ttls.push(typeof control.ttl === "string" ? control.ttl : "5m")
      markedChars += typeof o.text === "string" ? o.text.length : 0
    }
    for (const value of Object.values(o)) walk(value)
  }
  walk(body)
  return { markers, ttls, marked_chars: markedChars }
}
