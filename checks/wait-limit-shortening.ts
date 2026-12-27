// The shortening a wait-limit cut may do, judged against design.md section D (seenNewestFirst) and C8 (the
// dispatch at the limit). Pins:
//   1. With seenNewestFirst: the newest already-seen result is shortened first; results after the last assistant
//      message are never touched, even when that means the request does not fit; results of 8,000 characters or
//      fewer are untouched; a result the resolver cannot confirm is untouched; the cut stops as soon as the
//      request fits; the marker names fold_expand and the row.
//   2. Without the option: oldest first, unseen results allowed, and today's threshold of 40,000 characters.
//   3. Through handleContext: at the limit, an over-budget request with a 10,000-character seen result is sent
//      shortened (shorteningUses). The same request refused for a cause other than the limit is not shortened.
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

const { shortenToolResults } = await import("../plugin/group-shortening.ts")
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

const estimate = (text: string) => Math.ceil(text.length / 4)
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

/** The shortened count of a candidate: how many tool results carry the marker. */
const shortenedIn = (messages: any[]) => messages.filter((m) => m.role === "tool" && JSON.stringify(m.content).includes(MARKER)).length
/** The result's own text, or undefined. */
const resultText = (message: any) => String(message?.content?.[0]?.result?.value ?? "")
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/** Resolves each message id to its row. An id absent from the map cannot be confirmed. */
function resolverOf(rows: Record<string, number>) {
  return async (id: string) => (id in rows ? rows[id] : null)
}

// Seen results are those before the last assistant message (index 5); the result after it is index 6.
function twoSeenThreeUnseen(size: number) {
  return [
    userMsg("u0", "question"), // 0
    callMsg("a1", "c1"), // 1
    resultMsg("t1", "c1", sized(size, "alpha ")), // 2
    callMsg("a2", "c2"), // 3
    resultMsg("t2", "c2", sized(size, "beta ")), // 4
    textMsg("a3", "answer"), // 5, the last assistant message
    resultMsg("t3", "c3", sized(size, "gamma ")), // 6, after it
  ]
}
const ROWS = { t1: 11, t2: 12, t3: 13 }

// ---------------------------------------------------------------------------
// The settings the wait cut runs with: the threshold is 8,000 characters (WAIT_LIMIT_ROW_CHARS in plugin/index.ts).
const WAIT = { ...settings, summary_row_chars: 8_000 }

// 1: seenNewestFirst
// ---------------------------------------------------------------------------
{
  const messages = twoSeenThreeUnseen(20_000)
  const stopAfterOne = (candidate: any[]) => shortenedIn(candidate) >= 1
  const cut = await shortenToolResults(messages as any, resolverOf(ROWS), stopAfterOne, estimate, WAIT, { seenNewestFirst: true })
  check("1a: the newest already-seen result is shortened first", cut.uses.length === 1 && cut.uses[0]?.messageIndex === 4, JSON.stringify(cut.uses.map((u) => u.messageIndex)))
  check("1a: the older seen result is left alone once the request fits", same(cut.messages[2], messages[2]))
  check("1a: the cut stops as soon as the request fits", shortenedIn(cut.messages) === 1, `${shortenedIn(cut.messages)} shortened`)
  const marked = resultText(cut.messages[4])
  check(
    "1f: the marker names fold_expand and the row",
    marked.includes('fold_expand({ handle: "row:12" })') && marked.includes(MARKER) && cut.uses[0]?.route === 'fold_expand({ handle: "row:12" })',
    marked.slice(settings.digest_tool_head_chars, settings.digest_tool_head_chars + 120),
  )
  check("1a: the head and the tail of the result are kept", marked.startsWith(sized(20_000, "beta ").slice(0, settings.digest_tool_head_chars)) && marked.endsWith(sized(20_000, "beta ").slice(-settings.digest_tool_tail_chars)))
}
{
  const messages = twoSeenThreeUnseen(20_000)
  const cut = await shortenToolResults(messages as any, resolverOf(ROWS), () => false, estimate, WAIT, { seenNewestFirst: true })
  check("1b: with no stop, both seen results are shortened, newest first", cut.uses.map((u) => u.messageIndex).join() === "4,2", cut.uses.map((u) => u.messageIndex).join())
  check("1c: a result after the last assistant message is untouched, though the request does not fit", same(cut.messages[6], messages[6]))
}
{
  // Threshold: a result of exactly 8,000 characters is untouched; 8,001 is shortened.
  const small = { ...settings, summary_row_chars: 8_000 }
  const messages = [
    userMsg("u0", "question"),
    callMsg("a1", "c1"),
    resultMsg("t1", "c1", sized(8_000, "alpha ")),
    callMsg("a2", "c2"),
    resultMsg("t2", "c2", sized(8_001, "beta ")),
    textMsg("a3", "answer"),
  ]
  const cut = await shortenToolResults(messages as any, resolverOf({ t1: 11, t2: 12 }), () => false, estimate, small, { seenNewestFirst: true })
  check("1d: a result of 8,000 characters is untouched", same(cut.messages[2], messages[2]))
  check("1d: a result of 8,001 characters is shortened", cut.uses.some((u) => u.messageIndex === 4))
}
{
  // The resolver cannot confirm the newest seen result: it stays as it is, and the next one is shortened.
  const messages = twoSeenThreeUnseen(20_000)
  const cut = await shortenToolResults(messages as any, resolverOf({ t1: 11, t3: 13 }), () => false, estimate, WAIT, { seenNewestFirst: true })
  check("1e: a result the resolver cannot confirm is untouched", same(cut.messages[4], messages[4]) && !cut.uses.some((u) => u.messageIndex === 4))
  check("1e: the next seen result is still shortened", cut.uses.some((u) => u.messageIndex === 2))
}

// ---------------------------------------------------------------------------
// 2: without the option: oldest first, unseen results allowed, the 40,000-character threshold.
// ---------------------------------------------------------------------------
{
  const messages = twoSeenThreeUnseen(45_000)
  const stopAfterOne = (candidate: any[]) => shortenedIn(candidate) >= 1
  const cut = await shortenToolResults(messages as any, resolverOf(ROWS), stopAfterOne, estimate, settings)
  check("2a: without the option the oldest result is shortened first", cut.uses.length === 1 && cut.uses[0]?.messageIndex === 2, JSON.stringify(cut.uses.map((u) => u.messageIndex)))
  const all = await shortenToolResults(messages as any, resolverOf(ROWS), () => false, estimate, settings)
  check("2b: without the option a result after the last assistant message may be shortened", all.uses.some((u) => u.messageIndex === 6), JSON.stringify(all.uses.map((u) => u.messageIndex)))
}
{
  const at = [userMsg("u0", "question"), callMsg("a1", "c1"), resultMsg("t1", "c1", sized(40_000, "alpha ")), textMsg("a2", "answer")]
  const over = [userMsg("u0", "question"), callMsg("a1", "c1"), resultMsg("t1", "c1", sized(40_001, "alpha ")), textMsg("a2", "answer")]
  const r1 = await shortenToolResults(at as any, resolverOf({ t1: 11 }), () => false, estimate, settings)
  const r2 = await shortenToolResults(over as any, resolverOf({ t1: 11 }), () => false, estimate, settings)
  check("2c: today's threshold: 40,000 characters are untouched", r1.uses.length === 0)
  check("2c: and 40,001 characters are shortened", r2.uses.length === 1)
}

// ---------------------------------------------------------------------------
// 3: through handleContext. The request is over the planning budget and the dispatch budget needs the cut.
// ---------------------------------------------------------------------------
const BIG = sized(10_000, "delta ")
const KEY = "deepseek/deepseek-flash"
const MODEL = { providerID: "deepseek", id: "deepseek-flash" }
const FOLD_OK = { version: 2, ok: true, verb: "commit", applied: true }
const L = 200

/**
 * A request with two seen 10,000-character results, the older at index 2 and the newer at index 4, and one
 * unseen result after the last assistant message (index 7). The fold it offers covers the two small rows.
 */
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

/** A daemon that answers the expand of the result, offers one fold, and can lose a commit's reply. */
function daemon(options: { commitFault?: boolean }) {
  const commits: any[] = []
  const expands: string[] = []
  return {
    commits,
    expands,
    async call(request: any) {
      if (request.verb === "commit") {
        if (options.commitFault === true) throw new Error("the socket closed before the reply")
        commits.push(JSON.parse(JSON.stringify(request)))
        return { ...FOLD_OK, projection: [{ kind: "summary", block: 3, at: "u1", covers: ["u1", "u2"], text: "x" }] }
      }
      if (request.verb === "abandon") return { version: 2, ok: true, verb: "abandon", dropped: true }
      if (request.verb === "expand") {
        expands.push(String(request.handle))
        return request.handle === "t2" ? { version: 2, ok: true, items: [{ handle: "row:7", text: BIG }] } : { version: 2, ok: false }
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

function depsFor(backend: any, summary: (args: any) => unknown, window: number, limit: number) {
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
  return { deps, log }
}

async function turn(deps: any, sessionID: string, messages: unknown[]) {
  const event: any = { sessionID, model: MODEL, messages, options: { maxTokens: 1_024 }, system: null, tools: null }
  await handleContext(deps, event)
  return event
}

/** The estimate of the request, from an admission with room for everything. */
async function estimateOf(messages: unknown[]): Promise<number> {
  const { deps, log } = depsFor(daemon({}), async () => ({ text: "" }), 10_000_000, 0)
  await turn(deps, "ses_probe", messages)
  return Number(log.find((entry) => entry.kind === "admission")?.est)
}

const E = await estimateOf(requestRows())
// Dispatch budget = window - 3,072 - overhead, planning budget = window - 10,240 - overhead. The request is
// about 500 tokens over the dispatch budget, and the cut takes about 2,000 off it.
const WINDOW = E + 2_572

{
  const d = daemon({})
  const slow = async () => new Promise((resolve) => setTimeout(() => resolve({ text: "THE SUMMARY" }), 3 * L))
  const { deps, log } = depsFor(d, slow, WINDOW, L)
  const started = Date.now()
  const sent = await turn(deps, "ses_3a", requestRows())
  const took = Date.now() - started
  const [admission] = log.filter((entry) => entry.kind === "admission" && entry.reason === "wait_limit")
  check("3a: at the limit the over-budget request is sent", admission !== undefined && took < 2 * L, `${took} ms`)
  check("3a: the admission at the limit records one shortening", (admission?.shorteningUses?.length ?? 0) === 1, JSON.stringify(admission?.shorteningUses?.map((u: any) => u.messageIndex)))
  check("3a: it is the newest already-seen result (index 4), and it names its row", admission?.shorteningUses?.[0]?.messageIndex === 4 && admission?.shorteningUses?.[0]?.route === 'fold_expand({ handle: "row:7" })', JSON.stringify(admission?.shorteningUses?.[0]?.route))
  const shortened = resultText(sent.messages?.[4])
  check(
    "3a: the request that was sent carries the shortened newest result and the marker",
    shortened.length < BIG.length && shortened.includes('fold_expand({ handle: "row:7" })'),
    `${shortened.length} characters sent`,
  )
  check("3a: the older seen result is sent whole", resultText(sent.messages?.[2]) === BIG)
  check("3a: the result after the last assistant message is sent whole", resultText(sent.messages?.[7]) === BIG)
  check("3a: the expand is asked for the newest result's own id", d.expands.includes("t2") && !d.expands.includes("t1"), JSON.stringify(d.expands))
}
{
  // The same request, refused for a cause other than the limit: the commit's reply was lost, and the
  // dispatch after it uses the 40,000-character threshold, so the 10,000-character result is not shortened.
  const d = daemon({ commitFault: true })
  const fast = async () => new Promise((resolve) => setTimeout(() => resolve({ text: "THE SUMMARY" }), 20))
  const { deps, log } = depsFor(d, fast, WINDOW, L)
  let refused: any = undefined
  try {
    await turn(deps, "ses_3b", requestRows())
  } catch (error) {
    refused = error
  }
  check("3b: the request is refused for the lost commit, not sent at the limit", refused !== undefined, refused === undefined ? "not refused" : String(refused?.code ?? refused?.message))
  check("3b: the refusal is for an unconfirmed commit", refused?.code === "commit_unresolved", String(refused?.code ?? ""))
  check("3b: the 10,000-character result is not shortened for that cause", d.expands.length === 0 && !log.some((entry) => entry.kind === "admission" && entry.shorteningUses !== undefined), JSON.stringify(d.expands))
}

console.log(failures === 0 ? "ok   checks/wait-limit-shortening.ts: every check passed" : `FAIL checks/wait-limit-shortening.ts: ${failures} check(s) failed`)
process.exit(failures === 0 ? 0 : 1)
