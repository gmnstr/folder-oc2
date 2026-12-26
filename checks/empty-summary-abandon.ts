#!/usr/bin/env bun
// A summary call that reasons without answering is given up after a sixth of summariser_timeout_ms
// and asked again at once. The stream is cut, the retry has no threshold, and a stream in no format
// the watch knows is never cut. Bare run; exits non-zero on a fault.
export {}

Bun.plugin({
  name: "stub-opencode-plugin",
  setup(build) {
    build.module("@opencode/plugin", () => ({
      loader: "object",
      exports: { Plugin: { define: (spec: unknown) => spec } },
    }))
  },
})

const { wireSummaryRoute, summaryWork } = (await import("../plugin/index.ts")) as any
const { watchToolCalls } = await import("../plugin/tool-call-watch.ts")

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const SID = "s-abandon"
const HIGH = { providerID: "p", id: "m", variant: "high" }
const LOW = { providerID: "p", id: "m", variant: "low" }
const PROMPT = "Condense the two rows."
const TIMEOUT = Symbol("timeout")
/** The value, or TIMEOUT when it has not come within `ms`. */
const within = <T>(value: Promise<T>, ms: number): Promise<T | typeof TIMEOUT> =>
  Promise.race([value, new Promise<typeof TIMEOUT>((resolve) => setTimeout(() => resolve(TIMEOUT), ms))])

// Each format's reasoning and answer-text chunks, as the provider streams them.
const FORMATS: Record<string, { reasoning: string; text: string }> = {
  anthropic: {
    reasoning: 'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"thinking_delta","thinking":"Weighing the rows."}}\n\n',
    text: 'event: content_block_delta\ndata: {"type":"content_block_delta","index":1,"delta":{"type":"text_delta","text":"The summary."}}\n\n',
  },
  chat: {
    reasoning: 'data: {"choices":[{"index":0,"delta":{"reasoning_content":"Weighing the rows."}}]}\n\n',
    text: 'data: {"choices":[{"index":0,"delta":{"content":"The summary."}}]}\n\n',
  },
  responses: {
    reasoning: 'data: {"type":"response.reasoning_summary_text.delta","delta":"Weighing the rows."}\n\n',
    text: 'data: {"type":"response.output_text.delta","delta":"The summary."}\n\n',
  },
}
const UNKNOWN = 'data: {"status":"working","note":"nothing recognised here"}\n\n'

/** A provider's body: each step is sent at its time; the stream closes at `closeAtMs` when given, and
 * otherwise stays open; `repeat` sends a chunk on an interval. Cancelling it records that and stops it. */
function provider(steps: Array<{ atMs: number; text: string }>, options: { closeAtMs?: number; repeat?: { everyMs: number; text: string } } = {}) {
  const encoder = new TextEncoder()
  const timers: Array<ReturnType<typeof setTimeout> | ReturnType<typeof setInterval>> = []
  const state = { cancelled: false }
  const stop = () => {
    for (const timer of timers) {
      clearTimeout(timer as any)
      clearInterval(timer as any)
    }
  }
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (text: string) => {
        try {
          controller.enqueue(encoder.encode(text))
        } catch {
          // The stream was cancelled or closed: nothing more is sent.
        }
      }
      for (const step of steps) timers.push(setTimeout(() => send(step.text), step.atMs))
      if (options.repeat !== undefined) timers.push(setInterval(() => send(options.repeat!.text), options.repeat.everyMs))
      if (options.closeAtMs !== undefined) {
        timers.push(
          setTimeout(() => {
            try {
              controller.close();
            } catch {
              // Already cancelled.
            }
          }, options.closeAtMs),
        )
      }
    },
    cancel() {
      state.cancelled = true
      stop()
    },
  })
  return { stream, state, stop }
}

/** One character per chunk, all sent at once: every marker is split between chunks. */
const apart = (text: string) => Array.from(text).map((text) => ({ atMs: 0, text }))

const providers: Array<{ stop: () => void }> = []
const make = (...args: Parameters<typeof provider>) => {
  const made = provider(...args)
  providers.push(made)
  return made
}

/** Reads one response through a watch, as the host does: the watch's hook wraps it, and the body is read to its end. */
async function throughWatch(source: ReturnType<typeof provider>, threshold: number | undefined) {
  const hooks = new Map<string, (event: any) => any>()
  const ctx: any = {
    session: {
      hook: async (name: string, fn: (event: any) => any) => {
        hooks.set(name, fn)
        return { dispose: async () => hooks.delete(name) }
      },
    },
  }
  const watch = await watchToolCalls(ctx, SID, threshold)
  const event: any = { sessionID: SID, kind: "generate", response: new Response(source.stream, { headers: { "content-type": "text/event-stream" } }) }
  await hooks.get("http.response")?.(event)
  const started = Date.now()
  const read = await within(event.response.text().catch(() => "error"), 8_000)
  await watch.stop()
  return { watch, read, elapsed: Date.now() - started }
}

// Watch level: a reasoning-only stream is cut once the threshold has passed; the source is cancelled.
for (const [format, chunks] of Object.entries(FORMATS)) {
  const source = make([{ atMs: 0, text: chunks.reasoning }], { repeat: { everyMs: 40, text: chunks.reasoning } })
  const { watch, read, elapsed } = await throughWatch(source, 300)
  check(`${format}: reasoning with no end is cut after the threshold`, watch.abandoned === true && read !== TIMEOUT && elapsed < 1_000 && source.state.cancelled, JSON.stringify({ abandoned: watch.abandoned, elapsed, cancelled: source.state.cancelled }))
  check(`${format}: the abandon signal resolves`, watch.abandoned === true && (await within(watch.whenAbandoned, 500)) !== TIMEOUT, "")
  source.stop()
}
// Reasoning, then the answer text before the threshold: not cut, and the stream ends by itself.
for (const [format, chunks] of Object.entries(FORMATS)) {
  const source = make([{ atMs: 0, text: chunks.reasoning }, { atMs: 150, text: chunks.text }], { closeAtMs: 400 })
  const { watch, read } = await throughWatch(source, 300)
  check(`${format}: reasoning then text before the threshold is not cut`, watch.abandoned === false && read !== TIMEOUT && String(read).includes("The summary."), JSON.stringify({ abandoned: watch.abandoned }))
  source.stop()
}
// A format the watch does not know is never cut, however silent it stays.
{
  const source = make([{ atMs: 0, text: UNKNOWN }], { closeAtMs: 800 })
  const { watch, read } = await throughWatch(source, 300)
  check("an unknown format that stays silent past the threshold is not cut", watch.abandoned === false && read !== TIMEOUT && !source.state.cancelled, JSON.stringify({ abandoned: watch.abandoned }))
  source.stop()
}
// The markers split between chunks, one character at a time, are still recognised.
for (const [format, chunks] of Object.entries(FORMATS)) {
  const cut = make(apart(chunks.reasoning))
  const { watch } = await throughWatch(cut, 200)
  check(`${format}: reasoning split between chunks is recognised, and the stream is cut`, watch.abandoned === true, JSON.stringify({ abandoned: watch.abandoned }))
  cut.stop()
  const kept = make([...apart(chunks.reasoning), ...apart(chunks.text).map((step) => ({ ...step, atMs: 50 }))], { closeAtMs: 400 })
  const answered = await throughWatch(kept, 200)
  check(`${format}: answer text split between chunks is recognised, and the stream is not cut`, answered.watch.abandoned === false, JSON.stringify({ abandoned: answered.watch.abandoned }))
  kept.stop()
}

// An answer sent as a content part counts as answer text, in either key order. A reasoning part and an
// empty text part do not, so their response is still cut.
{
  const REASONING_PART = 'data: {"part":{"type":"reasoning.text","text":"Weighing the rows."}}\n\n'
  const EMPTY_TEXT_PART = 'data: {"part":{"type":"text","text":""}}\n\n'
  const TEXT_PART = 'data: {"part":{"type":"text","text":"The summary."}}\n\n'
  const TEXT_PART_TEXT_FIRST = 'data: {"part":{"text":"The summary.","type":"text"}}\n\n'
  for (const [name, answerChunk] of [["type first", TEXT_PART], ["text first", TEXT_PART_TEXT_FIRST]] as const) {
    const source = make([{ atMs: 0, text: FORMATS.chat.reasoning }, { atMs: 150, text: answerChunk }], { closeAtMs: 400 })
    const { watch, read } = await throughWatch(source, 300)
    check(`a content-part answer (${name}) after reasoning is not cut`, watch.abandoned === false && read !== TIMEOUT && String(read).includes("The summary."), JSON.stringify({ abandoned: watch.abandoned }))
    source.stop()
  }
  const reasoningOnly = make([{ atMs: 0, text: FORMATS.chat.reasoning }, { atMs: 50, text: REASONING_PART }, { atMs: 100, text: EMPTY_TEXT_PART }], { repeat: { everyMs: 40, text: FORMATS.chat.reasoning } })
  const { watch: cut } = await throughWatch(reasoningOnly, 300)
  check("a reasoning part and an empty text part do not count as answer: the response is cut", cut.abandoned === true, JSON.stringify({ abandoned: cut.abandoned }))
  reasoningOnly.stop()
}
// The timer starts when reasoning is first seen, not at the first chunk: reasoning that starts after the
// threshold has passed from the first chunk is still cut once the threshold has passed from its own start.
{
  // Reasoning from 400 ms on, every 40 ms. `repeat` would start it at 40 ms, so the steps are listed instead.
  const late = Array.from({ length: 25 }, (_, index) => ({ atMs: 400 + index * 40, text: FORMATS.anthropic.reasoning }))
  const source = make([{ atMs: 0, text: UNKNOWN }, ...late])
  const { watch, read, elapsed } = await throughWatch(source, 300)
  check("reasoning that starts after the threshold from the first chunk is cut from its own start", watch.abandoned === true && read !== TIMEOUT && elapsed < 1_500 && source.state.cancelled, JSON.stringify({ abandoned: watch.abandoned, elapsed }))
  source.stop()
}

// Summary level: the session route gives up the first attempt and asks again at once.
function scripted(plans: Array<{ format: string; steps: Array<{ atMs: number; text: string }>; repeat?: { everyMs: number; text: string }; closeAtMs?: number; answer: string }>) {
  const sent: Array<{ at: number; source?: ReturnType<typeof provider> }> = []
  const hooks = new Map<string, (event: any) => any>()
  const ctx: any = {
    model: { list: async () => [{ providerID: "p", id: "m", limit: { output: 64_000 } }] },
    session: {
      hook: async (name: string, fn: (event: any) => any) => {
        hooks.set(name, fn)
        return { dispose: async () => hooks.delete(name) }
      },
      generate: async () => {
        const index = sent.length
        const plan = plans[index] ?? plans[plans.length - 1]
        const source = make(plan.steps, { repeat: plan.repeat, closeAtMs: plan.closeAtMs })
        sent.push({ at: Date.now(), source })
        const event: any = { sessionID: SID, kind: "generate", response: new Response(source.stream, { headers: { "content-type": "text/event-stream" } }) }
        await hooks.get("http.response")?.(event)
        await event.response.text().catch(() => "")
        return { text: plan.answer, tokens: { input: 1, output: 1, cache: { read: 0, write: 0 } } }
      },
    },
    generate: { text: async () => ({ text: "A stateless summary." }) },
  }
  return { ctx, sent }
}
async function summaryOf(plans: Parameters<typeof scripted>[0]) {
  const { ctx, sent } = scripted(plans)
  const deps: any = { backend: {}, ctx, outputs: new Map(), settings: { summariser_timeout_ms: 3_000 } }
  await wireSummaryRoute(deps, ctx)
  const started = Date.now()
  const answer = await within(summaryWork(deps, SID, PROMPT, LOW, HIGH, { live: true }, 12_000), 6_000)
  return { answer, sent, started }
}

{
  // (a) Reasoning that never ends: the retry starts within about a sixth of the bound, not after the end.
  const { answer, sent } = await summaryOf([
    { format: "anthropic", steps: [{ atMs: 0, text: FORMATS.anthropic.reasoning }], repeat: { everyMs: 40, text: FORMATS.anthropic.reasoning }, answer: "" },
    { format: "anthropic", steps: [{ atMs: 0, text: FORMATS.anthropic.text }], closeAtMs: 60, answer: "The summary." },
  ])
  const gap = sent.length >= 2 ? sent[1].at - sent[0].at : -1
  check("a reasoning-only call is given up and asked again", sent.length === 2, `requests ${sent.length}`)
  check("the retry starts within about a sixth of the bound", gap >= 0 && gap < 1_000, `gap ${gap} ms`)
  check("the abandoned stream was cancelled before the retry", sent[0]?.source?.state.cancelled === true)
  check("the retry's text is the summary that is committed", (answer as any) !== TIMEOUT && (answer as any)?.text === "The summary.", JSON.stringify(answer === TIMEOUT ? "timeout" : answer))
}
{
  // (b) Reasoning, then the answer just before the threshold: one request only.
  const { answer, sent } = await summaryOf([
    { format: "chat", steps: [{ atMs: 0, text: FORMATS.chat.reasoning }, { atMs: 450, text: FORMATS.chat.text }], closeAtMs: 600, answer: "The summary." },
  ])
  check("an answer that comes just before the threshold is not cut: one request", sent.length === 1 && (answer as any)?.text === "The summary.", `requests ${sent.length}`)
}
{
  // (d) A retry that thinks for longer than the threshold is not cut: the retry has no threshold.
  const { answer, sent } = await summaryOf([
    { format: "responses", steps: [{ atMs: 0, text: FORMATS.responses.reasoning }], repeat: { everyMs: 40, text: FORMATS.responses.reasoning }, answer: "" },
    { format: "responses", steps: [{ atMs: 0, text: FORMATS.responses.reasoning }], repeat: { everyMs: 40, text: FORMATS.responses.reasoning }, closeAtMs: 1_000, answer: "" },
  ])
  check("a retry that thinks past the threshold is asked for in full", sent.length === 2 && sent[1]?.source?.state.cancelled === false, `requests ${sent.length}`)
  check("the retry's stream is read to its end", answer !== TIMEOUT)
}

for (const made of providers) made.stop()
if (failures > 0) {
  console.log(`FAIL checks/empty-summary-abandon.ts: ${failures} check(s) failed`)
  process.exit(1)
}
console.log("ok   checks/empty-summary-abandon.ts: every check passed")
process.exit(0)
