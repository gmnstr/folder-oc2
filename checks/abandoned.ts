// Exercise the actual shim against the daemon after failed summary generation.
Bun.plugin({
  name: "stub-opencode-plugin",
  setup(build) {
    build.module("@opencode/plugin", () => ({ loader: "object", exports: { Plugin: { define: (x: unknown) => x } } }))
  },
})

import { mkdtempSync, rmSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"
const { Backend, handleContext } = await import("../plugin/index.ts")
const dir = mkdtempSync(join(tmpdir(), "acp-abandoned-"))
const backend = new Backend(`${import.meta.dir}/../project/target/debug/acp-oc2d`, dir)
const rows = Array.from({ length: 12 }, (_, i) => ({
  id: `msg_${i}`, type: "user", text: `turn ${i}: ${"context ".repeat(120)}`,
}))
const wireRows = rows.map(row => ({ id: row.id, type: row.type, raw: row }))
const oldError = console.error
let failures = 0
function check(name: string, ok: boolean) {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}`)
  if (!ok) failures++
}
try {
  console.error = () => {}
  const held = await backend.call({ op: "sync", session: "ses_valid_pending", limit: 1000, rows: wireRows }, 10000)
  check("a valid pending proposal is created", Boolean(held.fold))
  for (const mode of ["timeout", "reject", "empty"] as const) {
    let proposed = 0
    for (let i = 0; i < 32; i++) {
      const sessionID = `ses_${mode}_${i}`
      const event = { sessionID, model: {}, messages: [] }
      await handleContext({
        backend: { call: async (request, timeout) => {
          const reply = await backend.call(request, timeout)
          if ((request as any).op === "sync" && reply.fold) proposed++
          return reply
        } },
        ctx: {
          session: { context: async () => rows },
          generate: { text: () => mode === "timeout" ? new Promise(() => {}) : mode === "reject" ? Promise.reject(new Error("model failed")) : Promise.resolve({ text: "  " }) },
        },
        options: { contextLimit: 1000 }, windows: new Map(), summaryTimeoutMs: 1,
      }, event)
    }
    const admitted = await backend.call({ op: "sync", session: `ses_admit_${mode}`, limit: 1000, rows: wireRows.slice(0, 2) }, 10000)
    check(`${mode}: 32 proposals abandoned and another session admitted`, proposed === 32 && admitted.op === "ok")
  }
  const committed = await backend.call({ op: "commit", session: "ses_valid_pending", fold: held.fold?.id, summary: "A valid summary" }, 10000)
  check("unrelated valid pending proposal still commits", committed.op === "ok" && committed.accept === "committed")
  const old = await backend.call({ op: "sync", session: "ses_stale", limit: 1000, rows: wireRows }, 10000)
  await backend.call({ op: "abandon", session: "ses_stale", fold: old.fold?.id }, 10000)
  const newer = await backend.call({ op: "sync", session: "ses_stale", limit: 1000, rows: wireRows }, 10000)
  let rejected = false
  try { await backend.call({ op: "commit", session: "ses_stale", fold: old.fold?.id, summary: "stale" }, 10000) }
  catch (error) { rejected = String(error).includes("stale_fold") }
  check("a late commit cannot consume a replacement proposal", rejected && old.fold?.id !== newer.fold?.id)
  const fresh = await backend.call({ op: "commit", session: "ses_stale", fold: newer.fold?.id, summary: "fresh" }, 10000)
  check("the replacement proposal remains committable", fresh.accept === "committed")
} finally {
  console.error = oldError
  backend.stop()
  rmSync(dir, { recursive: true, force: true })
}
console.log(failures ? `FAIL (${failures})` : "PASS")
process.exit(failures ? 1 : 0)
