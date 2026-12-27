// The answer room a request gets when the wait limit passes (plugin/index.ts: sendAtLimit ->
// dispatchAfterRecovery("wait_limit", want)). `want` is the waitLimitAnswerTokens option, 4096 when absent.
// Pins:
//   a. The whole request leaves a room between the floor and `want`, and shortening can reach `want`: the request
//      is sent shortened, with at least `want` tokens, and the wait_limit event carries that room.
//   b. The same request with the option at 0, or absent from the deps: sent whole, no shortening, at its own room.
//   c. The same request with the option at `want` and no result confirmed by the daemon: sent whole at its own room,
//      not refused.
//   d. A request that does not fit even at the floor whole, with an option that shortening cannot reach but the floor
//      can: sent shortened at the floor, and no handle is asked of the daemon twice.
//   e. An option above what the model can answer: the room is capped at the model's own output limit, and a request
//      with that much room is sent whole, not shortened.
//   f. waitLimitAnswerTokensOf: absent is 4096; 0 and whole numbers are accepted; negative, fractional, string,
//      boolean and non-finite values are refused.
//   g. The wait_limit event carries null when nothing could be sent.
//
// Stub provider and stub daemon only. No summary call is paid for. The window is set from the admitted estimate E of
// the request: window = E + admission_margin + R, so the whole request leaves R tokens of answer room. With the
// model's output limit at 8,192, the dispatch size gate is window - 3,072 - overhead, so R of at least 1,024 passes it.

import { join } from "node:path"

Bun.plugin({
  name: "stub-opencode-plugin",
  setup(build) {
    build.module("@opencode/plugin", () => ({
      loader: "object",
      exports: { Plugin: { define: (spec: unknown) => spec } },
    }))
  },
})

const module = (await import("../plugin/index.ts")) as any
const { handleContext, waitLimitAnswerTokensOf } = module
const { readSettings } = await import("../plugin/settings.ts")

const SHIPPED = join(import.meta.dir, "..", "project", "settings-v3.json")
const settings = await readSettings(SHIPPED)

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const sized = (n: number, tag: string) => tag.repeat(Math.ceil(n / tag.length) + 1).slice(0, n)
const MARKER = "characters left out"

const userMsg = (id: string, text: string) => ({ id, role: "user", content: [{ type: "text", text }] })
const callMsg = (id: string, callID: string) => ({ id, role: "assistant", content: [{ type: "tool-call", id: callID, name: "read", input: { path: "x" } }] })
const textMsg = (id: string, text: string) => ({ id, role: "assistant", content: [{ type: "text", text }] })
const resultMsg = (id: string, callID: string, value: string) => ({
  id,
  role: "tool",
  content: [{ type: "tool-result", id: callID, name: "read", result: { type: "text", value } }],
})

/** How many tool results carry the marker. */
const shortenedIn = (messages: any[] | undefined) => (messages ?? []).filter((m) => m.role === "tool" && JSON.stringify(m.content).includes(MARKER)).length
/** The result's own text. */
const resultText = (message: any) => String(message?.content?.[0]?.result?.value ?? "")

const CAP = 8192
const KEY = "deepseek/deepseek-flash"
const MODEL = { providerID: "deepseek", id: "deepseek-flash", limit: { output: CAP } }
const FOLD_OK = { version: 2, ok: true, verb: "commit", applied: true }
const L = 200
const BIG = sized(10_000, "delta ")

/** Four messages after the request's last assistant message: two seen results (t1, t2) and one unseen (t3, index 7). */
function requestRows(text: string = BIG) {
  return [
    userMsg("u1", "earlier question"),
    callMsg("a1", "c1"),
    resultMsg("t1", "c1", text),
    callMsg("a2", "c2"),
    resultMsg("t2", "c2", text),
    textMsg("a3", "I read it"),
    callMsg("a4", "c3"),
    resultMsg("t3", "c3", text),
    userMsg("u2", "new question"),
  ]
}

/** A daemon that offers one fold while nothing is committed. It confirms the expand of each handle in `confirm`,
 * with the row given there. Every expand asked is recorded. */
function daemon(confirm: Record<string, number>) {
  const commits: any[] = []
  const expands: string[] = []
  return {
    commits,
    expands,
    async call(request: any) {
      if (request.verb === "commit") {
        commits.push(JSON.parse(JSON.stringify(request)))
        return { ...FOLD_OK, projection: [{ kind: "summary", block: 3, at: "u1", covers: ["u1", "u2"], text: "x" }] }
      }
      if (request.verb === "abandon") return { version: 2, ok: true, verb: "abandon", dropped: true }
      if (request.verb === "expand") {
        const handle = String(request.handle)
        expands.push(handle)
        const row = confirm[handle]
        return row === undefined ? { version: 2, ok: false } : { version: 2, ok: true, items: [{ handle: `row:${row}`, text: BIG }] }
      }
      const offering = commits.length === 0
      return {
        version: 2,
        ok: true,
        verb: "sync",
        state: offering ? "over" : "within",
        tokens: offering ? 26_224 : 300,
        target_tokens: Number(request.target_tokens),
        moves: offering ? [{ kind: "fold", span: ["u1", "u2"] }] : [],
        ...(offering
          ? {
              fold: {
                token: "f1",
                sources: ["u1", "u2"],
                span: ["u1", "u2"],
                prompt: "Condense the two rows.",
                summary_target_tokens: 400,
                bound_tokens: 500,
              },
            }
          : {}),
        terminal: { kind: "within" },
      }
    },
  }
}

function depsFor(backend: any, summary: (args: any) => unknown, window: number, limit: number, option?: number) {
  const log: Array<Record<string, any>> = []
  const deps: any = {
    backend,
    ctx: {
      session: { context: async () => [] },
      generate: { text: summary },
      experimental: { generate: { text: summary } },
    },
    options: {},
    windows: new Map([[KEY, window]]),
    settings: { ...settings, summariser_timeout_ms: 120_000 },
    requests: new Map(),
    calibration: new Map(),
    enabled: true,
    events: { append: (kind: string, _session: string, detail: Record<string, unknown>) => void log.push({ kind, ...detail }) },
    waitLimitMs: limit,
  }
  if (option !== undefined) deps.waitLimitAnswerTokens = option
  return { deps, log }
}

let sessions = 0
async function turn(deps: any, messages: unknown[]) {
  const event: any = { sessionID: `ses_room_${++sessions}`, model: MODEL, messages, options: { maxTokens: 1_024 }, system: null, tools: null }
  let error: any = undefined
  try {
    await handleContext(deps, event)
  } catch (thrown) {
    error = thrown
  }
  return { event, error }
}

/** The estimate of the request, from an admission with room for everything. */
async function estimateOf(messages: unknown[]): Promise<number> {
  const { deps, log } = depsFor(daemon({}), async () => ({ text: "" }), 10_000_000, 0)
  await turn(deps, messages)
  return Number(log.find((entry) => entry.kind === "admission")?.est)
}

/** A request at the wait limit: the whole request leaves `room` tokens of answer room. */
async function atLimit(messages: any[], room: number, option: number | undefined, confirm: Record<string, number>) {
  const E = await estimateOf(messages)
  const d = daemon(confirm)
  const slow = async () => new Promise((resolve) => setTimeout(() => resolve({ text: "THE SUMMARY" }), 3 * L))
  const { deps, log } = depsFor(d, slow, E + settings.admission_margin + room, L, option)
  const { event, error } = await turn(deps, messages)
  const wait = log.find((entry) => entry.kind === "wait_limit")
  return { E, d, event, error, wait, log }
}

const ALL = { t1: 11, t2: 12 }

// ---------------------------------------------------------------------------
// a: the whole request leaves 2,000 tokens; the option asks for 4,096; shortening both seen results reaches it.
// ---------------------------------------------------------------------------
{
  const messages = requestRows()
  const r = await atLimit(messages, 2_000, 4096, ALL)
  const sent = r.event.messages as any[] | undefined
  const room = Number(r.event.options.maxTokens)
  check("a: sent at the limit", r.wait?.sent === true, JSON.stringify(r.wait ?? null))
  check("a: sent shortened (the seen results), not whole", shortenedIn(sent) >= 1, `${shortenedIn(sent)} shortened`)
  check("a: the newest seen result is shortened, and the unseen result after the last assistant message is whole", shortenedIn(sent) >= 1 && resultText(sent?.[7]) === BIG)
  check("a: the answer room is at least the option, 4,096", room >= 4096, `maxTokens ${room}`)
  check("a: wait_limit.answer_tokens equals the room sent", r.wait?.answer_tokens === room, `${r.wait?.answer_tokens} vs ${room}`)
  check("a: the newest seen result is the one asked for, and the cut stops once the room is reached", JSON.stringify(r.d.expands.filter((h) => h === "t1" || h === "t2")) === '["t2"]', JSON.stringify(r.d.expands))
}

// ---------------------------------------------------------------------------
// b: the same request with the option at 0, and with the option absent from the deps: sent whole at its own room.
// ---------------------------------------------------------------------------
for (const [label, option] of [["b1 (option 0)", 0], ["b2 (option absent)", undefined]] as const) {
  const r = await atLimit(requestRows(), 2_000, option, ALL)
  const room = Number(r.event.options.maxTokens)
  check(`${label}: sent whole at the limit, not refused`, r.wait?.sent === true && r.error === undefined, r.error ? String(r.error?.message ?? r.error) : "")
  check(`${label}: no shortening`, shortenedIn(r.event.messages) === 0 && r.d.expands.length === 0, JSON.stringify(r.d.expands))
  check(`${label}: the room is between the floor and 4,096`, room >= 1_024 && room < 4096, `maxTokens ${room}`)
  check(`${label}: wait_limit.answer_tokens equals the room sent`, r.wait?.answer_tokens === room, `${r.wait?.answer_tokens} vs ${room}`)
}

// ---------------------------------------------------------------------------
// c: the option at 4,096, and the daemon confirms no result: sent whole at the lower room, not refused.
// ---------------------------------------------------------------------------
{
  const r = await atLimit(requestRows(), 2_000, 4096, {})
  const room = Number(r.event.options.maxTokens)
  check("c: not refused, sent at the limit", r.wait?.sent === true && r.error === undefined, r.error ? String(r.error?.message ?? r.error) : "")
  check("c: sent whole, no shortening", shortenedIn(r.event.messages) === 0)
  check("c: the room is the lower room, between the floor and 4,096", room >= 1_024 && room < 4096, `maxTokens ${room}`)
}

// ---------------------------------------------------------------------------
// d: 524 tokens of room whole, below the floor. The option 8,000 is beyond what shortening both seen results reaches
// (about 4,000 saved), and the floor is reached by shortening the newest alone. No handle is asked twice.
// ---------------------------------------------------------------------------
{
  const r = await atLimit(requestRows(), 524, 8000, ALL)
  const room = Number(r.event.options.maxTokens)
  check("d: sent at the limit, not refused", r.wait?.sent === true && r.error === undefined, r.error ? String(r.error?.message ?? r.error) : "")
  check("d: sent shortened to meet the floor", shortenedIn(r.event.messages) >= 1, `${shortenedIn(r.event.messages)} shortened`)
  check("d: the room is at least the floor, 1,024", room >= 1_024, `maxTokens ${room}`)
  check("d: wait_limit.answer_tokens equals the room sent", r.wait?.answer_tokens === room, `${r.wait?.answer_tokens} vs ${room}`)
  check("d: no handle is asked of the daemon twice", new Set(r.d.expands).size === r.d.expands.length, JSON.stringify(r.d.expands))
}

// ---------------------------------------------------------------------------
// e: the option 1,000,000 with room to spare for the model's own output limit (8,192): capped, and sent whole.
// ---------------------------------------------------------------------------
{
  const r = await atLimit(requestRows(), 9_000, 1_000_000, ALL)
  const room = Number(r.event.options.maxTokens)
  check("e: sent at the limit", r.wait?.sent === true, JSON.stringify(r.wait ?? null))
  check("e: sent whole, no shortening", shortenedIn(r.event.messages) === 0 && r.d.expands.length === 0, JSON.stringify(r.d.expands))
  check("e: the room is capped at the model's output limit", room === CAP, `maxTokens ${room}`)
  check("e: wait_limit.answer_tokens is the capped room", r.wait?.answer_tokens === CAP, String(r.wait?.answer_tokens))
}

// ---------------------------------------------------------------------------
// f: waitLimitAnswerTokensOf
// ---------------------------------------------------------------------------
{
  check("f: absent is 4096", waitLimitAnswerTokensOf({}) === 4096)
  check("f: 0 is accepted", waitLimitAnswerTokensOf({ waitLimitAnswerTokens: 0 }) === 0)
  check("f: 1 is accepted", waitLimitAnswerTokensOf({ waitLimitAnswerTokens: 1 }) === 1)
  check("f: 4096 is accepted", waitLimitAnswerTokensOf({ waitLimitAnswerTokens: 4096 }) === 4096)
  const refused = (value: unknown) => {
    try {
      waitLimitAnswerTokensOf({ waitLimitAnswerTokens: value })
      return false
    } catch {
      return true
    }
  }
  for (const [label, value] of [["negative -1", -1], ["fractional 1.5", 1.5], ["string \"4096\"", "4096"], ["boolean true", true], ["NaN", Number.NaN], ["Infinity", Number.POSITIVE_INFINITY]] as const) {
    check(`f: ${label} is refused`, refused(value))
  }
}

// ---------------------------------------------------------------------------
// g: nothing can be sent: the results are 5,000 characters (not shortened), the window leaves 524 tokens. The event
// carries null.
// ---------------------------------------------------------------------------
{
  const r = await atLimit(requestRows(sized(5_000, "delta ")), 524, 4096, {})
  check("g: the wait_limit event is recorded", r.wait !== undefined)
  check("g: sent is false", r.wait?.sent === false, JSON.stringify(r.wait ?? null))
  check("g: answer_tokens is null", r.wait !== undefined && r.wait.answer_tokens === null, JSON.stringify(r.wait?.answer_tokens ?? "missing"))
}

console.log(failures === 0 ? "ok   checks/wait-limit-answer-room.ts: every check passed" : `FAIL checks/wait-limit-answer-room.ts: ${failures} check(s) failed`)
process.exit(failures === 0 ? 0 : 1)
