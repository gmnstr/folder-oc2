// The live-route segment, for an operator to run.
//
// `probes.ts` measures the harness against a stub. This file is the other half: the
// same capture boundary, pointed at a real upstream with a real credential, so the
// provider's own reported cache usage lands in `capture.jsonl` next to the exact
// bytes that were sent. It exists because the harness cannot decide the prefix-reuse
// question on its own evidence and the report must not pretend otherwise.
//
// It is deliberately not part of `checks/`: it costs money, it needs a credential,
// and a check that fails when a key is absent would be a check nobody can run. Run
// it by hand and keep its artifact.
//
//   WIRE_CAPTURE_UPSTREAM=https://api.anthropic.com \
//   WIRE_CAPTURE_ROUTE=anthropic-messages \
//   WIRE_CAPTURE_TARIFF='<tariff label you are testing>' \
//   WIRE_CAPTURE_AUTH_ENV=ANTHROPIC_API_KEY \
//   WIRE_CAPTURE_MODEL=claude-haiku-5-5 \
//     bun tools/wire-capture/live-probe.ts --out /tmp/work/wire-live --auth-header x-api-key
//
// The credential is read from the named environment variable and forwarded; it is
// never written, never printed, and the capture records its *name* only. If the
// variable is unset the script refuses rather than sending an anonymous request.
//
// Flags: `--out <dir>`, `--auth-header <name>` (default `x-api-key`),
// `--auth-prefix <text>` (e.g. `Bearer ` for routes that want it),
// `--gap-ms <n>` between steps (default 60000), `--idle-ms <n>` for the TTL probe
// (default 0, skip), `--dialect anthropic|openai-chat` (default `anthropic`),
// `--shape prefix|ledger` (default `prefix`), `--path <path>` (default
// `/v1/messages` or `/v1/chat/completions` by dialect — a route with a base path
// needs `--path /api/v1/chat/completions`, because the proxy forwards the client's
// own path), `--head-records <n>` ledger records in the constant head (default 80
// for `ledger`, 0 for `prefix`; a route caching on 1024-token blocks needs the head
// above that, and 80 records put it at roughly 2600 tokens).
//
// The `openai-chat` dialect sends no `cache_control`: routes in that dialect cache
// prefixes automatically and report the hit in `prompt_tokens_details.cached_tokens`,
// which `usage.ts` reads as `cache_read`. The `ledger` shape is the question the
// projection work actually asks: a large constant head (a materialised ledger) that
// every turn carries, with only the tail varying. A hit there means the head is
// reused across turns that diverge immediately after it.
//
//   WIRE_CAPTURE_UPSTREAM=https://openrouter.ai/api/v1 \
//   WIRE_CAPTURE_ROUTE=openrouter-openai-chat \
//   WIRE_CAPTURE_TARIFF='openrouter list price' \
//   WIRE_CAPTURE_AUTH_ENV=OPENROUTER_API_KEY \
//   WIRE_CAPTURE_MODEL=deepseek/deepseek-chat-v3.1 \
//     bun tools/wire-capture/live-probe.ts --out /tmp/work/wire-live \\
//       --auth-header authorization --auth-prefix 'Bearer ' \\
//       --dialect openai-chat --shape ledger --gap-ms 60000 --idle-ms 300000

import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { wallClock } from "./clock.ts"
import { captureFile, startCapture } from "./proxy.ts"
import type { WireRecord } from "./proxy.ts"

function arg(name: string, fallback: string | null = null): string {
  const at = process.argv.indexOf(`--${name}`)
  if (at >= 0 && process.argv[at + 1] !== undefined) return process.argv[at + 1]
  if (fallback !== null) return fallback
  throw new Error(`missing --${name}`)
}

function env(name: string): string {
  const value = process.env[name]
  if (value === undefined || value.length === 0) throw new Error(`${name} is not set`)
  return value
}

const OUT = arg("out", "/tmp/work/wire-live")
const UPSTREAM = env("WIRE_CAPTURE_UPSTREAM")
const ROUTE = env("WIRE_CAPTURE_ROUTE")
const TARIFF = env("WIRE_CAPTURE_TARIFF")
const AUTH_ENV = env("WIRE_CAPTURE_AUTH_ENV")
/** Which header carries the credential on this route: `x-api-key` for Anthropic
 * messages, `authorization` for the OpenAI-shaped ones. Only one is sent, because a
 * route that accepts one usually rejects a request carrying both. */
const AUTH_HEADER = arg("auth-header", "x-api-key")
const AUTH_VALUE_PREFIX = arg("auth-prefix", "")
const MODEL = env("WIRE_CAPTURE_MODEL")
/** Upstream provider slug to pin (OpenRouter `provider.order`), so a repeat cannot land
 * on a different origin with its own separate cache. Empty means no pinning. */
const PIN_PROVIDER = arg("pin-provider", "")
const GAP_MS = Number(arg("gap-ms", "60000"))
const IDLE_MS = Number(arg("idle-ms", "0"))
/** How many turns the `repeat` shape carries the constant head for. */
const TURNS = Number(arg("turns", "5"))
/** Which request/response dialect the route speaks. `anthropic` posts to
 * `/v1/messages` with an explicit `cache_control` breakpoint; `openai-chat` posts to
 * `/v1/chat/completions` and lets the route cache prefixes on its own. */
const DIALECT = arg("dialect", "anthropic")
/** Which conversation shape the steps walk. `prefix` is the plain A/A/B/A reuse
 * probe; `ledger` carries one large constant head under a varying tail; `repeat`
 * carries the same head `--turns` times under a fresh tail each time. */
const SHAPE = arg("shape", "prefix")
/** Which request path the route needs. OpenRouter's OpenAI surface lives under
 * `/api/v1/chat/completions`, and the proxy forwards the client's own path, so the
 * probe cannot assume the upstream's path prefix. */
const PATH = arg("path", DIALECT === "openai-chat" ? "/v1/chat/completions" : "/v1/messages")

const SYSTEM =
  "You are a coding agent working in a repository. Answer in one short sentence and change nothing else."

/** How many ledger records the constant head carries. Defaults: a `ledger` run always
 * carries a head; a `prefix` run carries none unless asked, because A/A/B/A answers a
 * different question without one. A route that caches on 1024-token blocks needs the
 * head above that, so the record count is the knob that puts it there. */
const HEAD_RECORDS = Number(arg("head-records", SHAPE === "ledger" ? "80" : "0"))
const SYSTEM_TEXT = HEAD_RECORDS > 0 ? `${ledgerHead(HEAD_RECORDS)}\n\n${SYSTEM}` : SYSTEM

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/** One request body. Two calls with the same `branch` send the same bytes, which is
 * what makes the reuse measurable; a different `branch` diverges mid-conversation. */
function anthropicBody(branch: string, turn: string): Uint8Array<ArrayBuffer> {
  const messages = [
    { role: "user", content: `Branch ${branch}: ${turn}` },
    { role: "assistant", content: "Understood." },
  ]
  return new TextEncoder().encode(
    JSON.stringify({
      model: MODEL,
      max_tokens: 32,
      system: [{ type: "text", text: SYSTEM_TEXT, cache_control: { type: "ephemeral" } }],
      messages,
    }),
  )
}

/** The same probe in the OpenAI chat dialect: constant system message, one branch
 * message. No `cache_control` is sent — that dialect has no such field, and the route
 * decides its own prefix cache. */
function openaiBody(system: string, branch: string, turn: string): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(
    JSON.stringify({
      model: MODEL,
      max_tokens: 32,
      ...(PIN_PROVIDER === "" ? {} : { provider: { order: [PIN_PROVIDER], allow_fallbacks: false } }),
      messages: [
        { role: "system", content: system },
        { role: "user", content: `Branch ${branch}: ${turn}` },
        { role: "assistant", content: "Understood." },
      ],
    }),
  )
}

/** A materialised ledger head: `records` deterministic lines, byte-identical on every
 * turn that carries it. Sized by the caller so the head sits above the route's block
 * granularity; the varying tail then sits immediately after it. */
function ledgerHead(records: number): string {
  const lines = ["Ledger head, carried on every turn and unchanged between them:"]
  for (let i = 0; i < records; i += 1) {
    const id = String(i).padStart(4, "0")
    lines.push(
      `- rec ${id} | actor=agent | item=projection-${id} | type=materialised | status=verified | note=checkpoint record carried in the conversation head`,
    )
  }
  return lines.join("\n")
}

async function main(): Promise<void> {
  mkdirSync(OUT, { recursive: true })
  const clock = wallClock()
  const capture = startCapture({
    outDir: OUT,
    clock,
    upstreamUrl: UPSTREAM,
    route: { route: ROUTE, tariff: TARIFF, upstream: new URL(UPSTREAM).host },
    forwardHeaders: { [AUTH_HEADER]: `${AUTH_VALUE_PREFIX}${env(AUTH_ENV)}` },
  })

  const steps: { label: string; record: WireRecord; provider: string | null; waited_ms: number | null }[] = []
  const target = `${capture.url}${PATH}`
  const sendHeaders: Record<string, string> =
    DIALECT === "openai-chat"
      ? { "content-type": "application/json" }
      : { "content-type": "application/json", "anthropic-version": "2023-06-01" }
  let lastSettledAt: number | null = null
  const send = async (label: string, payload: Uint8Array<ArrayBuffer>): Promise<void> => {
    const startedAt = Date.now()
    const waited = lastSettledAt === null ? null : startedAt - lastSettledAt
    const answer = await fetch(target, { method: "POST", headers: sendHeaders, body: payload })
    const text = await answer.text()
    lastSettledAt = Date.now()
    if (!answer.ok) console.log(`${label}: upstream ${String(answer.status)} ${text.slice(0, 300)}`)
    const record = capture.records[capture.records.length - 1]
    if (record === undefined) throw new Error("the capture proxy recorded nothing")
    /** OpenRouter names the upstream that served the request in `provider`; without it a
     * miss cannot be told apart from a different origin's cold cache. */
    let provider: string | null = null
    try {
      const body: unknown = JSON.parse(text)
      if (typeof body === "object" && body !== null && "provider" in body) {
        const value = (body as { provider?: unknown }).provider
        if (typeof value === "string") provider = value
      }
    } catch {
      provider = null
    }
    steps.push({ label, record, provider, waited_ms: waited })
    const usage = record.response?.usage
    console.log(
      `${label}: status=${String(record.response?.status)} bytes=${record.request.bytes} ` +
        `read=${String(usage?.cache_read)} write=${String(usage?.cache_write)} input=${String(usage?.input)} ` +
        `provider=${provider ?? "?"} waited=${String(waited)}`,
    )
  }

  try {
    if (SHAPE === "ledger") {
      const turn = (n: number): Uint8Array<ArrayBuffer> =>
        DIALECT === "openai-chat"
          ? openaiBody(SYSTEM_TEXT, "L", `turn ${String(n)}: say which ledger record is last`)
          : anthropicBody("L", `turn ${String(n)}: say which ledger record is last`)

      await send("ledger turn 1", turn(1))
      await send("ledger turn 2 (tail diverges, head constant)", turn(2))
      await sleep(GAP_MS)
      await send("ledger turn 3 after gap", turn(3))
      if (IDLE_MS > 0) {
        console.log(`idling ${IDLE_MS} ms before the TTL probe`)
        await sleep(IDLE_MS)
        await send(`ledger turn 4 after ${IDLE_MS} ms idle`, turn(4))
      }
    } else if (SHAPE === "repeat") {
      // The constant head carried `TURNS` times, each turn with a different tail: a hit
      // on turn k>1 means the head alone (not the whole request) is served from cache.
      const turn = (n: number): Uint8Array<ArrayBuffer> =>
        DIALECT === "openai-chat"
          ? openaiBody(SYSTEM_TEXT, "R", `repeat turn ${String(n)}: name the last record`)
          : anthropicBody("R", `repeat turn ${String(n)}: name the last record`)

      for (let n = 1; n <= TURNS; n += 1) {
        await send(`repeat turn ${String(n)}`, turn(n))
        if (n < TURNS) await sleep(GAP_MS)
      }
      if (IDLE_MS > 0) {
        console.log(`idling ${IDLE_MS} ms before the TTL probe`)
        await sleep(IDLE_MS)
        await send(`repeat turn ${String(TURNS + 1)} after ${IDLE_MS} ms idle`, turn(TURNS + 1))
      }
    } else {
      const a = DIALECT === "openai-chat" ? openaiBody(SYSTEM_TEXT, "A", "add a retry loop to the fetch helper") : anthropicBody("A", "add a retry loop to the fetch helper")
      const b = DIALECT === "openai-chat" ? openaiBody(SYSTEM_TEXT, "B", "add a timeout to the render loop") : anthropicBody("B", "add a timeout to the render loop")

      await send("A first", a)
      await sleep(GAP_MS)
      await send("A repeat", a)
      await sleep(GAP_MS)
      await send("B (diverges mid-conversation)", b)
      await sleep(GAP_MS)
      await send("A again, non-consecutively", a)

      if (IDLE_MS > 0) {
        console.log(`idling ${IDLE_MS} ms before the TTL probe`)
        await sleep(IDLE_MS)
        await send(`A after ${IDLE_MS} ms idle`, a)
      }
    }
  } finally {
    await capture.close()
  }

  const summary = {
    upstream: new URL(UPSTREAM).host,
    route: ROUTE,
    tariff: TARIFF,
    model: MODEL,
    dialect: DIALECT,
    shape: SHAPE,
    gap_ms: GAP_MS,
    idle_ms: IDLE_MS,
    turns: TURNS,
    pin_provider: PIN_PROVIDER,
    artifact: captureFile(OUT),
    steps: steps.map((s) => ({
      label: s.label,
      request_sha256: s.record.request.sha256,
      request_bytes: s.record.request.bytes,
      status: s.record.response?.status ?? null,
      dialect: s.record.dialect,
      provider: s.provider,
      waited_ms: s.waited_ms,
      placement: s.record.placement,
      usage: s.record.response?.usage ?? null,
    })),
  }
  writeFileSync(join(OUT, "summary.json"), JSON.stringify(summary, null, 2) + "\n")
  console.log(JSON.stringify(summary, null, 2))
}

await main()
