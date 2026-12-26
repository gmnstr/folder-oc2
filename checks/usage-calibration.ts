// Usage calibration: the size estimate learns from the provider's own token counts.
//
// Run: bun checks/usage-calibration.ts
//
// The gate bills `estimator_prior_tokens_per_char * estimator_safety_factor` until
// provider counts arrive. Those counts come from the host's `session.step.ended`
// events, paired with the request each one answers (plugin/usage-watch.ts). The
// rule that turns a pair into a ratio is pure and tested directly; the pairing and
// the turn's use of the ratio go through the real `handleContext` with a stand-in
// `ctx.event.subscribe`.

import type { ContextDeps } from "../plugin/index.ts"

Bun.plugin({
  name: "stub-opencode-plugin",
  setup(build) {
    build.module("@opencode/plugin", () => ({
      loader: "object",
      exports: { Plugin: { define: (spec: unknown) => spec } },
    }))
  },
})

const admission = await import("../plugin/admission.ts")
const { handleContext } = (await import("../plugin/index.ts")) as typeof import("../plugin/index.ts")
const { readSettings } = await import("../plugin/settings.ts")
const usageWatch = await import("../plugin/usage-watch.ts").catch((error) => {
  console.log(`FAIL usage-watch.ts does not load: ${error instanceof Error ? error.message : String(error)}`)
  return null
})
const shipped = await readSettings(`${import.meta.dir}/../project/settings-v3.json`)
const settings = { ...shipped, output_reserve_floor: 0, admission_margin: 0, output_floor_tokens: 1 }

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  if (ok) console.log(`ok   ${name}`)
  else {
    console.log(`FAIL ${name}${detail ? ` ${detail}` : ""}`)
    failures += 1
  }
}

/** Runs one group. A group that throws (an export that is missing, say) is a failure of
 * that group, and the groups after it still run. */
async function group(name: string, body: () => void | Promise<void>) {
  try {
    await body()
  } catch (error) {
    check(`${name}: runs to the end`, false, error instanceof Error ? error.message : String(error))
  }
}

const PRIOR = 0.3125 * 1.05
const BYTES = 100_000
/** A provider count of `ratio` tokens per byte over `BYTES` bytes. */
const tokensAt = (ratio: number) => Math.round(ratio * BYTES)
const noUsage = { uncached: 0, cache_read: 0, cache_write: 0 }
const usedAt = (ratio: number) => ({ uncached: tokensAt(ratio), cache_read: 0, cache_write: 0 })

const fresh = (kind: "unbounded" | "bounded" = "unbounded") =>
  admission.calibrationOf({ kind, prior: 0.3125, safetyFactor: 1.05, overflowStep: 1.1, maxOverflows: 3 })

/** Feeds observations in order and returns the calibration after each. */
function feed(start: any, ratios: number[], bytes = BYTES): any[] {
  const out: any[] = []
  let cal = start
  for (const ratio of ratios) {
    cal = admission.observeUsage(cal, { bytes }, usedAt(ratio))
    out.push(cal)
  }
  return out
}

// ---------------------------------------------------------------- the rule
await group("rule", () => {
  const cal = fresh()
  check("rule: the seeded ratio is the prior, safety included", Math.abs(cal.ratio - PRIOR) < 1e-9, `${cal.ratio}`)
  check("rule: the seeded calibration holds no samples", Array.isArray(cal.samples) && cal.samples.length === 0)
  check("rule: the prior is kept beside the ratio", Math.abs(cal.prior - PRIOR) < 1e-9, `${cal.prior}`)

  const [one, two] = feed(cal, [0.2, 0.2])
  check("rule: one and two samples never lower the ratio below the prior", one.ratio === PRIOR && two.ratio === PRIOR, `${one.ratio} ${two.ratio}`)
  check("rule: two samples are kept", two.samples.length === 2)
  const [three] = feed(two, [0.2])
  check("rule: three samples may lower it", Math.abs(three.ratio - 0.2 * 1.05) < 1e-9, `${three.ratio}`)

  const maxed = feed(fresh(), [0.2, 0.2, 0.23])[2]
  check("rule: the maximum of the window decides", Math.abs(maxed.ratio - 0.23 * 1.05) < 1e-9, `${maxed.ratio}`)

  const window = feed(fresh(), [0.5, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.2])
  check("rule: the window keeps eight samples", window[7].samples.length === 8, `${window[7].samples.length}`)
  check("rule: before the ninth, the first sample still counts", Math.abs(window[7].ratio - 0.5 * 1.05) < 1e-9, `${window[7].ratio}`)
  const ninth = admission.observeUsage(window[7], { bytes: BYTES }, usedAt(0.2))
  check("rule: the ninth sample pushes the first out", Math.abs(ninth.ratio - 0.2 * 1.05) < 1e-9 && ninth.samples.length === 8, `${ninth.ratio} ${ninth.samples.length}`)

  const dense = admission.observeUsage(maxed, { bytes: BYTES }, usedAt(0.4))
  check("rule: a denser sample raises the ratio at once", Math.abs(dense.ratio - 0.4 * 1.05) < 1e-9, `${dense.ratio}`)

  const small = admission.observeUsage(maxed, { bytes: 10_000 }, { uncached: 15_000, cache_read: 0, cache_write: 0 })
  check("rule: a request under 20,000 tokens is ignored", small === maxed, JSON.stringify(small.samples))
  const media = admission.observeUsage(maxed, { bytes: BYTES, media: true }, usedAt(0.5))
  check("rule: a request with media is ignored", media === maxed)
  const implausible = admission.observeUsage(maxed, { bytes: BYTES }, usedAt(0.1))
  check("rule: an observation under 0.15 is ignored", implausible === maxed)
  const none = admission.observeUsage(maxed, { bytes: 0 }, usedAt(0.5))
  check("rule: a zero-byte request is ignored", none === maxed)
  const uncounted = admission.observeUsage(maxed, { bytes: BYTES }, noUsage)
  check("rule: no provider count is ignored", uncounted === maxed)

  const cached = admission.observeUsage(fresh(), { bytes: BYTES }, { uncached: 5_000, cache_read: 12_000, cache_write: 3_000 })
  check("rule: uncached, cache read and cache write all count", cached.samples[0] === 0.2, `${cached.samples[0]}`)

  const ceiling = admission.observeUsage(fresh(), { bytes: 10_000 }, { uncached: 30_000, cache_read: 0, cache_write: 0 })
  check("rule: one observation is capped at one token per byte", ceiling.samples[0] === admission.RATIO_CEILING && ceiling.ratio === 1, `${ceiling.samples[0]} ${ceiling.ratio}`)

  const streak = admission.observeOverflow(fresh(), BYTES, { limit: 400 }).calibration
  const cleared = admission.observeUsage(streak, { bytes: BYTES }, usedAt(0.2))
  check("rule: an accepted observation clears the overflow streak", streak.overflows === 1 && cleared.overflows === 0, `${streak.overflows} ${cleared.overflows}`)

  const learned = feed(fresh(), [0.2, 0.2, 0.2, 0.25])[3]
  const forgot = admission.forgetUsage(learned)
  check("rule: forget restores the prior", Math.abs(forgot.ratio - PRIOR) < 1e-9 && forgot.samples.length === 0, `${forgot.ratio} ${forgot.samples.length}`)
  check("rule: forget keeps the seeded prior", Math.abs(forgot.prior - PRIOR) < 1e-9)
})

// The replay: tokens per byte of the 77 requests of one live run that count, in order. From the fourth on, the ratio in
// use before each pair must not be below that pair's observation.
await group("replay", () => {
  // prettier-ignore
  const pairs = [
    0.2037, 0.1961, 0.2115, 0.211, 0.2063, 0.2027, 0.2022, 0.2014, 0.2137, 0.2127, 0.2109, 0.2109,
    0.2096, 0.2107, 0.2203, 0.2195, 0.2154, 0.2148, 0.2161, 0.2238, 0.2231, 0.2196, 0.2192, 0.2179,
    0.2171, 0.2213, 0.2204, 0.2224, 0.221, 0.2215, 0.2259, 0.2232, 0.2243, 0.2228, 0.222, 0.2268,
    0.2311, 0.2388, 0.2375, 0.2365, 0.2436, 0.2427, 0.2419, 0.2407, 0.2498, 0.2482, 0.2483, 0.2346,
    0.2326, 0.2333, 0.2427, 0.242, 0.2408, 0.2435, 0.2425, 0.2432, 0.2445, 0.244, 0.2445, 0.2452,
    0.2441, 0.2444, 0.2435, 0.2421, 0.2424, 0.224, 0.2235, 0.2238, 0.2204, 0.2193, 0.218, 0.2168,
    0.2156, 0.2156, 0.2142, 0.2128, 0.2149,
  ]
  let cal = fresh()
  const below: string[] = []
  pairs.forEach((observed, index) => {
    const inUse = cal.ratio
    if (index >= 3 && inUse < observed) below.push(`pair ${index + 1}: ${observed} vs ${inUse.toFixed(4)}`)
    cal = admission.observeUsage(cal, { bytes: BYTES }, usedAt(observed))
  })
  check("replay: from the fourth pair on, the ratio in use is never below the observation", below.length === 0, below.join("; "))
})

// ---------------------------------------------------------- the pairing
/** A host stand-in: `ctx.event.subscribe` hands out a stream the check pushes events into. */
function fakeHost() {
  const queue: any[] = []
  let closed = false
  let wake: (() => void) | undefined
  let signal: AbortSignal | undefined
  let subscriptions = 0
  let throwNext: Error | undefined
  const end = () => {
    closed = true
    wake?.()
  }
  return {
    get signal() {
      return signal
    },
    get subscriptions() {
      return subscriptions
    },
    push(event: any) {
      queue.push(event)
      wake?.()
    },
    failNext(error: Error) {
      throwNext = error
      wake?.()
    },
    ctx: {
      event: {
        subscribe(options: { types: string[]; signal?: AbortSignal }) {
          subscriptions += 1
          signal = options.signal
          signal?.addEventListener("abort", end)
          return {
            [Symbol.asyncIterator]() {
              return {
                async next() {
                  while (queue.length === 0 && !closed && throwNext === undefined) await new Promise<void>((r) => (wake = r))
                  if (throwNext !== undefined) {
                    const error = throwNext
                    throwNext = undefined
                    throw error
                  }
                  if (queue.length > 0) return { value: queue.shift(), done: false }
                  return { value: undefined, done: true }
                },
                async return() {
                  end()
                  return { value: undefined, done: true }
                },
              }
            },
          }
        },
      },
    },
  }
}

const settle = () => new Promise((r) => setTimeout(r, 10))

/** A message list whose JSON is about `chars` characters long, with a tag so that two lists differ. */
const messagesOf = (tag: string, chars: number) => [
  { id: `msg_${tag}_u`, role: "user", content: [{ type: "text", text: tag.repeat(Math.ceil(chars / tag.length)).slice(0, chars) }] },
]

/** The bytes the watch is meant to price: the array sent, plus the characters outside it (the
 * system prompt as JSON; tools absent). */
const bytesOfSent = (sent: unknown, system: unknown = []) => new TextEncoder().encode(JSON.stringify(sent)).length + JSON.stringify(system).length

function turnDeps(backend: { call(request: unknown, timeoutMs: number): Promise<any> }, watch: any, calibrations: Map<string, any>): ContextDeps {
  return {
    backend,
    ctx: {
      session: { context: async () => [] },
      generate: { text: async () => ({ text: "the summary" }) },
    },
    options: { contextLimit: 1_000_000 },
    windows: new Map(),
    settings: { ...settings, summariser_timeout_ms: 1_000 },
    calibration: calibrations,
    usage: watch,
  } as ContextDeps
}

const idle = {
  async call() {
    return { version: 2, ok: true, verb: "sync" }
  },
}

/** One turn through the real hook. Returns the array the hook handed on. */
async function turn(deps: ContextDeps, sessionID: string, model: { providerID: string; id: string }, messages: any[]) {
  const event: any = { sessionID, model, messages, system: [] }
  await handleContext(deps, event)
  return event.messages as any[]
}

await group("pairing", async () => {
  if (usageWatch === null) throw new Error("plugin/usage-watch.ts is missing")
  const host = fakeHost()
  const calibrations = new Map<string, any>()
  let clock = 1_000
  const logged: string[] = []
  const watch = usageWatch.startUsageWatch(host.ctx, { calibrations, log: (m: string) => logged.push(m), now: () => clock })
  await settle()
  const deps = turnDeps(idle, watch, calibrations)

  const sent1 = await turn(deps, "ses_a", { providerID: "prov", id: "m1" }, messagesOf("a", 100_000))
  clock = 2_000
  const sent2 = await turn(deps, "ses_a", { providerID: "prov", id: "m1" }, messagesOf("b", 120_000))
  const b1 = bytesOfSent(sent1)
  const b2 = bytesOfSent(sent2)

  // Started between the two dispatches: the first request is the newest one that began before it.
  host.push({ type: "session.step.started", created: 1_500, data: { sessionID: "ses_a", assistantMessageID: "msg_1", model: { providerID: "prov", id: "m1" }, started: 1_500 } })
  host.push({ type: "session.step.started", created: 2_500, data: { sessionID: "ses_a", assistantMessageID: "msg_2", model: { providerID: "prov", id: "m1" }, started: 2_500 } })
  await settle()

  // A third request is dispatched before the first one's end arrives.
  clock = 3_000
  await turn(deps, "ses_a", { providerID: "prov", id: "m1" }, messagesOf("c", 90_000))
  host.push({ type: "session.step.ended", created: 4_000, data: { sessionID: "ses_a", assistantMessageID: "msg_1", tokens: { input: 23_000, output: 10, reasoning: 0, cache: { read: 0, write: 0 } } } })
  host.push({ type: "session.step.ended", created: 4_100, data: { sessionID: "ses_a", assistantMessageID: "msg_2", tokens: { input: 0, output: 10, reasoning: 0, cache: { read: 22_000, write: 4_000 } } } })
  host.push({ type: "session.step.ended", created: 4_200, data: { sessionID: "ses_a", assistantMessageID: "msg_unknown", tokens: { input: 50_000, output: 1, reasoning: 0, cache: { read: 0, write: 0 } } } })
  await settle()

  const samples = calibrations.get("prov/m1")?.samples ?? []
  check("pairing: the first end is priced by the first request", samples.length === 2 && Math.abs(samples[0] - 23_000 / b1) < 1e-9, `${samples[0]} vs ${23_000 / b1} (bytes ${b1})`)
  check("pairing: the second end is priced by the second request", samples.length === 2 && Math.abs(samples[1] - 26_000 / b2) < 1e-9, `${samples[1]} vs ${26_000 / b2} (bytes ${b2})`)
  check("pairing: an unknown message id is ignored", samples.length === 2, `${samples.length} samples`)

  // Two sessions on two models do not mix.
  clock = 5_000
  const sentB = await turn(deps, "ses_b", { providerID: "prov", id: "m2" }, messagesOf("d", 110_000))
  clock = 6_000
  await turn(deps, "ses_a", { providerID: "prov", id: "m1" }, messagesOf("e", 80_000))
  host.push({ type: "session.step.started", created: 6_500, data: { sessionID: "ses_b", assistantMessageID: "msg_b1", model: { providerID: "prov", id: "m2" }, started: 5_500 } })
  host.push({ type: "session.step.ended", created: 7_000, data: { sessionID: "ses_b", assistantMessageID: "msg_b1", tokens: { input: 25_000, output: 1, reasoning: 0, cache: { read: 0, write: 0 } } } })
  await settle()
  const bSamples = calibrations.get("prov/m2")?.samples ?? []
  check("pairing: the second session's end is priced by its own request, on its own model", bSamples.length === 1 && Math.abs(bSamples[0] - 25_000 / bytesOfSent(sentB)) < 1e-9, JSON.stringify(bSamples))
  check("pairing: the first model is not touched by the second session", (calibrations.get("prov/m1")?.samples ?? []).length === 2)

  // A step the user stopped and one that hit a rate limit say nothing about size.
  const m1Before = JSON.stringify(calibrations.get("prov/m1"))
  const fail = async (id: string, error: any) => {
    clock += 100
    await turn(deps, "ses_a", { providerID: "prov", id: "m1" }, messagesOf(id, 80_000))
    host.push({ type: "session.step.started", created: clock + 1, data: { sessionID: "ses_a", assistantMessageID: id, started: clock + 1 } })
    host.push({ type: "session.step.failed", data: { sessionID: "ses_a", assistantMessageID: id, error } })
    await settle()
  }
  await fail("msg_stop", { type: "aborted", message: "Step interrupted" })
  await fail("msg_rate", { type: "provider.rate-limit", message: "slow down", status: 429 })
  check("pairing: a stopped or rate-limited step keeps the counts", JSON.stringify(calibrations.get("prov/m1")) === m1Before)
  host.push({ type: "session.compaction.started", data: { sessionID: "ses_a", reason: "manual" } })
  await settle()
  check("pairing: a compaction the user asked for keeps the counts", JSON.stringify(calibrations.get("prov/m1")) === m1Before)
  host.push({ type: "session.compaction.started", data: { sessionID: "ses_a", reason: "auto" } })
  await settle()
  check("pairing: a compaction the host starts restores the prior", calibrations.get("prov/m1")?.samples.length === 0 && Math.abs((calibrations.get("prov/m1")?.ratio ?? 0) - PRIOR) < 1e-9)

  // Any other step failure restores the prior for the model that failed: a request whose step fails
  // (not one that already ended) forgets the model's counts.
  clock = 7_000
  await turn(deps, "ses_b", { providerID: "prov", id: "m2" }, messagesOf("f", 110_000))
  host.push({ type: "session.step.started", created: 7_100, data: { sessionID: "ses_b", assistantMessageID: "msg_b2", started: 7_100 } })
  host.push({ type: "session.step.failed", data: { sessionID: "ses_b", assistantMessageID: "msg_b2", error: { type: "provider.invalid-request", message: "prompt is too long", status: 400 } } })
  await settle()
  check("pairing: a failed step restores the prior for its model", calibrations.get("prov/m2")?.samples.length === 0 && Math.abs((calibrations.get("prov/m2")?.ratio ?? 0) - PRIOR) < 1e-9, JSON.stringify(calibrations.get("prov/m2")))

  // Nothing is logged for the happy path.
  check("pairing: the stream logs nothing on the happy path", logged.length === 0, logged.join(" | "))

  // Dispose ends the loop: the signal is aborted and later events change nothing.
  watch.dispose()
  await settle()
  check("pairing: dispose aborts the subscription", host.signal?.aborted === true)
  const before = JSON.stringify(calibrations.get("prov/m1"))
  host.push({ type: "session.step.ended", created: 9_000, data: { sessionID: "ses_a", assistantMessageID: "msg_3", tokens: { input: 90_000, output: 1, reasoning: 0, cache: { read: 0, write: 0 } } } })
  await settle()
  check("pairing: after dispose no event is read", JSON.stringify(calibrations.get("prov/m1")) === before)
})

await group("the host without subscribe, a stream that throws", async () => {
  if (usageWatch === null) throw new Error("plugin/usage-watch.ts is missing")
  // No `event` at all: the watch does nothing and the turn is admitted as before.
  const calibrations = new Map<string, any>()
  const quiet = usageWatch.startUsageWatch({ session: {} }, { calibrations, log: () => {}, now: () => 1 })
  const deps = turnDeps(idle, quiet, calibrations)
  const sent = await turn(deps, "ses_q", { providerID: "prov", id: "q" }, messagesOf("q", 50_000))
  check("host without subscribe: the turn is admitted unchanged", sent.length === 1 && sent[0].id === "msg_q_u")
  check("host without subscribe: the ratio stays the prior", Math.abs((calibrations.get("prov/q")?.ratio ?? 0) - PRIOR) < 1e-9)
  quiet.dispose()

  // A stream that throws is logged once, leaves the ratio where it is, and never reaches the turn.
  const host = fakeHost()
  const logged: string[] = []
  const calibrations2 = new Map<string, any>()
  const watch = usageWatch.startUsageWatch(host.ctx, { calibrations: calibrations2, log: (m: string) => logged.push(m), now: () => 1_000 })
  const deps2 = turnDeps(idle, watch, calibrations2)
  await turn(deps2, "ses_t", { providerID: "prov", id: "t" }, messagesOf("t", 50_000))
  host.push({ type: "session.step.started", created: 1_100, data: { sessionID: "ses_t", assistantMessageID: "msg_t", started: 1_100 } })
  host.failNext(new Error("the stream broke"))
  await settle()
  let threw = false
  try {
    await turn(deps2, "ses_t", { providerID: "prov", id: "t" }, messagesOf("t", 50_000))
  } catch {
    threw = true
  }
  check("a stream that throws: the next turn still runs", !threw)
  check("a stream that throws: it is logged once", logged.length === 1, `${logged.length} lines`)
  check("a stream that throws: the ratio stays the prior", Math.abs((calibrations2.get("prov/t")?.ratio ?? 0) - PRIOR) < 1e-9)
  watch.dispose()
})

// ---------------------------------------------- the turn that was refused
await group("admission after learning", async () => {
  if (usageWatch === null) throw new Error("plugin/usage-watch.ts is missing")
  const host = fakeHost()
  const calibrations = new Map<string, any>()
  let clock = 0
  const watch = usageWatch.startUsageWatch(host.ctx, { calibrations, log: () => {}, now: () => clock })
  await settle()
  const model = { providerID: "prov", id: "learn" }
  const deps = turnDeps(idle, watch, calibrations)
  // Three real counts at 0.23 tokens per byte, each for a request that was sent.
  for (let i = 0; i < 3; i++) {
    clock = 1_000 + i * 1_000
    const sent = await turn(deps, "ses_l", model, messagesOf(`l${i}`, 100_000))
    host.push({ type: "session.step.started", created: clock + 1, data: { sessionID: "ses_l", assistantMessageID: `msg_l${i}`, started: clock + 1 } })
    host.push({ type: "session.step.ended", created: clock + 2, data: { sessionID: "ses_l", assistantMessageID: `msg_l${i}`, tokens: { input: 23_000, output: 1, reasoning: 0, cache: { read: 0, write: 0 } } } })
    await settle()
    check(`admission: count ${i + 1} is learned from its own request`, sent.length === 1)
  }
  const learned = calibrations.get("prov/learn")
  check("admission: three counts stand", learned?.samples.length === 3, JSON.stringify(learned?.samples))
  // Each count is 23,000 tokens over the bytes its request was sent as, so the ratio is the
  // largest of those per-byte counts times the safety factor.
  const perByte = 23_000 / bytesOfSent(messagesOf("l0", 100_000))
  check("admission: the ratio follows the counts", Math.abs((learned?.ratio ?? 0) - perByte * 1.05) < 1e-6, `${learned?.ratio} vs ${perByte * 1.05}`)

  // A request that is refused at the prior is admitted once the counts stand. The window is
  // sized between the two estimates, so both verdicts are real.
  const big = messagesOf("big", 100_000)
  const estAt = (ratio: number) => admission.countRequest(big, { kind: "unbounded", ratio, framingBytes: 0 }).est
  const limit = Math.round((estAt(0.23 * 1.05) + estAt(PRIOR)) / 2)
  const tight = { ...turnDeps(idle, watch, new Map()), options: { contextLimit: limit } } as ContextDeps
  const refusedAtPrior = { ...tight, calibration: new Map([["prov/prior", admission.calibrationOf({ kind: "unbounded", prior: 0.3125, safetyFactor: 1.05, overflowStep: 1.1, maxOverflows: 3 })]]) } as ContextDeps
  let priorVerdict = "admitted"
  try {
    await turn(refusedAtPrior, "ses_p", { providerID: "prov", id: "prior" }, big)
  } catch (error: any) {
    priorVerdict = `refused:${error?.code ?? error?.name}`
  }
  check("admission: the request is refused at the prior", priorVerdict.startsWith("refused"), priorVerdict)
  const learnedDeps = { ...tight, calibration: new Map([["prov/learn", learned]]) } as ContextDeps
  let learnedVerdict = "admitted"
  let out: any[] = []
  try {
    out = await turn(learnedDeps, "ses_p2", model, big)
  } catch (error: any) {
    learnedVerdict = `refused:${error?.code ?? error?.name}`
  }
  check("admission: the same request is admitted with the learned ratio", learnedVerdict === "admitted" && out.length === 1 && out[0] === big[0], learnedVerdict)
  watch.dispose()
})

console.log(failures === 0 ? "\nall usage-calibration checks passed" : `\n${failures} usage-calibration check(s) failed`)
process.exit(failures === 0 ? 0 : 1)
