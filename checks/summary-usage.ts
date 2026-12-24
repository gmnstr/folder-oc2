/**
 * Every summary request leaves exactly one line in `plugin-events.jsonl`, and
 * that line says how big the call was and how it ended — never what it said.
 *
 * The line exists because production pays for these calls: before it, a fold's
 * model call left no trace at all, so a timeout that threw away a paid answer was
 * invisible in the event log. Four outcomes are exercised here (an answer, a throw,
 * a call that never settles, and a whitespace answer), plus the late settlement
 * after a timeout, which must not add a second record.
 *
 * These calls take the stateless route, whose answer is `{ text: string }` only, so
 * `usage` and `costUsd` stay null. checks/summary-route.ts covers the session route.
 */
import { mkdtempSync, readFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

Bun.plugin({
  name: "stub-opencode-plugin",
  setup(build) {
    build.module("@opencode/plugin", () => ({
      loader: "object",
      exports: { Plugin: { define: (x: unknown) => x } },
    }))
  },
})

const module = (await import("../plugin/index.ts")) as any
const { handleContext, EventLog } = module
const { readSettings } = await import("../plugin/settings.ts")

const SHIPPED = join(import.meta.dir, "..", "project", "settings-v3.json")
const settings = await readSettings(SHIPPED)
const root = mkdtempSync(join(tmpdir(), "acp-summary-usage-"))

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures += 1
}

type Line = { seq: number; ts: string; kind: string; session: string; detail: Record<string, unknown> }

function lines(path: string): Line[] {
  let text = ""
  try {
    text = readFileSync(path, "utf8")
  } catch {
    return []
  }
  return text
    .split("\n")
    .filter((line) => line.trim().length > 0)
    .map((line) => JSON.parse(line) as Line)
}

function usage(path: string): Line[] {
  return lines(path).filter((line) => line.kind === "usage")
}

function raw(path: string): string {
  try {
    return readFileSync(path, "utf8")
  } catch {
    return ""
  }
}

const PROVIDER = "anthropic"
const ID = "claude-opus-4-6"
const MODEL = { providerID: PROVIDER, id: ID }
const KEY = `${PROVIDER}/${ID}`
const PROMPT_SENTINEL = "PROMPT-SENTINEL-4b7c-must-not-appear"
const ANSWER_SENTINEL = "ANSWER-SENTINEL-91da-must-not-appear"
const PROMPT = `Condense these two rows into one summary. ${PROMPT_SENTINEL}`
const TOKEN = "fold-under-test"

const rows = () => [
  { id: "u1", role: "user", content: [{ type: "text", text: "first row ".repeat(40) }] },
  { id: "u2", role: "user", content: [{ type: "text", text: "second row ".repeat(40) }] },
]

/** A daemon that offers one fold on its first sync and nothing after it. */
function daemon(offers: boolean) {
  const seen = { commits: [] as any[], abandons: [] as any[], syncs: 0 }
  const call = async (request: any) => {
    const verb = String(request?.verb ?? "")
    if (verb === "commit") {
      seen.commits.push(request)
      return { version: 2, ok: true, verb: "commit", applied: true, projection: [] }
    }
    if (verb === "abandon") {
      seen.abandons.push(request)
      return { version: 2, ok: true, verb: "abandon", dropped: true }
    }
    seen.syncs += 1
    const offer = offers && seen.syncs === 1
    return {
      version: 2,
      ok: true,
      verb: "sync",
      state: offer ? "over" : "within",
      tokens: offer ? 30_000 : 9_000,
      target_tokens: 20_000,
      est_tokens: offer ? 30_000 : 9_000,
      moves: offer ? [{ kind: "fold", span: ["u1", "u2"] }] : [],
      fold: offer
        ? {
            token: TOKEN,
            sources: ["u1", "u2"],
            span: ["u1", "u2"],
            prompt: PROMPT,
            summary_target_tokens: 400,
            bound_tokens: 500,
          }
        : undefined,
      projection: [],
      terminal: { kind: "within" },
    }
  }
  return { seen, call }
}

/** A summariser whose answer this check hands over by hand. */
function stalled() {
  const waiting: Array<(value: unknown) => void> = []
  return {
    calls: [] as any[],
    text(args: any) {
      this.calls.push(args)
      return new Promise((resolve) => waiting.push(resolve))
    },
    answer(answer: string) {
      for (const resolve of waiting.splice(0)) resolve({ text: answer })
    },
  }
}

function depsFor(tag: string, summariser: any, offers: boolean, timeoutMs: number) {
  const stateDir = join(root, tag)
  const backend = daemon(offers)
  const deps = {
    backend,
    ctx: {
      session: { context: async () => [] },
      generate: { text: summariser.text.bind(summariser) },
      experimental: { generate: { text: summariser.text.bind(summariser) } },
    },
    options: {},
    windows: new Map([[KEY, 200_000]]),
    settings: { ...settings, summariser_timeout_ms: timeoutMs },
    requests: new Map(),
    calibration: new Map(),
    enabled: true,
    events: EventLog.open(stateDir),
  }
  return { stateDir, path: join(stateDir, "plugin-events.jsonl"), backend, deps }
}

async function turn(deps: any, sessionID: string) {
  try {
    await handleContext(deps, {
      sessionID,
      model: MODEL,
      messages: rows(),
      options: { maxTokens: 1_024 },
      system: null,
      tools: null,
    })
  } catch {
    // A turn that stopped waiting is a refusal the host sees; the record is what
    // this check reads, and the fold path must never throw a daemon fault here.
  }
}

const answer = depsFor(
  "answer",
  { calls: [] as any[], text: async () => ({ text: `A summary of two rows. ${ANSWER_SENTINEL}` }) },
  true,
  400,
)
await turn(answer.deps, "ses_answer")
const answerUsage = usage(answer.path)
check("answer: exactly one usage record", answerUsage.length === 1, `records=${answerUsage.length}`)
const answered = answerUsage[0]?.detail ?? {}
check("answer: outcome is answered", answered.outcome === "answered", `outcome=${String(answered.outcome)}`)
check("answer: call names the summariser", answered.call === "summary", `call=${String(answered.call)}`)
check("answer: the fold token is recorded", answered.fold === TOKEN, `fold=${String(answered.fold)}`)
check("answer: the model is a provider/id key", answered.model === KEY, `model=${String(answered.model)}`)
check("answer: no variant was chosen", answered.variant === null, `variant=${String(answered.variant)}`)
check(
  "answer: prompt size in characters",
  answered.promptChars === Array.from(PROMPT).length,
  `promptChars=${String(answered.promptChars)} expected=${Array.from(PROMPT).length}`,
)
check(
  "answer: answer size in characters",
  answered.answerChars === Array.from(`A summary of two rows. ${ANSWER_SENTINEL}`).length,
  `answerChars=${String(answered.answerChars)}`,
)
check(
  "answer: tokens are a quarter of the characters",
  answered.answerTokens === Math.ceil(Number(answered.answerChars ?? 0) / 4),
  `answerTokens=${String(answered.answerTokens)} answerChars=${String(answered.answerChars)}`,
)
check("answer: the call took a measurable time", typeof answered.ms === "number" && (answered.ms as number) >= 0, `ms=${String(answered.ms)}`)
check("answer: no failure is named", answered.failure === null, `failure=${String(answered.failure)}`)
check("answer: provider usage is reserved and null", answered.usage === null, `usage=${String(answered.usage)}`)
check("answer: cost is reserved and null", answered.costUsd === null, `costUsd=${String(answered.costUsd)}`)

const thrown = depsFor(
  "throw",
  {
    calls: [] as any[],
    text: async () => {
      throw new Error("the provider refused the request")
    },
  },
  true,
  400,
)
await turn(thrown.deps, "ses_throw")
const thrownUsage = usage(thrown.path)
check("throw: exactly one usage record", thrownUsage.length === 1, `records=${thrownUsage.length}`)
const failed = thrownUsage[0]?.detail ?? {}
check("throw: outcome is failed", failed.outcome === "failed", `outcome=${String(failed.outcome)}`)
check("throw: no answer size is invented", failed.answerChars === null, `answerChars=${String(failed.answerChars)}`)
check("throw: no answer tokens are invented", failed.answerTokens === null, `answerTokens=${String(failed.answerTokens)}`)
check("throw: the failure class is recorded", typeof failed.failure === "string" && (failed.failure as string).length > 0, `failure=${String(failed.failure)}`)
check("throw: the failure message is not", !JSON.stringify(failed).includes("the provider refused the request"), "the message must not appear")

const stalledCall = stalled()
const late = depsFor("timeout", stalledCall, true, 40)
await turn(late.deps, "ses_timeout")
const timeoutUsage = usage(late.path)
check("timeout: exactly one usage record", timeoutUsage.length === 1, `records=${timeoutUsage.length}`)
const timedOut = timeoutUsage[0]?.detail ?? {}
check("timeout: outcome is timeout", timedOut.outcome === "timeout", `outcome=${String(timedOut.outcome)}`)
check("timeout: no answer size is recorded", timedOut.answerChars === null, `answerChars=${String(timedOut.answerChars)}`)
check(
  "timeout: the fold is not abandoned while the proposal can still land",
  late.backend.seen.abandons.length === 0,
  `abandons=${JSON.stringify(late.backend.seen.abandons)}`,
)

stalledCall.answer(`LATE-ANSWER ${ANSWER_SENTINEL}`)
await Bun.sleep(60)
check(
  "timeout: the late answer does not add a second record",
  usage(late.path).length === 1,
  `records=${usage(late.path).length}`,
)
check(
  "timeout: the late answer lands the fold",
  late.backend.seen.commits.length === 1 && late.backend.seen.commits[0]?.summary === `LATE-ANSWER ${ANSWER_SENTINEL}`,
  `commits=${JSON.stringify(late.backend.seen.commits)}`,
)

const blank = depsFor("empty", { calls: [] as any[], text: async () => ({ text: "   " }) }, true, 400)
await turn(blank.deps, "ses_empty")
const blankUsage = usage(blank.path)
check("empty: the first request and its retry are one record each", blankUsage.length === 2 && blankUsage.every((line) => line.detail.outcome === "empty"), `records=${blankUsage.length}`)
const empty = blankUsage[0]?.detail ?? {}
check("empty: outcome is empty", empty.outcome === "empty", `outcome=${String(empty.outcome)}`)
check("empty: the answer was measured as zero", empty.answerChars === 0, `answerChars=${String(empty.answerChars)}`)
check("empty: zero characters is zero tokens", empty.answerTokens === 0, `answerTokens=${String(empty.answerTokens)}`)

// The host's catalogue never answers: no request was made, so none is recorded and none can answer late.
const askedLate = { calls: [] as any[], async text(args: any) { this.calls.push(args); return { text: "unused" } } }
const stuck = depsFor("catalogue", askedLate, true, 40)
let releaseList: (value: unknown) => void = () => {}
;(stuck.deps.ctx as any).model = { list: () => new Promise((resolve) => (releaseList = resolve)) }
;(stuck.deps as any).outputs = new Map([[KEY, 32_000]])
const stuckFrom = Date.now()
await turn(stuck.deps, "ses_catalogue")
check("catalogue: the fold's timeout covers the lookup", Date.now() - stuckFrom < 1_500, `${Date.now() - stuckFrom} ms`)
check("catalogue: the proposal goes back", stuck.backend.seen.abandons.length === 1, JSON.stringify(stuck.backend.seen.abandons))
releaseList([])
await Bun.sleep(30)
check("catalogue: a lookup that ends late asks nothing", askedLate.calls.length === 0, `calls=${askedLate.calls.length}`)
check("catalogue: nothing is recorded as a request", usage(stuck.path).length === 0, `records=${usage(stuck.path).length}`)

// The turn itself asks the same catalogue for the output limit: a silent one costs a bounded wait.
const silent = depsFor("silent-catalogue", askedLate, false, 400)
;(silent.deps.ctx as any).model = { list: () => new Promise(() => {}) }
;(silent.deps as any).outputs = new Map()
const silentFrom = Date.now()
await turn(silent.deps, "ses_silent")
check("catalogue: a turn does not wait on it for long", Date.now() - silentFrom < 4_000, `${Date.now() - silentFrom} ms`)

const quiet = depsFor("no-fold", { calls: [] as any[], text: async () => ({ text: "unused" }) }, false, 400)
await turn(quiet.deps, "ses_no_fold")
check("no fold: a turn that proposed nothing records nothing", usage(quiet.path).length === 0, `records=${usage(quiet.path).length}`)

const everything = [answer.path, thrown.path, late.path, blank.path]
  .map((path) => raw(path))
  .join("")
check("privacy: the prompt never reaches the file", !everything.includes(PROMPT_SENTINEL), "prompt sentinel found")
check("privacy: the answer never reaches the file", !everything.includes(ANSWER_SENTINEL), "answer sentinel found")
const oversize = everything
  ? everything
      .split("\n")
      .filter((line) => line.trim().length > 0)
      .map((line) => JSON.parse(line) as Line)
      .filter((line) => line.kind === "usage" && JSON.stringify(line.detail).length >= 2_000)
  : []
check("size: every usage record is under 2000 characters", oversize.length === 0, `oversize=${oversize.length}`)

rmSync(root, { recursive: true, force: true })
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
