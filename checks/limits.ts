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

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const dir = mkdtempSync(join(tmpdir(), "acp-limits-"))
const LIMIT = 1000
const CEILING = (LIMIT * 3) / 4

const proc = Bun.spawn([BIN, dir], { stdin: "pipe", stdout: "pipe", stderr: "inherit" })

let buffer = ""
const waiting: ((value: any) => void)[] = []
const decoder = new TextDecoder()
const reader = (proc.stdout as ReadableStream<Uint8Array>).getReader()
const pump = (async () => {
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

function call(request: unknown): Promise<any> {
  return new Promise((resolve) => {
    waiting.push(resolve)
    ;(proc.stdin as any).write(`${JSON.stringify(request)}\n`)
    ;(proc.stdin as any).flush?.()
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
  const synced = await call({ op: "sync", session, limit: LIMIT, rows: incoming })
  if (!synced.fold) return { synced, dispatched: synced, folded: false }
  const dispatched = await call({
    op: "commit",
    session,
    fold: synced.fold.id,
    summary,
    parent: synced.fold.parent,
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
    "the reason names the single message",
    synced.budget?.note === "a single message fills the window",
    `note=${JSON.stringify(synced.budget?.note)}`,
  )
  check("dispatch past the window is reported unsafe", synced.budget?.dispatch === "unsafe", `tokens=${synced.tokens} limit=${LIMIT}`)
}

// 2. A summary that is not smaller than what it replaces. It is refused before
// anything is dispatched, so the rows stay and the projection keeps the size it
// had — the request is still reported, never silently trimmed.
{
  const session = "ses_limits_gain"
  let incoming = rows(9)
  const first = await call({ op: "sync", session, limit: LIMIT, rows: incoming })
  check("the first fold is proposed", Boolean(first.fold), `tokens=${first.tokens}`)
  const replaces = Number(first.fold?.replaces ?? 0)
  check("the proposal says how much history it stands for", replaces > 0, `replaces=${replaces}`)

  const refused = await call({
    op: "commit",
    session,
    fold: first.fold?.id,
    summary: "x".repeat(2000), // ~500 tokens: not smaller than the rows it would replace
    parent: first.fold?.parent,
  })
  check(
    "a summary that does not reduce is refused before dispatch",
    refused.kind === "over_bound",
    `kind=${refused.kind} detail=${JSON.stringify(refused.detail)}`,
  )
  check(
    "the refusal names the limit that applied",
    /tokens; this proposal allowed \d+/.test(String(refused.detail ?? "")),
    `detail=${JSON.stringify(refused.detail)}`,
  )

  const kept = await call({ op: "status", session })
  check("the rows the fold would have covered are untouched", kept.blocks === 0 && kept.messages === 9, `blocks=${kept.blocks} messages=${kept.messages}`)
  check(
    "the projection is still over the soft ceiling",
    first.budget?.dispatch === "soft" || first.budget?.dispatch === "unsafe",
    `dispatch=${first.budget?.dispatch} tokens=${first.tokens}`,
  )

  // Nothing was committed, so the next turn must ask again rather than treat the
  // refusal as an answer.
  const again = await call({ op: "sync", session, limit: LIMIT, rows: incoming })
  check("the same fold is offered again after a refusal", Boolean(again.fold), `n=${incoming.length}`)
  check(
    "the second proposal stands for the same history",
    Number(again.fold?.replaces ?? 0) === replaces,
    `replaces=${again.fold?.replaces} was=${replaces}`,
  )

  // Cross the window: trying again is cheaper than dispatching a request the
  // provider will refuse.
  let retried = false
  for (let n = 17; n <= 30 && !retried; n++) {
    incoming = rows(n)
    const synced = await call({ op: "sync", session, limit: LIMIT, rows: incoming })
    if (synced.budget?.dispatch !== "unsafe") continue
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
  const first = await call({ op: "sync", session, limit: LIMIT, rows: incoming })
  const fold = first.fold
  check("a fold is offered beside a message that cannot be folded", Boolean(fold), JSON.stringify(fold?.replaces ?? null))
  check(
    "the bound equals the material this fold replaces",
    Number(fold?.bound) === Number(fold?.replaces),
    `bound=${fold?.bound} replaces=${fold?.replaces}`,
  )
  // The row that cannot be folded must not be inside the span either: the bound
  // matching the replaced material would also hold for a span that swallowed the
  // huge row and asked for a summary the size of the whole turn.
  check(
    "and the span stops before the row it cannot carry",
    typeof fold?.prompt === "string" && !fold.prompt.includes("msg_huge"),
    `first_n=${fold?.first_n}`,
  )
  const exact = ("word ".repeat(Number(fold?.bound ?? 0) + 1)).slice(0, Number(fold?.bound ?? 0) * 4)
  const equal = await call({ op: "commit", session, fold: fold?.id, summary: exact, parent: fold?.parent })
  check("a summary exactly the size of its material is accepted", equal.accept === "committed", String(equal.accept ?? equal.kind))
  check(
    "the fold is recorded as having gained nothing",
    Number(equal.budget?.summary_gain ?? 1) <= 0,
    `summary_gain=${equal.budget?.summary_gain}`,
  )

  const stalled = await call({ op: "sync", session, limit: LIMIT, rows: incoming })
  check("the daemon stops asking after a fold that gained nothing", !stalled.fold, JSON.stringify(stalled.fold ?? null))
  check(
    "the stop is reported, not silent",
    stalled.budget?.fold === "declined" && stalled.budget?.note === "the last summary did not reduce the projection",
    `fold=${JSON.stringify(stalled.budget?.fold)} note=${JSON.stringify(stalled.budget?.note)}`,
  )
  check(
    "the request is still reported as it stands",
    stalled.budget?.dispatch === "unsafe" && stalled.tokens > LIMIT,
    `dispatch=${stalled.budget?.dispatch} tokens=${stalled.tokens}`,
  )

  let repeats = 0
  let tokens = stalled.tokens
  for (let i = 0; i < 3; i++) {
    const again = await call({ op: "sync", session, limit: LIMIT, rows: incoming })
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
  const resumed = await call({ op: "sync", session, limit: LIMIT, rows: grown })
  check("new material clears the stall", Boolean(resumed.fold), JSON.stringify(resumed.fold ?? null))
}

// 4b. A stall is about the projection that stalled, not about the session. When
// the window widens enough that the projection fits, the memory of the failed fold
// must go: the next tightening is a new question with new room to answer it.
{
  const session = "ses_limits_stall_reset"
  const smallLocal = (id: string) => row(id, 4) // about thirty tokens: below a quarter of the ceiling
  const incoming = [smallLocal("msg_000"), smallLocal("msg_001"), smallLocal("msg_002"), row("msg_huge", 400), smallLocal("msg_003")]
  const offered = await call({ op: "sync", session, limit: LIMIT, rows: incoming })
  check("a fold is offered beside an unfoldable row", Boolean(offered.fold), JSON.stringify({ bound: offered.fold?.bound, replaces: offered.fold?.replaces, first_n: offered.fold?.first_n, tokens: offered.tokens }))
  const committed = await call({
    op: "commit",
    session,
    fold: offered.fold?.id,
    summary: "d".repeat(Math.max(1, Number(offered.fold?.bound ?? 1)) * 4),
  })
  check("the equal-size summary is accepted", committed.accept === "committed", JSON.stringify(committed.kind ?? committed.accept))
  const stalled = await call({ op: "sync", session, limit: LIMIT, rows: incoming })
  check("the session stalls after gaining nothing", !stalled.fold, JSON.stringify(stalled.fold ?? null))
  check(
    "the stall is reported as declined, not as absent material",
    stalled.budget?.fold === "declined" && stalled.budget?.note === "the last summary did not reduce the projection",
    JSON.stringify({ fold: stalled.budget?.fold, note: stalled.budget?.note }),
  )
  const wide = await call({ op: "sync", session, limit: 20_000, rows: incoming })
  check("a widened window fits the projection", Boolean(wide.op === "ok") && !wide.fold, JSON.stringify(wide.fold ?? null))
  const retightened = await call({ op: "sync", session, limit: LIMIT, rows: incoming })
  // Same rows, same window, same size as the turn that stalled: only the memory of
  // the failed fold can make this answer "declined" again. What the daemon now
  // reports is that it looked and found nothing to fold, which is a different
  // verdict from the one it gave before the window widened.
  check(
    "the stall is cleared once the projection fit",
    retightened.budget?.fold !== "declined" &&
      retightened.budget?.note !== "the last summary did not reduce the projection" &&
      Number(retightened.tokens) === Number(stalled.tokens),
    JSON.stringify({ fold: retightened.budget?.fold, note: retightened.budget?.note, tokens: retightened.tokens, stalled: stalled.tokens }),
  )
  // Absence of the verdict is not by itself proof the memory went: a daemon that
  // never proposes again would also never say "declined". New material under the
  // same window has to draw an offer.
  const regrown = await call({
    op: "sync",
    session,
    limit: LIMIT,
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
  const synced = await call({ op: "sync", session, limit: LIMIT, rows: incoming })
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
  const shape = await call({ op: "status", session })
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
  const synced = await call({ op: "sync", session, limit: LIMIT, rows: incoming })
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
    synced.budget?.dispatch !== "safe" && Number(synced.budget?.tokens ?? 0) > Number(synced.budget?.ceiling ?? 0),
    `${synced.budget?.dispatch} ${synced.budget?.tokens}/${synced.budget?.ceiling}`,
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
  const askOff = async (request: unknown) => {
    ;(other.stdin as any).write(`${JSON.stringify(request)}\n`)
    ;(other.stdin as any).flush?.()
    const decoderOff = new TextDecoder()
    const readerOff = (other.stdout as ReadableStream<Uint8Array>).getReader()
    let bufferOff = ""
    for (;;) {
      const { done, value } = await readerOff.read()
      if (done) return null
      bufferOff += decoderOff.decode(value, { stream: true })
      const nl = bufferOff.indexOf("\n")
      if (nl >= 0) return JSON.parse(bufferOff.slice(0, nl))
    }
  }
  const huge = "y".repeat(45_000)
  const incoming = [
    { id: "msg_off_0", type: "user", raw: { type: "user", text: huge } },
    ...rows(3).map((entry: any) => ({ ...entry, id: entry.id.replace("msg_", "msg_off_") })),
  ]
  const off = await askOff({ op: "sync", session: "ses_limits_digest_off", limit: LIMIT, rows: incoming })
  check(
    "without the digest the row is still carried verbatim",
    Boolean(off) && shownIds(off).includes("msg_off_0") && !(off.projection ?? []).some((entry: any) => entry.kind === "summary"),
    JSON.stringify(shownIds(off ?? {})),
  )
  check(
    "and the request is reported over budget rather than silently accepted",
    Boolean(off) && Number(off.budget?.tokens ?? 0) > Number(off.budget?.ceiling ?? 0),
    `${off?.budget?.tokens}/${off?.budget?.ceiling}`,
  )
  other.kill()
}

proc.kill()
rmSync(dir, { recursive: true, force: true })
await pump
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
