// The eligibility gate seen from the wire.
//
// A *work seam* (a checkpoint or ledger revision the caller reports) makes a fold due
// while the projection is well inside its capacity, and a *break-even* comparison
// then decides whether that fold is worth taking. Replacing R tokens with S ahead of
// an unchanged tail T_tail costs (S + T_tail)(p_w - p_c) once -- the surcharge on
// writing the shorter projection fresh -- and saves L(R - S)p_c over the L further
// calls the session actually holds, so
//
//     L* = ((S + T_tail) / (R - S)) * ((p_w - p_c) / p_c)
//
// and the gate admits the fold when the observed lifetime L_hat clears L*. The left
// factor of the comparison is L_hat, the right-censored Kaplan-Meier restricted mean
// of the caller's own observations -- never L* itself. Substituting the floor for the
// observation makes the test an identity that admits every fold, which is why the
// boundary legs below differ by one turn and nothing else.
//
// Fixture arithmetic, with the settings this file passes (30 rows of ~600 tokens,
// target 16000): R = 5217 tokens, S = 3522, released = R - S = 1695,
// T_tail = 12000 + 1024 * min_covered(2) = 14048, tail = S + T_tail = 17570,
// surcharge = p_w - p_c = 3 - 1 = 2, L* = 17570 / 1695 * 2 = 20.73 turns, so
// ceil(L*) = 21 is the arithmetic floor: 20 defers while 21 admits. The check measures
// the daemon's own deferral (its `needed_turns`) and pins it to that arithmetic
// (`ARITHMETIC_FLOOR` below), so a gate that drifted from the stated economics fails
// instead of redefining the floor to match itself. The boundary pair then straddles
// the true floor with two adjacent turn counts at otherwise identical settings.
//
// The R <= S branch (nothing released, so nothing saved) is not reachable from the
// wire: `fold_bound` (project/src/main.rs:10403) keeps S < R for every leaf fold by
// construction, so no request can present a zero released width. The Rust tests
// `a_fold_that_releases_nothing_is_deferred_without_dividing` and
// `extreme_evidence_defers_rather_than_overflowing` cover that branch on the unit
// level. This file says so -- and asserts the positive released width it can see --
// rather than pretending a request can reach it.
//
// Every leg below runs against one daemon process and its own state directory. The
// replies are the daemon's own bytes; nothing here is hand-written except the failure
// messages.

import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"
import { policyFile } from "./policy.ts"

// The base commit the recorded baseline was captured from. `checks/fixtures/eligibility/
// baseline.json` carries the sha it was actually captured from, and the first leg
// fails when the two disagree: a fixture that cannot name its own provenance is either
// hand-typed or stale, and both are worse than no fixture.
const EXPECTED_BASE = "21e675505ef47711efdb7af9465fe60861df7db7"
const FIXTURE = join(import.meta.dir, "fixtures", "eligibility", "baseline.json")

interface Fixture {
  base_commit: string
  request: unknown
  reply: Record<string, unknown>
}

const LIMIT = 16_000
const ROWS = 30
const REASON = "lifetime_below_break_even"

// The fixture geometry the floor is derived from, stated here as the check's own
// arithmetic instead of read back from the daemon it measures. R and S are the
// projection the seam leg asserts and the bound its fold states; T_tail is the
// protected tail the policy sets below (`protected_recent_tokens` 12 000 plus
// `output_floor_tokens` 1 024 per `min_covered` row); the surcharge is p_w - p_c from
// the prices the boundary legs send. ceil(17570 * 2 / 1695) = 21.
const R_TOKENS = 5217
const S_TOKENS = 3522
const RELEASED_TOKENS = R_TOKENS - S_TOKENS
const PROTECTED_TAIL = 12_000 + 1_024 * 2
const TAIL_TOKENS = S_TOKENS + PROTECTED_TAIL
const SURCHARGE = 3 - 1
const ARITHMETIC_FLOOR = Math.ceil((TAIL_TOKENS * SURCHARGE) / RELEASED_TOKENS)

const capture = process.argv.includes("--capture")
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

// `--capture` builds the fixture from a daemon named in the environment, which is how
// the baseline was recorded: a build of the base commit, not of the tree under test.
const argv = daemonArgv(dir, [], settings)
const namedDaemon = process.env.FOLDER_OC2_DAEMON ?? process.env.ACP_OC2_DAEMON
if (namedDaemon) argv[0] = namedDaemon
const proc = Bun.spawn(argv, { stdin: "pipe", stdout: "pipe", stderr: "inherit" })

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

// A reply may not carry `deferred` anywhere: a nested one would mean the key leaked
// into a shape the caller was promised it cannot appear in.
function findKey(value: unknown, key: string): boolean {
  if (Array.isArray(value)) return value.some((item) => findKey(item, key))
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>
    if (Object.prototype.hasOwnProperty.call(record, key)) return true
    return Object.values(record).some((item) => findKey(item, key))
  }
  return false
}

// The pre-change request: a plain sync with no evidence field at all. It is the shape
// an older caller still sends, and its answer is the compatibility claim.
const plainRequest = { version: 2, verb: "sync", session: "ses_plain", target_tokens: LIMIT, deficit: 0, rows: wire }

if (capture) {
  const reply = await call(plainRequest)
  mkdirSync(join(import.meta.dir, "fixtures", "eligibility"), { recursive: true })
  const base = process.env.FOLDER_OC2_BASE_COMMIT ?? process.env.ACP_OC2_BASE_COMMIT
  if (!base) {
    console.log("FAIL --capture needs FOLDER_OC2_BASE_COMMIT naming the commit the daemon was built from")
    proc.kill()
    process.exit(1)
  }
  const fixture: Fixture = { base_commit: base, request: plainRequest, reply }
  writeFileSync(FIXTURE, `${JSON.stringify(fixture, null, 2)}\n`)
  console.log(`captured checks/fixtures/eligibility/baseline.json from ${base} via ${argv[0]}`)
  proc.kill()
  process.exit(0)
}

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const fixtureDisposition = ((): Fixture | null => {
  try {
    return JSON.parse(readFileSync(FIXTURE, "utf8")) as Fixture
  } catch {
    console.log(`FAIL checks/fixtures/eligibility/baseline.json is missing or unreadable; run \`FOLDER_OC2_DAEMON=<base build>/project/target/debug/folder-oc2d FOLDER_OC2_BASE_COMMIT=${EXPECTED_BASE} bun checks/eligibility.ts --capture\``)
    failures++
    return null
  }
})()

// 1. The baseline proves it is the pre-change tree: it names the commit it came from,
//    it predates the gate (no `deferred` anywhere), and it answers the same request
//    this file sends.
if (fixtureDisposition) {
  const recorded = fixtureDisposition.base_commit
  check(
    "the recorded baseline names the base commit this check claims",
    recorded === EXPECTED_BASE,
    `recorded=${recorded} expected=${EXPECTED_BASE}`,
  )
  check(
    "the recorded baseline predates the gate: carries projection_digest and no deferred key",
    typeof fixtureDisposition.reply.projection_digest === "string" && !findKey(fixtureDisposition.reply, "deferred"),
    `digest=${typeof fixtureDisposition.reply.projection_digest} deferred=${findKey(fixtureDisposition.reply, "deferred")}`,
  )
  check(
    "the recorded baseline answers the same request this check sends",
    JSON.stringify(fixtureDisposition.request) === JSON.stringify(plainRequest),
  )
}

// 2. A caller that omits every new field is answered byte for byte as before. This is
//    the backwards-compatibility claim, and it is why `deferred` is only ever inserted
//    when the gate itself produced one.
const plain = await sync("ses_plain")
if (fixtureDisposition) {
  const expected = JSON.stringify(fixtureDisposition.reply)
  const actual = JSON.stringify(plain)
  check(
    "plain reply is byte-identical to the recorded pre-change baseline",
    actual === expected,
    `${actual.length}B vs ${expected.length}B`,
  )
}
check("plain reply carries no deferred key", !has(plain, "deferred"))
check("plain reply carries no fold and is within target", plain.fold === null && plain.terminal?.kind === "within", `tokens=${plain.tokens}`)

// 3. A work seam alone makes the fold due: the projection is 5217 of 16000 tokens,
//    nowhere near capacity, and 5217 < 0.5 * 16000, so `capacity_reached` is false.
//    The seam is what summoned the proposal. No prices were reported, so the gate
//    stands down and the fold is emitted.
const seam = await sync("ses_seam", { evidence: { events: [{ kind: "ledger_revision" }] } })
check(
  "a work seam makes a fold due while capacity is not reached",
  seam.fold !== null && seam.tokens === 5217 && seam.tokens * 2 < LIMIT,
  `fold=${seam.fold === null ? "null" : "yes"} tokens=${seam.tokens} limit=${LIMIT}`,
)
check(
  "the seam fold spans msg_000..msg_026 and bounds 3522",
  seam.fold?.span?.[0] === "msg_000" && seam.fold?.span?.[1] === "msg_026" && seam.fold?.bound_tokens === 3522,
  `span=${JSON.stringify(seam.fold?.span)} bound=${seam.fold?.bound_tokens}`,
)
check(
  "the seam alone summoned it: the gate stands down without prices",
  !has(seam, "deferred") &&
    typeof seam.fold?.bound_tokens === "number" &&
    seam.tokens - seam.fold.bound_tokens === RELEASED_TOKENS,
  `released=${seam.tokens - (seam.fold?.bound_tokens ?? seam.tokens)} expected=${RELEASED_TOKENS}`,
)

// 4. Measure the floor out of the daemon rather than assuming it. A one-turn
//    observation is under any floor, so the gate declines and publishes `needed_turns`.
const measured = await sync("ses_measure", { evidence: evidence(1, 3, [{ turns: 1, censored: false }]) })
const floor: number | null = typeof measured.deferred?.needed_turns === "number" ? measured.deferred.needed_turns : null
check(
  "a one-turn observation defers and the deferral publishes the floor",
  measured.fold === null && floor !== null && floor > 1,
  `fold=${measured.fold === null ? "null" : "yes"} needed=${floor} expected=${measured.deferred?.expected_turns}`,
)
check(
  "the daemon's floor is the arithmetic floor L* rounds up to, derived here",
  floor === ARITHMETIC_FLOOR,
  `needed=${floor} arithmetic=${ARITHMETIC_FLOOR}`,
)

if (floor !== null) {
  // 5. The boundary pair. Same 30 rows, same target, same seam-implied route, same
  //    prices: the two legs differ only in the observed lifetime, one turn apart, and
  //    that is what proves the left side of the comparison is the observation. If the
  //    floor sat on both sides the pair would answer identically.
  const below = await sync("ses_below", {
    evidence: evidence(1, 3, [{ turns: floor - 1, censored: false }]),
  })
  const at = await sync("ses_at", { evidence: evidence(1, 3, [{ turns: floor, censored: false }]) })

  const belowDefers = below.fold === null && below.deferred?.reason === REASON
  const atAdmits = at.fold !== null && !has(at, "deferred")
  check(
    `an expectation one turn below the ${floor}-turn floor defers the due fold, and one turn at it admits`,
    belowDefers && atAdmits,
    `${floor - 1} turns: fold=${below.fold === null ? "null" : "yes"} deferred=${below.deferred?.reason ?? "absent"}; ${floor} turns: fold=${at.fold === null ? "null" : "yes"} deferred=${has(at, "deferred") ? "present" : "absent"}`,
  )
  check(
    "the deferral states the observation it compared, not the floor",
    below.deferred?.expected_turns === floor - 1 && below.deferred?.needed_turns === floor,
    `expected=${below.deferred?.expected_turns} needed=${below.deferred?.needed_turns}`,
  )
  check(
    "the admitted fold is a real fold of the same span",
    at.fold?.span?.[0] === "msg_000" && at.fold?.span?.[1] === "msg_026" && at.fold?.bound_tokens === 3522,
    `span=${JSON.stringify(at.fold?.span)} bound=${at.fold?.bound_tokens}`,
  )

  // 6. Right-censoring. A censored observation ends where the session ended or where a
  //    later checkpoint truncated it, so it contributes exposure but not a death.
  //    Treating turn 4 as a death instead of a censoring lowers the expectation from
  //    20 to 12 turns with the same two entries and the same route.
  const censored = await sync("ses_censored", {
    evidence: evidence(1, 3, [
      { turns: 4, censored: true },
      { turns: 20, censored: false },
    ]),
  })
  const deaths = await sync("ses_deaths", {
    evidence: evidence(1, 3, [
      { turns: 4, censored: false },
      { turns: 20, censored: false },
    ]),
  })
  check(
    "a censored observation contributes exposure without a death",
    censored.deferred?.expected_turns === 20 && censored.deferred?.censored === 1 && censored.deferred?.observed === 2,
    `expected=${censored.deferred?.expected_turns} censored=${censored.deferred?.censored} observed=${censored.deferred?.observed}`,
  )
  check(
    "counting the same entry as a death lowers the expectation",
    deaths.deferred?.expected_turns === 12 && deaths.deferred?.censored === 0 && deaths.deferred?.observed === 2,
    `expected=${deaths.deferred?.expected_turns} censored=${deaths.deferred?.censored} observed=${deaths.deferred?.observed}`,
  )
  check(
    "both censoring treatments face the same floor and both defer",
    censored.fold === null && deaths.fold === null && censored.deferred?.needed_turns === deaths.deferred?.needed_turns,
    `needed=${censored.deferred?.needed_turns}/${deaths.deferred?.needed_turns}`,
  )

  // 7. p_w == p_c leaves no surcharge to repay, so the fold is free and never deferred
  //    no matter how short the lifetime. Every two-price route is in this state.
  const flat = await sync("ses_flat", { evidence: evidence(6, 6, [{ turns: 1, censored: false }]) })
  check(
    "equal write and cached prices leave nothing to repay",
    flat.fold !== null && !has(flat, "deferred"),
    `fold=${flat.fold === null ? "null" : "yes"}`,
  )

  // 8. Capacity wins over the gate. The same deferring evidence with a deficit is a
  //    turn the mandatory fallback owns, so it admits and says nothing about lifetime.
  const pressed = await sync("ses_pressed", { evidence: evidence(1, 3, [{ turns: floor - 1, censored: false }]) }, 512)
  const unpressed = await sync("ses_unpressed", { evidence: evidence(1, 3, [{ turns: floor - 1, censored: false }]) })
  check(
    "capacity pressure admits the fold the gate just deferred",
    pressed.fold !== null && !has(pressed, "deferred") && unpressed.fold === null,
    `pressed fold=${pressed.fold === null ? "null" : "yes"} unpressed fold=${unpressed.fold === null ? "null" : "yes"}`,
  )
  check(
    "the deficit is the only difference between those two turns",
    pressed.tokens === unpressed.tokens && pressed.state === unpressed.state,
    `tokens=${pressed.tokens}/${unpressed.tokens} state=${pressed.state}/${unpressed.state}`,
  )

  // 9. A deferral is not sticky. The turn after a declining one carries no evidence at
  //    all, which clears the prices, the seams, the survival curve and the deferral: no
  //    `deferred` key reaches the caller, and no stale one survives into a later reply.
  const bare = await sync("ses_below")
  check(
    "a following turn carrying no evidence emits no deferred key",
    bare.ok === true && !has(bare, "deferred"),
    `fold=${bare.fold === null ? "null" : "yes"}`,
  )
  const afterBare = await sync("ses_below", { evidence: { events: [{ kind: "checkpoint" }] } })
  check(
    "and the cleared state does not resurrect the old deferral",
    !has(afterBare, "deferred"),
    `fold=${afterBare.fold === null ? "null" : "yes"}`,
  )
}

// 10. The evidence envelope is checked, not guessed at: an unknown kind is refused by
//     name, listing the kinds a caller may send.
const bad = await sync("ses_bad", { evidence: { events: [{ kind: "nope" }] } })
check("an unknown event kind is a bad_request", bad.ok === false && bad.code === "bad_request", `${bad.code ?? "ok"}`)
check(
  "and the error names both accepted kinds",
  typeof bad.detail === "string" && /unknown evidence\.events kind `nope`; expected `checkpoint` or `ledger_revision`/.test(bad.detail),
  `${bad.detail ?? ""}`,
)

proc.kill()
if (failures > 0) {
  console.log(`FAIL (${failures})`)
  process.exit(1)
}
console.log("PASS")
