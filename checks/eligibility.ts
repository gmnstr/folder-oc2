// Event-driven checkpoint eligibility, and the break-even lifetime floor it is
// gated by.
//
// Run: bun checks/eligibility.ts   (needs a built project/target/debug/acp-oc2d)
//
// What this check measures, in the daemon's own terms:
//
//   * A work seam (a checkpoint, or a ledger revision) makes a fold *due* without
//     making the budget *full*. `pressure_reached` is
//     `capacity_reached(tokens) || seam_reached()`, so the `seam` leg below folds
//     at 5217 tokens in a 16000-token window where `capacity_reached` is false —
//     the seam alone is what summoned the proposal.
//
//   * Whether a due fold is worth *taking* is a money question, answered against
//     the generalized break-even lifetime
//
//         L* = ((S + T_tail) / (R - S)) * ((p_w - p_c) / p_c)
//
//     where R is the projection the turn is holding, S the tokens the fold
//     releases, T_tail the tail the fold protects, and p_w / p_c the write and
//     cached-read prices of the route the caller states. The daemon never
//     divides: it cross-multiplies in u128 and admits when
//     `L * (R - S) * p_c >= (S + T_tail) * (p_w - p_c)`. That is why an `R <= S`
//     case is ineligible without a division by zero — the left side is zero.
//     Note the shape of that branch is NOT reachable through the wire: `fold_bound`
//     (project/src/main.rs:10388) keeps `S < R` for every leaf fold, so the
//     wire-visible ineligibility cases are "lifetime too short" and "no surcharge".
//     The zero-denominator branch is covered by the Rust unit test
//     `the_expected_lifetime_is_compared_with_the_break_even_floor` and by
//     `extreme_evidence_defers_rather_than_overflowing`; this check covers the
//     economics that the wire can reach.
//
//   * The lifetime is a right-censored survival expectation, not a point
//     estimate. `L` is the Kaplan-Meier restricted mean over the observed turns,
//     in micro-turns, every step floored so a rounding slip can only understate
//     the lifetime (and so bias towards deferring, never towards paying). An
//     observation that is still alive is censored, and the check exhibits the
//     censoring explicitly: `{[4,censored],[20,death]}` expires at 20 turns while
//     `{[4,death],[20,death]}` expires at 12. The censored observation is
//     `{turns: 4, censored: true}` — the turn-4 entry did not die, it was merely
//     last seen then.
//
//   * Capacity wins, always. `pressed` sends the *same* deferring evidence as
//     `defer` plus a stated deficit (which is `caller_evidence_reached`, hence
//     `capacity_reached`), and the fold happens: no gate may refuse a fold the
//     capacity fallback has demanded. Event-driven eligibility supplements the
//     capacity policy; it never replaces it.
//
//   * A caller that sends no evidence at all is answered exactly as it was before
//     this feature existed. `BASELINE` below is the reply the daemon at branch
//     point 5b4b286 gave this very request, recorded verbatim; the `plain` leg
//     compares byte for byte.
//
// Fixture arithmetic, for the reader who wants to redo it (LIMIT 16000, 30 rows,
// `protected_recent_tokens` 12000, `leaf_bound_divisor` 4):
//   R = 5217, S = 3522 (the fold's bound), released = R - S = 1695,
//   T_tail = 12000 + 1024 * min_covered(2) = 14048, tail = S + T_tail = 17570,
//   surcharge = p_w - p_c = 3 - 1 = 2,
//   L* = 17570 / 1695 * 2 = 20.73 turns,
// so a 20-turn expectation defers and a 40-turn expectation admits.
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"
import { policyFile } from "./policy.ts"

// The reply the unmodified daemon gave to the `plain` request below, recorded from
// a build of 5b4b286 before this feature existed. Do not regenerate it from the
// current daemon: its whole value is that it was not produced by the code under test.
const BASELINE =
  '{"drop":[],"est_tokens":5217,"fold":null,"held":{"count":30,"digest":"bd85874ff4df8f80e03b72ed5f21dc9e73e54226e8dc9f443e9584478eb7a23d"},"keep":["msg_000","msg_001","msg_002","msg_003","msg_004","msg_005","msg_006","msg_007","msg_008","msg_009","msg_010","msg_011","msg_012","msg_013","msg_014","msg_015","msg_016","msg_017","msg_018","msg_019","msg_020","msg_021","msg_022","msg_023","msg_024","msg_025","msg_026","msg_027","msg_028","msg_029"],"ok":true,"projection":[{"id":"msg_000","kind":"message"},{"id":"msg_001","kind":"message"},{"id":"msg_002","kind":"message"},{"id":"msg_003","kind":"message"},{"id":"msg_004","kind":"message"},{"id":"msg_005","kind":"message"},{"id":"msg_006","kind":"message"},{"id":"msg_007","kind":"message"},{"id":"msg_008","kind":"message"},{"id":"msg_009","kind":"message"},{"id":"msg_010","kind":"message"},{"id":"msg_011","kind":"message"},{"id":"msg_012","kind":"message"},{"id":"msg_013","kind":"message"},{"id":"msg_014","kind":"message"},{"id":"msg_015","kind":"message"},{"id":"msg_016","kind":"message"},{"id":"msg_017","kind":"message"},{"id":"msg_018","kind":"message"},{"id":"msg_019","kind":"message"},{"id":"msg_020","kind":"message"},{"id":"msg_021","kind":"message"},{"id":"msg_022","kind":"message"},{"id":"msg_023","kind":"message"},{"id":"msg_024","kind":"message"},{"id":"msg_025","kind":"message"},{"id":"msg_026","kind":"message"},{"id":"msg_027","kind":"message"},{"id":"msg_028","kind":"message"},{"id":"msg_029","kind":"message"}],"state":"within","target_tokens":16000,"terminal":{"kind":"within"},"tokens":5217,"verb":"sync","version":2,"views":0}'

const LIMIT = 16_000
const ROWS = 30
const REASON = "lifetime_below_break_even"

const dir = mkdtempSync(join(tmpdir(), "acp-eligibility-"))
const settings = policyFile(
  {
    max_context_pressure: 0.5,
    protected_recent_tokens: 12_000,
    selection: { keep_recent: 3, min_covered: 2, min_release: 0 },
    leaf_bound_divisor: 4,
  },
  "eligibility",
)

const proc = Bun.spawn(daemonArgv(dir, [], settings), { stdin: "pipe", stdout: "pipe", stderr: "inherit" })

let buffer = ""
const waiting: Array<(reply: any) => void> = []
const decoder = new TextDecoder()
const reader = (proc.stdout as ReadableStream<Uint8Array>).getReader()
void (async () => {
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return
    buffer += decoder.decode(value, { stream: true })
    for (let nl = buffer.indexOf("\n"); nl >= 0; nl = buffer.indexOf("\n")) {
      const line = buffer.slice(0, nl)
      buffer = buffer.slice(nl + 1)
      if (!line.trim()) continue
      const next = waiting.shift()
      if (next) next(JSON.parse(line))
    }
  }
})()

function call(request: unknown): Promise<any> {
  return new Promise((resolve) => {
    waiting.push(resolve)
    proc.stdin.write(`${JSON.stringify(request)}\n`)
    proc.stdin.flush?.()
  })
}

const row = (i: number, type: string, text: string) => ({
  id: `msg_${String(i).padStart(3, "0")}`,
  type,
  raw: type === "assistant" ? { type, content: [{ type: "text", text }] } : { type, text },
})
const wire = Array.from({ length: ROWS }, (_, i) =>
  row(i, i % 3 === 2 ? "assistant" : "user", `message ${i} ${"lorem ipsum dolor sit amet ".repeat(24)}`),
)

const sync = (session: string, extra: Record<string, unknown> = {}, deficit = 0) =>
  call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit, rows: wire, ...extra })

const evidence = (cached: number, write: number, observed: Array<{ turns: number; censored: boolean }>, kind = "checkpoint") => ({
  route: { cached, write },
  events: [{ kind }],
  lifetime: { observed },
})

const has = (reply: any, key: string) => Object.prototype.hasOwnProperty.call(reply, key)

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

// 1. A caller that sends no evidence is answered byte for byte as before. This is
//    the backwards-compatibility claim, and it is why `deferred` is only ever
//    inserted when the gate itself produced one.
const plain = await sync("ses_plain")
check("plain reply is byte-identical to the recorded pre-change baseline", JSON.stringify(plain) === BASELINE, `${JSON.stringify(plain).length}B vs ${BASELINE.length}B`)
check("plain reply carries no deferred key", !has(plain, "deferred"))
check("plain reply carries no fold and is within target", plain.fold === null && plain.terminal?.kind === "within", `tokens=${plain.tokens}`)

// 2. A seam makes a fold due with the budget untouched: no evidence beyond the
//    event, so no prices and no lifetime, and the gate stands down by design
//    (a route whose prices nobody stated has no break-even to compare against).
const seam = await sync("ses_seam", { evidence: { events: [{ kind: "ledger_revision" }] } })
check("seam alone makes the fold due at 5217 of 16000", seam.fold !== null && seam.tokens === 5217, `fold=${seam.fold ? "yes" : "null"} tokens=${seam.tokens}`)
check("seam fold spans msg_000..msg_026 and bounds 3522", seam.fold?.span?.[0] === "msg_000" && seam.fold?.span?.[1] === "msg_026" && seam.fold?.bound_tokens === 3522, `span=${JSON.stringify(seam.fold?.span)} bound=${seam.fold?.bound_tokens}`)
check("seam fold emits no deferred key (gate stands down without prices)", !has(seam, "deferred"))

// 3. The same seam plus a two-price route and a short expected lifetime: the fold
//    is deferred, and the reply says exactly why and by how much.
const defer = await sync("ses_defer", { evidence: evidence(1, 3, [{ turns: 20, censored: false }]) })
check("short lifetime defers the due fold", defer.fold === null, `fold=${defer.fold ? "yes" : "null"}`)
check("deferral names the break-even reason", defer.deferred?.reason === REASON, `${defer.deferred?.reason}`)
check("deferral states the observed expectation and the 21-turn floor", defer.deferred?.expected_turns === 20 && defer.deferred?.needed_turns === 21, `expected=${defer.deferred?.expected_turns} needed=${defer.deferred?.needed_turns}`)
check("deferral counts one observation, none censored", defer.deferred?.observed === 1 && defer.deferred?.censored === 0, `observed=${defer.deferred?.observed} censored=${defer.deferred?.censored}`)

// 4. The same seam and the same route with a long expectation: admitted. The pair
//    with the leg above is the gate moving in both directions on identical
//    economics-except-L inputs.
const admit = await sync("ses_admit", { evidence: evidence(1, 3, [{ turns: 40, censored: false }]) })
check("long lifetime admits the same fold", admit.fold !== null && admit.fold?.span?.[0] === "msg_000" && admit.fold?.span?.[1] === "msg_026", `fold=${admit.fold ? "yes" : "null"}`)
check("admitted fold is not reported as deferred", !has(admit, "deferred"))

// 5. Censoring, exhibited. One censored observation at turn 4 and one death at turn
//    20 give a 20-turn restricted mean; two deaths give 12. The censored one is
//    `{turns: 4, censored: true}` — it was last seen alive, it did not end there.
const censored = await sync("ses_censored", { evidence: evidence(1, 3, [{ turns: 4, censored: true }, { turns: 20, censored: false }]) })
check("censored observation lifts the expectation to 20 turns", censored.deferred?.expected_turns === 20 && censored.deferred?.censored === 1 && censored.deferred?.observed === 2, `expected=${censored.deferred?.expected_turns} censored=${censored.deferred?.censored} observed=${censored.deferred?.observed}`)
const deaths = await sync("ses_deaths", { evidence: evidence(1, 3, [{ turns: 4, censored: false }, { turns: 20, censored: false }]) })
check("treating the turn-4 entry as a death lowers it to 12", deaths.deferred?.expected_turns === 12 && deaths.deferred?.censored === 0 && deaths.deferred?.observed === 2, `expected=${deaths.deferred?.expected_turns} censored=${deaths.deferred?.censored} observed=${deaths.deferred?.observed}`)
check("both survive the same 21-turn floor and both defer", censored.deferred?.needed_turns === 21 && deaths.deferred?.needed_turns === 21 && censored.fold === null && deaths.fold === null)

// 6. A two-price route where the two prices are equal: `p_w - p_c` is zero, so
//    there is no surcharge to repay and the break-even is zero whatever the
//    lifetime. The gate must not divide by it and must not defer.
const flat = await sync("ses_flat", { evidence: evidence(6, 6, [{ turns: 20, censored: false }]) })
check("equal write and cached prices leave nothing to repay", flat.fold !== null && !has(flat, "deferred"), `fold=${flat.fold ? "yes" : "null"}`)

// 7. The mandatory capacity fallback, on the same deferring evidence: a stated
//    deficit is capacity pressure, and capacity pressure wins over the gate.
const pressed = await sync("ses_pressed", { evidence: evidence(1, 3, [{ turns: 20, censored: false }]) }, 512)
check("capacity pressure admits the fold the gate just deferred", pressed.fold !== null && pressed.fold?.span?.[0] === "msg_000", `fold=${pressed.fold ? "yes" : "null"}`)
check("capacity-admitted fold carries no deferral", !has(pressed, "deferred"))
check("same evidence, same route: the deficit is the only difference", pressed.tokens === defer.tokens, `pressed=${pressed.tokens} defer=${defer.tokens}`)

// 8. Turn-local slot semantics: the deferral belongs to the turn that produced it.
//    The next turn on that session sends only a seam, and must both propose the
//    fold (gate stands down without prices) and emit no `deferred` key at all —
//    no stale deferral survives a turn boundary.
const clearing = await sync("ses_defer", { evidence: { events: [{ kind: "checkpoint" }] } })
check("a following evidence-free turn emits no deferred key", !has(clearing, "deferred"), `raw=${clearing.deferred === undefined ? "absent" : JSON.stringify(clearing.deferred)}`)
check("and that turn proposes the fold the gate no longer blocks", clearing.fold !== null, `fold=${clearing.fold ? "yes" : "null"}`)

// 9. Malformed evidence is refused as a request error, not silently ignored: an
//    unknown event kind would otherwise be a silent no-op that looks like policy.
const bad = await sync("ses_bad", { evidence: { events: [{ kind: "nope" }] } })
check("an unknown event kind is a bad_request", bad.ok === false && bad.code === "bad_request", `${bad.code}`)
check("and the error names both accepted kinds", /unknown evidence\.events kind `nope`; expected `checkpoint` or `ledger_revision`/.test(String(bad.detail)), `${bad.detail}`)

proc.kill()
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
