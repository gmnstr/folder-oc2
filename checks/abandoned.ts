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
const { Backend, handleContext, rowsOf } = await import("../plugin/index.ts")
const { readSettings } = await import("../plugin/settings.ts")
import { policyFile } from "./policy.ts"
// O1/N5: one file, both sides. The numbers below are written to a policy file and
// read back, so the shim's settings object and the daemon's `--settings` argv name
// the same bytes and cannot drift apart again.
//
// The shipped policy reserves 8,192 tokens for the answer and 2,048 as margin, which
// no 480-token window can afford; its growth and benefit gates are absolute counts
// for real conversations, and twelve rows of ~1 100 characters cannot grow by 8 000
// tokens, so the daemon would answer `benefit_below_floor` and the abandonment paths
// this check exists for would never be reached. The gates are lowered here — in the
// check's own file, not in the product (O2).
const settingsPath = policyFile({
  output_reserve_floor: 0,
  admission_margin: 0,
  output_floor_tokens: 1,
  // A 480-token window needs many small folds to get under it; the shipped
  // ceiling of eight per turn is a policy for real windows, not for this one.
  max_folds_per_turn: 64,
  // F-B: the shim bounds every await with this setting, so a summary model that
  // never answers is abandoned in a millisecond instead of hanging the check.
  summariser_timeout_ms: 1,
})
const settings = await readSettings(settingsPath)
// R7: a check that spawns a daemon must bound every wait. If the whole check
// outlives this bound it prints a named FAIL and exits non-zero, so a hung child
// is a red check rather than a stalled sweep.
const WATCHDOG_MS = 120_000
const watchdog = setTimeout(() => {
  console.error(`FAIL checks/abandoned.ts exceeded its ${WATCHDOG_MS} ms bound; killing the run`)
  process.exit(1)
}, WATCHDOG_MS)
watchdog.unref?.()

const dir = mkdtempSync(join(tmpdir(), "acp-abandoned-"))
const backend = new Backend(`${import.meta.dir}/../project/target/debug/acp-oc2d`, dir, settingsPath)
const rows = Array.from({ length: 12 }, (_, i) => ({
  id: `msg_${i}`, type: "user", text: `turn ${i}: ${"context ".repeat(120)}`,
}))
const wireRows = rows.map(row => ({ id: row.id, type: row.type, raw: row }))

// The daemon's answer. `Backend.call` types it as the `Reply` union, whose third
// arm is a plain record for a verb the shim does not model — which is every
// commit reply. This check asserts on the frame the daemon wrote, so it reads
// that record and narrows each field it touches instead of assuming an arm.
type Reply = Awaited<ReturnType<typeof backend.call>>
const frame = (reply: Reply): Record<string, unknown> => reply as Record<string, unknown>
/** A field of the frame that no shim arm models: `unknown` until narrowed. */
const wireField = (reply: Reply, name: string): unknown => frame(reply)[name]
/** Whether the reply offers a fold at all. */
const hasFold = (reply: Reply): boolean => Boolean(wireField(reply, "fold"))
/** The token of the fold the reply offers, if it offers one with a string token. */
const foldToken = (reply: Reply): string | undefined => {
  const fold = wireField(reply, "fold")
  return typeof fold === "object" && fold !== null && "token" in fold && typeof fold.token === "string" ? fold.token : undefined
}
/** The row ids the projection's summary entries cover. */
const coversOf = (reply: Reply): string[] => {
  const entries = wireField(reply, "projection")
  if (!Array.isArray(entries)) return []
  return entries.flatMap((entry) => {
    if (typeof entry !== "object" || entry === null || !("covers" in entry)) return []
    return Array.isArray(entry.covers) ? entry.covers.map(String) : []
  })
}
/** A field of a request the shim hands its backend, read without assuming a shape. */
const requestFrame = (request: unknown): Record<string, unknown> =>
  typeof request === "object" && request !== null ? (request as Record<string, unknown>) : {}
const requestField = (request: unknown, name: string): unknown => requestFrame(request)[name]
const oldError = console.error
const oldInfo = console.info
const notes: string[] = []
console.info = (message?: unknown) => { notes.push(String(message)) }
let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? `  ${detail}` : ""}`)
  if (!ok) failures++
}
try {
  console.error = () => {}
  const held = await backend.call({ version: 2, verb: "sync", session: "ses_valid_pending", target_tokens: 1000, deficit: 0, rows: wireRows }, 10000)
  check("a valid pending proposal is created", hasFold(held))
  for (const mode of ["timeout", "reject", "empty"] as const) {
    let proposed = 0
    // The token each session's last sync proposed: v2's abandon names the fold it
    // abandons, so a session cannot be cleared by naming only the session.
    const pending = new Map<string, string>()
    for (let i = 0; i < 32; i++) {
      const sessionID = `ses_${mode}_${i}`
      // The hook reads the host's messages, not `ctx.session.context`: an empty
      // array is a no-op there (plugin/index.ts: `if (messages.length === 0) return`).
      const event = {
        sessionID,
        model: {},
        messages: rows.map(row => ({ id: row.id, role: "user", content: [{ type: "text", text: row.text }] })),
      }
      // F-K: the hook has no refusal channel, so a turn it cannot admit aborts
      // with a throw. This loop is about the daemon surviving abandoned proposals,
      // so the abort is caught here instead of escaping the check.
      try { await handleContext({
        backend: { call: async (request, timeout) => {
          const reply = await backend.call(request, timeout)
          // The shim speaks v2 and stamps `version` itself; the daemon answers the
          // same verb, so the request names it in `verb` and nowhere else.
          if (requestField(request, "verb") === "sync" && hasFold(reply)) {
            proposed++
            const token = foldToken(reply)
            if (token !== undefined) pending.set(String(requestField(request, "session")), token)
          }
          return reply
        } },
        ctx: {
          session: { context: async () => rows },
          generate: { text: () => mode === "timeout" ? new Promise(() => {}) : mode === "reject" ? Promise.reject(new Error("model failed")) : Promise.resolve({ text: "  " }) },
        },
        options: { contextLimit: 1000 }, windows: new Map(), settings,
      }, event) } catch (error) { if (!String(error).includes("Refusal")) throw error }
      // Leave nothing parked: this check is about abandoned proposals, so it
      // abandons what the attempt left behind. Without it, 96 sessions hold a
      // proposal each and capacity (SESSION_CAP = 32) fails closed, which is
      // exactly what checks/hardening.ts pins.
      const token = pending.get(sessionID)
      if (token !== undefined) {
        try { await backend.call({ version: 2, verb: "abandon", session: sessionID, fold: token }, 10000) } catch {}
        pending.delete(sessionID)
      }
    }
    const admitted = await backend.call({ version: 2, verb: "sync", session: `ses_admit_${mode}`, target_tokens: 1000, deficit: 0, rows: wireRows.slice(0, 2) }, 10000)
    // The hook retries a turn once after abandoning a proposal, so an attempt
    // yields two proposals: the count is a lower bound, the property is that all
    // 32 were abandoned and the daemon still admits a fresh session afterwards.
    check(`${mode}: 32 proposals abandoned and another session admitted`, proposed >= 32 && admitted.ok === true,
      `proposed=${proposed} ok=${String(admitted.ok)} notes=${notes.slice(-3).join(" | ")}`)
  }
  // Capacity is 32 resident sessions and the loop above parks more than that, so
  // the daemon reclaims the least recently used proposal; the commit below is
  // therefore made against a proposal this session holds now, and still proves
  // that a session's fold is not cleared by other sessions' abandonment.
  const renewed = await backend.call({ version: 2, verb: "sync", session: "ses_valid_pending", target_tokens: 1000, deficit: 0, rows: wireRows }, 10000)
  const committed = await backend.call({ version: 2, verb: "commit", session: "ses_valid_pending", fold: foldToken(renewed), summary: "A valid summary" }, 10000)
  check("unrelated valid pending proposal still commits", committed.ok === true && wireField(committed, "accept") === "committed")
  const old = await backend.call({ version: 2, verb: "sync", session: "ses_stale", target_tokens: 1000, deficit: 0, rows: wireRows }, 10000)
  await backend.call({ version: 2, verb: "abandon", session: "ses_stale", fold: foldToken(old) }, 10000)
  const newer = await backend.call({ version: 2, verb: "sync", session: "ses_stale", target_tokens: 1000, deficit: 0, rows: wireRows }, 10000)
  let rejected = false
  try { await backend.call({ version: 2, verb: "commit", session: "ses_stale", fold: foldToken(old), summary: "stale" }, 10000) }
  catch (error) { rejected = String(error).includes("stale_fold") }
  check("a late commit cannot consume a replacement proposal", rejected && foldToken(old) !== foldToken(newer))
  const fresh = await backend.call({ version: 2, verb: "commit", session: "ses_stale", fold: foldToken(newer), summary: "fresh" }, 10000)
  check("the replacement proposal remains committable", wireField(fresh, "accept") === "committed")

  // The committed projection when only `generate.text` fails. A model failure is
  // not a reason to dispatch the host's raw array: the store already holds a block
  // whose summary stands in for rows that are no longer sent, and the reply to the
  // sync describes exactly that request.
  // Window and rows enlarged together. A fold inside the pressure band must replace
  // at least PRESSURE_FLOOR_TOKENS (1024, project/src/main.rs:118), which no 480-token
  // window can ever release; 14 rows of ~275 tokens against a 1600-token target put
  // the history over the band with a fold worth more than the floor.
  const sized = (i: number) => `turn ${i}: ${"context ".repeat(120)}`
  const projectionRows = Array.from({ length: 14 }, (_, i) => ({
    id: `msg_${String(i).padStart(3, "0")}`,
    type: "user",
    text: sized(i),
  }))
  const projectionWire = projectionRows.map(row => ({ id: row.id, type: row.type, raw: row }))
  const asMessages = (list: typeof projectionRows) =>
    list.map(row => ({ id: row.id, role: "user", content: [{ type: "text", text: row.text }] }))
  // The two modes need different amounts of history. A model is only asked when a
  // fold is offered, and the first summary leaves a projection that fits at the
  // failure size — so the success run carries enough rows that a second fold is
  // still offered after the first one is committed. Otherwise the second mode
  // would assert that a model which is never called answered.
  for (const mode of ["failure", "success"] as const) {
    const sessionID = `ses_model_${mode}`
    // The first fold is committed on this history in both modes. The success run
    // then asks the hook about a longer turn, so the summary that was just
    // committed leaves a projection that is still over the window — otherwise the
    // second fold could not be offered and the claim would assert that a model
    // which is never asked answered.
    const rows = projectionRows
    // The daemon keys a committed block to the row content it recorded at commit
    // time: a later request that carries the same ids with a different `raw`
    // representation is a changed history, so the block is not projected (measured
    // in evidence/row-shape-and-host-config-2026-11-12/ with three commit/re-sync pairs —
    // text rows re-sent as content parts are not projected, the same shape twice is).
    // The host sends message objects, so the rows the hook puts on the wire for this
    // history are `rowsOf(asMessages(...))`; the seeded fold must be committed over
    // exactly that representation or the check would test a shape no host produces.
    const wire = rowsOf(asMessages(rows))
    const seeded = await backend.call({ version: 2, verb: "sync", session: sessionID, target_tokens: 3000, deficit: 0, rows: wire }, 10000)
    check(`${mode}: a block is offered before the model is asked`, hasFold(seeded))
    const first = await backend.call({ version: 2, verb: "commit", session: sessionID, fold: foldToken(seeded), summary: "FIRST-BLOCK" }, 10000)
    check(`${mode}: and the first summary is committed`, wireField(first, "accept") === "committed")
    const callRows = mode === "failure" ? rows : [...rows, ...Array.from({ length: 24 }, (_, i) => ({
      id: `msg_${String(i + 14).padStart(3, "0")}`,
      type: "user",
      text: sized(i + 14),
    }))]
    const callWire = rowsOf(asMessages(callRows))
    const covers = coversOf(first)
    const event: any = { sessionID, model: {}, messages: asMessages(callRows) }
    if (mode === "success") {
      const probe = await backend.call({ version: 2, verb: "sync", session: sessionID, target_tokens: 3000, deficit: 0, rows: callWire }, 10000)
      check(
        "success: the daemon still offers a fold for the hook's turn",
        hasFold(probe),
        // `budget.ceiling` is one of the v1 reply fields PROTOCOL-V2.md:92 removes;
        // v2 reports the same fact as `state`, measured against the ceiling the
        // daemon derives from the target the request names — so the diagnostic
        // prints the state and the target it was judged against.
        `tokens=${String(wireField(probe, "tokens"))} fold=${foldToken(probe) ?? "null"} state=${String(wireField(probe, "state"))} target=3000`,
      )
    }
    let threw: string | null = null
    try {
      await handleContext({
        backend: { call: async (request, timeout) => backend.call(request, timeout) },
        ctx: {
          session: { context: async () => callRows },
          generate: {
            text: () =>
              mode === "failure"
                ? Promise.reject(new Error("model failed"))
                : Promise.resolve({ text: "SECOND-BLOCK" }),
          },
        },
        options: { contextLimit: 3000, stateDir: dir },
        windows: new Map(),
        settings,
      }, event)
    } catch (error) {
      threw = String(error)
    }
    const sent = (event.messages as any[])
      .map(message => String(((message?.content ?? []) as any[]).map((part: any) => part?.text ?? "").join("")))
      .join("\n")
    const sentIds = new Set((event.messages as any[]).map(message => String(message?.id ?? "")))
    if (mode === "failure") {
      check("a summary model that fails does not drop the turn", threw === null)
      check("and the committed summary is what is dispatched", sent.includes("FIRST-BLOCK"))
      check(
        "and no row that summary covers is sent",
        covers.length > 0 && covers.every(id => !sentIds.has(id)),
        `covers=${covers.join(",")}`,
      )
      check("and the rows it did not cover are still there", sentIds.has(callRows[callRows.length - 1].id))
    } else {
      check(
        "a summary model that answers commits the fold",
        threw === null && sent.includes("SECOND-BLOCK"),
        `threw=${threw} first=${sent.includes("FIRST-BLOCK")} second=${sent.includes("SECOND-BLOCK")} notes=${notes.join(" | ")}`,
      )
      // A second fold may take the first block into itself — the newer summary then
      // stands alone — so what is asserted is the order, not the survival: whichever
      // of the two summaries is present, the older one never stands after the newer.
      const firstAt = sent.indexOf("FIRST-BLOCK")
      const secondAt = sent.indexOf("SECOND-BLOCK")
      check(
        "and the summary it replaced is never behind it",
        secondAt >= 0 && (firstAt < 0 || firstAt < secondAt),
        `first=${firstAt} second=${secondAt}`,
      )
    }
  }
} finally {
  console.error = oldError
  console.info = oldInfo
  backend.stop()
  rmSync(dir, { recursive: true, force: true })
}
console.log(failures ? `FAIL (${failures})` : "PASS")
process.exit(failures ? 1 : 0)
