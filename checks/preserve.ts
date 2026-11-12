// Preservation checks for the projection in `plugin/index.ts`.
//
// Run: bun checks/preserve.ts
//
// The projection names rows, so a message is model input only when the daemon
// asked for it — that is the point of the change, and it is what lets a summary
// stand where its rows stood instead of at the head of the request. What must
// still hold is that an id-less row (a checkpoint, a step-limit notice, a tool
// result the host appended) is placed by position rather than lost, and that a
// tool result whose call did not survive is never handed to the provider.

// What the projection must preserve, typed against the module it checks rather
// than against a hand-written shape — the cast this file used to carry described
// `applyProjection` more loosely than it is declared, which is what made the
// instrument drift from the code it measures.
import type { Message } from "../plugin/projection.ts"

const stub = Bun.plugin({
  name: "stub-opencode-plugin",
  setup(build) {
    build.module("@opencode/plugin", () => ({
      loader: "object",
      exports: { Plugin: { define: (spec: unknown) => spec } },
    }))
  },
})

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const { applyProjection } = await import("../plugin/index.ts")

// One assistant row with a tool call, its result, then the messages the harness
// appends around persisted rows.
const messages: Message[] = [
  { id: "msg_user", role: "user", content: [{ type: "text", text: "read the file" }] },
  {
    id: "msg_assistant",
    role: "assistant",
    content: [
      { type: "text", text: "I will read it" },
      { type: "tool-call", id: "call_kept_by_drop", name: "read", input: {} },
    ],
  },
  { role: "tool", content: [{ type: "tool-result", id: "call_kept_by_drop", result: "contents" }] },
  { role: "system", content: [{ type: "text", text: "checkpoint: 2 of 7 steps" }] },
  { role: "user", content: [{ type: "text", text: "step limit reached" }] },
  { id: "msg_tail", role: "assistant", content: [{ type: "text", text: "done" }] },
  { role: "tool", content: [{ type: "tool-result", id: "call_unknown", result: "other" }] },
]

// The daemon folded the assistant row into a summary and named the rows it keeps.
// Id-less rows are not nameable, so the shim carries them in the place they
// arrived in — that is the only honest position for a message nothing attributed.
const kept = applyProjection(messages, [
  { kind: "message", id: "msg_user" },
  { kind: "summary", block: 1, text: "I will read it", at: "msg_assistant", covers: ["msg_assistant"] },
  { kind: "message", id: "msg_tail" },
])
const has = (predicate: (message: Message) => boolean) => kept.some(predicate)
const textOf = (message: Message) =>
  (message.content ?? []).map((part) => String(part.text ?? "")).join(" ")
const shape = kept.map((message) => message.id ?? (message.role === "tool" ? "tool" : textOf(message)))

check("the summarised row goes", !has((m) => m.id === "msg_assistant"))
check("an unrelated row stays", has((m) => m.id === "msg_user") && has((m) => m.id === "msg_tail"))
check(
  "the tool result of the summarised row goes with it",
  !kept.some((m) => m.role === "tool" && (m.content ?? []).some((p) => p.id === "call_kept_by_drop")),
)
check(
  "a checkpoint keeps its place",
  has((m) => m.role === "system" && textOf(m).includes("checkpoint")),
)
check("a step-limit notice keeps its place", has((m) => textOf(m).includes("step limit reached")))
check(
  "a tool result with an unknown call id survives",
  kept.some((m) => m.role === "tool" && (m.content ?? []).some((p) => p.id === "call_unknown")),
)
check(
  "the order is the projection's order",
  shape[0] === "msg_user" &&
    shape[1] === "I will read it" &&
    shape[2] === "checkpoint: 2 of 7 steps" &&
    shape[3] === "step limit reached" &&
    shape[4] === "msg_tail" &&
    shape[5] === "tool",
  JSON.stringify(shape),
)

const untouched = applyProjection(
  messages,
  messages
    .filter((message) => message.id)
    .map((message) => ({ kind: "message" as const, id: String(message.id) })),
)
check("naming every row keeps every message", untouched.length === messages.length, `kept=${untouched.length}`)
check(
  "the unnamed rows are carried in their places",
  untouched.every((message, index) => message === messages[index]),
)

const all = applyProjection(messages, [
  {
    kind: "summary",
    block: 1,
    text: "EVERYTHING",
    at: String(messages.find((m) => m.id)?.id),
    covers: messages.filter((m) => m.id).map((m) => String(m.id)),
  },
])
check("a summary of everything comes first", all[0] !== undefined && textOf(all[0]).includes("EVERYTHING"))
check(
  "the id-less rows a summary cannot name are still carried",
  all.length === 4 && has((m) => textOf(m).includes("checkpoint")),
  `kept=${all.length}`,
)

// A projection that keeps a tool result while removing the row that made the
// call, without any summary standing for that row, cannot be served: dropping the
// result would change the input on a guess. The request goes out as it arrived.
const wouldOrphan = applyProjection(messages, [
  { kind: "message", id: "msg_user" },
  { kind: "message", id: "msg_tail" },
])
check(
  "a projection that would orphan a tool result is refused whole",
  wouldOrphan.length === messages.length && wouldOrphan.every((message, index) => message === messages[index]),
  `kept=${wouldOrphan.length}`,
)

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
