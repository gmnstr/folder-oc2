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

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const dir = mkdtempSync(join(tmpdir(), "acp-projection-"))
const session = "ses_projection_checks"
const LIMIT = 1000

interface Daemon {
  call(request: unknown): Promise<any>
  kill(): void
}

function start(): Daemon {
  const proc = Bun.spawn([BIN, dir], { stdin: "pipe", stdout: "pipe", stderr: "inherit" })
  let buffer = ""
  const waiting: ((value: any) => void)[] = []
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
        if (line.trim()) waiting.shift()?.(JSON.parse(line))
      }
    }
  })()
  return {
    call: (request: unknown) =>
      new Promise((resolve) => {
        waiting.push(resolve)
        ;(proc.stdin as any).write(`${JSON.stringify(request)}\n`)
        ;(proc.stdin as any).flush?.()
      }),
    kill: () => proc.kill(),
  }
}

const row = (i: number, type: string, text: string) => ({
  id: `msg_${String(i).padStart(3, "0")}`,
  type,
  raw: type === "assistant" ? { type, content: [{ type: "text", text }] } : { type, text },
})
const rows = (n: number) =>
  Array.from({ length: n }, (_, i) =>
    row(i, i % 3 === 2 ? "assistant" : "user", `message ${i} ${"lorem ipsum dolor sit amet ".repeat(12)}`),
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
const cold = await daemon.call({ op: "sync", session, limit: LIMIT, rows: nine })
check(
  "a cold projection is every row in order",
  cold.projection?.length === 9 && ids(cold).join(",") === nine.map((r) => r.id).join(","),
  `projected=${cold.projection?.length}`,
)

// 2. After a fold the summary stands where the rows it replaced stood.
check("a fold is proposed", Boolean(cold.fold))
const folded = await daemon.call({ op: "commit", session, fold: cold.fold.id, summary: "SUMMARY-ONE" })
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
const after = await daemon.call({ op: "sync", session, limit: LIMIT, rows: twelve })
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
  const synced = await daemon.call({ op: "sync", session, limit: LIMIT, rows: rows(n) })
  if (synced.fold) latest = await daemon.call({ op: "commit", session, fold: synced.fold.id, summary: `SUMMARY-${n}` })
}
const kinds = (latest.projection ?? []).map((entry: any) => entry.kind)
check("two blocks project two summaries", summaries(latest).length >= 2, `summaries=${summaries(latest).length}`)
check(
  "summaries sit at their own positions, not stacked at the head",
  kinds.filter((kind: string) => kind === "summary").length === summaries(latest).length && kinds.indexOf("message") > 0,
  kinds.join(","),
)

// 5. A restart reproduces the same projection.
const settled = rows(26)
const confirm = await daemon.call({ op: "sync", session, limit: LIMIT, rows: settled })
const before = JSON.stringify(confirm.projection ?? null)
check("there is a projection to compare", Array.isArray(confirm.projection) && confirm.projection.length > 0, before)
daemon.kill()
daemon = start()
const again = await daemon.call({ op: "sync", session, limit: LIMIT, rows: settled })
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
const resumed = await daemon.call({ op: "sync", session, limit: LIMIT, rows: grown })
check("a recovered session accepts a new write", resumed.op === "ok", JSON.stringify(resumed).slice(0, 200))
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
  const further = await daemon.call({ op: "commit", session, fold: resumed.fold.id, summary: "SUMMARY-AFTER-RESTART" })
  check("a fold commits on top of recovered state", further.op === "ok" && further.accept === "committed", JSON.stringify(further).slice(0, 200))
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
  const first = await daemon.call({ op: "sync", session: unnamedSession, limit: LIMIT, rows: mixed })
  check("a session with an unnamed row still opens", first.op === "ok", JSON.stringify(first).slice(0, 200))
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
  check("the fold stops in front of it", !first.fold || first.fold.first_n <= 2, first.fold ? `first_n=${first.fold.first_n}` : "no fold")
  if (first.fold) {
    const done = await daemon.call({
      op: "commit",
      session: unnamedSession,
      fold: first.fold.id,
      summary: "SUMMARY-BEFORE-THE-BARRIER",
    })
    check("the fold in front of the barrier commits", done.op === "ok", JSON.stringify(done).slice(0, 200))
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
  const refused = await daemon.call({ op: "sync", session: twins, limit: LIMIT, rows: doubled })
  check(
    "a duplicate host id refuses the projection",
    refused.op === "error" && refused.kind === "id_gap",
    JSON.stringify(refused).slice(0, 200),
  )
  check(
    "the refusal names the id it could not disambiguate",
    String(refused.detail ?? "").includes("msg_000"),
    String(refused.detail ?? ""),
  )
  const unique = await daemon.call({ op: "sync", session: twins, limit: LIMIT, rows: rows(6) })
  check("the same rows with unique ids are served", unique.op === "ok", JSON.stringify(unique).slice(0, 200))
}

daemon.kill()
rmSync(dir, { recursive: true, force: true })
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
