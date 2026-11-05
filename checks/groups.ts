// Tool-group checks for `acp-oc2d`.
//
// Run: bun checks/groups.ts
//
// A tool call and its result are one exchange: folding half of it produces a
// request the provider rejects, and the point of folding is to make the request
// smaller, not broken. These checks drive real round trips through the daemon and
// assert that the group is folded whole, that a late result is absorbed by a
// rewrite rather than by splitting the group, and that an oversized exchange is
// excluded whole or not at all — including a request that is over badly enough to
// need several exclusions in one sync, which the daemon must take together rather
// than spend one per turn and hand the provider a request it knows is too large.

import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const dir = mkdtempSync(join(tmpdir(), "acp-groups-"))
const session = "ses_group_checks"
const LIMIT = 1000

// Restarts are part of the contract these checks pin, so the child is held in a
// variable `start` reassigns: `call` always writes to the process that is live.
let proc: any
proc = start(dir)

let buffer = ""
let waiting: ((value: any) => void)[] = []
const decoder = new TextDecoder()

function start(at: string) {
  const child = Bun.spawn([BIN, at], { stdin: "pipe", stdout: "pipe", stderr: "inherit" })
  const reader = (child.stdout as ReadableStream<Uint8Array>).getReader()
  void (async () => {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return
      buffer += decoder.decode(value, { stream: true })
      for (let nl = buffer.indexOf("\n"); nl >= 0; nl = buffer.indexOf("\n")) {
        const line = buffer.slice(0, nl)
        buffer = buffer.slice(nl + 1)
        if (line.trim()) waiting.shift()?.(JSON.parse(line))
      }
    }
  })()
  proc = child
  return child
}

function call(request: unknown): Promise<any> {
  return new Promise((resolve) => {
    waiting.push(resolve)
    ;(proc.stdin as any).write(`${JSON.stringify(request)}\n`)
    ;(proc.stdin as any).flush?.()
  })
}

const filler = "lorem ipsum dolor sit amet "
const user = (id: string, text: string) => ({ id, type: "user", raw: { type: "user", text } })
const call_ = (id: string, callId: string, text: string) => ({
  id,
  type: "assistant",
  raw: { type: "assistant", content: [{ type: "tool-call", id: callId, name: "read", input: { path: text } }] },
})
const calls = (id: string, callIds: string[], text: string) => ({
  id,
  type: "assistant",
  raw: {
    type: "assistant",
    content: callIds.map((callId) => ({ type: "tool-call", id: callId, name: "read", input: { path: text } })),
  },
})
const result = (id: string, callId: string, text: string) => ({
  id,
  type: "tool",
  raw: { type: "tool", content: [{ type: "tool-result", id: callId, result: { output: text } }] },
})
const rows = (n: number) =>
  Array.from({ length: n }, (_, i) => user(`msg_${String(i).padStart(3, "0")}`, `message ${i} ${filler.repeat(12)}`))

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const summaries = (reply: any): any[] => (reply.projection ?? []).filter((entry: any) => entry.kind === "summary")
const covers = (reply: any): string[] => summaries(reply).flatMap((entry: any) => entry.covers ?? [])
const ids = (reply: any): string[] =>
  (reply.projection ?? []).filter((entry: any) => entry.kind === "message").map((entry: any) => entry.id)

// 1. A fold that reaches a tool exchange takes the call and its result.
const exchange = [
  user("msg_000", `message 0 ${filler.repeat(12)}`),
  call_("msg_001", "call_a", "read the file"),
  result("msg_002", "call_a", "the file contents"),
  ...rows(12).slice(3),
]
const synced = await call({ op: "sync", session, limit: LIMIT, rows: exchange })
check("a fold is proposed over the exchange", Boolean(synced.fold), JSON.stringify(synced.fold?.first_n))
const folded = synced.fold ? await call({ op: "commit", session, fold: synced.fold.id, summary: "SUMMARY-WITH-CALL" }) : synced
const taken = covers(folded)
const callTaken = taken.includes("msg_001")
const resultTaken = taken.includes("msg_002")
check(
  "the call and its result are folded together or not at all",
  callTaken === resultTaken,
  `call=${callTaken} result=${resultTaken} covers=${JSON.stringify(taken)}`,
)
// "Not projected" is only legal when a summary stands for the rows instead:
// otherwise the exchange vanished from the request without a fold to explain it.
const callVisible = ids(folded).includes("msg_001")
const resultVisible = ids(folded).includes("msg_002")
check(
  "the exchange is accounted for rather than dropped",
  callVisible === resultVisible && (callVisible || callTaken),
  `call=${callVisible} result=${resultVisible} covered=${callTaken}`,
)
check("the fold is accepted", folded.accept === "committed", String(folded.accept))

// 2. A result that arrives after its call does not split the group: the row is
//    absorbed by a rewrite, and the projection still shows the result only after
//    the call it belongs to.
const late = [
  ...exchange,
  result("msg_late", "call_a", "a second result for the same call"),
]
const rewritten = await call({ op: "sync", session, limit: LIMIT_SAFE(), rows: late })
check("a late result forces a rewrite", Boolean(rewritten.rewrite), JSON.stringify(rewritten.rewrite?.changed ?? null))
check("the rewrite does not fail the session", rewritten.op === "ok", String(rewritten.kind ?? ""))
// The claims below are stated separately on purpose. The tolerant branch this
// replaces asserted neither and passed either way.
const order = (rewritten.projection ?? []).map((entry: any) => (entry.kind === "summary" ? "summary" : entry.id))
// `indexOf` returns -1 when nothing matched, and -1 makes "after the summary"
// true for every position: a check written that way passes on a projection with
// no summary at all. When a summary stands in front of the row the result must
// come after it; when none does — a rewrite of the folded rows drops the block
// that stood for them, so this is the ordinary case — the result must be present
// exactly once and last, because it is the newest row the host sent.
const summaryAt = order.indexOf("summary")
const lateAt = order.indexOf("msg_late")
// Three separate claims, because one disjunction over them passes too easily:
// an `||` whose left side is "no summary exists" is satisfied by any projection
// that merely names the row, and a `covered` arm would accept the row being
// folded away seconds after it arrived. Each claim below can fail on its own.
check(
  "the late result is projected exactly once",
  ids(rewritten).filter((id) => id === "msg_late").length === 1,
  JSON.stringify(ids(rewritten)),
)
check(
  "the late result is not folded into a summary",
  !covers(rewritten).includes("msg_late"),
  JSON.stringify(covers(rewritten)),
)
check(
  "the late result stands after every summary, and last",
  lateAt >= 0 && (summaryAt < 0 || lateAt > summaryAt) && lateAt === order.length - 1,
  `late=${lateAt} summary=${summaryAt} order=${order.join(",")}`,
)

// 3. An oversized exchange is excluded whole, in one transaction.
const huge = "lorem ipsum dolor sit amet ".repeat(200)
const oversized = [
  user("msg_big_0", `opening ${filler.repeat(12)}`),
  call_("msg_big_1", "call_big", huge),
  result("msg_big_2", "call_big", huge),
  ...rows(4).map((r, i) => ({ ...r, id: `msg_tail_${i}` })),
]
const excluded = await call({ op: "sync", session: "ses_group_exclusion", limit: LIMIT, rows: oversized })
check("an oversized exchange is withheld whole", excluded.structural?.kind === "omit", JSON.stringify(excluded.structural ?? null))
check("the whole exchange goes, not one row of it", excluded.structural?.rows === 2, `rows=${excluded.structural?.rows}`)
check(
  "neither half of the exchange is projected",
  !ids(excluded).includes("msg_big_1") && !ids(excluded).includes("msg_big_2"),
  ids(excluded).join(","),
)
const again = await call({ op: "sync", session: "ses_group_exclusion", limit: LIMIT, rows: oversized })
// "Not twice" has to mean the rows are still gone *and* no second exclusion is
// offered: a check that only compared the reply's kind passed on a daemon that
// had re-offered a different structural move over the same request.
check(
  "the exclusion is not proposed twice",
  again.structural?.kind !== "omit" && !ids(again).includes("msg_big_1") && !ids(again).includes("msg_big_2"),
  JSON.stringify(again.structural ?? null),
)

function LIMIT_SAFE() {
  return 1_000_000
}

// 4. A proposal made against material that then changed fails safely: the
//    commit is refused with a named error instead of being applied to a
//    projection it was never planned for, and the session keeps working.
const stale = "ses_group_stale"
const base = rows(12)
let offered: any = null
for (const n of [9, 10, 11, 12]) {
  const reply = await call({ op: "sync", session: stale, limit: 400, rows: base.slice(0, n) })
  if (reply.fold) {
    offered = reply.fold
    break
  }
}
check("a fold is offered before the material changes", Boolean(offered), JSON.stringify(offered ?? null))
if (offered) {
  const changed = base.map((row, index) => (index === 3 ? { ...row, raw: { ...row.raw, text: "rewritten after the proposal" } } : row))
  const rewrite = await call({ op: "sync", session: stale, limit: 400, rows: changed })
  check("the change is absorbed as a rewrite", Boolean(rewrite.rewrite), JSON.stringify(rewrite.rewrite?.changed ?? null))
  const refused = await call({ op: "commit", session: stale, fold: offered!.id, summary: "SUMMARY OVER MOVED MATERIAL" })
  check("a stale proposal is refused, not applied", refused.op === "error", JSON.stringify(refused).slice(0, 240))
  // Exactly two refusals are possible here: the rewrite replaced `pending`
  // (`stale_fold`) or cleared it (`no_fold`). A broader list would accept a
  // refusal that named some other stage.
  check("the refusal names a known failure", ["stale_fold", "no_fold"].includes(String(refused.kind)), String(refused.kind))
  const after = await call({ op: "sync", session: stale, limit: 400, rows: changed })
  check("the session keeps working after the refusal", after.op === "ok", JSON.stringify(after).slice(0, 200))
}

// 5. Nothing about the exchange is lost silently: the daemon still holds every
//    row it was given, so a later reset can be fed them back.
const status = await call({ op: "status", session })
check("the daemon holds the rows it was given", status.messages === late.length, `messages=${status.messages} sent=${late.length}`)

// 6. Grouping does not depend on which field names the role. OpenCode rows carry
//    `role`, the transcript this daemon stores carries `type`, and a host may mix
//    them in one turn. An exchange split across the two spellings is still one
//    exchange: excluding half of it would hand the provider a result with no call.
const mixedHuge = "lorem ipsum dolor sit amet ".repeat(200)
const mixed = [
  user("msg_mix_0", `opening ${filler.repeat(12)}`),
  {
    id: "msg_mix_1",
    role: "assistant",
    raw: {
      role: "assistant",
      content: [{ type: "tool-call", id: "call_mix", name: "read", input: { path: mixedHuge } }],
    },
  },
  {
    id: "msg_mix_2",
    type: "tool",
    raw: {
      type: "tool",
      content: [{ type: "tool-result", id: "call_mix", result: { output: mixedHuge } }],
    },
  },
  ...rows(9).map((row, i) => ({ ...row, id: `msg_mix_tail_${i}` })),
]
const mixedReply = await call({ op: "sync", session: "ses_group_mixed", limit: LIMIT, rows: mixed })
check(
  "an exchange spelled with role and type is still one exchange",
  mixedReply.structural?.kind === "omit" && mixedReply.structural?.rows === 2,
  JSON.stringify(mixedReply.structural ?? null),
)
check(
  "neither spelling of the exchange is projected",
  !ids(mixedReply).includes("msg_mix_1") && !ids(mixedReply).includes("msg_mix_2"),
  ids(mixedReply).join(","),
)

// 7. A request that is badly over needs more than one exclusion. Each exclusion
//    is bounded by the same policy that produces it — one whole exchange, outside
//    the kept tail — so a turn that ships after the first one is refused by the
//    provider with legal moves still available. The daemon keeps taking them
//    until the projection fits or nothing legal is left, and says how many it took.
const big = "lorem ipsum dolor sit amet ".repeat(120)
const crowded = [
  user("msg_pack_0", `opening ${filler.repeat(12)}`),
  call_("msg_pack_1", "call_pack_a", big),
  result("msg_pack_2", "call_pack_a", big),
  user("msg_pack_3", `between ${filler.repeat(12)}`),
  call_("msg_pack_4", "call_pack_b", big),
  result("msg_pack_5", "call_pack_b", big),
  ...rows(12).map((row) => ({ ...row, id: `msg_pack_${row.id}` })),
]
const packed = await call({ op: "sync", session: "ses_group_packed", limit: LIMIT, rows: crowded })
check(
  "a crowded request gives up more than one exchange in one turn",
  packed.structural?.kind === "omit" && packed.structural?.moves === 2,
  JSON.stringify(packed.structural ?? null),
)
check(
  "both exchanges are gone, not just the first",
  !["msg_pack_1", "msg_pack_2", "msg_pack_4", "msg_pack_5"].some((id) => ids(packed).includes(id)),
  ids(packed).join(","),
)
// The control is the same rows in a session that is nowhere near its window, so
// nothing is excluded there. Comparing the two turns against each other is what
// makes this a claim about the moves: the packed turn must be smaller by roughly
// the two payloads that were taken (each `big` is ~810 tokens), which a turn that
// gave up only one exchange — or none — cannot satisfy.
const control = await call({ op: "sync", session: "ses_group_packed_control", limit: 1_000_000, rows: crowded })
check(
  "the two excluded exchanges are what made the request smaller",
  Number(control.tokens ?? 0) - Number(packed.tokens ?? 0) >= 1_500,
  `control=${control.tokens} packed=${packed.tokens}`,
)

// 8. The loop is bounded by the state, not by a constant. Six exchanges are all
//    legal moves at once; a fixed cap of four would leave two behind while the
//    report said nothing legal was left. The daemon must take all six and must
//    not claim exhaustion it did not reach.
const exchangeIds = Array.from({ length: 6 }, (_, i) => [`msg_wide_${i * 2 + 1}`, `msg_wide_${i * 2 + 2}`]).flat()
const many = [
  user("msg_wide_0", `opening ${filler.repeat(12)}`),
  ...Array.from({ length: 6 }, (_, i) => [
    call_(`msg_wide_${i * 2 + 1}`, `call_wide_${i}`, big),
    result(`msg_wide_${i * 2 + 2}`, `call_wide_${i}`, big),
  ]).flat(),
  ...rows(12).map((row) => ({ ...row, id: `msg_wide_${row.id}` })),
]
const wide = await call({ op: "sync", session: "ses_group_wide", limit: LIMIT, rows: many })
check(
  "every legal move is taken in the turn that needs it",
  wide.structural?.kind === "omit" && wide.structural?.moves === 6,
  JSON.stringify(wide.structural ?? null),
)
check(
  "no exchange is left behind",
  !ids(wide).some((id: string) => exchangeIds.includes(id)),
  ids(wide).join(","),
)
check(
  "exhaustion is not claimed when the moves ran out",
  Boolean(wide.structural) && wide.structural.exhausted === undefined,
  JSON.stringify(wide.structural ?? null),
)

// 9. A restart must not lose an exchange. Grouping is what keeps a call and its
// result one unit; a replay that rebuilt the history without it would hand the
// kernel a history where the pair can be split, and the rows would compare
// unequal to what the host sends — a rewrite on every turn that follows.
{
  const restartDir = mkdtempSync(join(tmpdir(), "acp-group-restart-"))
  const keep = "ses_group_restart"
  let d = start(restartDir)
  const exchange = [
    user("msg_r0", `opening ${filler.repeat(12)}`),
    call_("msg_r1", "call_r", `read ${filler.repeat(4)}`),
    result("msg_r2", "call_r", `payload ${filler.repeat(120)}`),
    ...rows(10).map((row) => ({ ...row, id: row.id.replace("msg_", "msg_r") })),
  ]
  const beforeRestart = await call({ op: "sync", session: keep, limit: LIMIT, rows: exchange })
  check("the restart fixture opens", beforeRestart.op === "ok", String(beforeRestart.kind ?? ""))
  d.kill()
  d = start(restartDir)
  // A second exchange arrives after the restart. The first one is already
  // excluded and stays excluded, so the only thing this turn can act on is the
  // new pair: excluding one half of it and leaving the other is what a replay
  // that lost the group would allow.
  const second = [
    user("msg_s0", `second opening ${filler.repeat(12)}`),
    call_("msg_s1", "call_s", `read ${filler.repeat(4)}`),
    result("msg_s2", "call_s", `payload ${filler.repeat(120)}`),
    ...rows(10).map((row) => ({ ...row, id: row.id.replace("msg_", "msg_s") })),
  ]
  const afterRestart = await call({ op: "sync", session: keep, limit: LIMIT, rows: [...exchange, ...second] })
  check("the recovered session answers", afterRestart.op === "ok", String(afterRestart.kind ?? ""))
  check(
    "a restart does not rewrite the same rows",
    Number(afterRestart.rewrite?.changed ?? 0) === 0,
    JSON.stringify(afterRestart.rewrite ?? null),
  )
  check(
    "the exchange that arrives after the restart is withheld as a pair",
    afterRestart.structural?.kind === "omit" &&
      afterRestart.structural?.rows === 2 &&
      ["msg_r1", "msg_s1"].includes(String(afterRestart.structural?.id ?? "")),
    JSON.stringify(afterRestart.structural ?? null),
  )
  // Which exchange the turn acts on is the policy's business — the rows before
  // the restart are candidates again once the appended rows change the history the
  // obligation was keyed by. What must hold either way is that no half of a pair
  // is projected while the other half is gone.
  const halves = [
    ["msg_r1", "msg_r2"],
    ["msg_s1", "msg_s2"],
  ]
  check(
    "and no half of either exchange is left in the request",
    halves.every(([call, result]) => ids(afterRestart).includes(call) === ids(afterRestart).includes(result)),
    ids(afterRestart).join(","),
  )
  d.kill()
  rmSync(restartDir, { recursive: true, force: true })
  // The daemon this section killed is the one `call` writes to, so it is
  // replaced before the next section runs: a check that starts with a dead child
  // would report a broken pipe instead of a behaviour.
  d = start(dir)
}

// 10. A row that names two calls already owned by two different rows merges both
// exchanges. If the bridge only rebound itself, the first owners would keep their
// own groups and an exclusion could take one half of the exchange while leaving
// the other in the request.
{
  const bridge = "ses_group_bridge"
  const big = `payload ${filler.repeat(120)}`
  const message = [
    user("msg_br_0", `start ${filler.repeat(12)}`),
    call_("msg_br_1", "call_a", big),
    call_("msg_br_2", "call_b", big),
    calls("msg_br_3", ["call_a", "call_b"], big),
    result("msg_br_4", "call_a", big),
    result("msg_br_5", "call_b", big),
    ...rows(10).map((row) => ({ ...row, id: row.id.replace("msg_", "msg_br_s") })),
  ]
  const synced = await call({ op: "sync", session: bridge, limit: LIMIT, rows: message })
  check(
    "a bridge row makes one exchange of every row it joins",
    synced.structural?.kind === "omit" && synced.structural?.rows === 5,
    JSON.stringify(synced.structural ?? null),
  )
  check(
    "no half of a bridged exchange is still projected",
    !ids(synced).some((id: string) => ["msg_br_1", "msg_br_2", "msg_br_3", "msg_br_4", "msg_br_5"].includes(id)),
    JSON.stringify(ids(synced)),
  )
}

// 11. The exclusion floor is half the working window, and it is a floor in both
// directions: a payload below it is never worth a permanent exclusion, and a
// payload at or above it is taken. The two probes below differ only in how long
// the payload is, one token count either side of that half, so neither the shape
// of the row nor the state of the session can explain a difference in outcome.
//
// The length that lands on a given token count is derived from the daemon: a
// single probe row measures what a row of known length costs, which removes any
// guess at how the daemon serialises what it stores.
{
  const probeChars = 4_000
  const probe = "msg_floor_probe"
  const measured = await call({
    op: "sync",
    session: "ses_group_floor_base",
    limit: 1_000_000,
    rows: [
      {
        id: probe,
        type: "tool",
        raw: { type: "tool", content: [{ type: "tool-result", id: "call_floor_probe", result: { output: "p".repeat(probeChars) } }] },
      },
    ],
  })
  const probeTokens = Number(measured.tokens ?? 0)
  check("the daemon sizes a probe row", probeTokens > probeChars / 4, `tokens=${probeTokens} chars=${probeChars}`)
  // tokens = ceil(stored / 4) and stored = fixed + payloadChars, so this recovers
  // `fixed` to within three characters — and any of those three lands the probes
  // below on the exact token count asked for.
  const fixed = 4 * probeTokens - probeChars
  const charsFor = (tokens: number) => 4 * tokens - fixed

  const ceilingOf = (reply: any): number => Number(reply?.budget?.ceiling ?? Math.floor((LIMIT * 3) / 4))
  // The floor belongs to the window the checks below run in, not to the probe's:
  // the probe used a window of its own to measure a row, and `ceiling` is
  // reported per turn.
  const windowProbe = await call({
    op: "sync",
    session: "ses_group_floor_window",
    limit: LIMIT,
    rows: [user("msg_floor_window", "one row")],
  })
  const window = ceilingOf(windowProbe)
  const floor = Math.floor(window / 2)
  check("the turn's window is the one the daemon reports", window > 1, `window=${window}`)
  check("the floor is half of it", floor > 1, `floor=${floor}`)

  const payload = (id: string, chars: number) => ({
    id,
    type: "tool",
    raw: {
      type: "tool",
      // The call id is claimed by no row here, so the result stays ungrouped and
      // the floor is the only rule that can decide about it.
      content: [{ type: "tool-result", id: `call_${id}`, result: { output: "p".repeat(Math.max(1, chars)) } }],
    },
  })
  const crowded = (extra: Record<string, unknown>) => [
    user("msg_floor_0", `opening ${filler.repeat(12)}`),
    extra,
    ...rows(12).map((row) => ({ ...row, id: `msg_floor_s_${row.id}` })),
  ]

  const below = "msg_floor_below"
  const under = await call({
    op: "sync",
    session: "ses_group_floor_under",
    limit: LIMIT,
    rows: crowded(payload(below, charsFor(floor - 2))),
  })
  check(
    "the sub-floor turn is over the window, so the move was there to take",
    Number(under.tokens ?? 0) > ceilingOf(under),
    `tokens=${under.tokens} ceiling=${ceilingOf(under)}`,
  )
  check("a payload below half the working window is not excluded", under.structural === null || under.structural === undefined, JSON.stringify(under.structural ?? null))
  check("the sub-floor payload is still projected", ids(under).includes(below), JSON.stringify(ids(under)))

  const above = "msg_floor_above"
  const over = await call({
    op: "sync",
    session: "ses_group_floor_over",
    limit: LIMIT,
    rows: crowded(payload(above, charsFor(floor + 2))),
  })
  check(
    "the over-floor turn is over the window too",
    Number(over.tokens ?? 0) > ceilingOf(over),
    `tokens=${over.tokens} ceiling=${ceilingOf(over)}`,
  )
  check(
    "a payload above half the working window is excluded whole",
    over.structural?.kind === "omit" && over.structural?.rows === 1 && over.structural?.id === above,
    JSON.stringify(over.structural ?? null),
  )
  check("the excluded payload is gone", !ids(over).includes(above), JSON.stringify(ids(over)))

  // At the floor is already a candidate: the skip is "smaller than", not "no
  // larger than", so a payload of exactly half the working window is taken.
  const atFloor = "msg_floor_at"
  const at = await call({
    op: "sync",
    session: "ses_group_floor_at",
    limit: LIMIT,
    rows: crowded(payload(atFloor, charsFor(floor))),
  })
  check(
    "the at-floor turn is over the window too",
    Number(at.tokens ?? 0) > ceilingOf(at),
    `tokens=${at.tokens} ceiling=${ceilingOf(at)}`,
  )
  check(
    "a payload of exactly half the working window is excluded",
    at.structural?.kind === "omit" && at.structural?.rows === 1 && at.structural?.id === atFloor,
    JSON.stringify(at.structural ?? null),
  )
}

proc.kill()
rmSync(dir, { recursive: true, force: true })
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
