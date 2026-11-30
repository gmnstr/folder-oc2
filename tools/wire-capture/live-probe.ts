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
// (default 0, skip).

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
const GAP_MS = Number(arg("gap-ms", "60000"))
const IDLE_MS = Number(arg("idle-ms", "0"))

const SYSTEM =
  "You are a coding agent working in a repository. Answer in one short sentence and change nothing else."

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/** One request body. Two calls with the same `branch` send the same bytes, which is
 * what makes the reuse measurable; a different `branch` diverges mid-conversation. */
function body(branch: string, turn: string): Uint8Array<ArrayBuffer> {
  const messages = [
    { role: "user", content: `Branch ${branch}: ${turn}` },
    { role: "assistant", content: "Understood." },
  ]
  return new TextEncoder().encode(
    JSON.stringify({
      model: MODEL,
      max_tokens: 32,
      system: [{ type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } }],
      messages,
    }),
  )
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

  const steps: { label: string; record: WireRecord }[] = []
  const send = async (label: string, payload: Uint8Array<ArrayBuffer>): Promise<void> => {
    const answer = await fetch(`${capture.url}/v1/messages`, {
      method: "POST",
      headers: { "content-type": "application/json", "anthropic-version": "2023-06-01" },
      body: payload,
    })
    await answer.text()
    const record = capture.records[capture.records.length - 1]
    if (record === undefined) throw new Error("the capture proxy recorded nothing")
    steps.push({ label, record })
    const usage = record.response?.usage
    console.log(
      `${label}: status=${String(record.response?.status)} bytes=${record.request.bytes} ` +
        `read=${String(usage?.cache_read)} write=${String(usage?.cache_write)} input=${String(usage?.input)}`,
    )
  }

  try {
    const a = body("A", "add a retry loop to the fetch helper")
    const b = body("B", "add a timeout to the render loop")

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
  } finally {
    await capture.close()
  }

  const summary = {
    upstream: new URL(UPSTREAM).host,
    route: ROUTE,
    tariff: TARIFF,
    model: MODEL,
    gap_ms: GAP_MS,
    idle_ms: IDLE_MS,
    artifact: captureFile(OUT),
    steps: steps.map((s) => ({
      label: s.label,
      request_sha256: s.record.request.sha256,
      request_bytes: s.record.request.bytes,
      status: s.record.response?.status ?? null,
      dialect: s.record.dialect,
      placement: s.record.placement,
      usage: s.record.response?.usage ?? null,
    })),
  }
  writeFileSync(join(OUT, "summary.json"), JSON.stringify(summary, null, 2) + "\n")
  console.log(JSON.stringify(summary, null, 2))
}

await main()
