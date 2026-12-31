// The staged handoff state machine, checked on its own.
//
//   bun checks/handoff-state.ts      (pure: no daemon, no OpenCode runtime, no clock)
//
// The machine decides when a conversation may keep sending its old projection while a
// background request primes the new one. Each rule below is one way a hold could let a
// request see a projection the provider has not cached, or let a hold outlive its cap.
// A stale, foreign or reused ticket must change nothing, and a prime that settles after
// its hold ended must not switch anything.

import { HOLD_REQUEST_CAP, SESSION_CAP, available, commonPrefixBytes, createHandoff, primeBodyMatches } from "../plugin/handoff.ts"
import type { Anchor, Facts, Ticket } from "../plugin/handoff.ts"
import type { ProjectionEntry } from "../plugin/projection.ts"

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const rows = (n: number) => Array.from({ length: n }, (_, i) => `row-${i}`)
const entries = (n: number): ProjectionEntry[] => rows(n).map((id) => ({ kind: "message", id }))

const anchor: Anchor = {
  rowIds: rows(3),
  model: "provider/model-a",
  agent: "build",
  systemDigest: "sys-1",
  toolsDigest: "tools-1",
}

/** Facts for a request whose rows extend the anchor's, with nothing else changed. */
function facts(over: Partial<Facts> = {}): Facts {
  return { ...anchor, rowIds: rows(3), forked: false, oldFits: true, ...over }
}

/** Facts for a request after one more row was appended. */
function appended(n = 1): Facts {
  return facts({ rowIds: rows(3 + n) })
}

const NEW_ENTRIES = entries(4)
const route = { kind: "http", observed: "http.request" } as const

function begin(h: ReturnType<typeof createHandoff>, session: string, over: Partial<Facts> = {}) {
  return h.begin(session, { anchor, newEntries: NEW_ENTRIES, facts: facts(over) })
}

function ticketOf(result: ReturnType<typeof begin>): Ticket {
  if (!result.ok) throw new Error(`begin refused: ${result.code}`)
  return result.ticket
}

// 1. The hold answers "old" while it stands and the rows only grow, then "new" with the reason.
{
  const h = createHandoff()
  const t = ticketOf(begin(h, "s1"))
  check("a fresh hold is still holding before any prime", h.stats("s1").state === "holding")
  const d = h.project("s1", appended())
  check("holding answers old with the reason holding", d.use === "old" && d.reason === "holding", JSON.stringify(d))
  h.primeStarted("s1", t)
  const p = h.project("s1", appended())
  check("priming answers old with the reason priming", p.use === "old" && p.reason === "priming", JSON.stringify(p))
}

// 2. A successful prime ends the hold: the next request switches, and only once.
{
  const h = createHandoff()
  const t = ticketOf(begin(h, "s2"))
  check("primeStarted accepts the issued ticket", h.primeStarted("s2", t).ok === true)
  check("primeSettled accepts the running ticket", h.primeSettled("s2", t, { ok: true, cachedTokens: 812 }).ok === true)
  const d = h.project("s2", appended())
  check("priming success switches to new with reason primed", d.use === "new" && d.reason === "primed", JSON.stringify(d))
  check("after the switch the session is idle", h.stats("s2").state === "idle")
  const after = h.project("s2", appended())
  check("a later request with no hold is new and idle", after.use === "new" && after.reason === "idle", JSON.stringify(after))
  const st = h.stats("s2")
  check("stats record primed and cached tokens", st.primed === true && st.cachedTokens === 812 && st.endReason === "primed", JSON.stringify(st))
}

// 3. A failed prime ends the hold at once and is not retried.
{
  const h = createHandoff()
  const t = ticketOf(begin(h, "s3"))
  h.primeStarted("s3", t)
  h.primeSettled("s3", t, { ok: false, cachedTokens: 0 })
  const d = h.project("s3", appended())
  check("a failed prime switches to new with reason prime-failed", d.use === "new" && d.reason === "prime-failed", JSON.stringify(d))
  const again = h.primeStarted("s3", t)
  check("a failed prime's ticket cannot start again", again.ok === false)
  check("a failed prime is not primed in stats", h.stats("s3").primed === false)
}

// 4. The cap is exact: 24 held requests answer old, the 25th answers new with reason cap.
{
  const h = createHandoff()
  begin(h, "s4")
  let oldCount = 0
  let decision = h.project("s4", appended())
  while (decision.use === "old" && oldCount < 100) {
    oldCount++
    decision = h.project("s4", appended())
  }
  check(`exactly HOLD_REQUEST_CAP (${HOLD_REQUEST_CAP}) requests are held`, HOLD_REQUEST_CAP === 24 && oldCount === HOLD_REQUEST_CAP, `held=${oldCount}`)
  check("the request after the cap switches with reason cap", decision.use === "new" && decision.reason === "cap", JSON.stringify(decision))
  check("the held count in stats is the cap", h.stats("s4").held === HOLD_REQUEST_CAP)
}

// 5. A second fold during a hold keeps the count: holds cannot chain past the cap.
{
  const h = createHandoff()
  begin(h, "s5")
  for (let i = 0; i < 20; i++) h.project("s5", appended())
  const retargeted = h.begin("s5", { anchor, newEntries: entries(5), facts: appended() })
  check("a second fold during a hold is accepted", retargeted.ok === true)
  let held = 0
  let decision = h.project("s5", appended())
  while (decision.use === "old" && held < 100) {
    held++
    decision = h.project("s5", appended())
  }
  check("the count carries across a retarget: 4 more held, then cap", held === 4 && decision.reason === "cap", `held=${held} reason=${decision.reason}`)
}

// 6. A retarget voids the running ticket: its prime cannot settle or switch anything.
{
  const h = createHandoff()
  const first = ticketOf(begin(h, "s6"))
  h.primeStarted("s6", first)
  const second = ticketOf(h.begin("s6", { anchor, newEntries: entries(5), facts: appended() }))
  check("the retarget returns a new ticket", second !== first)
  check("the voided running ticket cannot settle", h.primeSettled("s6", first, { ok: true, cachedTokens: 9 }).ok === false)
  check("the hold is back to holding after the retarget", h.stats("s6").state === "holding")
  check("the voided ticket is not counted as primed", h.stats("s6").primed === false)
  check("the new ticket carries the new target", second.target.length === 5)
  check("the new ticket can start", h.primeStarted("s6", second).ok === true)
  check("the new ticket can settle", h.primeSettled("s6", second, { ok: true, cachedTokens: 40 }).ok === true)
}

// 7. A ticket from an earlier hold is stale and changes nothing.
{
  const h = createHandoff()
  const old = ticketOf(begin(h, "s7"))
  h.primeStarted("s7", old)
  h.primeSettled("s7", old, { ok: true, cachedTokens: 1 })
  h.project("s7", appended()) // the hold ends and is dropped
  const fresh = ticketOf(begin(h, "s7"))
  check("a stale ticket from an earlier hold is refused", h.primeStarted("s7", old).ok === false)
  check("the stale ticket left the new hold holding", h.stats("s7").state === "holding")
  check("the fresh ticket still starts", h.primeStarted("s7", fresh).ok === true)
}

// 8. A ticket is good once: a second start or settle of the same ticket is refused.
{
  const h = createHandoff()
  const t = ticketOf(begin(h, "s8"))
  check("the first start succeeds", h.primeStarted("s8", t).ok === true)
  const reuse = h.primeStarted("s8", t)
  check("a reused ticket cannot start again", reuse.ok === false && reuse.code === "reused", JSON.stringify(reuse))
  h.primeSettled("s8", t, { ok: true, cachedTokens: 5 })
  const resettle = h.primeSettled("s8", t, { ok: true, cachedTokens: 5 })
  check("a settled ticket cannot settle again", resettle.ok === false)
}

// 9. A copy of a ticket with matching fields is a foreign object and is refused.
{
  const h = createHandoff()
  const t = ticketOf(begin(h, "s9"))
  const copy: Ticket = { session: t.session, target: t.target, rows: t.rows }
  check("a copy of the issued ticket is refused", h.primeStarted("s9", copy).ok === false)
  check("the real ticket still starts after the refused copy", h.primeStarted("s9", t).ok === true)
}

// 10. A ticket issued for one session is foreign to another.
{
  const h = createHandoff()
  const a = ticketOf(begin(h, "a"))
  ticketOf(begin(h, "b"))
  const r = h.primeStarted("b", a)
  check("a ticket from session a is foreign to session b", r.ok === false && r.code === "foreign", JSON.stringify(r))
  check("session b is unchanged by the foreign ticket", h.stats("b").state === "holding")
  check("session a's ticket still starts on a", h.primeStarted("a", a).ok === true)
}

// 11. Two sessions keep independent holds: ending one does not touch the other.
{
  const h = createHandoff()
  const t1 = ticketOf(begin(h, "one"))
  begin(h, "two")
  h.primeStarted("one", t1)
  h.primeSettled("one", t1, { ok: true, cachedTokens: 3 })
  h.project("one", appended())
  check("session one switched", h.stats("one").endReason === "primed")
  check("session two still holds", h.stats("two").state === "holding" && h.project("two", appended()).use === "old")
}

// 12. A prime that settles after the hold ended is refused and switches nothing.
{
  const h = createHandoff()
  const t = ticketOf(begin(h, "s12"))
  h.primeStarted("s12", t)
  const broke = h.project("s12", facts({ rowIds: ["row-9", "row-0", "row-1", "row-2"] }))
  check("a reordered row ends the priming hold with rows-changed", broke.use === "new" && broke.reason === "rows-changed", JSON.stringify(broke))
  const late = h.primeSettled("s12", t, { ok: true, cachedTokens: 99 })
  check("a prime that settles after the hold ended is refused", late.ok === false)
  check("the late prime did not mark the session primed", h.stats("s12").primed === false)
  check("the next request after the late prime is still new", h.project("s12", appended()).use === "new")
}

// 13. Each contradicting fact ends the hold with its own reason.
{
  const cases: Array<[string, Partial<Facts>, string]> = [
    ["forked", { forked: true }, "forked"],
    ["model changed", { model: "provider/model-b" }, "model-changed"],
    ["agent changed", { agent: "plan" }, "agent-changed"],
    ["system prompt changed", { systemDigest: "sys-2" }, "system-changed"],
    ["tools changed", { toolsDigest: "tools-2" }, "tools-changed"],
    ["rows reverted", { rowIds: rows(2) }, "rows-changed"],
    ["row edited in the middle", { rowIds: ["row-0", "row-x", "row-2", "row-3"] }, "rows-changed"],
    ["old projection no longer fits", { oldFits: false }, "old-no-longer-fits"],
  ]
  for (const [label, over, code] of cases) {
    const h = createHandoff()
    begin(h, "s13")
    const d = h.project("s13", facts(over))
    check(`${label} switches with reason ${code}`, d.use === "new" && d.reason === code, JSON.stringify(d))
  }
}

// 14. Rows that only grow keep the hold, including growth past the anchor by many rows.
{
  const h = createHandoff()
  begin(h, "s14")
  const d = h.project("s14", appended(10))
  check("appended rows keep the hold", d.use === "old")
}

// 15. A begin that already contradicts its facts is refused with the reason, and opens nothing.
{
  const h = createHandoff()
  const refused = h.begin("s15", { anchor, newEntries: NEW_ENTRIES, facts: facts({ forked: true }) })
  check("begin on a forked session is refused", refused.ok === false && refused.code === "forked", JSON.stringify(refused))
  check("a refused begin leaves the session idle", h.stats("s15").state === "idle")
  check("begin during a pending end is refused until project reads it", (() => {
    const g = createHandoff()
    const t = ticketOf(begin(g, "p"))
    g.primeStarted("p", t)
    g.primeSettled("p", t, { ok: true, cachedTokens: 1 })
    const r = g.begin("p", { anchor, newEntries: NEW_ENTRIES, facts: appended() })
    return r.ok === false && r.code === "pending-end"
  })())
}

// 16. forget drops a session: its ticket is stale and its next request is new.
{
  const h = createHandoff()
  const t = ticketOf(begin(h, "s16"))
  h.forget("s16")
  check("a forgotten session's ticket is stale", h.primeStarted("s16", t).ok === false)
  check("a forgotten session answers new", h.project("s16", appended()).use === "new")
  check("a forgotten session reports idle stats", h.stats("s16").state === "idle" && h.stats("s16").held === 0)
}

// 17. The session bound: the 33rd session evicts the least recently used one.
{
  const h = createHandoff()
  for (let i = 0; i < SESSION_CAP; i++) begin(h, `bound-${i}`)
  h.project("bound-0", appended()) // touch the oldest so bound-1 is now the least recent
  begin(h, "bound-extra")
  check("the least recently used session is forgotten", h.stats("bound-1").state === "idle" && h.stats("bound-1").endReason === null)
  check("the touched session keeps its hold", h.stats("bound-0").state === "holding")
  check("the newest session keeps its hold", h.stats("bound-extra").state === "holding")
  check(`SESSION_CAP is ${SESSION_CAP}`, SESSION_CAP === 32)
}

// 18. An anchor that does not match its facts is refused on begin (a row-set drift between
// building the old projection and opening the hold).
{
  const h = createHandoff()
  const r = h.begin("s18", { anchor: { ...anchor, rowIds: ["x"] }, newEntries: NEW_ENTRIES, facts: facts() })
  check("an anchor whose rows are not a prefix of the facts is refused", r.ok === false && r.code === "rows-changed", JSON.stringify(r))
}

// 19. Route gate: only an HTTP route the http.request hook observed may take a hold.
{
  check("an observed HTTP route is available when enabled", available({ route, enabled: true }) === true)
  check("a disabled handoff is never available", available({ route, enabled: false }) === false)
  check("a WebSocket route is not available", available({ route: { kind: "websocket", observed: "http.request" }, enabled: true }) === false)
  check("an unknown route is not available", available({ route: { kind: "unknown", observed: null }, enabled: true }) === false)
  check("an HTTP route not seen by the hook is not available", available({ route: { kind: "http", observed: null }, enabled: true }) === false)
}

// 20. The byte helpers.
{
  const a = new TextEncoder().encode("prefix-and-the-rest")
  const b = new TextEncoder().encode("prefix-and-other")
  check("commonPrefixBytes finds the shared prefix", commonPrefixBytes(a, b) === "prefix-and-".length, `n=${commonPrefixBytes(a, b)}`)
  check("commonPrefixBytes of equal bytes is the length", commonPrefixBytes(a, a) === a.length)
  check("commonPrefixBytes with an empty side is zero", commonPrefixBytes(a, new Uint8Array()) === 0)
  check("primeBodyMatches accepts a prime fully inside the foreground body at share 1", primeBodyMatches(b.subarray(0, 11), a, 1) === true)
  check("primeBodyMatches refuses a prime that diverges below the share", primeBodyMatches(b, a, 0.9) === false)
  check("primeBodyMatches refuses an empty prime body", primeBodyMatches(new Uint8Array(), a, 0.5) === false)
  check("primeBodyMatches refuses a share outside (0, 1]", primeBodyMatches(a, a, 0) === false && primeBodyMatches(a, a, 1.5) === false)
}

// 21. The cached token count is a count: a non-finite or negative value is recorded as zero.
{
  const h = createHandoff()
  const t = ticketOf(begin(h, "s21"))
  h.primeStarted("s21", t)
  h.primeSettled("s21", t, { ok: true, cachedTokens: Number.NaN })
  check("a NaN cached-token count is recorded as zero", h.stats("s21").cachedTokens === 0)
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
