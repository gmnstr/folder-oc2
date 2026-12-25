// The wire boundary: a loopback forwarding proxy.
//
// The ticket's constraint is that this sits *outside* the OpenCode hook. The hook
// sees `event.messages` — arrays the host still has to lower into a provider
// request; the provider sees bytes. The measured gap in this repository's own
// README is two-sided (hook 8592 chars of `system` vs 8497 on the wire, hook 13117
// of `tools` vs 13813), so neither view bounds the other and a cache-hit claim made
// from hook arrays is unfalsifiable. This process therefore has no idea what a
// `ProjectionEntry` is: it accepts HTTP, keeps the bytes it was handed, forwards
// them to the upstream unmodified, and records what the upstream said about them.
//
//   host provider client ──HTTP──▶ this proxy ──HTTP──▶ provider (or stub upstream)
//                                    │
//                                    └──▶ capture.jsonl  (one line per exchange)
//
// Contract for the capture artifact, in order of precedence:
//   * `request.b64` is the authoritative body. It is the exact byte string read off
//     the socket and forwarded; `request.sha256` is its identity and
//     `request.text` is present only when decoding and re-encoding yields the same
//     bytes. A reader must compare `b64`/`sha256`, never a re-serialisation.
//   * the record carries the routing and tariff identifiers a human needs to read
//     the usage in the right units, because the same bytes are cached under
//     different rules on different routes.
//   * `response.usage` is what the *provider* reported. It is never derived from
//     the request: a capture that computed its own hit rate would be the very
//     confusion user story 26 exists to prevent. A route that reports no cache
//     field records `null`, not `0`.
//   * credential-bearing headers are never written. Their *names* are recorded, so
//     a reader knows the request was authenticated without learning with what.

import { createServer, type Server } from "node:http"
import { appendFileSync, mkdirSync } from "node:fs"
import { dirname, join } from "node:path"
import type { Clock } from "./clock.ts"
import { describeBytes, type CapturedBytes } from "./bytes.ts"
import { readDialect, readPlacement, usageFromJson, usageFromSse, type CacheUsage, type CachePlacement, type UsageDialect } from "./usage.ts"

/** Headers recorded verbatim: they change what the bytes mean to the provider, so
 * a record that dropped them would be uninterpretable. */
const RECORDED_HEADERS = new Set([
  "content-type",
  "accept",
  "anthropic-version",
  "anthropic-beta",
  "openai-beta",
  "user-agent",
  "accept-encoding",
])

/** Headers withheld from the artifact by name. Anything credential-shaped is
 * withheld by pattern rather than by this list, so a gateway header nobody here
 * predicted is still not written. */
const CREDENTIAL_NAME = /(authorization|api[-_]?key|token|secret|cookie|session|signature|bearer|credential)/i

/** Hop-by-hop headers, per RFC 9110 §7.6.1, plus the ones a proxy must not copy. */
const HOP_BY_HOP = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "host",
  "content-length",
])

export interface RouteIdentity {
  /** The wire shape being exercised, e.g. `anthropic-messages`. Recorded, not guessed. */
  readonly route: string
  /** The billing arrangement the run is intended to model. An operator label: it is
   * recorded verbatim and never interpreted here, because interpreting a tariff is
   * exactly the kind of inference this artifact exists to avoid. */
  readonly tariff: string
  /** The upstream the bytes were forwarded to, without credentials or query. */
  readonly upstream: string
}

export interface WireRecord {
  /** 1-based, in arrival order at this proxy. */
  readonly ordinal: number
  readonly at: string
  readonly method: string
  readonly path: string
  readonly route: RouteIdentity
  readonly model: string | null
  readonly dialect: UsageDialect
  readonly placement: CachePlacement
  readonly headers: { readonly recorded: Record<string, string>; readonly withheld: ReadonlyArray<string> }
  readonly request: CapturedBytes
  readonly response:
    | {
        readonly status: number
        readonly sha256: string
        readonly bytes: number
        readonly streamed: boolean
        readonly usage: CacheUsage
      }
    | null
  /** Set when the forward failed; the request is still recorded, because a request
   * that left this process is a wire event whether or not it was answered. */
  readonly error: string | null
}

export interface CaptureOptions {
  /** Directory the artifact is written into; `capture.jsonl` lands inside it. */
  readonly outDir: string
  readonly route: RouteIdentity
  readonly clock: Clock
  /** Where requests are forwarded. A `http://127.0.0.1:<port>` stub upstream, or a
   * real provider base URL. */
  readonly upstreamUrl: string
  /** Extra headers to add on the forward (e.g. the operator's own auth), taken from
   * the environment by the caller. Never written to the artifact. */
  readonly forwardHeaders?: Record<string, string>
}

export interface WireCapture {
  readonly url: string
  readonly records: ReadonlyArray<WireRecord>
  close(): Promise<void>
}

function modelOf(body: unknown): string | null {
  if (body === null || typeof body !== "object") return null
  const model = (body as Record<string, unknown>).model
  return typeof model === "string" ? model : null
}

function parseJsonOrNull(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as unknown
  } catch {
    return null
  }
}

/** The one place a record is written. It is handed the raw request bytes — the
 * `Uint8Array` read off the socket and forwarded — and nothing else that could
 * stand in for them. Every other function in this module passes those bytes
 * through; none reconstructs a body from a parsed value. */
export function appendRecord(file: string, record: WireRecord): void {
  appendFileSync(file, JSON.stringify(record) + "\n")
}

export function startCapture(options: CaptureOptions): WireCapture {
  const dir = options.outDir
  mkdirSync(dir, { recursive: true })
  const file = join(dir, "capture.jsonl")
  const records: WireRecord[] = []
  const upstream = new URL(options.upstreamUrl)
  const target = `${upstream.protocol}//${upstream.host}`
  let ordinal = 0

  const server: Server = createServer((req, res) => {
    void (async () => {
      const chunks: Buffer[] = []
      for await (const chunk of req) chunks.push(chunk as Buffer)
      const raw = new Uint8Array(Buffer.concat(chunks))

      ordinal += 1
      const at = new Date(options.clock.now()).toISOString()
      const recorded: Record<string, string> = {}
      const withheld: string[] = []
      for (const [name, value] of Object.entries(req.headers)) {
        if (value === undefined) continue
        if (CREDENTIAL_NAME.test(name)) {
          withheld.push(name)
          continue
        }
        if (RECORDED_HEADERS.has(name)) recorded[name] = Array.isArray(value) ? value.join(", ") : String(value)
      }

      const parsed = parseJsonOrNull(raw)
      const forward = new Headers()
      for (const [name, value] of Object.entries(req.headers)) {
        if (value === undefined || HOP_BY_HOP.has(name)) continue
        forward.set(name, Array.isArray(value) ? value.join(", ") : String(value))
      }
      for (const [name, value] of Object.entries(options.forwardHeaders ?? {})) forward.set(name, value)

      const path = req.url ?? "/"
      let response: WireRecord["response"] = null
      let error: string | null = null
      let bodyOut = new Uint8Array(0)
      let statusOut = 502
      let headersOut: Record<string, string> = {}

      try {
        const answer = await fetch(new URL(path, target), {
          method: req.method ?? "POST",
          headers: forward,
          body: raw.byteLength === 0 ? undefined : raw,
          // A provider streams; the proxy must too, or a client would see a stall.
          // The body is buffered so its bytes can be counted, then written in one go.
          redirect: "manual",
        })
        statusOut = answer.status
        headersOut = Object.fromEntries(answer.headers.entries())
        bodyOut = new Uint8Array(await answer.arrayBuffer())
        const text = new TextDecoder().decode(bodyOut)
        const streamed = /text\/event-stream/i.test(answer.headers.get("content-type") ?? "")
        response = {
          status: answer.status,
          sha256: describeBytes(bodyOut).sha256,
          bytes: bodyOut.byteLength,
          streamed,
          usage: streamed ? usageFromSse(text) : usageFromJson(parseJsonOrNull(bodyOut)),
        }
      } catch (cause) {
        error = cause instanceof Error ? cause.message : String(cause)
      }

      const record: WireRecord = {
        ordinal,
        at,
        method: req.method ?? "POST",
        path,
        route: options.route,
        model: modelOf(parsed),
        dialect: readDialect(parsed),
        placement: readPlacement(parsed),
        headers: { recorded, withheld },
        request: describeBytes(raw),
        response,
        error,
      }
      records.push(record)
      appendRecord(file, record)

      const outHeaders: Record<string, string> = {}
      for (const [name, value] of Object.entries(headersOut)) {
        if (name === "content-length" || name === "transfer-encoding" || name === "connection") continue
        // `fetch` decoded the body before it was counted, so re-emitting the upstream's
        // `content-encoding` would label plain bytes as compressed and every client
        // would fail to decode them.
        if (name === "content-encoding") continue
        outHeaders[name] = value
      }
      res.writeHead(statusOut, outHeaders)
      res.end(Buffer.from(bodyOut))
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
      if (address === null || typeof address === "string") throw new Error("the capture proxy is not listening")
      return `http://127.0.0.1:${address.port}`
    },
    records,
    async close() {
      await listening
      server.closeAllConnections()
      await new Promise<void>((resolve) => server.close(() => resolve()))
    },
  }
}

/** Where a run's artifacts go, under the caller's chosen root. */
export function captureFile(outDir: string): string {
  return join(outDir, "capture.jsonl")
}

export function captureRoot(root: string, name: string): string {
  const dir = join(root, name)
  mkdirSync(dirname(dir), { recursive: true })
  return dir
}
