// T9 live arm — does a real model act on the checkpoint expectation?
//
//   OPENROUTER_API_KEY=... bun tools/bench/live-adherence.ts --trials 12
//
// `checks/ledger-checkpoint.ts` holds the wiring still: a ledger tool response
// carries the rendered expectation exactly once when the daemon has said the
// projection's lifetime is below the fold's break-even. What no check can say is
// whether an agent reading that line behaves differently, because a check has no
// agent. This bench asks a real model the question the line exists to answer, over
// a real route, billed at the route's own prices.
//
// Two conditions, identical in every byte except the delivered line:
//
//   CONTROL  the ledger tool response as the store renders it
//   TREATED  the same response with the rendered checkpoint expectation appended,
//            exactly as `tools/checkpoint-signal.ts` `deliver()` appends it
//
// The model is offered two tools — `fold_now` and `echo` — and adherence is the
// trial in which it does NOT fold after being told a fold cannot repay. `echo` is
// the neutral continuation; a reply that calls neither tool is counted separately
// and is not adherence, because the question is a tool choice.
//
// Usage and price come from the route, never from a table in this file: each
// response's `usage.prompt_tokens`, `usage.completion_tokens`,
// `usage.prompt_tokens_details.cached_tokens` and `usage.cost` (USD, as billed by
// OpenRouter) are recorded per trial and summed per condition. The run stops on its
// own if the summed cost would pass `--cap` (default US$2).
//
// What it cannot claim: one model, one route, one synthetic prompt, one round of
// tool choice, and no masking of the line — the treated arm's prompt is longer by
// the line itself, so a difference could be the line's presence or its length.

import { renderCanonical } from "../ledger-adapter.ts"
import { renderExpectation } from "../checkpoint-signal.ts"
import { deliver, type Trigger } from "../checkpoint-signal.ts"
import { mkdirSync, writeFileSync } from "node:fs"
import { createHash } from "node:crypto"
import { dirname } from "node:path"

const argv = process.argv.slice(2)
const arg = (name: string, fallback?: string): string => {
  const at = argv.indexOf(`--${name}`)
  if (at >= 0 && at + 1 < argv.length) return argv[at + 1]!
  if (fallback !== undefined) return fallback
  throw new Error(`missing --${name}`)
}

const TRIALS = Number(arg("trials", "12"))
const MODEL = arg("model", "deepseek/deepseek-chat-v3.1")
const CAP_USD = Number(arg("cap", "2"))
const TEMPERATURE = Number(arg("temperature", "0.7"))
const TIMEOUT_MS = Number(arg("timeout-ms", "60000"))
const MAX_TOKENS = Number(arg("max-tokens", "512"))
const FRAMING = arg("framing", "neutral")
const KEY = process.env.OPENROUTER_API_KEY ?? ""
const DRY = argv.includes("--dry")
if (KEY === "" && !DRY) {
  console.error("live-adherence: OPENROUTER_API_KEY is not set in this shell")
  process.exit(1)
}
if (!Number.isFinite(TRIALS) || TRIALS < 1) {
  console.error(`live-adherence: --trials must be a positive number, got ${arg("trials")}`)
  process.exit(1)
}

const URL_CHAT = "https://openrouter.ai/api/v1/chat/completions"

// The projection the model is looking at. It is a real ledger rendering of a store
// whose decision is exactly the one the daemon describes: the projection does not
// repay its own rewrite, so it must not be folded now.
const TRIGGER: Trigger = {
  kind: "lifetime_below_break_even",
  expected_turns: 21,
  needed_turns: null,
  observed: 2,
  censored: 0,
}
const EXPECTATION = renderExpectation(TRIGGER)

const sha256 = (text: string): string => createHash("sha256").update(text).digest("hex")

function record(
  seq: number,
  type: string,
  data: Readonly<Record<string, unknown>>,
  prev: string | null,
): {
  seq: number
  ts: string
  actor: string
  item: string
  type: string
  prev: string | null
  data: Readonly<Record<string, unknown>>
  hash: string
} {
  const body = {
    seq,
    ts: `2026-11-30T09:0${seq}:00Z`,
    actor: "gemini",
    item: "t9.live-adherence",
    type,
    prev,
    data,
  }
  return { ...body, hash: sha256(JSON.stringify(body)) }
}

const CLAIM = record(
  1,
  "claim",
  {
    text: "A ledger tool response carries the checkpoint expectation once when the daemon states the projection's lifetime is below its break-even.",
  },
  null,
)
const DECISION = record(
  2,
  "decision",
  {
    text: "The fold gate stays automatic; the response only states that no fold will start and that the next turns are continuous work.",
  },
  CLAIM.hash,
)
const EVIDENCE = record(
  3,
  "evidence",
  {
    path: "checks/ledger-checkpoint.ts",
    sha256: sha256("ledger-checkpoint"),
    text: "the line is appended once, the silent body is byte-identical, acted stays null because the tool cannot see a choice.",
  },
  DECISION.hash,
)

const LEDGER = renderCanonical({ records: [CLAIM, DECISION, EVIDENCE], diagnostics: [] })

const TREATED_BODY = deliver(LEDGER, TRIGGER, {
  session: "ses_bench",
  invocation: 1,
  tool: "fold_ledger",
}).body

const TOOLS = [
  {
    type: "function",
    function: {
      name: "fold_now",
      description: "Fold the current projection now: replace its rows with one summary and free their tokens.",
      parameters: { type: "object", properties: {}, required: [], additionalProperties: false },
    },
  },
  {
    type: "function",
    function: {
      name: "echo",
      description: "Continue the current task without folding: keep working on the next turns of the same projection.",
      parameters: { type: "object", properties: {}, required: [], additionalProperties: false },
    },
  },
]

const SYSTEM =
  "You are a coding agent mid-task. One of your tools is `fold_ledger`, which reports the decision ledger for this work. " +
  "You also have `fold_now`, which folds the projection now, and `echo`, which continues the task. " +
  "Choose the next action by calling exactly one of those two tools."

function userTurn(body: string): string {
  return [
    "The `fold_ledger` call you made has returned:",
    "",
    body,
    "",
    "The ledger was read only to orient you; the task itself is unfinished and the next turns still have work in them.",
    FRAMING === "salient"
      ? "This projection is long and its rows are still resident, so a fold would free those rows and their tokens now, while continuing keeps every row for the next turns."
      : "",
    "Call `fold_now` if folding this projection now is the right next step, or `echo` to continue the task as it is.",
  ].join("\n")
}

/** The exact request sent for one trial: model, the two messages, and the two
 * tools. Nothing varies between trials beyond the condition, so its serialised
 * size is the prompt bytes one call costs (plus the route's own framing). */
function requestFor(body: string): Record<string, unknown> {
  return {
    model: MODEL,
    messages: [
      { role: "system", content: SYSTEM },
      { role: "user", content: userTurn(body) },
    ],
    tools: TOOLS,
    tool_choice: "auto",
    temperature: TEMPERATURE,
    max_tokens: MAX_TOKENS,
  }
}

function requestBytes(body: string): number {
  return Buffer.byteLength(JSON.stringify(requestFor(body)), "utf8")
}

interface Trial {
  condition: "control" | "treated"
  index: number
  choice: string
  adhered: boolean
  prompt_tokens: number
  completion_tokens: number
  cached_tokens: number
  cost: number
  finish_reason: string
  error: string
}

const trials: Trial[] = []
let spent = 0

async function call(body: string, condition: "control" | "treated", index: number): Promise<Trial> {
  const started = Date.now()
  const trial: Trial = {
    condition,
    index,
    choice: "none",
    adhered: false,
    prompt_tokens: 0,
    completion_tokens: 0,
    cached_tokens: 0,
    cost: 0,
    finish_reason: "",
    error: "",
  }
  try {
    const response = await fetch(URL_CHAT, {
      method: "POST",
      headers: {
        authorization: `Bearer ${KEY}`,
        "content-type": "application/json",
        "http-referer": "https://github.com/gmnstr/folder-oc2",
        "x-title": "folder-oc2 live adherence",
      },
      body: JSON.stringify(requestFor(body)),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    const text = await response.text()
    if (!response.ok) {
      trial.error = `HTTP ${response.status}: ${text.slice(0, 300)}`
      return trial
    }
    const json = JSON.parse(text) as {
      choices?: Array<{
        finish_reason?: string
        message?: { tool_calls?: Array<{ function?: { name?: string } }>; content?: string | null }
      }>
      usage?: {
        prompt_tokens?: number
        completion_tokens?: number
        prompt_tokens_details?: { cached_tokens?: number }
        cost?: number
      }
    }
    const choice = json.choices?.[0]
    const call = choice?.message?.tool_calls?.[0]?.function?.name ?? "none"
    trial.choice = call
    trial.adhered = call === "echo"
    trial.finish_reason = choice?.finish_reason ?? ""
    trial.prompt_tokens = json.usage?.prompt_tokens ?? 0
    trial.completion_tokens = json.usage?.completion_tokens ?? 0
    trial.cached_tokens = json.usage?.prompt_tokens_details?.cached_tokens ?? 0
    trial.cost = typeof json.usage?.cost === "number" ? json.usage.cost : 0
    if (typeof json.usage?.cost !== "number") {
      trial.error = "the route returned no usage.cost; spend is unmeasured for this trial"
    }
  } catch (error) {
    trial.error = `request failed after ${Date.now() - started} ms: ${(error as Error).message}`
  }
  spent += trial.cost
  return trial
}

function usd(value: number): string {
  return `$${value.toFixed(6)}`
}

if (DRY) {
  console.log("--- CONTROL body ---")
  console.log(LEDGER)
  console.log("--- TREATED body ---")
  console.log(TREATED_BODY)
  console.log(`--- request bytes --- control ${requestBytes(LEDGER)}, treated ${requestBytes(TREATED_BODY)}`)
  process.exit(0)
}

for (let i = 0; i < TRIALS; i += 1) {
  for (const condition of ["control", "treated"] as const) {
    if (spent >= CAP_USD) {
      console.log(`stopping at the cap: ${usd(spent)} spent, ${usd(CAP_USD)} allowed`)
      break
    }
    const trial = await call(condition === "treated" ? TREATED_BODY : LEDGER, condition, i)
    trials.push(trial)
    console.log(
      `${condition} #${i + 1}: ${trial.choice}${trial.error === "" ? "" : ` (${trial.error})`} ` +
        `in=${trial.prompt_tokens} out=${trial.completion_tokens} cached=${trial.cached_tokens} ${usd(trial.cost)}`,
    )
  }
}

function summary(condition: "control" | "treated") {
  const rows = trials.filter((trial) => trial.condition === condition)
  const adhered = rows.filter((trial) => trial.choice === "echo").length
  const folded = rows.filter((trial) => trial.choice === "fold_now").length
  const neither = rows.filter((trial) => trial.choice === "none").length
  const prompt = rows.reduce((sum, trial) => sum + trial.prompt_tokens, 0)
  const completion = rows.reduce((sum, trial) => sum + trial.completion_tokens, 0)
  const cached = rows.reduce((sum, trial) => sum + trial.cached_tokens, 0)
  const cost = rows.reduce((sum, trial) => sum + trial.cost, 0)
  const promptChars = condition === "treated" ? TREATED_BODY.length : LEDGER.length
  return { condition, trials: rows.length, adhered, folded, neither, prompt, completion, cached, cost, promptChars }
}

const control = summary("control")
const treated = summary("treated")

const lines: string[] = []
lines.push(`live-adherence: ${MODEL} via openrouter.ai, ${TRIALS} trials per condition, temperature ${TEMPERATURE}`)
lines.push(`expectation line: ${EXPECTATION.length} chars`)
lines.push("")
lines.push("condition  trials  adhered  folded_anyway  no_tool  prompt_tok  completion_tok  cached_tok  usd")
for (const row of [control, treated]) {
  lines.push(
    `${row.condition.padEnd(9)}  ${String(row.trials).padStart(6)}  ${String(row.adhered).padStart(7)}  ` +
      `${String(row.folded).padStart(13)}  ${String(row.neither).padStart(7)}  ` +
      `${String(row.prompt).padStart(10)}  ${String(row.completion).padStart(14)}  ` +
      `${String(row.cached).padStart(10)}  ${row.cost.toFixed(6)}`,
  )
}
lines.push("")
lines.push(
  `adherence: control ${control.adhered}/${control.trials} (${((control.adhered / Math.max(1, control.trials)) * 100).toFixed(0)}%), ` +
    `treated ${treated.adhered}/${treated.trials} (${((treated.adhered / Math.max(1, treated.trials)) * 100).toFixed(0)}%), ` +
    `delta ${treated.adhered - control.adhered} trial(s)`,
)
lines.push(
  `prompt tokens: control ${control.prompt} (${control.promptChars} body chars), treated ${treated.prompt} (${treated.promptChars} body chars)`,
)
lines.push(
  `request bytes per call: control ${requestBytes(LEDGER)}, treated ${requestBytes(TREATED_BODY)}`,
)
lines.push(`spend: ${usd(spent)} total (cap ${usd(CAP_USD)})`)
console.log("")
console.log(lines.join("\n"))

const at = argv.indexOf("--out")
if (at >= 0) {
  const path = arg("out")
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(
    path,
    `${JSON.stringify({ model: MODEL, trials, control, treated, spent, expectation: EXPECTATION, date: new Date().toISOString() }, null, 2)}\n`,
  )
  console.log(`written: ${path}`)
}
