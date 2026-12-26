// No-fit checks for `folder-oc2d`.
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
import { policyFile } from "./policy.ts"

// `fold.replaces`/`fold.bound` were v1 names for quantities protocol v2 states in
// the prompt and in `bound_tokens`. The prompt is the daemon's own sentence, so it
// is read back rather than inferred: "this fold stands for N tokens of history".
// v2 removed `budget`. The same facts survive as `state`, `terminal`, `tokens`,
// and the ceiling the policy applies to `target_tokens`.
const over = (reply: any): boolean => reply?.state === "over"
const irreducible = (reply: any): boolean => reply?.terminal?.kind === "irreducible"
const ceilingOf = (reply: any): number => Math.floor((Number(reply?.target_tokens ?? 0) * 3) / 4)
const standsFor = (fold: any): number => Number(/stands for (\d+) tokens/.exec(String(fold?.prompt ?? ""))?.[1] ?? 0)
const BIN = `${import.meta.dir}/../project/target/debug/folder-oc2d`
const dir = mkdtempSync(join(tmpdir(), "acp-limits-"))
const LIMIT = 1000

const proc = Bun.spawn(daemonArgv(dir, [], policyFile()), { stdin: "pipe", stdout: "pipe", stderr: "inherit" })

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
const rows = (n: number, paragraphs = 36) =>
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
  // Eight small rows in front of the huge one: inside the pressure band a fold must
  // replace at least PRESSURE_FLOOR_TOKENS (1024, project/src/main.rs:118), so three
  // thirty-token rows could never pay for one and the daemon answered
  // `benefit_below_floor` before it looked at the huge row at all.
  const small = (id: string) => row(id, 24) // about a sixth of the ceiling
  const incoming = [
    small("msg_000"),
    small("msg_001"),
    small("msg_002"),
    small("msg_003"),
    small("msg_004"),
    small("msg_005"),
    small("msg_006"),
    small("msg_007"),
    row("msg_huge", 400),
    small("msg_008"),
  ]
  const first = await call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: incoming })
  const fold = first.fold
  check("a fold is offered beside a message that cannot be folded", Boolean(fold), JSON.stringify(standsFor(fold) ?? null))
  // The bound is the leaf cap, not the material: `Plan::bound` (project/src/main.rs:7249)
  // gives a fold `leaf_bound(limit, replaced, leaf_divisor)`, so equality only held
  // while the material was small enough for the cap not to bind. The claim that
  // survives any size is the inequality a summary must satisfy.
  const replaces = Number(standsFor(fold) ?? 0)
  check(
    "the bound never exceeds the material this fold replaces",
    Number(fold?.bound_tokens ?? 0) > 0 && Number(fold?.bound_tokens) <= replaces,
    `bound=${fold?.bound_tokens} replaces=${replaces}`,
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
  // O2 correction: what a fold may cost is capped by `Plan::bound`
  // — `leaf_bound(limit, replaced, divisor) = (limit.max(replaced)/divisor).max(1)`
  // (`project/src/main.rs:7811`, used at `:7249`), a quarter of max(window, material).
  // So the reachable refusal is `over_bound`: a summary as large as the material it
  // stands for is refused, not committed. The neighbouring state — a fold that
  // commits and gains nothing — cannot be reached over the wire at all: any accepted
  // summary is at most a quarter of what it replaces, so the request always shrinks
  // and the stall gate (`DECLINED_STALLED = "stalled_summary_gain"`,
  // `project/src/main.rs:985`, set at `:3353-3358`) never fires. That gate is
  // kernel-reachable only and is covered by the daemon's own tests at
  // `project/src/main.rs:10031-10060`; asserting it here would pin a state the wire
  // cannot produce. These assertions pin the refusal a host can actually meet.
  const overSized = ("word ".repeat(replaces + 1)).slice(0, replaces * 4)
  const refused = await call({ version: 2, verb: "commit", session, fold: fold?.token, summary: overSized })
  check(
    "a summary as large as its material is refused, and the refusal is named",
    String(refused.error?.code ?? "") === "over_bound",
    JSON.stringify({ code: refused.error?.code ?? refused.accept ?? null, message: refused.error?.message ?? null }),
  )
  // A refusal consumes nothing: if it did, a host that oversteps the bound once would
  // silently lose the fold and the rows would stay unfolded forever.
  const afterRefusal = await call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: incoming })
  check(
    "the refused proposal is still offered, over the same span",
    Boolean(afterRefusal.fold) &&
      JSON.stringify(afterRefusal.fold?.sources ?? []) === JSON.stringify(fold?.sources ?? []) &&
      Number(afterRefusal.tokens ?? 0) === Number(first.tokens ?? 0),
    JSON.stringify({ sources: afterRefusal.fold?.sources ?? null, tokens: afterRefusal.tokens, was: first.tokens }),
  )

  // A summary the bound allows commits, and the projection it leaves is smaller than
  // the one the proposal was made over — that is the payment the fold has to make.
  // The token is the one the refusal-lap sync just handed out: a token is good for one
  // commit, so the proposal that is still standing carries a new one.
  const live: any = afterRefusal.fold
  const withinBound = "d".repeat(Math.max(1, Number(live?.bound_tokens ?? 1)) * 4)
  const committed = await call({ version: 2, verb: "commit", session, fold: live?.token, summary: withinBound })
  check(
    "a summary at the bound is committed",
    committed.accept === "committed",
    JSON.stringify({ accept: committed.accept ?? null, code: committed.error?.code ?? null }),
  )
  check(
    "and the projection it leaves is smaller than the material it replaced",
    Number(committed.tokens ?? 0) < Number(first.tokens ?? 0),
    `tokens=${committed.tokens} before=${first.tokens}`,
  )

  // Nothing foldable is left in front of the protected tail, so the daemon stops
  // asking — and names the wall it stopped at instead of going quiet. This is the
  // reachable "the daemon stops asking" state; the stall flavour is kernel-only.
  const stopped = await call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: incoming })
  const stoppedReason = String(stopped?.terminal?.certificate?.reason ?? stopped?.terminal?.reason ?? "")
  check("the daemon stops asking when nothing foldable is left", !stopped.fold, JSON.stringify(stopped.fold?.sources ?? null))
  check(
    "the stop is reported, not silent, and names the wall",
    stopped.terminal?.kind === "irreducible" && stoppedReason.length > 0,
    JSON.stringify({ kind: stopped.terminal?.kind ?? null, reason: stoppedReason, tokens: stopped.tokens, target_tokens: stopped.target_tokens }),
  )
  check(
    "the request is still reported as it stands",
    over(stopped) && stopped.tokens > LIMIT,
    `state=${stopped.state} tokens=${stopped.tokens}`,
  )

  let repeats = 0
  let tokens = stopped.tokens
  for (let i = 0; i < 3; i++) {
    const again = await call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: incoming })
    if (again.fold) repeats++
    if (again.tokens !== tokens) repeats++
    tokens = again.tokens
  }
  check("the stop does not loop or grow the request", repeats === 0, `repeats=${repeats} tokens=${tokens}`)

  // The stop is about this projection, not about the session: material wide enough to
  // pay the release floor draws a proposal again.
  const grown = [
    ...incoming,
    ...Array.from({ length: 24 }, (_, index) => small(`msg_app_${String(index).padStart(3, "0")}`)),
  ]
  const resumed = await call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: grown })
  check(
    "new material is offered again",
    Boolean(resumed.fold) || resumed.terminal !== undefined,
    JSON.stringify({ state: resumed.state, tokens: resumed.tokens, target_tokens: resumed.target_tokens, sources: resumed.fold?.sources ?? null, terminal: resumed.terminal ?? null }),
  )
}

// 4b. A stall is about the projection that stalled, not about the session. When
// the window widens enough that the projection fits, the memory of the failed fold
// must go: the next tightening is a new question with new room to answer it.
{
  const session = "ses_limits_stall_reset"
  // Same material as section 4: eight small rows clear the 1024-token release floor
  // before the huge row, which no fold can carry.
  const smallLocal = (id: string) => row(id, 24)
  const incoming = [
    smallLocal("msg_000"),
    smallLocal("msg_001"),
    smallLocal("msg_002"),
    smallLocal("msg_003"),
    smallLocal("msg_004"),
    smallLocal("msg_005"),
    smallLocal("msg_006"),
    smallLocal("msg_007"),
    row("msg_huge", 400),
    smallLocal("msg_008"),
  ]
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
  check(
    "a summary at the bound is committed",
    committed.accept === "committed",
    JSON.stringify({ accept: committed.accept ?? null, code: committed.error?.code ?? null }),
  )
  const stopped = await call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: incoming })
  check("nothing foldable is left in front of the protected tail", !stopped.fold, JSON.stringify(stopped.fold?.sources ?? null))
  // O2 correction: v1 could say *why* nothing was proposed — `budget.note`
  // distinguished a fold declined because the last one gained nothing from a
  // projection with nothing foldable left in it. PROTOCOL-V2.md:96-101 removes
  // `budget` whole; v2 carries the distinction as `terminal`, and the reason for a
  // projection whose foldable rows are exhausted is `irreducible` with the wall named
  // on the certificate ("the rows still open are the protected recent tail"). The
  // stall flavour (`DECLINED_STALLED`, `project/src/main.rs:985`) is kernel-only —
  // `Plan::bound` guarantees a committed fold shrinks the request — so this asserts
  // the terminal a host actually receives, and additionally requires that it says
  // which wall was hit rather than only that it stopped.
  const stalledReason = (reply: any): string =>
    String(reply?.terminal?.reason ?? reply?.terminal?.certificate?.reason ?? "")
  check(
    "the stop is reported, not silent",
    over(stopped) && !stopped.fold && stopped.terminal?.kind === "irreducible",
    JSON.stringify({ state: stopped.state, tokens: stopped.tokens, target_tokens: stopped.target_tokens, terminal: stopped.terminal ?? null }),
  )
  check(
    "and the reason names the wall rather than absent material",
    stalledReason(stopped).length > 0 && stalledReason(stopped) !== "stalled_summary_gain",
    `reason=${stalledReason(stopped) || "-"} tokens=${stopped.tokens} target=${stopped.target_tokens}`,
  )
  const wide = await call({ version: 2, verb: "sync", session, target_tokens: 20_000, deficit: 0, rows: incoming })
  check(
    "once the projection fits the terminal says so by name",
    wide.ok === true && !wide.fold && wide.terminal?.kind === "within",
    JSON.stringify({ ok: wide.ok, state: wide.state, terminal: wide.terminal ?? null }),
  )
  const retightened = await call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: incoming })
  // Same rows, same window, same size as the turn that stopped. The memory of the
  // stop did not harden into a stall: the answer is the same named wall, and the
  // projection is the same size. Nothing here leans on a projection size alone,
  // which is how the old sentence could pass by accident.
  check(
    "the stop is the same wall when the window tightens again",
    !retightened.fold &&
      Number(retightened.tokens) === Number(stopped.tokens) &&
      retightened.terminal?.kind === "irreducible" &&
      stalledReason(retightened) === stalledReason(stopped),
    JSON.stringify({ tokens: retightened.tokens, stopped: stopped.tokens, terminal: retightened.terminal ?? null }),
  )
  // Absence of a proposal is not by itself proof the session is alive: a daemon that
  // never proposes again would also never refuse. New material under the same window
  // has to draw an answer that accounts for itself — a proposal, or a terminal naming
  // the wall — rather than the stall the old clause expected.
  const regrown = await call({
    version: 2,
    verb: "sync",
    session,
    target_tokens: LIMIT,
    deficit: 0,
    rows: [
      ...incoming,
      ...Array.from({ length: 24 }, (_, index) => smallLocal(`msg_app_${String(index).padStart(3, "0")}`)),
    ],
  })
  check(
    "the session answers again on new material",
    Boolean(regrown.fold) || regrown.terminal !== undefined,
    JSON.stringify({ state: regrown.state, tokens: regrown.tokens, target_tokens: regrown.target_tokens, sources: regrown.fold?.sources ?? null, terminal: regrown.terminal ?? null }),
  )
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
    // D2: shortening is allowed only on large tool results, never user text;
    // the oversized row is therefore a completed tool output of the same size.
    {
      id: "msg_ex_0",
      type: "assistant",
      raw: {
        type: "assistant",
        content: [
          {
            type: "tool",
            name: "bash",
            state: { status: "completed", input: { command: "cat huge.log" }, content: [{ type: "text", text: huge }] },
          },
        ],
      },
    },
    // Answered, so it is history: a request still waiting for its answer is never digested.
    { id: "msg_ex_a", type: "assistant", raw: { type: "assistant", content: [{ type: "text", text: "Read." }] } },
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
      text.includes('retrieve: fold_expand({ handle: "row:') &&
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
  const settings = JSON.parse(await Bun.file(`${import.meta.dir}/../project/settings-v3.json`).text())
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
