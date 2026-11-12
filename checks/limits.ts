// No-fit checks for `acp-oc2d`.
//
// Run: bun checks/limits.ts
//
// `budget.ts` asserts that a foldable projection keeps being folded. These
// assert what happens when nothing can be folded at all: a single message larger
// than the window, and a summary that is not smaller than the rows it would
// stand for. The daemon may dispatch over its soft ceiling in those cases — that
// is a lost margin — but it has to say so, and it has to say when it is past the
// window itself, because OC2's own overflow recovery is off while the plugin owns
// compaction.

import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"

// `fold.replaces`/`fold.bound` were v1 names for quantities protocol v2 states in
// the prompt and in `bound_tokens`. The prompt is the daemon's own sentence, so it
// is read back rather than inferred: "this fold stands for N tokens of history".
// v2 removed `budget`. The same facts survive as `state`, `terminal`, `tokens`,
// and the ceiling the policy applies to `target_tokens`.
const over = (reply: any): boolean => reply?.state === "over"
const irreducible = (reply: any): boolean => reply?.terminal?.kind === "irreducible"
const ceilingOf = (reply: any): number => Math.floor((Number(reply?.target_tokens ?? 0) * 3) / 4)
const standsFor = (fold: any): number => Number(/stands for (\d+) tokens/.exec(String(fold?.prompt ?? ""))?.[1] ?? 0)
const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const dir = mkdtempSync(join(tmpdir(), "acp-limits-"))
const LIMIT = 1000
const CEILING = (LIMIT * 3) / 4

const proc = Bun.spawn(daemonArgv(dir), { stdin: "pipe", stdout: "pipe", stderr: "inherit" })

let buffer = ""
// The bound every call is held to. A request with no reply inside it fails and
// names the verb and what was outstanding, so the report says what happened.
const CALL_TIMEOUT_MS = 10_000

interface Waiter {
  readonly verb: string
  settle(reply: any): void
  fail(error: Error): void
  done: boolean
}

// Bumped when the child that owns this `waiting` list is replaced, so the old
// reader cannot settle or fail the replacement's waiters.
let generation = 0
const waiting: Waiter[] = []

// A call that is never answered fails inside a bound rather than hanging: a dead
// or replaced daemon must read as a failure, not as a slow suite. A closed stdin
// rejects immediately with EPIPE, so that case never looks like a timeout.
function verbOf(request: unknown): string {
  const wire = request as Record<string, unknown> | null | undefined
  if (typeof wire?.verb === "string") return wire.verb
  if (typeof wire?.op === "string") return wire.op
  return "request"
}

function park(verb: string, resolve: (value: any) => void, reject: (error: Error) => void): void {
  const waiter: Waiter = {
    verb,
    done: false,
    settle(reply: any) {
      if (waiter.done) return
      waiter.done = true
      clearTimeout(timer)
      const at = waiting.indexOf(waiter)
      if (at >= 0) waiting.splice(at, 1)
      resolve(reply)
    },
    fail(error: Error) {
      if (waiter.done) return
      waiter.done = true
      clearTimeout(timer)
      const at = waiting.indexOf(waiter)
      if (at >= 0) waiting.splice(at, 1)
      reject(error)
    },
  }
  const timer = setTimeout(() => {
    waiter.fail(new Error(`the daemon did not answer ${verb} within ${CALL_TIMEOUT_MS}ms; ${waiting.length} call(s) outstanding and no reply line arrived`))
  }, CALL_TIMEOUT_MS)
  waiting.push(waiter)
}

function deliver(reply: any, at: number): void {
  if (at !== generation) return
  const next = waiting.shift()
  if (next) next.settle(reply)
}

function drain(reason: string): void {
  const parked = waiting.splice(0, waiting.length)
  for (const waiter of parked) {
    waiter.fail(new Error(`${reason} before answering ${waiter.verb}; ${parked.length} call(s) were outstanding`))
  }
}

const decoder = new TextDecoder()
const reader = (proc.stdout as ReadableStream<Uint8Array>).getReader()
const pump = (async () => {
  const myGeneration = generation
  for (;;) {
    const { done, value } = await reader.read()
    if (done) {
      if (myGeneration === generation) drain("the daemon closed its stdout")
      return
    }
    buffer += decoder.decode(value, { stream: true })
    for (let nl = buffer.indexOf("\n"); nl >= 0; nl = buffer.indexOf("\n")) {
      const line = buffer.slice(0, nl)
      buffer = buffer.slice(nl + 1)
      if (line.trim()) deliver(JSON.parse(line), myGeneration)
    }
  }
})()

function call(request: unknown): Promise<any> {
  return new Promise((resolve, reject) => {
    park(verbOf(request), resolve, reject)
    // Protocol v2: every request carries `version: 2` (PROTOCOL-V2.md:7), so the
    // envelope is stamped at this one choke point and no call site can forget it.
    proc.stdin.write(`${JSON.stringify({ version: 2, ...(request as Record<string, unknown>) })}\n`)
    proc.stdin.flush?.()
  })
}

const FILLER = "lorem ipsum dolor sit amet "
const row = (id: string, paragraphs: number) => ({
  id,
  type: "user",
  raw: { type: "user", text: `message ${id} ${FILLER.repeat(paragraphs)}` },
})
const rows = (n: number, paragraphs = 12) =>
  Array.from({ length: n }, (_, i) => row(`msg_${String(i).padStart(3, "0")}`, paragraphs))

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

async function turn(session: string, incoming: unknown[], summary: string) {
  const synced = await call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: incoming })
  if (!synced.fold) return { synced, dispatched: synced, folded: false }
  const dispatched = await call({
    version: 2,
    verb: "commit",
    session,
    fold: synced.fold.token,
    summary,
  })
  return { synced, dispatched, folded: true }
}

// 1. A single message larger than the window. Nothing can be folded: the only
// span would have to be that one message, and splitting is not on the table.
{
  const session = "ses_limits_single"
  const incoming = [row("msg_000", 400)] // ~2 700 tokens against a 1 000 window
  const { synced } = await turn(session, incoming, "unused")
  check("an over-window single message proposes no fold", !synced.fold)
  check(
    "the daemon answers a v2 sync reply, not the v1 envelope",
    synced.version === 2 && synced.ok === true && !("op" in (synced as Record<string, unknown>)) && Array.isArray(synced.projection),
    JSON.stringify({ version: synced.version, ok: synced.ok, aliasOp: "op" in (synced as Record<string, unknown>) }),
  )
  // v2 publishes no `budget.note`: the same fact is the certificate, whose `open`
  // count names the one row that cannot be spanned (a fold covers two rows).
  check(
    "the reason names the single message",
    irreducible(synced) && Number(synced.terminal?.certificate?.open) === 1,
    JSON.stringify(synced.terminal ?? null),
  )
  check("dispatch past the window is reported over", over(synced), `tokens=${synced.tokens} limit=${LIMIT}`)
}

// 2. A summary that is not smaller than what it replaces. It is refused before
// anything is dispatched, so the rows stay and the projection keeps the size it
// had — the request is still reported, never silently trimmed.
{
  const session = "ses_limits_gain"
  let incoming = rows(9)
  const first = await call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: incoming })
  check("the first fold is proposed", Boolean(first.fold), `tokens=${first.tokens}`)
  const replaces = Number(standsFor(first.fold) ?? 0)
  check("the proposal says how much history it stands for", replaces > 0, `replaces=${replaces}`)

  const refused = await call({
    version: 2,
    verb: "commit",
    session,
    fold: first.fold?.token,
    summary: "x".repeat(2000), // ~500 tokens: not smaller than the rows it would replace
  })
  check(
    "a summary that does not reduce is refused before dispatch",
    refused.ok === false && refused.error?.code === "over_bound",
    `code=${refused.error?.code} detail=${JSON.stringify(refused.error?.detail)}`,
  )
  check(
    "the refusal names the limit that applied",
    /tokens; this proposal allowed \d+/.test(String(refused.error?.detail ?? "")),
    `detail=${JSON.stringify(refused.error?.detail)}`,
  )

  const kept = await call({ version: 2, verb: "status", session })
  check("the rows the fold would have covered are untouched", kept.blocks === 0 && kept.messages === 9, `blocks=${kept.blocks} messages=${kept.messages}`)
  // Two separate facts, and this fixture puts them on opposite sides of the line:
  // the projection really is above the configured soft ceiling, while the daemon
  // reports `state` against `target_tokens` (PROTOCOL-V2.md:51), which this
  // projection is still inside. One must not stand in for the other, and a check
  // that demanded "over" here would be asking the daemon to answer a question it
  // is not being asked.
  check(
    "the projection is still over the soft ceiling",
    Number(first.tokens) > ceilingOf(first),
    `tokens=${first.tokens} ceiling=${ceilingOf(first)}`,
  )
  check(
    "and the daemon measures its state against the window, not the ceiling",
    first.state === (Number(first.tokens) <= Number(first.target_tokens) ? "within" : "over"),
    `state=${first.state} tokens=${first.tokens} target=${first.target_tokens} ceiling=${ceilingOf(first)}`,
  )

  // Nothing was committed, so the next turn must ask again rather than treat the
  // refusal as an answer.
  const again = await call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: incoming })
  check("the same fold is offered again after a refusal", Boolean(again.fold), `n=${incoming.length}`)
  check(
    "the second proposal stands for the same history",
    Number(standsFor(again.fold) ?? 0) === replaces,
    `replaces=${standsFor(again.fold)} was=${replaces}`,
  )

  // Cross the window: trying again is cheaper than dispatching a request the
  // provider will refuse.
  let retried = false
  for (let n = 17; n <= 30 && !retried; n++) {
    incoming = rows(n)
    const synced = await call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: incoming })
    if (!over(synced)) continue
    retried = Boolean(synced.fold)
    check("past the window a fold is attempted again", retried, `n=${n} tokens=${synced.tokens}`)
  }
  check("the projection eventually crosses the window", retried)
}

// 4. A summary that is exactly as large as the rows it replaces buys nothing.
//    The bound permits that size when the material is small — refusing it would
//    leave the rows unfolded for no gain — so the daemon has to notice that the
//    projection did not move and stop asking. Otherwise every turn would spend a
//    model call to arrive at the same request.
{
  const session = "ses_limits_stall"
  const small = (id: string) => row(id, 4) // about thirty tokens: below a quarter of the ceiling
  const incoming = [small("msg_000"), small("msg_001"), small("msg_002"), row("msg_huge", 400), small("msg_003")]
  const first = await call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: incoming })
  const fold = first.fold
  check("a fold is offered beside a message that cannot be folded", Boolean(fold), JSON.stringify(standsFor(fold) ?? null))
  check(
    "the bound equals the material this fold replaces",
    Number(fold?.bound_tokens) === Number(standsFor(fold)),
    `bound=${fold?.bound_tokens} replaces=${standsFor(fold)}`,
  )
  // The row that cannot be folded must not be inside the span either: the bound
  // matching the replaced material would also hold for a span that swallowed the
  // huge row and asked for a summary the size of the whole turn.
  const covered: string[] = Array.isArray(fold?.sources) ? fold.sources.map(String) : []
  const hugeAt = incoming.findIndex((entry: any) => entry.id === "msg_huge")
  const beforeHuge = incoming.slice(0, hugeAt < 0 ? 0 : hugeAt).map((entry: any) => entry.id)
  check(
    "and the span stops before the row it cannot carry",
    covered.length > 0 && !covered.includes("msg_huge") && covered.every((id) => beforeHuge.includes(id)),
    `sources=${JSON.stringify(covered)} foldable-before=${JSON.stringify(beforeHuge)}`,
  )
  const exact = ("word ".repeat(Number(fold?.bound_tokens ?? 0) + 1)).slice(0, Number(fold?.bound_tokens ?? 0) * 4)
  const equal = await call({ version: 2, verb: "commit", session, fold: fold?.token, summary: exact })
  check("a summary exactly the size of its material is accepted", equal.accept === "committed", String(equal.accept ?? equal.error?.code))
  // The v1 `budget.summary_gain` is gone; the same fact is that the committed
  // projection is no smaller than the one the proposal was made over.
  check(
    "the fold is recorded as having gained nothing",
    Number(equal.tokens ?? 0) >= Number(first.tokens ?? 0),
    `tokens=${equal.tokens} before=${first.tokens}`,
  )

  const stalled = await call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: incoming })
  check("the daemon stops asking after a fold that gained nothing", !stalled.fold, JSON.stringify(stalled.fold ?? null))
  // v1 answered `irreducible` for both "nothing left to plan" and "the last fold
  // gained nothing", which is why the old clause here could not tell them apart.
  // The daemon now names the suppression: `not_converged` with the stall reason
  // on its certificate (see the ruling quoted in section 5). This assertion is
  // the same fact stated in the vocabulary v2 actually carries — not a weaker
  // one: it additionally requires the reason that says *why* nothing was asked.
  check(
    "the stop is reported, not silent",
    !stalled.fold && stalled.terminal?.kind === "not_converged" && String(stalled.terminal?.certificate?.reason ?? "") === "stalled_summary_gain",
    JSON.stringify({ state: stalled.state, tokens: stalled.tokens, target_tokens: stalled.target_tokens, terminal: stalled.terminal ?? null }),
  )
  check(
    "the request is still reported as it stands",
    over(stalled) && stalled.tokens > LIMIT,
    `state=${stalled.state} tokens=${stalled.tokens}`,
  )

  let repeats = 0
  let tokens = stalled.tokens
  for (let i = 0; i < 3; i++) {
    const again = await call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: incoming })
    if (again.fold) repeats++
    if (again.tokens !== tokens) repeats++
    tokens = again.tokens
  }
  check("the stall does not loop or grow the request", repeats === 0, `repeats=${repeats} tokens=${tokens}`)

  // New rows are what a later fold can stand for: the rows already inside a block
  // are not offered again, and the kept tail is not material. Twelve more rows
  // leave a foldable run before the tail with the unfolded message in it.
  const grown = [
    ...incoming,
    ...Array.from({ length: 12 }, (_, index) => small(`msg_${String(index + 4).padStart(3, "0")}`)),
  ]
  const resumed = await call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: grown })
  check("new material clears the stall", Boolean(resumed.fold), JSON.stringify(resumed.fold ?? null))
}

// 4b. A stall is about the projection that stalled, not about the session. When
// the window widens enough that the projection fits, the memory of the failed fold
// must go: the next tightening is a new question with new room to answer it.
{
  const session = "ses_limits_stall_reset"
  const smallLocal = (id: string) => row(id, 4) // about thirty tokens: below a quarter of the ceiling
  const incoming = [smallLocal("msg_000"), smallLocal("msg_001"), smallLocal("msg_002"), row("msg_huge", 400), smallLocal("msg_003")]
  const offered = await call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: incoming })
  check(
    "a fold is offered beside an unfoldable row",
    Boolean(offered.fold),
    JSON.stringify({ bound: offered.fold?.bound_tokens, replaces: standsFor(offered.fold), sources: offered.fold?.sources?.length, tokens: offered.tokens }),
  )
  const committed = await call({
    version: 2,
    verb: "commit",
    session,
    fold: offered.fold?.token,
    summary: "d".repeat(Math.max(1, Number(offered.fold?.bound_tokens ?? 1)) * 4),
  })
  check("the equal-size summary is accepted", committed.accept === "committed", JSON.stringify(committed.error?.code ?? committed.accept))
  const stalled = await call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: incoming })
  check("the session stalls after gaining nothing", !stalled.fold, JSON.stringify(stalled.fold ?? null))
  // v1 could say *why* nothing was proposed: `budget.note` distinguished a fold
  // declined because the last one gained nothing from a projection with nothing
  // foldable left in it. PROTOCOL-V2.md:96-101 removes `budget` whole, so the
  // sentence this check used to print could not be decided by anything on the
  // wire. The daemon now carries the distinction: `project/src/main.rs:1676-1691`
  // answers `not_converged` with the reason on the certificate for a declined
  // plan, and keeps `irreducible` for material that cannot be planned at all
  // (`DECLINED_STALLED = "stalled_summary_gain"` at `project/src/main.rs:985`,
  // set by the stall gate at `project/src/main.rs:3353-3358`). Section 4 above
  // asserts the exact token; the two assertions below are live on the pinned
  // binary and are the same contract read through either stall reason, because a
  // settings gate may decline before the stall gate is reached. The reason token
  // is not on the terminal directly: `terminal` is `{kind, certificate}` and the
  // certificate is the daemon's own account of the material it looked at, so its
  // `reason` is where the stall is named.
  const stalledReason = (reply: any): string =>
    String(reply?.terminal?.reason ?? reply?.terminal?.certificate?.reason ?? "")
  check(
    "a declined fold is reported, not silent",
    over(stalled) && !stalled.fold && stalled.terminal?.kind === "not_converged",
    JSON.stringify({ state: stalled.state, tokens: stalled.tokens, target_tokens: stalled.target_tokens, terminal: stalled.terminal ?? null }),
  )
  const STALL_REASONS = ["stalled_summary_gain", "nudge_declined"]
  check(
    "and the reason names a stall rather than absent material",
    STALL_REASONS.includes(stalledReason(stalled)),
    `reason=${stalledReason(stalled) || "-"} of ${STALL_REASONS.join(",")} tokens=${stalled.tokens} target=${stalled.target_tokens}`,
  )
  const wide = await call({ version: 2, verb: "sync", session, target_tokens: 20_000, deficit: 0, rows: incoming })
  check(
    "once the projection fits the terminal says so by name",
    wide.ok === true && !wide.fold && wide.terminal?.kind === "within",
    JSON.stringify({ ok: wide.ok, state: wide.state, terminal: wide.terminal ?? null }),
  )
  const retightened = await call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: incoming })
  // Same rows, same window, same size as the turn that stalled. If the memory had
  // survived the widened window this turn would be `not_converged` with the stall
  // reason again. It is not, and the answer it does give is the other one: these
  // rows contain nothing foldable any more, which is what `irreducible` is
  // reserved for. The two terminal names decide the clause; nothing here leans on
  // a projection size alone, which is how the old sentence could pass by accident.
  check(
    "the stall is cleared once the projection fit",
    !retightened.fold &&
      Number(retightened.tokens) === Number(stalled.tokens) &&
      retightened.terminal?.kind === "irreducible",
    JSON.stringify({ tokens: retightened.tokens, stalled: stalled.tokens, terminal: retightened.terminal ?? null }),
  )
  // Absence of the verdict is not by itself proof the memory went: a daemon that
  // never proposes again would also never say "declined". New material under the
  // same window has to draw an offer.
  const regrown = await call({
    version: 2,
    verb: "sync",
    session,
    target_tokens: LIMIT,
    deficit: 0,
    rows: [
      ...incoming,
      ...Array.from({ length: 12 }, (_, index) => smallLocal(`msg_${String(index + 4).padStart(3, "0")}`)),
    ],
  })
  check("and the daemon proposes again", Boolean(regrown.fold), JSON.stringify(regrown.fold ?? null))
}

// 5. Size is a digest path, not a refusal (plan C3; §2.8 "digest over-cap rows").
//
// This section used to assert the opposite: `EXCERPT_ROW_CHARS` refused to hand a
// row larger than 40,000 characters to the summariser, so a single pathological
// row blocked every fold and the answer was "no fold, material did not fit". That
// cap was the F1 defect. The daemon now replaces such a row with a deterministic
// leaf digest of itself — one source, no children, tier 1 (`tiers::SUMMARY`) — so
// the assertions below pin the digest instead: it stands for that row, it states
// what it stands for, it is smaller than the row, and the payload is gone from the
// projection. A row that cannot be digested is still left verbatim, and the
// control at the end fails if the digest is turned off and the row is silently
// dropped instead.
const shownIds = (reply: any) =>
  (reply.projection ?? []).filter((entry: any) => entry.kind === "message").map((entry: any) => entry.id)

{
  // §2.8: a row past `summary_row_chars` is digested, not read by a model.
  const session = "ses_limits_digest"
  const huge = "y".repeat(45_000) // past the shipped summary_row_chars (40,000)
  const incoming = [
    { id: "msg_ex_0", type: "user", raw: { type: "user", text: huge } },
    ...rows(3).map((entry: any) => ({ ...entry, id: entry.id.replace("msg_", "msg_ex_") })),
  ]
  const synced = await call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: incoming })
  const summaries = (synced.projection ?? []).filter((entry: any) => entry.kind === "summary")
  const digest: any = summaries[0]
  const text = String(digest?.text ?? "")
  check("a row past the row cap is digested, not left to a model", summaries.length === 1, `${summaries.length}`)
  check("the digest stands for that row", Array.isArray(digest?.covers) && digest.covers[0] === "msg_ex_0", JSON.stringify(digest?.covers ?? null))
  check(
    "the digest states what it stands for",
    text.startsWith("digest — original retained") &&
      text.includes("row:") &&
      text.includes("retrieve: expand(") &&
      /chars: \d+/.test(text) &&
      /sha256: [0-9a-f]{64}/.test(text),
    text.slice(0, 120),
  )
  check("the digest is smaller than the row it replaces", text.length > 0 && text.length < huge.length, `${text.length} < ${huge.length}`)
  check("the payload is not in the projection", !shownIds(synced).includes("msg_ex_0"), JSON.stringify(shownIds(synced)))
  const shape = await call({ verb: "status", session })
  const leaf: any = (shape.tiers ?? []).find((entry: any) => entry.active)
  check("the leaf sits at the summary rung", leaf?.tier === 1, String(leaf?.tier))
  check("the leaf consumes no block", Array.isArray(leaf?.children) && leaf.children.length === 0, JSON.stringify(leaf?.children ?? null))
}

{
  // §2.8 keeps one genuine "not proposed at all" case: material that cannot be
  // digested stays verbatim and is reported, rather than being shortened silently.
  const session = "ses_limits_undigestible"
  const incoming = [
    { id: "msg_cp_0", type: "compaction", raw: { type: "compaction", status: "completed", summary: "z".repeat(45_000) } },
    ...rows(3).map((entry: any) => ({ ...entry, id: entry.id.replace("msg_", "msg_cp_") })),
  ]
  const synced = await call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: incoming })
  check(
    "a row that cannot be digested is left verbatim",
    shownIds(synced).includes("msg_cp_0") && !(synced.projection ?? []).some((entry: any) => entry.kind === "summary"),
    JSON.stringify(shownIds(synced)),
  )
  // A model fold MAY cover a compaction row (it is a known kind, the journal keeps
  // the row and expand returns it byte-equal), so the refusal to pin here is the
  // digest's: any fold offered must carry the row verbatim in its prompt rather
  // than stand in for it as a digest.
  check(
    "and any fold that names it carries it verbatim, not as a digest",
    !synced.fold || String(synced.fold.prompt ?? "").includes("zzzzzzzzzz"),
    JSON.stringify(synced.fold ? { token: synced.fold.token, sources: synced.fold.sources, verbatim: String(synced.fold.prompt ?? "").includes("zzzzzzzzzz") } : null),
  )
  check(
    "the daemon reports that the request is over instead of hiding it",
    over(synced) && Number(synced.tokens ?? 0) > ceilingOf(synced),
    `${synced.state} ${synced.tokens}/${ceilingOf(synced)}`,
  )
}

{
  // The control that catches a regression to "leave it verbatim and hope": with
  // the digest disabled by a settings file that puts `summary_row_chars` above the
  // row, the same row stays verbatim in the projection and the request stays over
  // budget — nothing is dropped, nothing is shortened without a digest.
  const settings = JSON.parse(await Bun.file(`${import.meta.dir}/../project/settings-v2.json`).text())
  settings.summary_row_chars = 100_000
  const settingsFile = join(dir, "digest-off.json")
  await Bun.write(settingsFile, JSON.stringify(settings, null, 2))
  const stateDir = join(dir, "state-digest-off")
  const other = Bun.spawn([BIN, stateDir, "--settings", settingsFile], { stdin: "pipe", stdout: "pipe", stderr: "inherit" })
  // The digest-off control drives a second daemon, and it used to read that
  // daemon's answer with a bare `for (;;) await readerOff.read()` loop: no
  // deadline, no exit handling. A child killed mid-answer left the read pending
  // forever, so the leg was reported as a hang rather than as a failure (R26).
  // The bound is the same one every other call in this file is held to — it names
  // the verb and what was outstanding — and the child's exit and the end of its
  // stdout both settle the waiter instead of parking it.
  const askOff = (request: unknown): Promise<any> =>
    new Promise((resolve, reject) => {
      const verb = verbOf(request)
      const decoderOff = new TextDecoder()
      const readerOff = (other.stdout as ReadableStream<Uint8Array>).getReader()
      let bufferOff = ""
      let pending = 0
      let settled = false
      const settleWith = (value: any, failed: boolean) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        pending = 0
        if (!failed) return resolve(value)
        reject(value instanceof Error ? value : new Error(String(value)))
      }
      const fail = (reason: string) => {
        const outstanding = pending
        settleWith(new Error(`${reason}; ${outstanding} call(s) were outstanding`), true)
      }
      const timer = setTimeout(() => {
        const outstanding = pending
        settleWith(
          new Error(`the daemon did not answer ${verb} within ${CALL_TIMEOUT_MS}ms; ${outstanding} call(s) outstanding and no reply line arrived`),
          true,
        )
      }, CALL_TIMEOUT_MS)
      // This daemon is its own process: its exit is a failure signal, not a slow
      // answer, so it fails the waiter instead of leaving `read()` parked.
      void other.exited.then(() => fail(`the daemon exited before answering ${verb}`))
      pending += 1
      void (async () => {
        try {
          for (;;) {
            const { done, value } = await readerOff.read()
            if (done) return fail(`the daemon closed its stdout before answering ${verb}`)
            bufferOff += decoderOff.decode(value, { stream: true })
            const nl = bufferOff.indexOf("\n")
            if (nl >= 0) return settleWith(JSON.parse(bufferOff.slice(0, nl)), false)
          }
        } catch (error) {
          fail(`the daemon's reply to ${verb} could not be read: ${error instanceof Error ? error.message : String(error)}`)
        }
      })()
      try {
        other.stdin.write(`${JSON.stringify({ version: 2, ...(request as Record<string, unknown>) })}\n`)
        other.stdin.flush?.()
      } catch (error) {
        fail(`the daemon's stdin refused a ${verb} request: ${error instanceof Error ? error.message : String(error)}`)
      }
    })
  const huge = "y".repeat(45_000)
  const incoming = [
    { id: "msg_off_0", type: "user", raw: { type: "user", text: huge } },
    ...rows(3).map((entry: any) => ({ ...entry, id: entry.id.replace("msg_", "msg_off_") })),
  ]
  const off = await askOff({ version: 2, verb: "sync", session: "ses_limits_digest_off", target_tokens: LIMIT, deficit: 0, rows: incoming })
  check(
    "without the digest the row is still carried verbatim",
    Boolean(off) && shownIds(off).includes("msg_off_0") && !(off.projection ?? []).some((entry: any) => entry.kind === "summary"),
    JSON.stringify(shownIds(off ?? {})),
  )
  check(
    "and the request is reported over budget rather than silently accepted",
    Boolean(off) && over(off) && Number(off.tokens ?? 0) > ceilingOf(off),
    `${off?.state} ${off?.tokens}/${ceilingOf(off)}`,
  )
  other.kill()
}

proc.kill()
rmSync(dir, { recursive: true, force: true })
await pump
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
