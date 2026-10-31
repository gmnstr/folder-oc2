// Preservation checks for the drop list in `plugin/index.ts`.
//
// Run: bun checks/preserve.ts
//
// `applyDrop` used to inherit the fate of the row in front of it: an id-less
// message was kept only while the last id it had seen was kept. A checkpoint, a
// step-limit notice or a system message that follows a dropped row therefore
// vanished from the request — content the daemon never saw and never asked to
// remove. Preservation is the default now: an id-less message is kept unless it
// is positively attributed to a dropped row through its tool-call id.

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

const { applyDrop } = (await import("../plugin/index.ts")) as {
  applyDrop: (messages: ReadonlyArray<Record<string, any>>, drop: ReadonlySet<string>) => Record<string, any>[]
}

// One assistant row with a tool call, its result, then the messages the harness
// appends around persisted rows.
const messages = [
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

const kept = applyDrop(messages, new Set(["msg_assistant"]))
const has = (predicate: (message: Record<string, any>) => boolean) => kept.some(predicate)
const textOf = (message: Record<string, any>) =>
  (message.content ?? []).map((part: Record<string, any>) => String(part.text ?? "")).join(" ")

check("the dropped assistant row goes", !has((m) => m.id === "msg_assistant"))
check("an unrelated row stays", has((m) => m.id === "msg_user") && has((m) => m.id === "msg_tail"))
check(
  "the tool result of the dropped row goes with it",
  !kept.some((m) => m.role === "tool" && (m.content ?? []).some((p: any) => p.id === "call_kept_by_drop")),
)
check(
  "a checkpoint after a dropped row survives",
  has((m) => m.role === "system" && textOf(m).includes("checkpoint")),
)
check(
  "a step-limit notice after a dropped row survives",
  has((m) => textOf(m).includes("step limit reached")),
)
check(
  "a tool result with an unknown call id survives",
  kept.some((m) => m.role === "tool" && (m.content ?? []).some((p: any) => p.id === "call_unknown")),
)
check("no message is duplicated or reordered", kept.length === messages.length - 2, `kept=${kept.length}`)

const untouched = applyDrop(messages, new Set())
check("an empty drop list keeps every message", untouched.length === messages.length, `kept=${untouched.length}`)
check(
  "an empty drop list keeps the same objects",
  untouched.every((message, index) => message === messages[index]),
)

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
