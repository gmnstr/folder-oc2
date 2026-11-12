// Native-window checks: a host compaction that consumes the head of a
// conversation is a rewrite of the visible history — not an error and not an
// append. The daemon is driven directly over its version-2 JSONL wire, and the
// projection is read from the reply, because that is what the caller sends.
// Run: bun checks/native-window.ts
//
// Leg 1  prefix loss answers ok:true with a `rewrite` object (its presence is
//        the signal) carrying dropped:<exact head count>, blocks_dropped>=1 and
//        a documented reproject{mode, commit_rev} pair
// Leg 2  the follow-up render carries every surviving row and no dropped one
// Leg 3  retrieval behind the boundary is honest: empty items plus a
//        "no longer available" reason, and search does not resurrect a row
// Leg 4  the repeated shortened send is idempotent: no rewrite, same tokens
// Leg 5  controls: a byte-identical re-send churns nothing and a pure append
//        carries no rewrite key; `dropped` is asserted exactly, so a daemon
//        that drops one row too many or too few is red
//
// One line per observable; a red line is a product finding, reported with the
// exact reply that produced it.
import { mkdirSync, mkdtempSync, rmSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { daemonArgv } from "./daemon-args.ts"
import { policyFile } from "./policy.ts"

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const BOUND_MS = 60_000
const WATCHDOG_MS = 600_000
type Reply = Record<string, any>
type Row = { id: string; type: string; raw: Record<string, unknown> }
let failures = 0
let claims = 0

function check(name: string, ok: boolean, detail = "") {
  claims += 1
  if (ok) console.log(`ok   ${name}`)
  else {
    console.log(`FAIL ${name}${detail ? ` ${detail}` : ""}`)
    failures += 1
  }
}

function bounded<T>(what: string, work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  return Promise.race([
    work.finally(() => {
      if (timer) clearTimeout(timer)
    }),
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${what} did not answer within ${BOUND_MS} ms`)), BOUND_MS)
    }),
  ])
}

const root = mkdtempSync(join(tmpdir(), "acp-native-window-"))
const live: Array<() => void> = []
const watchdog = setTimeout(() => {
  console.log(`FAIL the check did not finish within ${WATCHDOG_MS} ms`)
  process.exit(1)
}, WATCHDOG_MS)
watchdog.unref()

/** A daemon held open on one state directory, over its JSONL wire. */
function start(dir: string, extra: string[] = []) {
  mkdirSync(dir, { recursive: true })
  const proc = Bun.spawn(daemonArgv(dir, extra, policyFile()), { stdin: "pipe", stdout: "pipe", stderr: "pipe" })
  const queue: string[] = []
  const waiting: Array<(line: string) => void> = []
  const decoder = new TextDecoder()
  let buffered = ""
  let stderr = ""
  void (async () => {
    for await (const chunk of proc.stderr) stderr += decoder.decode(chunk, { stream: true })
  })()
  void (async () => {
    for await (const chunk of proc.stdout) {
      buffered += decoder.decode(chunk, { stream: true })
      for (let at = buffered.indexOf("\n"); at >= 0; at = buffered.indexOf("\n")) {
        const line = buffered.slice(0, at)
        buffered = buffered.slice(at + 1)
        if (!line.trim()) continue
        const waiter = waiting.shift()
        if (waiter) waiter(line)
        else queue.push(line)
      }
    }
  })()
  function next(): Promise<string> {
    if (queue.length) return Promise.resolve(queue.shift()!)
    return bounded("the daemon's reply", new Promise<string>((resolve) => waiting.push(resolve)))
  }
  async function ask(request: Record<string, unknown>): Promise<Reply> {
    proc.stdin.write(`${JSON.stringify({ version: 2, ...request })}\n`)
    await proc.stdin.flush()
    return JSON.parse(await next())
  }
  function stop() {
    try {
      proc.stdin.end()
    } catch {}
    try {
      proc.kill()
    } catch {}
  }
  live.push(stop)
  return { ask, stop, stderrOf: () => stderr, dir }
}

const markerOf = (id: string) => `NWMARK-${id}-D7A1`

/** One conversation row per turn, long enough to be worth folding. */
function nativeRows(count: number): Row[] {
  return Array.from({ length: count }, (_, turn) => {
    const id = `msg_${String(turn).padStart(3, "0")}`
    return {
      id,
      type: "user",
      raw: { type: "user", text: `native window row ${turn}: ${markerOf(id)} ${"context ".repeat(75)}` },
    }
  })
}

const replyError = (reply: Reply) => JSON.stringify(reply.error ?? reply)

const projectionOf = (reply: Reply): any[] => (Array.isArray(reply.projection) ? reply.projection : [])

function shownIds(reply: Reply): Set<string> {
  return new Set(projectionOf(reply).filter((entry) => entry.kind === "message").map((entry) => String(entry.id)))
}

function coveredIds(reply: Reply): Set<string> {
  return new Set<string>(
    projectionOf(reply)
      .filter((entry) => entry.kind === "summary")
      .flatMap((entry) => (Array.isArray(entry.covers) ? entry.covers.map(String) : [])),
  )
}

/** Assertion bodies guard on `ok === true`: a wholesale refusal cannot satisfy
 * a property claim, and a refusal is reported as such in the detail. */
function answered(reply: Reply): boolean {
  return reply.ok === true
}

async function nativeWindow() {
  const daemon = start(join(root, "state"))
  const SESSION = "ses_native_window"
  const base = nativeRows(14)
  const TARGET = 700

  // ---------------------------------------------------------------- leg 1/2
  // A fold over the early rows, committed, so a block exists over them.
  const seeded = await daemon.ask({ verb: "sync", session: SESSION, target_tokens: TARGET, deficit: 0, rows: base })
  check(
    "N1a the seed offers a fold over the early rows",
    answered(seeded) && !!seeded.fold && Array.isArray(seeded.fold.sources) && seeded.fold.sources.length > 0,
    `ok=${seeded.ok} ${replyError(seeded)} fold=${JSON.stringify(seeded.fold ?? null)}`,
  )
  if (!answered(seeded) || !seeded.fold) {
    check("N1b red: without a fold there is no block over the early rows, so nothing below can be proved", false, `seed=${JSON.stringify(seeded).slice(0, 400)}`)
    return
  }

  const bound = Number(seeded.fold.bound_tokens ?? 0)
  const chars = Math.max(120, Math.min(Math.floor((bound * 0.6) / 0.3125), 4000))
  // The summary deliberately does not quote any row marker: a summary that did
  // would make the search leg green for the wrong reason.
  const summary = "NW-SUMMARY " + "the early native window rows were folded. ".repeat(Math.ceil(chars / 42)).slice(0, chars)
  const committed = await daemon.ask({ verb: "commit", session: SESSION, fold: seeded.fold.token, summary })
  check(
    "N1b the fold commits",
    answered(committed) && (committed.applied === true || committed.accept === "committed"),
    `ok=${committed.ok} ${replyError(committed)}`,
  )

  // The block the fold produced, and the head it covers.
  const seededRender = await daemon.ask({ verb: "sync", session: SESSION, target_tokens: TARGET, deficit: 0, rows: base })
  const baseIds = base.map((row) => row.id)
  const summaryEntries = projectionOf(seededRender).filter((entry) => entry.kind === "summary" && Array.isArray(entry.covers))
  const coveredIndices = summaryEntries.flatMap((entry) =>
    (entry.covers as unknown[]).map((id) => baseIds.indexOf(String(id))).filter((index) => index >= 0),
  )
  const headEnd = coveredIndices.length ? Math.max(...coveredIndices) + 1 : 0
  // The block expanded in leg 3 is the one that covers the earliest head row;
  // every block over a dropped row is invalidated, so any of them answers the
  // same way, but naming the earliest keeps the probe honest about the head.
  const earliest =
    summaryEntries.find((entry) => (entry.covers as unknown[]).map(String).includes(baseIds[0])) ??
    summaryEntries.find((entry) => (entry.covers as unknown[]).map(String).some((id) => baseIds.indexOf(id) < headEnd))
  const blockHandle = earliest ? `b${earliest.block}` : ""
  check(
    "N1c the committed fold covers a head of the conversation that leaves a tail",
    answered(seededRender) && coveredIndices.length > 0 && headEnd > 0 && headEnd < base.length && blockHandle !== "",
    `ok=${seededRender.ok} covers=${JSON.stringify(earliest?.covers ?? null)} headEnd=${headEnd} of ${base.length} block=${JSON.stringify(earliest?.block ?? null)}`,
  )
  if (headEnd <= 0 || headEnd >= base.length || !blockHandle) {
    check("N1d red: the fold covers no usable head, so a native compaction cannot be simulated", false, `headEnd=${headEnd} base=${base.length} block=${blockHandle || "none"}`)
    return
  }

  // --- the host compacts: the head rows are no longer sent, only the tail is.
  const tail = base.slice(headEnd)
  const dropped = base.slice(0, headEnd)
  const rewrite = await daemon.ask({ verb: "sync", session: SESSION, target_tokens: TARGET, deficit: 0, rows: tail })
  // Red when the daemon refuses the shortened history (error instead of a
  // rewrite) — the native-compaction shape would then be unservable.
  check("N2a the shortened send is answered, not refused", answered(rewrite), `ok=${rewrite.ok} ${replyError(rewrite)}`)
  // Red when `sync` treats prefix loss as an append: an append-shaped reply
  // carries no `rewrite` key at all, and the key's presence is the signal the
  // contract names. The object has no `mode` field, so the exact drop count and
  // the invalidated block are what keep this discriminating.
  check(
    "N2b prefix loss is reported as a rewrite",
    answered(rewrite) &&
      rewrite.rewrite !== undefined &&
      rewrite.rewrite?.dropped === dropped.length &&
      Number(rewrite.rewrite?.blocks_dropped) >= 1,
    `ok=${rewrite.ok} rewrite=${JSON.stringify(rewrite.rewrite ?? null)} keys=${Object.keys(rewrite).join(",")}`,
  )
  // Red when the daemon drops one row too many or too few: the count is exact,
  // not `>= 1`, because `dropped` is the number of head rows the host stopped
  // sending and nothing else.
  check(
    "N2c the rewrite counts exactly the head rows it dropped",
    answered(rewrite) && rewrite.rewrite?.dropped === dropped.length,
    `ok=${rewrite.ok} expected=${dropped.length} actual=${JSON.stringify(rewrite.rewrite?.dropped ?? null)}`,
  )
  // Red when the block that covered the head survives: an invalidated block is
  // the whole reason retrieval behind the boundary can be honest.
  check(
    "N2d the rewrite invalidates the block that covered the dropped rows",
    answered(rewrite) && Number(rewrite.rewrite?.blocks_dropped) >= 1,
    `ok=${rewrite.ok} blocks_dropped=${JSON.stringify(rewrite.rewrite?.blocks_dropped ?? null)}`,
  )
  // Red when the reprojection is absent or reports a mode the contract does not
  // document. Two shapes are legal, told apart by `commit_rev`: this fixture
  // drops exactly the head its block covered, so the survivors' accounting is
  // untouched and the kernel answers Duplicate/NoOp — `unchanged`, commit_rev
  // null. A rewrite leaving unaccounted rows reports `committed`, integer
  // commit_rev; a reply with neither pairing is red either way.
  const reprojected = rewrite.rewrite?.reproject
  const committedShape = reprojected?.mode === "committed" && typeof reprojected?.commit_rev === "number"
  const unchangedShape = reprojected?.mode === "unchanged" && reprojected?.commit_rev === null
  check(
    "N2e the rewrite reports a documented reprojection mode",
    answered(rewrite) && (committedShape || unchangedShape),
    `ok=${rewrite.ok} reproject=${JSON.stringify(reprojected ?? null)}`,
  )

  // The render the caller sends, from an unchanged send of the shortened set.
  const rendered = await daemon.ask({ verb: "sync", session: SESSION, target_tokens: TARGET, deficit: 0, rows: tail })
  const shown = shownIds(rendered)
  const covered = coveredIds(rendered)
  // Red when a surviving row is missing from the projection: the model would
  // lose material the host still sends.
  check(
    "N2f the render carries every surviving row",
    answered(rendered) && tail.every((row) => shown.has(row.id)),
    `ok=${rendered.ok} missing=${tail.filter((row) => !shown.has(row.id)).map((row) => row.id).join(",") || "none"} shown=${[...shown].join(",")}`,
  )
  // Red when a dropped row reappears as a message or inside a block's covers:
  // either would re-send content behind the host's compaction boundary.
  check(
    "N2g the render carries no dropped row, as a message or behind a summary",
    answered(rendered) && dropped.every((row) => !shown.has(row.id) && !covered.has(row.id)),
    `ok=${rendered.ok} resurrected=${dropped.filter((row) => shown.has(row.id) || covered.has(row.id)).map((row) => row.id).join(",") || "none"}`,
  )

  // ---------------------------------------------------------------- leg 3
  const behind = await daemon.ask({ verb: "expand", session: SESSION, handle: blockHandle, depth: 1, page: 1, max_tokens: 8000 })
  // Red when expanding a block handle behind the boundary is answered with an
  // error, or with a refusal envelope instead of an empty page.
  check("N3a expanding the invalidated block is answered", answered(behind), `ok=${behind.ok} ${replyError(behind)}`)
  // Red when the block still expands to its summary text (stale content) or to
  // an error: the honest answer is an empty list plus a reason.
  check(
    "N3b the block behind the boundary expands to nothing and says why",
    answered(behind) && Array.isArray(behind.items) && behind.items.length === 0 && String(behind.reason ?? "").includes("no longer available"),
    `ok=${behind.ok} items=${JSON.stringify(behind.items ?? null)} reason=${JSON.stringify(behind.reason ?? null)}`,
  )

  const droppedRow = dropped[dropped.length - 1]
  const probe = await daemon.ask({ verb: "expand", session: SESSION, handle: droppedRow.id, depth: 1, page: 1, max_tokens: 8000 })
  // Red when a dropped row still renders: it would be content the host no
  // longer sends, handed back to the model through retrieval.
  check(
    "N3c the dropped row expands to nothing and says why",
    answered(probe) && Array.isArray(probe.items) && probe.items.length === 0 && String(probe.reason ?? "").includes("no longer available"),
    `ok=${probe.ok} handle=${droppedRow.id} items=${JSON.stringify(probe.items ?? null)} reason=${JSON.stringify(probe.reason ?? null)}`,
  )

  const droppedMarker = markerOf(droppedRow.id)
  const searched = await daemon.ask({ verb: "search", session: SESSION, query: droppedMarker, max_results: 10 })
  // Red when search answers with the dropped row's text — stale content behind
  // the boundary — or with an error instead of an empty match list.
  check(
    "N3d search finds no dropped-row text behind the boundary",
    answered(searched) && Array.isArray(searched.matches) && !searched.matches.some((match) => JSON.stringify(match).includes(droppedMarker)),
    `ok=${searched.ok} query=${droppedMarker} matches=${JSON.stringify(searched.matches ?? null)}`,
  )

  const liveMarker = markerOf(tail[tail.length - 1].id)
  const liveSearch = await daemon.ask({ verb: "search", session: SESSION, query: liveMarker, max_results: 10 })
  // Control for N3d: search must still work, or the empty result above proves
  // nothing. Red when a surviving row is not found by its own marker.
  check(
    "N3e control: the same search still finds a surviving row",
    answered(liveSearch) && Array.isArray(liveSearch.matches) && liveSearch.matches.some((match) => JSON.stringify(match).includes(liveMarker)),
    `ok=${liveSearch.ok} query=${liveMarker} matches=${JSON.stringify(liveSearch.matches ?? null)}`,
  )

  // ---------------------------------------------------------------- leg 4/5
  const again = await daemon.ask({ verb: "sync", session: SESSION, target_tokens: TARGET, deficit: 0, rows: tail })
  // Red when the rewrite is re-reported (an error) or keeps firing: the
  // contract says the second identical send carries no `rewrite` key.
  check(
    "N4a control: a repeated shortened send reports no rewrite",
    answered(again) && again.rewrite === undefined,
    `ok=${again.ok} rewrite=${JSON.stringify(again.rewrite ?? null)} ${replyError(again)}`,
  )
  // Red when the token count moves between two identical sends: the window
  // would never settle, and the caller's budget decision would oscillate.
  check(
    "N4b the shortened history settles to the same token count",
    answered(again) && again.tokens === rendered.tokens,
    `ok=${again.ok} first=${JSON.stringify(rendered.tokens ?? null)} again=${JSON.stringify(again.tokens ?? null)}`,
  )
  // Red when an identical send churns the structural keep/drop lists — that is
  // the daemon re-deciding a projection it already decided.
  check(
    "N5a control: a byte-identical re-send churns neither keep nor drop",
    answered(again) &&
      JSON.stringify(again.keep ?? null) === JSON.stringify(rendered.keep ?? null) &&
      JSON.stringify(again.drop ?? null) === JSON.stringify(rendered.drop ?? null),
    `ok=${again.ok} keep=${JSON.stringify(rendered.keep ?? null)}->${JSON.stringify(again.keep ?? null)} drop=${JSON.stringify(rendered.drop ?? null)}->${JSON.stringify(again.drop ?? null)}`,
  )

  const extra: Row = {
    id: "msg_native_extra",
    type: "user",
    raw: { type: "user", text: `native window row extra: ${markerOf("msg_native_extra")} ${"context ".repeat(75)}` },
  }
  const appended = await daemon.ask({ verb: "sync", session: SESSION, target_tokens: TARGET, deficit: 0, rows: [...tail, extra] })
  // Red when a pure append is misreported as a rewrite: an unchanged prefix
  // plus trailing rows is the ordinary growth case and must stay cheap.
  check(
    "N5b control: a pure append carries no rewrite key",
    answered(appended) && appended.rewrite === undefined,
    `ok=${appended.ok} rewrite=${JSON.stringify(appended.rewrite ?? null)} ${replyError(appended)}`,
  )
  // Red when the appended row is not rendered: the daemon accepted the append
  // but did not project it.
  check(
    "N5c control: the appended row reaches the render",
    answered(appended) && shownIds(appended).has(extra.id),
    `ok=${appended.ok} shown=${[...shownIds(appended)].join(",")}`,
  )
}

try {
  await nativeWindow()
} catch (error) {
  check(String(error), false)
} finally {
  for (const stop of live.splice(0)) {
    try {
      stop()
    } catch {}
  }
  clearTimeout(watchdog)
  rmSync(root, { recursive: true, force: true })
}

console.log(failures === 0 ? `PASS ${claims} claims` : `FAIL (${failures} of ${claims})`)
process.exit(failures === 0 ? 0 : 1)
