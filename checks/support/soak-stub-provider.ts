/**
 * Soak stub provider — a loopback OpenAI-compatible endpoint that the paired
 * soak driver replays the corpus against. It follows the WP1a fake provider
 * (`evidence/wp1a/provider.ts`) so the two evidence sets are read the same way:
 * every request body is captured, every request is ledgered, and the control
 * surface is a file/plan rather than a code path in the test.
 *
 * Differences from WP1a, both deliberate:
 *   - it can be told to fail in the three ways §3D cares about
 *     (`structural400`, `context_overflow`, `truncated`) plus `rate429`, so the
 *     harness can prove it *catches* each one;
 *   - the plan is matched on the `x-soak-turn` / `x-soak-purpose` headers the
 *     driver sets, not on request order, so a planted failure lands on a named
 *     turn and the assertion can say which.
 *
 * The headers are a lab affordance: a real provider ignores them, and the driver
 * only talks to this stub. No network beyond loopback; no provider spend.
 *
 * Run: imported by reports/soak-drive.ts and checks/soak.ts.
 */

import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"

export type StubMode = "normal" | "structural400" | "context_overflow" | "truncated" | "rate429"

export interface StubPlanEntry {
  /** 1-based replayed turn the failure is planted on. */
  readonly turn: number
  /** Omit to match the turn's main request. */
  readonly purpose?: "turn" | "summary"
  readonly mode: StubMode
}

export interface StubOptions {
  readonly root: string
  readonly plan?: ReadonlyArray<StubPlanEntry>
  readonly defaultMode?: StubMode
  /** Characters per token the stub reports back; ~3.6 for English prose. */
  readonly usageRatio?: number
  /** The window a `context_overflow` rejection names. */
  readonly contextLimit?: number
}

export interface StubLedgerEntry {
  readonly seq: number
  readonly turn: number | null
  readonly purpose: string | null
  readonly mode: StubMode
  readonly status: number
  readonly prompt_tokens: number
  readonly at: string
}

export interface Stub {
  readonly url: string
  readonly root: string
  readonly model: string
  close(): void
  setPlan(plan: ReadonlyArray<StubPlanEntry>): void
  ledger(): StubLedgerEntry[]
}

const MODEL = "soak-stub"

function sse(obj: unknown): string {
  return "data: " + JSON.stringify(obj) + "\n\n"
}

function chunk(model: string, delta: Record<string, unknown>, finish: string | null): string {
  return sse({
    id: "chatcmpl-soak",
    object: "chat.completion.chunk",
    created: 1,
    model,
    choices: [{ index: 0, delta, finish_reason: finish }],
  })
}

function usageChunk(model: string, prompt: number, completion: number): string {
  return sse({
    id: "chatcmpl-soak",
    object: "chat.completion.chunk",
    created: 1,
    model,
    choices: [],
    usage: { prompt_tokens: prompt, completion_tokens: completion, total_tokens: prompt + completion },
  })
}

function jsonError(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  })
}

export function startStub(options: StubOptions): Stub {
  const root = options.root
  const bodies = join(root, "bodies")
  const state = join(root, "state")
  mkdirSync(bodies, { recursive: true })
  mkdirSync(state, { recursive: true })
  const ledgerPath = join(state, "ledger.jsonl")
  const usageRatio = options.usageRatio ?? 3.6
  const contextLimit = options.contextLimit ?? 128_000
  let plan: ReadonlyArray<StubPlanEntry> = options.plan ?? []
  const defaultMode: StubMode = options.defaultMode ?? "normal"
  let seq = 0

  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    idleTimeout: 60,
    async fetch(req) {
      const raw = await req.text()
      const id = String(++seq).padStart(3, "0")
      let body: Record<string, unknown> = {}
      try {
        body = JSON.parse(raw) as Record<string, unknown>
      } catch {
        body = { __unparsed: raw }
      }
      writeFileSync(join(bodies, `req-${id}.json`), JSON.stringify(body, null, 2))
      writeFileSync(join(bodies, `req-${id}.raw.json`), raw)
      writeFileSync(
        join(bodies, `req-${id}.meta.json`),
        JSON.stringify(
          {
            method: req.method,
            path: new URL(req.url).pathname,
            headers: Object.fromEntries(req.headers),
            at: new Date().toISOString(),
          },
          null,
          2,
        ),
      )

      const turnHeader = req.headers.get("x-soak-turn")
      const turn = turnHeader === null ? null : Number(turnHeader)
      const purpose = req.headers.get("x-soak-purpose")
      const planted = plan.find(
        (entry) => entry.turn === turn && (entry.purpose ?? "turn") === (purpose ?? "turn"),
      )
      const mode: StubMode = planted?.mode ?? defaultMode

      const messages = Array.isArray(body.messages) ? body.messages : []
      const chars = JSON.stringify(messages).length
      const prompt = Math.max(1, Math.ceil(chars / usageRatio))
      const completion = 24
      let status = 200

      const finish = (response: Response): Response => {
        appendFileSync(
          ledgerPath,
          JSON.stringify({ seq: Number(id), turn, purpose, mode, status, prompt_tokens: prompt, at: new Date().toISOString() }) + "\n",
        )
        return response
      }

      if (mode === "rate429") {
        status = 429
        return finish(
          jsonError(
            429,
            { error: { message: "synthetic rate limit", type: "rate_limit_error", code: "rate_limit_exceeded" } },
            { "retry-after": "0" },
          ),
        )
      }

      if (mode === "structural400") {
        status = 400
        // Deliberately not an overflow message: this is the class that must be
        // told apart from a context rejection, and classifyFailure() separates
        // them by the message, so the fixture must be unambiguous.
        return finish(
          jsonError(400, {
            error: {
              message: "invalid request: messages[2].tool_calls[0].id is not a valid identifier",
              type: "invalid_request_error",
              code: "invalid_request_error",
            },
          }),
        )
      }

      if (mode === "context_overflow") {
        status = 400
        return finish(
          jsonError(400, {
            error: {
              message: `This model's maximum context length is ${contextLimit} tokens, however you requested ${prompt + completion} tokens`,
              type: "invalid_request_error",
              code: "context_length_exceeded",
            },
          }),
        )
      }

      if (mode === "truncated") {
        // One delta, no finish_reason, no [DONE]: the client sees a stream that
        // ended mid-answer. The harness must call this a truncated stream, not a
        // completed turn with a short reply.
        const head = chunk(MODEL, { role: "assistant", content: "partial" }, null)
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new TextEncoder().encode(head))
            controller.close()
          },
        })
        return finish(
          new Response(stream, {
            headers: { "content-type": "text/event-stream", "cache-control": "no-cache" },
          }),
        )
      }

      const text = `stub reply for turn ${turn ?? 0} (${purpose ?? "turn"})`
      const streamBody =
        chunk(MODEL, { role: "assistant", content: text }, null) +
        chunk(MODEL, {}, "stop") +
        usageChunk(MODEL, prompt, completion) +
        "data: [DONE]\n\n"
      return finish(
        new Response(streamBody, {
          headers: { "content-type": "text/event-stream", "cache-control": "no-cache" },
        }),
      )
    },
  })

  return {
    url: `http://127.0.0.1:${server.port}`,
    root,
    model: MODEL,
    close() {
      server.stop(true)
    },
    setPlan(next) {
      plan = next
    },
    ledger() {
      let text = ""
      try {
        text = readFileSync(ledgerPath, "utf8")
      } catch {
        return []
      }
      return text
        .split("\n")
        .filter((line) => line.trim() !== "")
        .map((line) => JSON.parse(line) as StubLedgerEntry)
    },
  }
}
