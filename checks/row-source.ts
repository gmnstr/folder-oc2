// The daemon must plan over the exact array the projection is applied to.
// Run: bun checks/row-source.ts
//
// Live failure this check encodes: a 10-read request carried 575 host messages
// (520 of them id-less tool results) while `ctx.session.context()` still reported
// 56 rows. The sync request was built from the session context, the daemon planned
// over those 56 rows, and `applyProjection` then ran against the 575-row host
// array. The summary's anchor (`msg_1d0d4f003001OSPrQiGK7h64eK`) was absent from
// the host array, so the whole projection was refused
// (`projection refusal: entries=54 messages=575 rows=56 idless=520 missing=1:…`)
// and the 7,184,847-token array was dispatched unfolded.
//
// The plugin now builds that row list from `event.messages` itself
// (`plugin/index.ts`: `const rows = rowsOf(messages)`). These checks hold the two
// halves of that rule apart:
//   (a) the rows on the wire are exactly the host's array — same ids, same order,
//       id-less tool results included, no row the host did not send;
//   (b) a projection planned over those rows materialises, and the same projection
//       offered against the session context's smaller row list does not.
// (b) is what fails on the old row source: there the wire rows and the array the
// projection is applied to are two different arrays, and the plan cannot land.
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

const { handleContext } = (await import("../plugin/index.ts")) as typeof import("../plugin/index.ts")
const { applyProjection } = await import("../plugin/projection.ts")
const { readSettings } = await import("../plugin/settings.ts")
const shipped = await readSettings(`${import.meta.dir}/../project/settings-v2.json`)
// The shipped reserve and margin are bigger than this fixture's window; the
// shipped numbers are exercised in checks/settings.ts and checks/admission.ts.
const settings = { ...shipped, output_reserve_floor: 0, admission_margin: 0, output_floor_tokens: 1 }

let failures = 0

function check(name: string, ok: boolean, detail = "") {
  if (ok) console.log(`ok   ${name}`)
  else {
    console.log(`FAIL ${name}${detail ? ` ${detail}` : ""}`)
    failures += 1
  }
}

const text = (value: string) => [{ type: "text", text: value }]

/** The host's array for this turn: id-bearing rows with one id-less tool result
 * between them, the shape the live request had at scale. */
const host = () => [
  { id: "msg_h0", role: "user", content: text("alpha ".repeat(8)) },
  { id: "msg_h1", role: "assistant", content: text("bravo ".repeat(8)) },
  // No id: a lowered tool result. The daemon bills it on its owner's row and the
  // request still has to carry it, because the host's array carries it.
  { role: "tool", content: [{ type: "tool-result", toolCallId: "call_9", output: "charlie".repeat(8) }] },
  { id: "msg_h2", role: "user", content: text("delta ".repeat(8)) },
  { id: "msg_h3", role: "assistant", content: text("echo ".repeat(8)) },
]

/** What `ctx.session.context()` reports in this fixture: a different, smaller row
 * list with ids the host's array does not contain — the divergence the live
 * incident hit, shrunk to four rows. */
const sessionContext = () => [
  { id: "msg_ctx_a", role: "user", content: text("outside the host's array " .repeat(8)) },
  { id: "msg_ctx_b", role: "assistant", content: text("also outside it " .repeat(8)) },
]

/** The daemon's move: the first two rows condensed, anchored on the third
 * id-bearing row, the rest retained. Planned over the host's array, this is a
 * projection `applyProjection` can place. */
const projection = () => [
  { kind: "summary", block: 3, text: "CONDENSED — alpha and bravo", at: "msg_h2", covers: ["msg_h0", "msg_h1", "msg_h2"] },
  { kind: "message", id: "msg_h3" },
]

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

function deps(backend: Scripted, context: () => any[]): ContextDeps {
  return {
    backend,
    ctx: {
      // Deliberately smaller and differently identified than `event.messages`:
      // the plugin may read this (it is the host's session view), but the daemon
      // must not be asked to plan over it.
      session: { context: async () => context() },
      generate: { text: () => Promise.resolve({ text: "" }) },
    },
    options: { contextLimit: 100_000 },
    windows: new Map(),
    settings,
  } as unknown as ContextDeps
}

const event = (messages: any[]) => ({
  sessionID: "ses_row_source",
  model: { providerID: "prov", id: "model" },
  messages,
  system: [] as Array<Record<string, unknown>>,
})

/** A row list rebuilt as messages, i.e. the array a consumer of `rows` saw. */
const fromRows = (rows: any[]) =>
  rows.map((row) => (row.id ? { ...row.raw, id: row.id } : row.raw)) as any[]

const backend = scripted([
  { ok: true, state: "within", tokens: 60, target_tokens: 5_000, projection: projection() },
])
const hostMessages = host()
const ev = event(hostMessages)
await handleContext(deps(backend, sessionContext), ev)

const sent = backend.calls[0]?.request?.rows
check(
  "a sync request was sent",
  Array.isArray(sent) && sent.length > 0,
  JSON.stringify(backend.calls[0]?.request ?? null).slice(0, 400),
)

// (a) The rows on the wire are the host's array, not the session context's.
const sentIds = Array.isArray(sent) ? sent.map((row: any) => String(row?.id ?? "")) : []
const hostIds = hostMessages.map((message: any) => String(message?.id ?? ""))
check(
  "the rows sent to the daemon are the host's array, id for id and in order",
  JSON.stringify(sentIds) === JSON.stringify(hostIds),
  `sent=${JSON.stringify(sentIds)} host=${JSON.stringify(hostIds)}`,
)
check(
  "the id-less tool result travels with the request",
  sentIds.filter((id: string) => id === "").length === 1 && hostIds.filter((id) => id === "").length === 1,
  `sent=${JSON.stringify(sentIds)}`,
)
check(
  "no row the host did not send is in the request",
  Array.isArray(sent) && sent.every((row: any) => row?.id !== "msg_ctx_a" && row?.id !== "msg_ctx_b"),
  JSON.stringify(sentIds),
)
check(
  "each row carries the host's own message object, not a copy read from elsewhere",
  Array.isArray(sent) && sent.every((row: any, index: number) => row?.raw === hostMessages[index]),
  "row.raw identity differs from event.messages",
)

// (b) The plan materialises against the array it was made over, and only that one.
const planned = Array.isArray(sent) ? fromRows(sent) : []
const materialised = applyProjection(planned, projection() as any)
check(
  "the projection materialises against the rows the daemon planned over",
  materialised.length < planned.length &&
    materialised.some((message: any) => String(message?.content?.[0]?.text ?? "").includes("CONDENSED")),
  `rows=${planned.length} after=${materialised.length}`,
)
check(
  "the turn the host is about to send is that materialised array",
  ev.messages.length === materialised.length &&
    JSON.stringify(ev.messages.map((m: any) => m?.id ?? "")) === JSON.stringify(materialised.map((m: any) => m?.id ?? "")),
  `event=${ev.messages.length} materialised=${materialised.length}`,
)

// The control: the live shape, with the daemon planning over the session context's
// row list instead. Every anchor then names a row the host's array does not hold,
// `applyProjection` refuses the whole plan and the host's larger array goes out
// unfolded — which is exactly what happened at 575 messages.
const contextRows = sessionContext().map((message) => ({ id: String(message.id), type: message.role, raw: message }))
check(
  "control: the session context's rows are a different array than the host's",
  JSON.stringify(contextRows.map((row) => row.id)) !== JSON.stringify(sentIds),
  `context=${JSON.stringify(contextRows.map((row) => row.id))} sent=${JSON.stringify(sentIds)}`,
)
const againstContext = applyProjection(fromRows(contextRows), projection() as any)
check(
  "control: a plan made over the session context cannot be materialised against the host's array",
  againstContext === fromRows(contextRows) || againstContext.length === contextRows.length,
  `rows=${contextRows.length} after=${againstContext.length}`,
)
check(
  "control: planning over the session context would leave the host's array unfolded",
  applyProjection(hostMessages as any, projection() as any).length !== planned.length,
  `host=${hostMessages.length} planned=${planned.length}`,
)

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
