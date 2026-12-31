// Real registered tool and daemon-shaped replies, with a host-sized output limit.
import { expand, registerRetrieval } from "../plugin/retrieval.ts"

let payload = "😀".repeat(14000) + "\n".repeat(1200) + "tail"
const original = payload
const specs: any[] = []
const ctx = { tool: { transform: async (fn: any) => fn({ list: () => [], add: (s: any) => specs.push(s) }) } }
await registerRetrieval(ctx, { timeoutMs: 1000, backend: { call: async () => ({ items: [{ handle: "row:1", text: payload }], page: 1, pages: 1 }) } })
const tool = specs.find((s) => s.name === "fold_expand")
if (!tool) throw new Error("tool not registered")
const run = (input: object) => tool.execute(input, { sessionID: "test" })
const full = await expand({ session: "test", timeoutMs: 1000, backend: { call: async () => ({ items: [{ handle: "row:1", text: original }], page: 1, pages: 1 }) } }, "row:1", "full")
if (!full.ok) throw new Error("baseline expansion failed")
let answer = await run({ handle: "row:1", depth: "full" })
const digest = answer.structured.digest
const count = answer.structured.parts
if (!(count > 1)) throw new Error("oversized expansion not split")
let joined = ""
for (let part = 1; part <= count; part++) {
  if (part > 1) answer = await run({ handle: "row:1", depth: "full", part, digest })
  const text = answer.content[0].text as string
  if (Buffer.byteLength(text) >= 51200 || text.split("\n").length >= 2000) throw new Error("host output limit exceeded")
  const marker = text.lastIndexOf("\n\n[Expansion part ")
  if (marker < 0) throw new Error("continuation missing")
  const start = text.indexOf("\n\n")
  if (start < 0) throw new Error("part heading missing")
  joined += text.slice(start + 2, marker)
}
if (joined !== full.text) throw new Error("page not recovered exactly")
const outOfRange = await run({ handle: "row:1", depth: "full", part: count + 1, digest })
if (!outOfRange.content[0].text.includes("Invalid expansion part")) throw new Error("unchanged page must reject invalid part")
payload += "changed"
const changed = await run({ handle: "row:1", depth: "full", part: 2, digest })
if (!changed.content[0].text.includes("changed or digest missing")) throw new Error("changed page not rejected")
const missing = await run({ handle: "row:1", depth: "full", part: 2 })
if (!missing.content[0].text.includes("changed or digest missing")) throw new Error("missing digest not rejected")
payload = "shorter page after a fold"
const shrunk = await run({ handle: "row:1", depth: "full", part: count, digest })
if (!shrunk.content[0].text.includes("changed or digest missing")) throw new Error("shrunk page should report changed digest, not invalid part")
console.log(`PASS ${count} bounded parts, exact payload and stale/missing digest controls`)
