// Projection checks for `acp-oc2d`.
//
// Run: bun checks/projection.ts
//
// The wire carries an ordered projection, not a keep/drop pair plus one summary:
// a summary stands where the rows it replaced stood, the rows it did not cover
// keep their order and identity, and a restart reproduces the same array. This is
// what the plugin materialises, so anything asserted here is a request the
// provider would actually receive.

import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { applyProjection } from "../plugin/projection"
import { daemonArgv } from "./daemon-args.ts"
import { policyFile } from "./policy.ts"

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const dir = mkdtempSync(join(tmpdir(), "acp-projection-"))
const session = "ses_projection_checks"
const LIMIT = 1000

interface Daemon {
  call(request: unknown): Promise<any>
  /** Signal the child and resolve once it has actually exited, so a caller that
   * restarts on the same state directory cannot race the dying process's flock. */
  kill(): Promise<void>
}

function start(): Daemon {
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
  void (async () => {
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
  return {
    call: (request: unknown) =>
      new Promise((resolve, reject) => {
        park(verbOf(request), resolve, reject)
        proc.stdin.write(`${JSON.stringify(request)}\n`)
        proc.stdin.flush?.()
      }),
    async kill(): Promise<void> {
      proc.kill()
      await proc.exited
    },
  }
}

const row = (i: number, type: string, text: string) => ({
  id: `msg_${String(i).padStart(3, "0")}`,
  type,
  raw: type === "assistant" ? { type, content: [{ type: "text", text }] } : { type, text },
})
const rows = (n: number) =>
  Array.from({ length: n }, (_, i) =>
    row(i, i % 3 === 2 ? "assistant" : "user", `message ${i} ${"lorem ipsum dolor sit amet ".repeat(32)}`),
  )

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const ids = (reply: any): string[] =>
  (reply.projection ?? []).filter((entry: any) => entry.kind === "message").map((entry: any) => entry.id)
const summaries = (reply: any): any[] =>
  (reply.projection ?? []).filter((entry: any) => entry.kind === "summary")
const covers = (reply: any): string[] => summaries(reply).flatMap((entry: any) => entry.covers ?? [])

let daemon = start()

// 1. A cold session projects every row, in the order it was sent.
const nine = rows(9)
const cold = await daemon.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: nine })
check(
  "a cold projection is every row in order",
  cold.projection?.length === 9 && ids(cold).join(",") === nine.map((r) => r.id).join(","),
  `projected=${cold.projection?.length}`,
)

// 2. After a fold the summary stands where the rows it replaced stood.
check("a fold is proposed", Boolean(cold.fold))
const folded = await daemon.call({ version: 2, verb: "commit", session, fold: cold.fold.token, summary: "SUMMARY-ONE" })
const first = summaries(folded)
check("the committed projection carries one summary", first.length === 1, `summaries=${first.length}`)
check("the summary is first, where its rows stood", folded.projection?.[0]?.kind === "summary")
check("the summary text is the one committed", first[0]?.text === "SUMMARY-ONE", String(first[0]?.text))
check(
  "the summary names the rows it replaced",
  Array.isArray(first[0]?.covers) &&
    first[0].covers.length > 0 &&
    first[0].covers.every((id: string) => nine.some((r) => r.id === id)),
  `covers=${JSON.stringify(first[0]?.covers)}`,
)
// `at` is the position the kernel rendered the block at. It must be the earliest
// row the block covers, not merely one of them: the shim anchors id-less rows
// against it, so a summary placed at a later cover would carry material across
// itself. The daemon checks this before sending; this pins that it stays true of
// what actually crosses the wire.
check("the summary states its render position", typeof first[0]?.at === "string", String(first[0]?.at))
check(
  "the stated position is the first row it covers",
  first[0]?.at === first[0]?.covers?.[0],
  `at=${String(first[0]?.at)} covers=${JSON.stringify(first[0]?.covers?.[0])}`,
)
check(
  "and that row is the earliest of them in emission order",
  first[0]?.covers?.every((id: string) => nine.findIndex((r) => r.id === id) >= nine.findIndex((r) => r.id === first[0].at)),
  `at=${String(first[0]?.at)}`,
)

// 3. Rows the projection does not cover keep their identity and their order.
const twelve = rows(12)
const after = await daemon.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: twelve })
const messageIds = ids(after)
const order = messageIds.map((id) => twelve.findIndex((r) => r.id === id))
check(
  "message entries keep the order the rows arrived in",
  order.every((at, i) => at >= 0 && (i === 0 || at > order[i - 1])),
  JSON.stringify(order),
)
check(
  "no row is projected twice",
  new Set(messageIds).size === messageIds.length && new Set(covers(after)).size === covers(after).length,
)
check(
  "the projection carries fewer rows than were sent",
  (after.projection?.length ?? twelve.length) < twelve.length,
  `projection=${after.projection?.length}`,
)

// 4. A second block projects a second summary, at its own position.
let latest = after
for (let n = 13; n <= 26 && summaries(latest).length < 2; n++) {
  const synced = await daemon.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: rows(n) })
  if (synced.fold) latest = await daemon.call({ version: 2, verb: "commit", session, fold: synced.fold.token, summary: `SUMMARY-${n}` })
}
check("two blocks project two summaries", summaries(latest).length >= 2, `summaries=${summaries(latest).length}`)
// `kinds.indexOf("message") > 0` was all this used to assert, and the truthful
// projection for a prefix of contiguous blocks is "summary,summary,message,…" —
// the same shape a stack at the head produces. So it passed for the right reason
// and would have passed for the wrong one. What actually has to hold is that the
// summaries stand in the order the kernel rendered them and that no row is
// carried across them.
const emitted = rows(26).map((r) => r.id)
const anchorAt = (id: string) => emitted.indexOf(id)
const anchors = summaries(latest).map((entry: any) => String(entry.at))
check(
  "each summary states a position the rows carry",
  anchors.length === summaries(latest).length && anchors.every((id) => anchorAt(id) >= 0),
  anchors.join(","),
)
check(
  "each stated position is the first row it covers",
  summaries(latest).every((entry: any) => entry.at === entry.covers?.[0]),
  anchors.join(","),
)
check(
  "the summaries stand in emission order",
  anchors.every((id, i) => i === 0 || anchorAt(id) > anchorAt(anchors[i - 1])),
  anchors.join(","),
)
const slots: string[] = (latest.projection ?? []).map((entry: any) => (entry.kind === "summary" ? `s:${entry.at}` : entry.id))
const summarySlots = slots.map((slot: string, i: number) => (slot.startsWith("s:") ? i : -1)).filter((i: number) => i >= 0)
check(
  "the projection holds them in that same order",
  summarySlots.length === anchors.length && summarySlots.every((slot, i) => i === 0 || slot > summarySlots[i - 1]),
  slots.join(","),
)
// A row projected before a summary whose anchor precedes it is content moved
// across a block: the summary belongs in front of that row, not behind it.
check(
  "no row is projected in front of a summary that starts before it",
  (latest.projection ?? []).every((entry: any, index: number) => {
    if (entry.kind !== "message") return true
    const position = anchorAt(entry.id)
    return summaries(latest).every(
      (summary: any) => anchorAt(String(summary.at)) > position || slots.indexOf(`s:${summary.at}`) < index,
    )
  }),
  slots.join(","),
)

// 4b. The discriminating case: an unnamed row between the two blocks. It is not
// named by the projection at all, so the shim can only carry it in place — and
// "in place" is between the summary in front of it and the one behind it. Stack
// the summaries and the row lands on the wrong side of both.
{
  const barrierSession = "ses_projection_barrier"
  const first = rows(9)
  const cold = await daemon.call({ version: 2, verb: "sync", session: barrierSession, limit: LIMIT, rows: first })
  await daemon.call({ version: 2, verb: "commit", session: barrierSession, fold: cold.fold.token, summary: "BARRIER-ONE" })
  // Row 9 is a notice with no host id: a barrier the daemon can neither fold nor
  // exclude, and a row the projection therefore cannot name.
  const withNotice = [
    ...first,
    { id: "", type: "notice", raw: { type: "notice", text: "BARRIER-NOTICE" } },
    ...Array.from({ length: 16 }, (_, i) => row(10 + i, "user", `message ${10 + i} ${"lorem ipsum dolor sit amet ".repeat(32)}`)),
  ]
  let grown = await daemon.call({ version: 2, verb: "sync", session: barrierSession, limit: LIMIT, rows: withNotice })
  for (let attempt = 0; attempt < 6 && summaries(grown).length < 3; attempt += 1) {
    if (!grown.fold) break
    grown = await daemon.call({ version: 2, verb: "commit", session: barrierSession, fold: grown.fold.token, summary: `BARRIER-${attempt + 2}` })
    grown = await daemon.call({ version: 2, verb: "sync", session: barrierSession, limit: LIMIT, rows: withNotice })
  }
  const two = summaries(grown)
  check("the barrier session grows a second block", two.length >= 2, `summaries=${two.length}`)
  const request = applyProjection(
    withNotice.map((entry) => ({
      id: entry.id || undefined,
      role: "user" as const,
      content: [{ type: "text", text: (entry.raw as any).text }],
    })),
    grown.projection ?? [],
  )
  const texts = request.map((message) => String((message.content[0] as any)?.text ?? ""))
  const notice = texts.indexOf("BARRIER-NOTICE")
  check("the notice is carried, not dropped", notice >= 0, texts.join("|"))
  // Where the notice belongs: after every entry anchored in front of it and
  // before every entry anchored behind it. That is the whole point of `at` — the
  // shim has no other way to know where an unnamed row stood. A projection that
  // stacks its summaries at the head, or anchors one at the wrong row, changes
  // this count.
  const noticeAt = withNotice.findIndex((entry) => entry.id === "")
  const emission = (id: string) => withNotice.findIndex((entry) => entry.id === id)
  const anchoredBefore = (entries: any[]) =>
    entries.filter((entry: any) =>
      entry.kind === "summary"
        ? emission(String(entry.at)) >= 0 && emission(String(entry.at)) < noticeAt
        : emission(entry.id) >= 0 && emission(entry.id) < noticeAt,
    ).length
  check(
    "the notice stands after exactly the entries anchored in front of it",
    notice === anchoredBefore(grown.projection ?? []),
    `notice=${notice} expected=${anchoredBefore(grown.projection ?? [])}`,
  )
  // Negative case: move one summary to a *later* row it already covers. The
  // anchor is still one of its own covers and still climbs, so the projection is
  // one the shim must serve — and it must serve it at the row the anchor names.
  // A shim that placed a summary at "the first row it covers" instead of the row
  // it says would produce the identical output for both projections, which is what
  // this rejects. (The daemon enforces at == covers[0], so this shape only exists
  // in a probe; the shim may not rely on the daemon's habit.)
  const flat = withNotice.map((entry) => ({
    id: entry.id || undefined,
    role: "user" as const,
    content: [{ type: "text", text: (entry.raw as any).text }],
  }))
  const multi = summaries(grown).find((entry: any) => (entry.covers ?? []).length >= 2)
  check("a summary with more than one covered row exists", Boolean(multi), JSON.stringify(summaries(grown).map((entry: any) => entry.covers)))
  if (multi) {
    const moved = (grown.projection ?? []).map((entry: any) =>
      entry.kind === "summary" && entry.block === multi.block ? { ...entry, at: String(multi.covers[1]) } : entry,
    )
    const originalTexts = applyProjection(flat, grown.projection ?? []).map((message) =>
      String((message.content[0] as any)?.text ?? ""),
    )
    const movedTexts = applyProjection(flat, moved).map((message) => String((message.content[0] as any)?.text ?? ""))
    check(
      "a summary anchored at a later row it covers is served",
      movedTexts.length === originalTexts.length && movedTexts.includes(String(multi.text)),
      `original=${originalTexts.length} moved=${movedTexts.length}`,
    )
  }
  // The placement rule on its own, with an unnamed row between the two rows the
  // summary covers: anchored at the first, the summary stands in front of the
  // notice; anchored at the second, behind it. A shim that read "the first cover
  // is the position" would place both summaries in front and could not tell the
  // projections apart, which is what this case rejects. The daemon always emits
  // `at == covers[0]`, so the second shape exists only in a probe — the shim may
  // not rely on the daemon's habit.
  const probeRows = [
    { id: "p1", role: "user" as const, content: [{ type: "text", text: "one" }] },
    { role: "user" as const, content: [{ type: "text", text: "NOTICE" }] },
    { id: "p2", role: "user" as const, content: [{ type: "text", text: "two" }] },
    { id: "p3", role: "user" as const, content: [{ type: "text", text: "three" }] },
  ]
  const atFirst = applyProjection(probeRows, [
    { kind: "summary", block: 1, text: "PROBE", at: "p1", covers: ["p1", "p2"] },
    { kind: "message", id: "p3" },
  ] as never)
  const atSecond = applyProjection(probeRows, [
    { kind: "summary", block: 1, text: "PROBE", at: "p2", covers: ["p1", "p2"] },
    { kind: "message", id: "p3" },
  ] as never)
  const atFirstTexts = atFirst.map((message) => String((message.content[0] as any)?.text ?? ""))
  const atSecondTexts = atSecond.map((message) => String((message.content[0] as any)?.text ?? ""))
  check("a summary anchored at its first covered row stands in front of the notice", atFirstTexts.join("|") === "PROBE|NOTICE|three", atFirstTexts.join("|"))
  check(
    "the same summary anchored at its second covered row stands behind the notice",
    atSecondTexts.join("|") === "NOTICE|PROBE|three",
    atSecondTexts.join("|"),
  )
}

// 5. A restart reproduces the same projection.
const settled = rows(26)
const confirm = await daemon.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: settled })
const before = JSON.stringify(confirm.projection ?? null)
check("there is a projection to compare", Array.isArray(confirm.projection) && confirm.projection.length > 0, before)
await daemon.kill()
daemon = start()
const again = await daemon.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: settled })
check("a restart reproduces the same projection", JSON.stringify(again.projection ?? null) === before, "projection differs")

// 6. Nothing is projected that was not sent.
const known = new Set(settled.map((r) => r.id))
check(
  "every projected row is a row that was sent",
  ids(again).length > 0 && ids(again).every((id) => known.has(id)),
  `projected=${ids(again).length}`,
)
check("every covered id is a row that was sent", covers(again).every((id) => known.has(id)))

// 7. State written by the previous run keeps taking new writes.
//
// The projection was re-read from disk above; this step proves the same session
// still accepts rows after the restart, that the blocks keep their positions
// while the new rows append behind them, and that a further fold commits on top
// of the recovered state instead of starting over.
const grown = [...settled, ...rows(28).slice(26)]
const resumed = await daemon.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: grown })
check("a recovered session accepts a new write", resumed.ok === true && resumed.verb === "sync", JSON.stringify(resumed).slice(0, 200))
check(
  "the recovered summaries keep their positions",
  JSON.stringify(summaries(resumed)) === JSON.stringify(summaries(again)),
  `${summaries(resumed).length} vs ${summaries(again).length}`,
)
check(
  "the new rows append behind them",
  ids(resumed).slice(-2).join(",") === grown.slice(-2).map((r) => r.id).join(","),
  JSON.stringify(ids(resumed).slice(-2)),
)
if (resumed.fold) {
  const further = await daemon.call({ version: 2, verb: "commit", session, fold: resumed.fold.token, summary: "SUMMARY-AFTER-RESTART" })
  check("a fold commits on top of recovered state", further.ok === true && further.verb === "commit" && further.accept === "committed", JSON.stringify(further).slice(0, 200))
  // A fold over the recovered state either adds a leaf beside the older blocks
  // or merges them; both are legitimate, and which one happens depends on how
  // many blocks stand. What must hold either way is that the new summary is in
  // the projection and that the rows it kept are still in the order they
  // arrived in — a fold that reordered them would send a different conversation.
  const kept = ids(further)
  const before = ids(resumed)
  check(
    "the new summary stands in the recovered projection",
    summaries(further).some((entry: any) => entry.text === "SUMMARY-AFTER-RESTART"),
    JSON.stringify(summaries(further).map((entry: any) => entry.text)),
  )
  check(
    "the rows the fold kept are still in the order they arrived",
    JSON.stringify(kept) === JSON.stringify(before.filter((id) => kept.includes(id))),
    JSON.stringify(kept.slice(0, 4)),
  )
  check("the newest row is still last", kept.at(-1) === grown.at(-1)?.id, String(kept.at(-1)))
}

// 8. A row the host never named is a barrier. The shim carries such a row
// verbatim because nothing can address it, so the daemon may neither fold it nor
// exclude it nor name it: covering it would leave its text in the request *and*
// inside a summary, which is the one way a projection can add content it did not
// account for.
{
  const unnamedSession = "ses_projection_unnamed"
  const plain = rows(12)
  const mixed = plain.map((entry, i) => (i === 2 ? { ...entry, id: "" } : entry))
  const first = await daemon.call({ version: 2, verb: "sync", session: unnamedSession, limit: LIMIT, rows: mixed })
  check("a session with an unnamed row still opens", first.ok === true && first.verb === "sync", JSON.stringify(first).slice(0, 200))
  check(
    "no entry names the unnamed row",
    !(first.projection ?? []).some((entry: any) => entry.kind === "message" && entry.id === ""),
    JSON.stringify((first.projection ?? []).map((entry: any) => entry.id ?? entry.kind)),
  )
  check("no summary claims it", !covers(first).includes(""), JSON.stringify(covers(first)))
  check(
    "the diagnostics do not decide about it",
    !(first.keep ?? []).includes("") && !(first.drop ?? []).includes(""),
    `keep=${(first.keep ?? []).length} drop=${(first.drop ?? []).length}`,
  )
  // The barrier only proves something if a fold was there to be stopped: assert
  // the offer itself, then the stopping, so a daemon that stopped proposing at
  // all cannot pass this section by skipping it.
  // The v1 fold object carried `first_n` (how many leading rows the fold covers);
  // protocol v2 publishes no such scalar — `sources` is the covered row list, so
  // its length is the same fact. `budget` is gone from the protocol entirely.
  check(
    "a fold is offered in front of the barrier",
    Boolean(first.fold),
    first.fold ? `sources=${first.fold.sources?.length ?? "?"}` : "no fold offered",
  )
  // The property, not a count. `sources.length <= 2` was only ever true while the
  // daemon happened to choose the leading prefix as its span; whether it folds the
  // material in front of the barrier or the material behind it is a policy choice,
  // and both are legal as long as the span never covers the row nothing can name
  // and never jumps over it. That is a stronger claim than the old literal: a
  // fold that covered the unnamed row, or one that stitched rows from both sides
  // of it into one run, fails here even when its length would have been legal.
  const barrierAt = mixed.findIndex((entry) => entry.id === "")
  const order = mixed.map((entry) => entry.id)
  check(
    "the fold stops at the barrier instead of covering it",
    Boolean(first.fold) &&
      Array.isArray(first.fold.sources) &&
      first.fold.sources.length > 0 &&
      first.fold.sources.every((id: string) => id !== "") &&
      first.fold.sources.every(
        (id: string, at: number) => at === 0 || order.indexOf(id) === order.indexOf(first.fold.sources[at - 1]) + 1,
      ) &&
      !(first.fold.sources as string[]).includes(mixed[barrierAt]?.id),
    first.fold ? `sources=${JSON.stringify(first.fold.sources)} barrier at ${barrierAt}` : "no fold",
  )
  if (first.fold) {
    const done = await daemon.call({
      version: 2,
      verb: "commit",
      session: unnamedSession,
      fold: first.fold.token,
      summary: "SUMMARY-BEFORE-THE-BARRIER",
    })
    check("the fold in front of the barrier commits", done.ok === true && done.verb === "commit", JSON.stringify(done).slice(0, 200))
    check(
      "the summary does not reach across it",
      !covers(done).includes("") && covers(done).length > 0,
      JSON.stringify(covers(done)),
    )
    check(
      "the unnamed row is still not named after the fold",
      !(done.projection ?? []).some((entry: any) => entry.kind === "message" && entry.id === ""),
      JSON.stringify((done.projection ?? []).map((entry: any) => entry.id ?? entry.kind)),
    )
  }
}

// 9. Two rows answering to one name is ambiguous, not a projection: the shim
// refuses such an array and the daemon refuses to build one, so neither side has
// to guess which copy an entry meant.
{
  const twins = "ses_projection_twins"
  const doubled = rows(6).map((entry, i) => (i === 1 ? { ...entry, id: "msg_000" } : entry))
  const refused = await daemon.call({ version: 2, verb: "sync", session: twins, limit: LIMIT, rows: doubled })
  check(
    "a duplicate host id refuses the projection",
    refused.ok === false && refused.error?.code === "id_gap",
    JSON.stringify(refused).slice(0, 200),
  )
  check(
    "the refusal names the id it could not disambiguate",
    String(refused.error?.detail ?? "").includes("msg_000"),
    String(refused.error?.detail ?? ""),
  )
  const unique = await daemon.call({ version: 2, verb: "sync", session: twins, limit: LIMIT, rows: rows(6) })
  check("the same rows with unique ids are served", unique.ok === true && unique.verb === "sync", JSON.stringify(unique).slice(0, 200))
}

await daemon.kill()
rmSync(dir, { recursive: true, force: true })
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
