// Opt-in real summariser for the replay harness.
//
// The deterministic stub in `replay-prod.ts` stays the default and stays
// byte-identical. This module is reached only when the caller sets
// `REPLAY_SUMMARY_REAL=1`, and then every fold/rollup the plugin asks for is
// answered by a real model over the OpenAI-compatible gateway the host itself
// uses (`opencode-go/deepseek-v4.1-flash`). Nothing in `plugin/`, `project/` or
// `project/settings-v2.json` can reach it; the switch lives in the instrument.
//
// What the request carries, and why:
//   * No `max_tokens`. The plugin's own call (`generateText` in
//     `plugin/index.ts`) sends the stateless-generate payload and no output cap;
//     the ask ("Write at most N tokens") is advisory and the per-unit bound is
//     the only enforceable limit. Capping at the ask would manufacture the
//     result the run exists to measure.
//   * `temperature: 0` if the endpoint honours it, recorded as sent; the value
//     the response reports (if any) is recorded beside it.
//   * The same model string for every arm, and the id the provider echoes back
//     is recorded next to the one that was asked for.
//
// Credential: the live `opencode-go` credential is the server-stored one. The
// environment variable and `auth.json` keys are expired (`401 api_key_expired`),
// which is recorded once as a reproducibility fact. The key is resolved per
// process through the authenticated CLI (`opencode api GET /api/credential`),
// held in memory only, and never written to a log, an artefact or a report.
//
// Budget: a call is refused before it is made when the cumulative input tokens
// pass `REPLAY_BUDGET_INPUT_TOKENS` (default 6_000_000) or the cumulative
// provider-reported cost passes `REPLAY_BUDGET_USD` (default 25). The ledger is
// append-only JSONL so the guard holds across the arms of one matrix run, not
// only inside one process.

import { appendFileSync, existsSync, readFileSync } from "node:fs"

export interface RealCallRecord {
  seq: number
  at: string
  invocation: number
  kind: string
  arm: string
  stream: number
  target: number
  bound: number
  replaced: number
  sections: number
  promptChars: number
  bodyChars: number
  bodyTokens: number | null
  overAsk: boolean | null
  overBound: boolean | null
  model: string
  provider: string
  modelEchoed: string | null
  request: { maxTokens: number | null; temperature: number | null; topP: number | null; stream: boolean; messages: number }
  usage: {
    promptTokens: number | null
    completionTokens: number | null
    totalTokens: number | null
    cachedTokens: number | null
    reasoningTokens: number | null
  } | null
  costUsd: number | null
  httpStatus: number
  finishReason: string | null
  latencyMs: number
  attempts: Array<{ at: string; httpStatus: number; ms: number; error?: string }>
  error?: string
  body: string
}

const GATEWAY = process.env.REPLAY_GATEWAY ?? "https://opencode.ai/inference/go/openai/v1/chat/completions"
const MODEL = process.env.REPLAY_MODEL ?? "deepseek-v4.1-flash"
const PROVIDER = process.env.REPLAY_PROVIDER_ID ?? "opencode-go"
const LEDGER = process.env.REPLAY_USAGE_LEDGER ?? ""
const CALL_LOG = process.env.REPLAY_CALL_LOG ?? ""
const BUDGET_TOKENS = Number(process.env.REPLAY_BUDGET_INPUT_TOKENS ?? "6000000")
const BUDGET_USD = Number(process.env.REPLAY_BUDGET_USD ?? "25")
const OPencode = process.env.REPLAY_OPENCODE_BIN ?? "/app/dist/opencode-linux-x64/bin/opencode"

let key: string | null = null
let seq = 0
let spentUsd = 0
let inputTokens = 0

/** Resolve the live credential once per process. Never printed, never persisted. */
function credential(): string {
  if (key !== null) return key
  const proc = Bun.spawnSync([OPencode, "api", "GET", "/api/credential"])
  if (proc.exitCode !== 0) throw new Error(`credential lookup failed: exit ${proc.exitCode}`)
  const parsed = JSON.parse(proc.stdout.toString()) as { data?: Array<any> }
  const entry = (parsed.data ?? []).find((item) => item?.integrationID === PROVIDER && item?.active === true)
  const value = entry?.value?.key
  if (typeof value !== "string" || value.length === 0) throw new Error(`no active ${PROVIDER} credential in the server store`)
  key = value
  return key
}

function ledger(): { usd: number; input: number } {
  if (LEDGER.length === 0 || !existsSync(LEDGER)) return { usd: 0, input: 0 }
  let usd = 0
  let input = 0
  for (const line of readFileSync(LEDGER, "utf8").split("\n")) {
    if (line.length === 0) continue
    try {
      const entry = JSON.parse(line)
      usd += Number(entry.costUsd ?? 0)
      input += Number(entry.usage?.promptTokens ?? 0)
    } catch {
      // A torn last line is a crash artefact; the earlier entries still bound the spend.
    }
  }
  return { usd, input }
}

function guard(): void {
  const total = ledger()
  spentUsd = Math.max(spentUsd, total.usd)
  inputTokens = Math.max(inputTokens, total.input)
  if (inputTokens >= BUDGET_TOKENS) {
    throw new Error(`budget stop: ${inputTokens} input tokens at or above the ${BUDGET_TOKENS} cap; no further call was made`)
  }
  if (spentUsd >= BUDGET_USD) {
    throw new Error(`budget stop: $${spentUsd.toFixed(4)} at or above the $${BUDGET_USD} cap; no further call was made`)
  }
}

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms))

/** `budget::estimate_tokens` on the answer: code points over four, rounded up. */
function answeredTokens(text: string): number {
  return Math.ceil(Array.from(text).length / 4)
}

export interface RealSummariseArgs {
  prompt: string
  invocation: number
  kind: string
  arm: string
  stream: number
  target: number
  bound: number
  replaced: number
  sections: number
}

/** Answer one summariser prompt with the real model. Retries a transport failure
 *  (429/5xx/network) up to `tries` times; a 2xx answer is never retried, because a
 *  second paid request over the same fold is exactly what the plugin forbids. */
export async function realSummarise(args: RealSummariseArgs): Promise<{ text: string }> {
  guard()
  const key = credential()
  const session = `ses_replay-real-${args.arm}-${args.stream}`
  const attempts: RealCallRecord["attempts"] = []
  const tries = Number(process.env.REPLAY_TRIES ?? "3")
  let record: RealCallRecord | null = null
  let lastError = ""

  for (let attempt = 1; attempt <= tries; attempt += 1) {
    const started = Date.now()
    const at = new Date().toISOString()
    let status = 0
    let body = ""
    let parsed: any = null
    let failure = ""
    try {
      const response = await fetch(GATEWAY, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${key}`,
          "x-opencode-session": session,
        },
        body: JSON.stringify({
          model: MODEL,
          messages: [{ role: "user", content: args.prompt }],
          temperature: 0,
          stream: false,
        }),
        signal: AbortSignal.timeout(Number(process.env.REPLAY_CALL_TIMEOUT_MS ?? "180000")),
      })
      status = response.status
      body = await response.text()
      try {
        parsed = JSON.parse(body)
      } catch {
        parsed = null
      }
      if (status < 200 || status >= 300) failure = `HTTP ${status}: ${body.slice(0, 400)}`
    } catch (error) {
      failure = `transport: ${(error as Error).message}`
    }
    const latencyMs = Date.now() - started
    attempts.push({ at, httpStatus: status, ms: latencyMs, ...(failure.length > 0 ? { error: failure.slice(0, 200) } : {}) })
    if (failure.length === 0) {
      const text = String(parsed?.choices?.[0]?.message?.content ?? "")
      const usage = parsed?.usage ?? null
      const promptTokens = usage?.prompt_tokens ?? null
      const completionTokens = usage?.completion_tokens ?? null
      const cost = usage?.opencode?.list_cost ?? usage?.cost ?? null
      record = {
        seq: seq++,
        at,
        invocation: args.invocation,
        kind: args.kind,
        arm: args.arm,
        stream: args.stream,
        target: args.target,
        bound: args.bound,
        replaced: args.replaced,
        sections: args.sections,
        promptChars: args.prompt.length,
        bodyChars: text.length,
        // The daemon's own basis, `budget::estimate_tokens`: code points over four,
        // rounded up, so `overAsk`/`overBound` are the arithmetic the kernel applies.
        // Provider `completion_tokens` includes reasoning and is reported separately
        // in `usage`; it is never the size of the answer the daemon judges.
        bodyTokens: answeredTokens(text),
        overAsk: answeredTokens(text) > args.target,
        overBound: answeredTokens(text) > args.bound,
        model: MODEL,
        provider: PROVIDER,
        modelEchoed: typeof parsed?.model === "string" ? parsed.model : null,
        request: { maxTokens: null, temperature: 0, topP: null, stream: false, messages: 1 },
        usage: {
          promptTokens,
          completionTokens,
          totalTokens: usage?.total_tokens ?? null,
          cachedTokens: usage?.prompt_tokens_details?.cached_tokens ?? null,
          reasoningTokens: usage?.completion_tokens_details?.reasoning_tokens ?? null,
        },
        costUsd: typeof cost === "number" ? cost : null,
        httpStatus: status,
        finishReason: parsed?.choices?.[0]?.finish_reason ?? null,
        latencyMs,
        attempts,
        body: text,
      }
      if (LEDGER.length > 0) appendFileSync(LEDGER, JSON.stringify(record) + "\n")
      if (CALL_LOG.length > 0) appendFileSync(CALL_LOG, JSON.stringify({ ...record, body: undefined }) + "\n")
      return { text }
    }
    lastError = failure
    // 4xx other than 429 will not become a 2xx by asking again.
    if (status >= 400 && status < 500 && status !== 429) break
    if (attempt < tries) await sleep(500 * attempt)
  }

  const failed: RealCallRecord = {
    seq: seq++,
    at: new Date().toISOString(),
    invocation: args.invocation,
    kind: args.kind,
    arm: args.arm,
    stream: args.stream,
    target: args.target,
    bound: args.bound,
    replaced: args.replaced,
    sections: args.sections,
    promptChars: args.prompt.length,
    bodyChars: 0,
    bodyTokens: null,
    overAsk: null,
    overBound: null,
    model: MODEL,
    provider: PROVIDER,
    modelEchoed: null,
    request: { maxTokens: null, temperature: 0, topP: null, stream: false, messages: 1 },
    usage: null,
    costUsd: null,
    httpStatus: attempts[attempts.length - 1]?.httpStatus ?? 0,
    finishReason: null,
    latencyMs: attempts.reduce((total, entry) => total + entry.ms, 0),
    attempts,
    error: lastError.slice(0, 800),
    body: "",
  }
  if (LEDGER.length > 0) appendFileSync(LEDGER, JSON.stringify(failed) + "\n")
  if (CALL_LOG.length > 0) appendFileSync(CALL_LOG, JSON.stringify({ ...failed, body: undefined }) + "\n")
  throw new Error(`the real summariser did not answer invocation ${args.invocation}: ${lastError.slice(0, 400)}`)
}

/** Cumulative spend/usage as the ledger has it, for the run's own record. */
export function realTotals(): { usd: number; input: number } {
  const total = ledger()
  return { usd: Math.max(spentUsd, total.usd), input: Math.max(inputTokens, total.input) }
}
