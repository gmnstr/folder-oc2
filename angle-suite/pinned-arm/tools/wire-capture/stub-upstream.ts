// A stub upstream that models a prefix cache, so the probe harness can run without
// spending money or asking a provider anything.
//
// What this models, and what it does not — this matters more than the code, because
// a stub's answer is only ever evidence about the stub:
//
//   modelled here                        not modelled here
//   ----------------------------------   ------------------------------------------
//   cache entries keyed on a *prefix*    the real tokenizer (chars/4, the repo's
//   at an explicit `cache_control`       convention, is an estimate)
//   breakpoint; automatic whole-prompt   the real rounding of a prefix to the
//   caching for routes that have none    provider's cache granularity
//   per-marker TTLs (5m / 1h) on the     the real eviction policy, capacity, and
//   injected clock                       cross-tenant prefix sharing of any route
//   a bounded LRU store, so a prefix     observed hit rates on any live route
//   can be evicted by later traffic
//   billed cache read / cache write      real prices
//   token counts
//
// So a harness run against this file proves the *capture and probe machinery* is
// correct and that the model is self-consistent; it never proves a claim about a
// route. The report says exactly that, and the live segment is operator-run with
// the command spelled out.
//
// Prefix identity is structural, not byte-level: the cache key is the ordered run
// of cacheable text units up to a marker. That is the right model, because a
// provider keys on tokens and tokens are a deterministic function of the bytes;
// the byte-level truth of one exchange is still recorded separately by the proxy
// (`request.sha256`, and `commonPrefix` in `bytes.ts` for a pair).

import { createServer, type Server } from "node:http"
import type { Clock } from "./clock.ts"
import { sha256Hex } from "./bytes.ts"

/** `auto` is the automatic whole-prompt cache a route applies when a client sends no
 * markers; it lives on the same default window as an unlabelled 5m marker. */
const DEFAULT_TTL_MS: Record<string, number> = { "5m": 5 * 60_000, "1h": 60 * 60_000, auto: 5 * 60_000 }

export interface StubOptions {
  readonly clock: Clock
  readonly model?: string
  /** Characters per token for the estimate; the repository bills `chars / 4`. */
  readonly charsPerToken?: number
  /** Named TTLs the stub honours. A name absent here is not cached at all, which is
   * the honest treatment: an unknown TTL is not a long one. */
  readonly ttls?: Record<string, number>
  /** How many distinct cached prefixes the stub keeps. The real number is a route
   * property; this one is chosen so a scenario can show eviction happening. */
  readonly capacity?: number
  /** Called after each request, for a test that wants to see the store. */
  readonly onRequest?: (state: StubStore) => void
}

export interface StubEntry {
  readonly key: string
  readonly tokens: number
  readonly ttl: string
  readonly expiresAt: number
  hits: number
}

export interface StubStore {
  readonly entries: ReadonlyArray<StubEntry>
  readonly requests: number
  /** Prefixes the stub has ever seen, including ones it evicted or let expire. */
  readonly seen: number
}

export interface StubUpstream {
  readonly url: string
  store(): StubStore
  close(): Promise<void>
}

/** One cacheable unit of text: a system block, a message's text content, in order. */
interface Unit {
  readonly text: string
  readonly marked: boolean
  /** The TTL that applies *at* this unit, when it carries a marker. */
  readonly ttl: string | null
}

function obj(v: unknown): Record<string, unknown> | null {
  return v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null
}

function textOf(v: unknown): string {
  if (typeof v === "string") return v
  if (Array.isArray(v)) return v.map(textOf).join("")
  // A content block is an object: `{"type":"text","text":"…","cache_control":…}`.
  // Dropping this case made every block contribute an empty string, which keyed
  // every turn to the same prefix and turned misses into accidental hits.
  const o = obj(v)
  if (o !== null && typeof o.text === "string") return o.text
  return ""
}

function marked(v: unknown): string | null {
  const o = obj(v)
  if (o === null) return null
  const control = obj(o.cache_control)
  if (control === null) return null
  return typeof control.ttl === "string" ? control.ttl : "5m"
}

/** The ordered cacheable units of a request body.
 *
 * Anthropic: `system` (string or blocks) then each message's content. A unit is
 * marked when it or its container carries `cache_control`. OpenAI-style routes
 * have no markers, and are treated as one automatically-cached whole-prompt unit. */
function unitsOf(body: unknown): { units: Unit[]; automatic: boolean } {
  const root = obj(body)
  if (root === null) return { units: [], automatic: false }
  if (Array.isArray(root.input)) return { units: [{ text: textOf(root.input), marked: true, ttl: "auto" }], automatic: true }

  const units: Unit[] = []
  const push = (value: unknown, containerTtl: string | null): void => {
    const own = marked(value)
    if (Array.isArray(value)) {
      for (const item of value) push(item, containerTtl)
      return
    }
    const o = obj(value)
    if (o === null) {
      const text = typeof value === "string" ? value : null
      if (text !== null && containerTtl !== null) units.push({ text, marked: true, ttl: containerTtl })
      return
    }
    const role = typeof o.role === "string" ? o.role : ""
    // A message's `content` is a list of blocks on the wire, and a `cache_control`
    // marker sits on one of those blocks, not on the message. Flattening the blocks
    // into one unit drops every marker inside a conversation turn — which silently
    // deletes the breakpoints the scenarios exist to measure — so each block becomes
    // its own unit, and the role prefix rides on the first one so that consecutive
    // requests still key the same run.
    if (Array.isArray(o.content)) {
      o.content.forEach((block, i) => {
        const inner = marked(block)
        const ttl = inner ?? containerTtl
        units.push({ text: `${i === 0 ? `${role}\u0000` : ""}${textOf(block)}`, marked: ttl !== null, ttl })
      })
      return
    }
    // A system block (and a text block) carries `text`. Reading only `content`
    // would drop every system block from the key, which would make a prefix match
    // true by accident.
    const body = typeof o.content !== "undefined" ? o.content : o.text
    units.push({ text: `${role}\u0000${textOf(body)}`, marked: own !== null || containerTtl !== null, ttl: own ?? containerTtl })
  }

  if (typeof root.system === "string") units.push({ text: `system\u0000${root.system}`, marked: false, ttl: null })
  else if (Array.isArray(root.system)) {
    for (const block of root.system) push(block, null)
  }
  if (Array.isArray(root.messages)) for (const message of root.messages) push(message, null)

  const automatic = units.length > 0 && units.every((u) => !u.marked)
  if (automatic) {
    // No breakpoints: the whole prompt is the one cacheable prefix, as routes with
    // automatic prompt caching behave.
    return { units: [{ text: units.map((u) => u.text).join("\u0000"), marked: true, ttl: "auto" }], automatic: true }
  }
  return { units, automatic: false }
}

/** The cache key at each breakpoint: the run of units up to and including it. */
function breakpoints(units: ReadonlyArray<Unit>): { key: string; ttl: string }[] {
  const out: { key: string; ttl: string }[] = []
  const run: string[] = []
  for (const unit of units) {
    run.push(unit.text)
    if (unit.marked && unit.ttl !== null) {
      out.push({ key: sha256Hex(new TextEncoder().encode(run.join("\u0000"))), ttl: unit.ttl })
    }
  }
  return out
}

function sse(event: string, data: unknown): string {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
}

export function startStubUpstream(options: StubOptions): StubUpstream {
  const clock = options.clock
  const model = options.model ?? "stub-prefix-cache-1"
  const perToken = options.charsPerToken ?? 4
  const ttls = { ...DEFAULT_TTL_MS, ...(options.ttls ?? {}) }
  const capacity = Math.max(1, options.capacity ?? 4)

  const store = new Map<string, StubEntry>()
  const order: string[] = []
  let requests = 0
  let seen = 0

  const tokensOfText = (text: string): number => Math.max(1, Math.ceil(text.length / perToken))

  const expire = (): void => {
    const now = clock.now()
    for (const [key, entry] of [...store]) {
      if (entry.expiresAt <= now) {
        store.delete(key)
        const at = order.indexOf(key)
        if (at >= 0) order.splice(at, 1)
      }
    }
  }

  const touch = (key: string): void => {
    const at = order.indexOf(key)
    if (at >= 0) order.splice(at, 1)
    order.push(key)
    while (order.length > capacity) {
      const evicted = order.shift()
      if (evicted !== undefined) store.delete(evicted)
    }
  }

  const server: Server = createServer((req, res) => {
    void (async () => {
      const chunks: Buffer[] = []
      for await (const chunk of req) chunks.push(chunk as Buffer)
      const raw = Buffer.concat(chunks)
      requests += 1

      let body: unknown = null
      try {
        body = JSON.parse(raw.toString("utf8")) as unknown
      } catch {
        res.writeHead(400, { "content-type": "application/json" })
        res.end(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "body is not JSON" } }))
        return
      }

      expire()

      const { units } = unitsOf(body)
      const marks = breakpoints(units)
      seen += marks.length

      // The hit is the longest breakpoint run already stored and unexpired, which is
      // what a prefix cache can serve: a later breakpoint in the same run cannot hit
      // if an earlier one missed, because its prefix includes that earlier text.
      let readTokens = 0
      let matched = -1
      for (let i = 0; i < marks.length; i += 1) {
        const entry = store.get(marks[i].key)
        if (entry === undefined) break
        matched = i
        readTokens += entry.tokens
        entry.hits += 1
        touch(marks[i].key)
      }

      // Writes: every breakpoint after the last hit is newly stored, billed at its
      // own TTL for the tokens between the previous breakpoint and this one. A TTL
      // the stub does not know is not cached, and not billed as a write.
      let writeTokens = 0
      let write5m = 0
      let write1h = 0
      let cumulativeChars = 0
      let priorTokens = 0
      let markIndex = 0
      for (const unit of units) {
        cumulativeChars += unit.text.length + 1
        if (!unit.marked || unit.ttl === null) continue
        const mark = marks[markIndex]
        markIndex += 1
        if (mark === undefined) continue
        const total = Math.max(1, Math.ceil(cumulativeChars / perToken))
        const fresh = Math.max(1, total - priorTokens)
        priorTokens = total
        if (markIndex - 1 <= matched) continue
        const lifespan = ttls[mark.ttl]
        if (lifespan === undefined) continue
        writeTokens += fresh
        if (mark.ttl === "1h") write1h += fresh
        else write5m += fresh
        store.set(mark.key, { key: mark.key, tokens: fresh, ttl: mark.ttl, expiresAt: clock.now() + lifespan, hits: 0 })
        touch(mark.key)
      }

      const totalTokens = tokensOfText(units.map((u) => u.text).join("\u0000"))
      const inputTokens = Math.max(0, totalTokens - readTokens - writeTokens)
      const outputTokens = 8
      const usage = {
        input_tokens: inputTokens,
        output_tokens: outputTokens,
        cache_read_input_tokens: readTokens,
        cache_creation_input_tokens: writeTokens,
        cache_creation: { ephemeral_5m_input_tokens: write5m, ephemeral_1h_input_tokens: write1h },
      }

      options.onRequest?.({
        entries: [...store.values()].map((e) => ({ ...e })),
        requests,
        seen,
      })

      const streamed = obj(body)?.stream === true
      const message = {
        id: "msg_stub",
        type: "message",
        role: "assistant",
        model,
        content: [{ type: "text", text: "stub reply" }],
        stop_reason: "end_turn",
        stop_sequence: null,
        usage,
      }

      if (streamed) {
        res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache" })
        res.write(sse("message_start", { type: "message_start", message: { ...message, content: [], usage: { ...usage, output_tokens: 0 } } }))
        res.write(sse("content_block_start", { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }))
        res.write(sse("content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: "stub reply" } }))
        res.write(sse("content_block_stop", { type: "content_block_stop", index: 0 }))
        res.write(sse("message_delta", { type: "message_delta", delta: { stop_reason: "end_turn" }, usage: { output_tokens: outputTokens } }))
        res.write(sse("message_stop", { type: "message_stop" }))
        res.end()
        return
      }

      res.writeHead(200, { "content-type": "application/json" })
      res.end(JSON.stringify(message))
    })().catch((cause: unknown) => {
      res.writeHead(500, { "content-type": "application/json" })
      res.end(JSON.stringify({ error: { message: cause instanceof Error ? cause.message : String(cause) } }))
    })
  })

  const listening = new Promise<void>((resolve, reject) => {
    server.once("error", reject)
    server.listen(0, "127.0.0.1", () => resolve())
  })

  return {
    get url() {
      const address = server.address()
      if (address === null || typeof address === "string") throw new Error("the stub upstream is not listening")
      return `http://127.0.0.1:${address.port}`
    },
    store() {
      return { entries: [...store.values()].map((e) => ({ ...e })), requests, seen }
    },
    async close() {
      await listening
      server.closeAllConnections()
      await new Promise<void>((resolve) => server.close(() => resolve()))
    },
  }
}
