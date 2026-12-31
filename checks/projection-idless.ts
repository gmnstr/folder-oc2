// A marker that covers a tool-call's owner must also withhold the id-less tool
// result that carries that call. Before this check, `applyProjection` rebuilt
// the request from the projection entries and then re-inserted every id-less
// message, so a 513k request stayed 513k even though the daemon had offered a
// 12-entry projection. Run: bun checks/projection-idless.ts
import { applyProjection } from "../plugin/projection.ts"

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  if (ok) console.log(`ok   ${name}`)
  else {
    console.log(`FAIL ${name}${detail ? ` ${detail}` : ""}`)
    failures += 1
  }
}

const text = (value: string) => [{ type: "text", text: value }]

const host = () => [
  { id: "msg_h0", role: "user", content: text("the older turn") },
  {
    id: "msg_h1",
    role: "assistant",
    content: [
      { type: "tool-call", id: "call_9", name: "read", input: { file: "big.txt" } },
    ],
  },
  // The lowered tool result: no message id, only the call id.
  {
    role: "tool",
    content: [{ type: "tool-result", id: "call_9", output: "a very large result" }],
  },
  { id: "msg_h2", role: "user", content: text("the current turn") },
]

const covered = () => [
  { kind: "summary", block: 1, text: "CONDENSED", at: "msg_h0", covers: ["msg_h0", "msg_h1"] },
  { kind: "message", id: "msg_h2" },
]

const out = applyProjection(host() as any, covered() as any)
check(
  "the summary materialises",
  out.length < host().length && out.some((m: any) => String(m?.content?.[0]?.text ?? "").includes("CONDENSED")),
  `length=${out.length}`,
)
check(
  "the id-less tool result is withheld with its covered owner",
  out.length === 2 && !out.some((m: any) => m?.role === "tool"),
  `length=${out.length} roles=${JSON.stringify(out.map((m: any) => m?.role))}`,
)

// If the owner is not covered, the result is stranded and the whole projection
// must be refused rather than silently dropping a tool result.
const uncovered = applyProjection(host() as any, [
  { kind: "summary", block: 2, text: "CONDENSED", at: "msg_h0", covers: ["msg_h0"] },
  { kind: "message", id: "msg_h2" },
] as any)
check(
  "an id-less result whose owner is not covered is not silently dropped",
  uncovered.length === host().length && uncovered.some((m: any) => m?.role === "tool"),
  `length=${uncovered.length}`,
)

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
