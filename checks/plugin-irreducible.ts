// The last resort of an `irreducible` refusal: shortening in the outgoing copy.
//
// When the daemon answers terminal `irreducible` (no fold of any class is left) and
// the host's own array does not fit, `dispatchAfterRecovery` is the only move that
// can still send the request. Pins:
//   1. A 10,000-character result IS shortened for cause `irreducible` — the small-row
//      threshold (WAIT_LIMIT_ROW_CHARS, 8,000) applies, not the 40,000 summary
//      threshold that would leave it untouched and refuse the turn.
//   2. The cut is oldest-first (seenNewestFirst stays wait-limit-only): the oldest
//      result goes first, and a result after the last assistant message — which
//      seenNewestFirst would never touch — may be shortened too.
//   3. No event log in deps does not disarm the shortening (the old silent gate):
//      the request is still sent shortened, its uses simply have nowhere to persist.
//   4. With an event log, the admission must persist before dispatch: an append that
//      reports failure (`false`) refuses the shortened copy instead of sending uses
//      nobody recorded.
//   5. Row binding: an expand answer naming a different row than the `row:` handle
//      asked for is not evidence for this row, however well its text matches.
//
// Stub provider and a stub daemon only. No summary call is paid for.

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
const { handleContext } = module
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
const resultText = (message: any) => String(message?.content?.[0]?.result?.value ?? "")

const BIG = sized(10_000, "delta ")
const KEY = "deepseek/deepseek-flash"
const MODEL = { providerID: "deepseek", id: "deepseek-flash" }

/** Two seen 10,000-character results (index 2 and 4), one after the last assistant
 * message (index 7): the same shape as checks/wait-limit-shortening.ts section 3. */
function requestRows() {
  return [
    userMsg("u1", "earlier question"),
    callMsg("a1", "c1"),
    resultMsg("t1", "c1", BIG),
    callMsg("a2", "c2"),
    resultMsg("t2", "c2", BIG),
    textMsg("a3", "I read it"),
    callMsg("a4", "c3"),
    resultMsg("t3", "c3", BIG),
    userMsg("u2", "new question"),
  ]
}

const ROW_OF: Record<string, string> = { t1: "row:11", t2: "row:12", t3: "row:13" }

/**
 * A daemon with no fold left: every sync answers terminal `irreducible`. `expand`
 * confirms a result's row and returns its original text, unless `mismatch` is set —
 * then the `row:` hint for t1 (index 2, so `row:3`) is answered with a different
 * row's handle carrying matching text.
 */
function daemon(options: { mismatch?: boolean } = {}) {
  const expands: string[] = []
  return {
    expands,
    async call(request: any) {
      if (request.verb === "expand") {
        expands.push(String(request.handle))
        if (options.mismatch === true && request.handle === "row:3") {
          return { version: 2, ok: true, items: [{ handle: "row:99", text: BIG }] }
        }
        if (options.mismatch === true && (request.handle === "t1" || request.handle === "a1")) {
          return { version: 2, ok: false }
        }
        const row = ROW_OF[String(request.handle)]
        if (row !== undefined) return { version: 2, ok: true, items: [{ handle: row, text: BIG }] }
        if (String(request.handle).startsWith("row:")) {
          return { version: 2, ok: true, items: [{ handle: String(request.handle), text: BIG }] }
        }
        return { version: 2, ok: false }
      }
      if (request.verb === "sync") {
        return {
          version: 2,
          ok: true,
          verb: "sync",
          state: "over",
          tokens: 26_224,
          target_tokens: Number(request.target_tokens),
          moves: [],
          terminal: { kind: "irreducible", certificate: { reason: "no group of rows is left that a fold could take whole" } },
        }
      }
      return { version: 2, ok: false }
    },
  }
}

function depsFor(backend: any, window: number, eventsMode: "log" | "none" | "failing") {
  const log: Array<Record<string, any>> = []
  const attempts: Array<Record<string, any>> = []
  const deps: any = {
    backend,
    ctx: {
      session: { context: async () => [] },
      generate: { text: async () => ({ text: "THE SUMMARY" }) },
      experimental: { generate: { text: async () => ({ text: "THE SUMMARY" }) } },
    },
    options: {},
    windows: new Map([[KEY, window]]),
    settings: { ...settings, summariser_timeout_ms: 120_000 },
    requests: new Map(),
    calibration: new Map(),
    enabled: true,
    waitLimitMs: 200,
  }
  if (eventsMode === "log") {
    deps.events = { append: (kind: string, _session: string, detail: Record<string, unknown>) => { log.push({ kind, ...detail }); return true } }
  } else if (eventsMode === "failing") {
    // A failed append persists nothing (plugin/events.ts semantics): the attempt is
    // counted, but nothing reaches the log.
    deps.events = { append: (kind: string, _session: string, detail: Record<string, unknown>) => { attempts.push({ kind, ...detail }); return false } }
  }
  return { deps, log, attempts }
}

async function turn(deps: any, sessionID: string, messages: unknown[]) {
  const event: any = { sessionID, model: MODEL, messages, options: { maxTokens: 1_024 }, system: null, tools: null }
  let refused: any = undefined
  try {
    await handleContext(deps, event)
  } catch (error) {
    refused = error
  }
  return { event, refused }
}

/** The estimate of the request, from an admission with room for everything. */
async function estimateOf(messages: unknown[]): Promise<number> {
  const within = {
    async call(request: any) {
      if (request.verb === "sync") {
        return { version: 2, ok: true, verb: "sync", state: "within", tokens: 300, target_tokens: Number(request.target_tokens), moves: [], terminal: { kind: "within" } }
      }
      return { version: 2, ok: false }
    },
  }
  const { deps, log } = depsFor(within, 10_000_000, "log")
  await turn(deps, "ses_probe", messages)
  return Number(log.find((entry) => entry.kind === "admission")?.est)
}

const E = await estimateOf(requestRows())
// Dispatch budget = window - 3,072 - overhead; planning budget = window - 10,240 - overhead.
// E + 2,572 puts the request ~500 tokens over the dispatch budget, as in
// checks/wait-limit-shortening.ts section 3. One 10,000-character shortening takes
// ~2,000 tokens off; E - 2,428 puts it ~5,500 over, needing all three results cut.
const WINDOW_ONE_CUT = E + 2_572
const WINDOW_THREE_CUTS = E - 2_428

{
  // 1 + 3: no event log at all. The old gate returned settle() here and refused.
  const d = daemon()
  const { deps } = depsFor(d, WINDOW_ONE_CUT, "none")
  const { event, refused } = await turn(deps, "ses_no_log", requestRows())
  check("1+3: without an event log the 10,000-character result is still shortened for `irreducible`", refused === undefined && resultText(event.messages?.[2]).includes(MARKER) && resultText(event.messages?.[2]).length < BIG.length, refused === undefined ? `${resultText(event.messages?.[2]).length} characters sent` : String(refused?.code ?? refused?.message))
  check("2: oldest first — the older result (index 2) is cut, the newer seen one (index 4) sent whole", resultText(event.messages?.[4]) === BIG)
  check("2: the result after the last assistant message (index 7) is sent whole when one cut fits", resultText(event.messages?.[7]) === BIG)
}

{
  // 1 + 4 (persisting log): admission recorded with reason `irreducible`.
  const d = daemon()
  const { deps, log } = depsFor(d, WINDOW_ONE_CUT, "log")
  const { event, refused } = await turn(deps, "ses_logged", requestRows())
  const admission = log.find((entry) => entry.kind === "admission" && entry.reason === "irreducible")
  check("1+4: with a persisting log the shortened request is sent and the admission is recorded", refused === undefined && admission !== undefined, refused === undefined ? "" : String(refused?.code ?? refused?.message))
  check("1+4: the recorded shortening is the oldest result, naming its row", admission?.shorteningUses?.length === 1 && admission?.shorteningUses?.[0]?.messageIndex === 2 && admission?.shorteningUses?.[0]?.route === 'fold_expand({ handle: "row:11" })', JSON.stringify(admission?.shorteningUses))
  check("1: the sent request carries the marker in the oldest result", resultText(event.messages?.[2]).includes('fold_expand({ handle: "row:11" })'))
}

{
  // 2 (unseen allowed): a budget needing all three cuts reaches the result after
  // the last assistant message, which seenNewestFirst would never touch.
  const d = daemon()
  const { deps, log } = depsFor(d, WINDOW_THREE_CUTS, "log")
  const { event, refused } = await turn(deps, "ses_three_cuts", requestRows())
  const admission = log.find((entry) => entry.kind === "admission" && entry.reason === "irreducible")
  check("2: needing three cuts, the request is sent with all three results shortened, unseen included", refused === undefined && resultText(event.messages?.[7]).includes(MARKER) && (admission?.shorteningUses?.length ?? 0) === 3, refused === undefined ? JSON.stringify(admission?.shorteningUses?.map((u: any) => u.messageIndex)) : String(refused?.code ?? refused?.message))
}

{
  // 4 (failing log): persistence is required before dispatch; the shortened copy
  // is refused and the original request goes out whole or not at all.
  const d = daemon()
  const { deps, log, attempts } = depsFor(d, WINDOW_ONE_CUT, "failing")
  const { event, refused } = await turn(deps, "ses_failing_log", requestRows())
  check("4: an append reporting failure refuses the shortened dispatch", refused !== undefined, refused === undefined ? "request sent" : String(refused?.code ?? refused?.message))
  check("4: the refusal stays `irreducible`", refused?.code === "irreducible", String(refused?.code ?? ""))
  check("4: persistence was attempted and nothing was recorded as admitted", attempts.some((entry) => entry.kind === "admission" && entry.reason === "irreducible") && log.some((entry) => entry.kind === "admission" && entry.reason === "irreducible") === false)
  check("4: the failed append leaves the original request unmutated in memory", resultText(event.messages?.[2]) === BIG)
}

{
  // 5 (row binding): t1's id and owner lookups fail, and the `row:3` hint is
  // answered with row:99's handle. Text matches; the row does not — rejected.
  const d = daemon({ mismatch: true })
  const { deps, log } = depsFor(d, WINDOW_ONE_CUT, "log")
  const { event, refused } = await turn(deps, "ses_row_binding", requestRows())
  const admission = log.find((entry) => entry.kind === "admission" && entry.reason === "irreducible")
  check("5: the mismatched row is not shortened on another row's evidence", refused === undefined && resultText(event.messages?.[2]) === BIG, refused === undefined ? "" : String(refused?.code ?? refused?.message))
  check("5: the next result (index 4) is shortened instead", resultText(event.messages?.[4]).includes(MARKER) && admission?.shorteningUses?.[0]?.messageIndex === 4, JSON.stringify(admission?.shorteningUses?.map((u: any) => u.messageIndex)))
}

console.log(failures === 0 ? "ok   checks/plugin-irreducible.ts: every check passed" : `FAIL checks/plugin-irreducible.ts: ${failures} check(s) failed`)
process.exit(failures === 0 ? 0 : 1)
