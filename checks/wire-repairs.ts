// Wire-level checks for the shim repairs (F1, N1, N3, F2, N11).
//
// Run: bun checks/wire-repairs.ts
//
// These cases inspect what the shim puts on the wire and what it tells the caller,
// with a scripted backend standing in for the daemon. Each one is written so the
// pre-repair shim fails it:
//
//   F1  the shim sent `held` beside the complete row list, so the daemon read the
//       rows as a suffix, prepended its held prefix and refused every sync from the
//       second turn on with `id_gap` (project/src/main.rs:655-695).
//   N1  every id-less message was subtracted from the target as "carried" content,
//       including the lowered tool results the daemon already bills inside the
//       id-bearing assistant row.
//   N3  the wire `target_tokens` was in the shim's estimator units (chars x
//       0.328125) while the daemon bills chars/4, so the daemon's 0.75 pressure
//       band began near 98 % of the admission limit.
//   F2  a non-`within` terminal refused the turn before the projection was
//       materialised or sized, so an array that fitted unfolded was never tried.
//   N11 the not_converged refusal said the work budget was spent even when a
//       growth/benefit gate had declined and no time was spent.
import { Plugin } from "@opencode/plugin"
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

const { handleContext, Refusal } = (await import("../plugin/index.ts")) as typeof import("../plugin/index.ts")
const { readSettings } = await import("../plugin/settings.ts")
const shipped = await readSettings(`${import.meta.dir}/../project/settings-v2.json`)

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures += 1
}

/** Code points, as `measure` counts them: the serialised form, brackets included,
 * which is why a carried message is measured inside the array it travels in. */
function charsOf(value: unknown): number {
  return [...(JSON.stringify(value) ?? "")].length
}

interface Scripted {
  calls: Array<{ request: any; timeoutMs: number }>
  call(request: unknown, timeoutMs: number): Promise<any>
}

function scripted(replies: any[]): Scripted {
  const calls: Array<{ request: any; timeoutMs: number }> = []
  return {
    calls,
    async call(request: unknown, timeoutMs: number) {
      calls.push({ request: request as any, timeoutMs })
      const next = replies.shift()
      if (next === undefined) throw new Error("no scripted reply left")
      if (next instanceof Error) throw next
      return { version: 2, ok: true, verb: "sync", ...(next as Record<string, unknown>) }
    },
  }
}

const text = (body: string) => [{ type: "text", text: body }]

/** Settings whose budget the fixtures can actually fit: the shipped file reserves
 * 8,192 tokens for the answer and 2,048 as margin, which no fixture window here
 * can afford. The composition under test (budget minus overhead minus carried) is
 * unchanged; only the numbers shrink. */
const plain = { ...shipped, output_reserve_floor: 0, admission_margin: 0, output_floor_tokens: 1, max_context_pressure: 1 }

function deps(backend: Scripted, limit: number, settings = plain): ContextDeps {
  const messages = (backend as any).messages as Array<unknown>
  return {
    backend,
    ctx: {
      session: { context: async () => messages },
      generate: { text: async () => ({ text: "summary" }) },
    },
    options: { contextLimit: limit },
    windows: new Map(),
    settings,
  } as unknown as ContextDeps
}

function backend(replies: any[], messages: Array<unknown>): Scripted {
  const made = scripted(replies)
  ;(made as any).messages = messages
  return made
}

// ---------------------------------------------------------------- F1: no held claim
{
  const messages = [
    { id: "msg_a", role: "user", content: text("hello") },
    { id: "msg_b", role: "assistant", content: text("hi") },
  ]
  const held = new Map<string, { count: number; digest: string }>([["ses_f1", { count: 2, digest: "ab".repeat(32) }]])
  const replies = [
    { state: "within", tokens: 40, target_tokens: 1000, held: { count: 2, digest: "cd".repeat(32) }, projection: [] },
    { state: "within", tokens: 40, target_tokens: 1000, held: { count: 3, digest: "ef".repeat(32) }, projection: [] },
  ]
  const made = scripted(replies)
  const request = {
    backend: made,
    ctx: {
      session: {
        context: async () => [
          ...messages,
          { id: "msg_c", role: "user", content: text("more") },
        ],
      },
      generate: { text: async () => ({ text: "summary" }) },
    },
    options: { contextLimit: 100_000 },
    windows: new Map<string, number>(),
    settings: plain,
    held,
  } as unknown as ContextDeps

  const first = { sessionID: "ses_f1", model: { providerID: "prov", id: "model" }, messages, system: [] }
  await handleContext(request, first as any)
  // The reply published a pair; the shim keeps it, for diagnosis only.
  check("F1: the daemon's held pair is remembered for diagnosis", held.get("ses_f1")?.count === 2, JSON.stringify(held.get("ses_f1")))

  const second = {
    sessionID: "ses_f1",
    model: { providerID: "prov", id: "model" },
    messages: [...messages, { id: "msg_c", role: "user", content: text("more") }],
    system: [],
  }
  await handleContext(request, second as any)
  const sync = made.calls[made.calls.length - 1]
  check("F1: a sync never claims a held prefix beside the full row list", !("held" in (sync?.request ?? {})), JSON.stringify(Object.keys(sync?.request ?? {})))
  check(
    "F1: every row the request carries is sent, so the daemon cannot prepend a prefix",
    Array.isArray(sync?.request?.rows) && sync.request.rows.length === 3 && sync.request.rows.every((row: any) => typeof row?.id === "string"),
    JSON.stringify(sync?.request?.rows?.map((row: any) => row?.id)),
  )
  check("F1: the second turn stays managed rather than being refused", made.calls.length === 2 && made.calls.every((call) => call.request.verb === "sync"), JSON.stringify(made.calls.map((call) => call.request.verb)))
}

// ------------------------------------------------------- N1: carried content ownership
{
  // The host lowers a settled tool result into a separate id-less `tool` message
  // whose call id is owned by the id-bearing assistant row. The daemon bills that
  // content once, inside the row, so subtracting it again here shrank the target
  // toward 1 over twenty turns.
  const owned = [
    {
      id: "msg_a",
      role: "assistant",
      content: [
        { type: "tool-call", id: "call_1", name: "read", input: { path: "x" } },
        { type: "tool-call", id: "call_2", name: "read", input: { path: "y" } },
      ],
    },
    { role: "tool", content: [{ type: "tool-result", id: "call_1", output: "one hundred characters ".repeat(20) }] },
    { role: "tool", content: [{ type: "tool-result", id: "call_2", output: "the other result ".repeat(40) }] },
  ]
  const limit = 100_000
  const reply = { state: "within", tokens: 40, target_tokens: 1000, projection: [] }
  const made = backend([{ ...reply }], owned)
  const request = deps(made, limit)
  const ev = { sessionID: "ses_n1a", model: { providerID: "prov", id: "model" }, messages: owned, system: [] }
  await handleContext(request, ev as any)
  const target = made.calls[0]?.request?.target_tokens
  // Nothing is carried: both results answer a call the id-bearing row owns, so the
  // target is the message budget — the window less overhead, and nothing else.
  const overheadOnly = Math.ceil(charsOf([]) / 4)
  check(
    "N1: results owned by an id-bearing row are not subtracted again",
    target === limit - overheadOnly,
    `target ${target} vs ${limit - overheadOnly}`,
  )

  // A genuinely unowned id-less message still costs budget: the daemon cannot bill
  // it at all, so the shim must not spend that room twice.
  const unowned = [{ role: "system", content: text("z".repeat(4000)) }, { id: "msg_a", role: "user", content: text("hi") }]
  const madeUnowned = backend([{ ...reply }], unowned)
  const requestUnowned = deps(madeUnowned, limit)
  const evUnowned = { sessionID: "ses_n1b", model: { providerID: "prov", id: "model" }, messages: unowned, system: [] }
  await handleContext(requestUnowned, evUnowned as any)
  const targetUnowned = madeUnowned.calls[0]?.request?.target_tokens
  const carriedChars = charsOf([unowned[0]])
  const expectedUnowned = limit - overheadOnly - Math.ceil(carriedChars / 4)
  check(
    "N1: unowned id-less content is still subtracted, in chars/4",
    targetUnowned === expectedUnowned,
    `target ${targetUnowned}, expected ${expectedUnowned} (${carriedChars} chars)`,
  )
}

// ------------------------------------------------------------ N3: the wire unit basis
{
  const messages = [
    { id: "msg_a", role: "user", content: text("hello") },
    { role: "system", content: text("s".repeat(4000)) },
    { id: "msg_b", role: "assistant", content: text("hi") },
  ]
  const limit = 200_000
  const reserve = 32_000
  // `max_context_pressure: 1` pins the band at the window, so the target under test is
// the admission budget this section is about. The band's own arithmetic is
// covered by checks/pressure-target.ts; leaving the shipped 0.75 here would test
// min(admission, band) instead of the carried-content subtraction named below.
const settings = { ...shipped, output_reserve_floor: reserve, admission_margin: 2048, max_context_pressure: 1 }
  const made = backend([{ state: "within", tokens: 40, target_tokens: 1, projection: [] }], messages)
  const request = deps(made, limit, settings)
  const ev = { sessionID: "ses_n3", model: { providerID: "prov", id: "model" }, messages, system: [{ type: "text", text: "x".repeat(800) }] }
  await handleContext(request, ev as any)
  const target = made.calls[0]?.request?.target_tokens
  const overhead = charsOf(ev.system)
  const carried = charsOf([messages[1]])
  const expected = limit - Math.max(0, reserve) - 2048 - Math.ceil(overhead / 4) - Math.ceil(carried / 4)
  check("N3: the wire target is a chars/4 figure", target === expected, `target ${target}, expected ${expected}`)
  // The discriminating property: the estimator would have reported ~31 % more.
  const estimator = Math.ceil(limit - (reserve + 2048 + overhead * shipped.estimator_prior_tokens_per_char * 1.05) - carried * 0.328125)
  check("N3: the wire target is not the estimator-scaled figure", target !== estimator, `target ${target} vs estimator ${estimator}`)
}

// ------------------------------------------------- F2: the terminal decides after sizing
{
  const messages = [
    { id: "msg_a", role: "user", content: text("hello") },
    { id: "msg_b", role: "assistant", content: text("hi") },
  ]
  const terminal = { kind: "not_converged", certificate: { reason: "nudge_declined", rows: 2, open: 1 } }
  // The projection materialises to one small message and fits what is left, so the
  // turn dispatches even though the daemon has nothing further to offer.
  const made = backend([{ state: "over", tokens: 900, target_tokens: 100, terminal, projection: [{ kind: "message", id: "msg_b" }] }], messages)
  const request = deps(made, 100_000)
  const ev = { sessionID: "ses_f2a", model: { providerID: "prov", id: "model" }, messages, system: [] }
  let thrown: unknown
  try {
    await handleContext(request, ev as any)
  } catch (error) {
    thrown = error
  }
  check("F2: a terminal does not refuse a projection that materialises and fits", thrown === undefined, thrown instanceof Error ? thrown.message.slice(0, 160) : "")
  check(
    "F2: the fitting projection is what gets dispatched",
    (ev as any).messages?.length === 1 && (ev as any).messages[0]?.id === "msg_b",
    JSON.stringify((ev as any).messages?.map((m: any) => m.id)),
  )

  // The same terminal, but the materialised array is over the hard budget: now the
  // refusal is the daemon's, and it must say why.
  const big = [
    { id: "msg_a", role: "user", content: text("hello") },
    { id: "msg_b", role: "assistant", content: text("y".repeat(4000)) },
  ]
  const madeBig = backend([{ state: "over", tokens: 900, target_tokens: 100, terminal, projection: [{ kind: "message", id: "msg_b" }] }], big)
  const requestBig = deps(madeBig, 1000)
  const evBig = { sessionID: "ses_f2b", model: { providerID: "prov", id: "model" }, messages: big, system: [] }
  let refusal: any
  try {
    await handleContext(requestBig, evBig as any)
  } catch (error) {
    refusal = error
  }
  check("F2: a terminal does refuse when the materialised array does not fit", refusal instanceof Refusal, String(refusal))
  check("F2: the refusal keeps the daemon's own code", refusal?.code === "not_converged", String(refusal?.code))
}

// ------------------------------------------------------------ N11: the refusal names a cause
{
  const messages = [
    { id: "msg_a", role: "user", content: text("hello") },
    { id: "msg_b", role: "assistant", content: text("y".repeat(4000)) },
  ]
  const refuseWith = async (certificate: Record<string, unknown> | undefined) => {
    const terminal = certificate === undefined ? { kind: "not_converged" } : { kind: "not_converged", certificate }
    const made = backend([{ state: "over", tokens: 900, target_tokens: 100, terminal, projection: [{ kind: "message", id: "msg_b" }] }], messages)
    const ev = { sessionID: `ses_n11_${String(certificate?.reason ?? "none")}`, model: { providerID: "prov", id: "model" }, messages, system: [] }
    try {
      await handleContext(deps(made, 1000), ev as any)
    } catch (error) {
      return (error as any)?.message ?? ""
    }
    return ""
  }
  const nudge = await refuseWith({ reason: "nudge_declined" })
  check("N11: a declined growth gate is named", nudge.includes("nudge_declined"), nudge.slice(0, 200))
  check("N11: a declined gate is not described as a spent work budget", !/work budget was spent/.test(nudge), nudge.slice(0, 200))
  const benefit = await refuseWith({ reason: "benefit_below_floor" })
  check("N11: a benefit below the configured floor is named", benefit.includes("benefit_below_floor"), benefit.slice(0, 200))
  const unnamed = await refuseWith(undefined)
  check("N11: an unnamed gate says so instead of inventing a cause", /no gate was named/.test(unnamed), unnamed.slice(0, 200))
  check("N11: an unnamed gate is not described as a spent work budget", !/work budget was spent/.test(unnamed), unnamed.slice(0, 200))
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
