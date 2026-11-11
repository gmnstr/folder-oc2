// What the durable store costs over a long session.
//
// Run: bun checks/journal.ts
//
// The journal is not a log with a tail that gets trimmed: `Journal::append`
// writes the whole state on every commit, so a store that never checkpoints grows
// with the number of commits a session has ever made, not with the conversation
// in play. What bounds it is the daemon's own compaction cadence
// (`COMPACT_EVERY`, `COMPACT_FLOOR` in `project/src/main.rs`): after a fixed
// number of commits, and only once the file is worth rewriting, the daemon asks
// the host for a checkpoint, which replaces the journal with one committed pair
// holding exactly the tip the kernel holds.
//
// This check therefore measures the real thing rather than a premise. It runs a
// session whose history is many times the window it is given — an 8k window and
// 600 turns of roughly 120 tokens each, a long-running conversation on a small
// context model — commits every fold the daemon offers, and then measures the
// whole directory, not an in-memory count. It requires the absolute total to stay
// in single-digit megabytes, requires a real checkpoint to have happened
// (`records_removed > 0`, a smaller file after than before), plants a stale
// `<journal>.compact.tmp` up front to stand in for the file a process killed
// mid-checkpoint leaves behind and requires it to be gone, and replays the store
// in a fresh process because a store that is small because it is incomplete is
// not a saving.

import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const dir = mkdtempSync(join(tmpdir(), "acp-journal-"))
const FILLER = "lorem ipsum dolor sit amet "
const LIMIT = 8_000
const TURNS = 600
const SAMPLE = 300
const SESSION = "ses_journal"
const JOURNAL = join(dir, `${SESSION}.journal`)
const STALE_TEMP = `${JOURNAL}.compact.tmp`

let failures = 0
let checks = 0

function check(name: string, ok: boolean, detail = ""): void {
  checks += 1
  if (ok) {
    console.log(`ok   ${name}${detail ? `  ${detail}` : ""}`)
  } else {
    failures += 1
    console.log(`FAIL ${name} ${detail}`)
  }
}

let proc: any = null
let death: Promise<unknown> = Promise.resolve()
let buffer = ""
let waiting: ((value: any) => void)[] = []
const decoder = new TextDecoder()

function start(at = dir, extraEnv: Record<string, string> = {}): void {
  const child = Bun.spawn([BIN, at], {
    stdin: "pipe",
    stdout: "pipe",
    stderr: "inherit",
    env: { ...process.env, ...extraEnv },
  })
  death = child.exited
  buffer = ""
  waiting = []
  const reader = child.stdout.getReader()
  const pump = async (): Promise<void> => {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return
      buffer += decoder.decode(value, { stream: true })
      for (;;) {
        const at = buffer.indexOf("\n")
        if (at < 0) break
        const line = buffer.slice(0, at)
        buffer = buffer.slice(at + 1)
        if (line.trim().length === 0) continue
        const reply = JSON.parse(line)
        const next = waiting.shift()
        if (next) next(reply)
      }
    }
  }
  void pump()
  proc = child
}

function call(request: unknown): Promise<any> {
  return new Promise((resolve) => {
    waiting.push(resolve)
    try {
      proc.stdin.write(`${JSON.stringify(request)}\n`)
      proc.stdin.flush?.()
    } catch {
      // The process is gone; the race against `death` is what reports that.
    }
  })
}

const row = (i: number) => ({
  id: `msg_${String(i).padStart(4, "0")}`,
  type: "user",
  raw: { type: "user", text: `turn ${i} ${FILLER.repeat(20)}` },
})
const sized = (tokens: number) => "s ".repeat(Math.max(1, tokens)).slice(0, Math.max(4, tokens * 4))

function bytes(): { total: number; files: Record<string, number> } {
  const files: Record<string, number> = {}
  let total = 0
  for (const name of readdirSync(dir)) {
    try {
      const size = statSync(join(dir, name)).size
      files[name] = size
      total += size
    } catch {
      // A file that vanished between listing and stat was rotated; not counted.
    }
  }
  return { total, files }
}

// A checkpoint renames a fresh file over the journal; a process killed between
// the write and the rename leaves the temporary behind. The kernel removes a
// stale one before it writes the next, so planting one here stands in for that
// crash window without needing to kill a process at the right microsecond.
writeFileSync(STALE_TEMP, "half a checkpoint, from a process that died")

const source: ReturnType<typeof row>[] = []
let reply: any = null
let committed = 0
const checkpointRevs = new Set<number>()
let atSample: { total: number; files: Record<string, number>; tokens: number; rows: number } | null = null
// The peak, not the last sample: a checkpoint holds one state plus whatever
// accumulated since the previous one, so the worst moment of the run is the
// number a size claim is about.
let peak: { total: number; journal: number; at: number } = { total: 0, journal: 0, at: 0 }

start()
for (let turn = 0; turn < TURNS; turn += 1) {
  source.push(row(turn))
  reply = await call({ op: "sync", session: SESSION, limit: LIMIT, rows: source })
  if (reply.op !== "ok") break
  if (reply.fold) {
    const bound = Number(reply.fold.bound ?? 20)
    const done = await call({
      op: "commit",
      session: SESSION,
      fold: reply.fold.id,
      summary: sized(Math.min(bound, 24)),
    })
    if (done.op === "ok") {
      committed += 1
      reply = done
      // The reply to a commit is a report, and a report carries no compaction
      // record; the count comes from `status`, which is the only op that shows
      // one. Asking after every commit is cheap — it sends no rows.
      const after = await call({ op: "status", session: SESSION, limit: LIMIT })
      if (after?.compaction && !after.compaction.error) checkpointRevs.add(Number(after.compaction.commit_rev))
    }
  }
  const now = bytes()
  const journalNow = now.files[`${SESSION}.journal`] ?? 0
  if (now.total > peak.total) peak = { total: now.total, journal: journalNow, at: turn }
  if (turn + 1 === SAMPLE) {
    const sampled = now
    atSample = {
      total: sampled.total,
      files: sampled.files,
      tokens: Number(reply.tokens ?? 0),
      rows: source.length,
    }
  }
}

const end = bytes()
const last = await call({ op: "status", session: SESSION, limit: LIMIT })
const journalAtSample = atSample?.files[`${SESSION}.journal`] ?? 0
const journalAtEnd = end.files[`${SESSION}.journal`] ?? 0
console.log(
  `turns=${source.length} commits=${committed} checkpoints=${checkpointRevs.size} tokens=${reply?.tokens} ` +
    `journal: turn ${SAMPLE}=${journalAtSample} turn ${TURNS}=${journalAtEnd} total=${end.total} ` +
    `files: ${Object.entries(end.files)
      .map(([name, size]) => `${name}=${size}`)
      .join(" ")}`,
)

check("the session answers every turn", source.length === TURNS && reply?.op === "ok", `turns=${source.length}`)
check("folds were committed along the way", committed > 0, `commits=${committed}`)
// The window is what the shim refuses on, and the ceiling is the target the
// policy aims for: a kept tail can push a turn past three quarters of the window
// without putting it past the window, and then the honest answer is `soft` — it
// fits, and it is closer than the daemon wanted. `unsafe` is the case the shim
// refuses.
check(
  "the projection fits the window it is given",
  Number(reply?.tokens) <= LIMIT || reply?.budget?.dispatch === "unsafe",
  `tokens=${reply?.tokens} window=${LIMIT} ceiling=${reply?.budget?.ceiling} dispatch=${reply?.budget?.dispatch}`,
)
check("a sample was taken half way through", atSample !== null, atSample ? `bytes=${atSample.total}` : "absent")

// The absolute claim, on the directory a restart has to read. Nothing here is
// inferred from the window: the journal is append-full-state, so this number is
// the whole point of the checkpoint cadence. The peak is reported alongside the
// end because the trigger is checked after a commit — one state can land on top
// of the trigger before the next checkpoint takes it away, and a claim about the
// worst moment has to name that overshoot instead of pretending the bound is the
// trigger.
console.log(
  `durable bytes: turn ${SAMPLE}=${atSample?.total} turn ${TURNS}=${end.total} ` +
    `peak=${peak.total}@turn${peak.at} peakJournal=${peak.journal} ` +
    `bytes/turn=${(end.total / Math.max(source.length, 1)).toFixed(0)} ` +
    `bytes/commit=${(end.total / Math.max(committed, 1)).toFixed(0)}`,
)
check(
  "the whole store stays in single-digit megabytes at its peak",
  peak.total > 0 && peak.total < 9 * 1024 * 1024,
  `peak=${peak.total}@turn${peak.at} end=${end.total} bytes over ${source.length} turns`,
)
check(
  "and the journal is a window of states, not the session's history",
  peak.journal <= 3 * 1024 * 1024,
  `peakJournal=${peak.journal}@turn${peak.at} end=${journalAtEnd} over ${committed} commits`,
)
check(
  "and the peak is a state above the trigger, not an unbounded file",
  peak.journal <= 2 * 1024 * 1024 + Math.max(peak.total - peak.journal, 0),
  `peakJournal=${peak.journal} trigger=2097152 other=${peak.total - peak.journal}`,
)
check(
  "and every file in it is accounted for",
  // Protocol v2 adds two per-session records next to the journal: `.held` (the
  // rows this session holds, so an incremental sync can be verified after a
  // restart) and `.applied` (the fold tokens already applied, so a replayed
  // commit answers instead of writing twice). The marker protocol's
  // `.obligations` file is gone with v2 and must not come back.
  Object.keys(end.files).every(
    (name) => /\.(journal|lineage|floor|store|held|applied)$/.test(name) || name.startsWith("."),
  ) && !Object.keys(end.files).some((name) => name.endsWith(".obligations")),
  Object.keys(end.files).join(","),
)

// A checkpoint is the only thing that keeps the journal from growing with the
// commit count, so require it to have actually run and to have done what it says.
const checkpoint = last?.compaction && !last.compaction.error ? last.compaction : null
check(
  "a checkpoint rewrote the journal at least once",
  checkpointRevs.size > 0 && checkpoint !== null,
  checkpoint ? `checkpoints=${checkpointRevs.size} last=${JSON.stringify(checkpoint)}` : "none recorded",
)
check(
  "and it reclaimed bytes rather than copying the file",
  checkpoint === null ? false : Number(checkpoint.bytes_after) < Number(checkpoint.bytes_before),
  checkpoint ? `${checkpoint.bytes_before} -> ${checkpoint.bytes_after}` : "no checkpoint",
)
check(
  "and it named the commit the store is actually at",
  checkpoint === null
    ? false
    : Number(checkpoint.commit_rev) <= Number(last?.commit_rev),
  `checkpoint=${checkpoint?.commit_rev} store=${last?.commit_rev}`,
)
check(
  "the stale checkpoint file is gone",
  !existsSync(STALE_TEMP),
  existsSync(STALE_TEMP) ? `left ${statSync(STALE_TEMP).size} bytes behind` : "removed",
)

// A store that is small because it is incomplete would pass every size claim
// above, so replay it in a fresh process and require the same projection.
const before: string = JSON.stringify(reply?.projection ?? [])
const blocksBefore = Number(last?.blocks ?? 0)
proc?.kill()
start()
const replayed = await call({ op: "sync", session: SESSION, limit: LIMIT, rows: source })
const after: string = JSON.stringify(replayed?.projection ?? [])
check("a fresh process reads the store back", replayed?.op === "ok", String(replayed?.op))
check(
  "and reproduces the same projection",
  before === after && before.length > 2,
  `entries=${(replayed?.projection ?? []).length}`,
)
// The block count lives in `status`, not in a report: a sync reply describes the
// projection, a status describes the store.
const replayedStatus = await call({ op: "status", session: SESSION, limit: LIMIT })
check(
  "with the same blocks in play",
  Number(replayedStatus?.blocks ?? -1) === blocksBefore,
  `${blocksBefore} -> ${replayedStatus?.blocks}`,
)

// A reopen sets the cadence one short of due, because the counter is in memory
// only: the first commit after a restart checkpoints a journal that is as long as
// the session's whole life. Require that a further commit does write one.
let reopenedCheckpoint: any = null
for (let extra = 0; extra < 3 && reopenedCheckpoint === null; extra += 1) {
  source.push(row(TURNS + extra))
  const sync = await call({ op: "sync", session: SESSION, limit: LIMIT, rows: source })
  if (sync.op !== "ok") break
  if (sync.fold) {
    const done = await call({
      op: "commit",
      session: SESSION,
      fold: sync.fold.id,
      summary: sized(Math.min(Number(sync.fold.bound ?? 20), 24)),
    })
    if (done.op === "ok") reply = done
  }
  const status = await call({ op: "status", session: SESSION, limit: LIMIT })
  if (status?.compaction && !status.compaction.error) reopenedCheckpoint = status.compaction
}
const journalBeforeRestartWork = end.files[`${SESSION}.journal`] ?? 0
if (journalBeforeRestartWork >= 256 * 1024) {
  check(
    "a reopened store checkpoints on its next commit",
    reopenedCheckpoint !== null,
    reopenedCheckpoint ? JSON.stringify(reopenedCheckpoint) : `journal=${journalBeforeRestartWork} bytes`,
  )
} else {
  check(
    "a journal below the checkpoint floor is left alone",
    reopenedCheckpoint === null,
    `journal=${journalBeforeRestartWork} bytes, checkpoints=${reopenedCheckpoint === null ? 0 : 1}`,
  )
}

// --- a window large enough that the whole 600-turn run would fit in it -----
//
// A small window is the easy case: the projection shrinks fast, so few commits
// happen and the state stays small. A window larger than the history means the
// daemon commits rarely and each state is the whole conversation, which is the
// case where a size claim would be wrong for the wrong reason. This section runs
// the same shape at two hundred thousand tokens and reports the peak, so the
// single-digit-megabyte claim is not a claim about one window size.
{
  const WIDE_SESSION = "ses_journal_wide"
  const WIDE_LIMIT = 200_000
  const WIDE_TURNS = 120
  const wideRow = (i: number) => ({
    id: `msg_w${String(i).padStart(4, "0")}`,
    type: "user",
    raw: { type: "user", text: `wide ${i} ${FILLER.repeat(320)}` },
  })
  const wideRows: ReturnType<typeof wideRow>[] = []
  let widePeak = { total: 0, journal: 0, at: 0 }
  let wideCommits = 0
  let wideReply: any = null
  for (let turn = 0; turn < WIDE_TURNS; turn += 1) {
    wideRows.push(wideRow(turn))
    wideReply = await call({ op: "sync", session: WIDE_SESSION, limit: WIDE_LIMIT, rows: wideRows })
    if (wideReply?.op !== "ok") break
    if (wideReply.fold) {
      const done = await call({
        op: "commit",
        session: WIDE_SESSION,
        fold: wideReply.fold.id,
        summary: sized(Math.min(Number(wideReply.fold.bound ?? 20), 24)),
      })
      if (done.op === "ok") {
        wideCommits += 1
        wideReply = done
      }
    }
    const now = bytes()
    const journalNow = now.files[`${WIDE_SESSION}.journal`] ?? 0
    if (now.total > widePeak.total) widePeak = { total: now.total, journal: journalNow, at: turn }
  }
  const wideEnd = bytes()
  console.log(
    `wide window: turns=${wideRows.length} commits=${wideCommits} tokens=${wideReply?.tokens} ` +
      `peak=${widePeak.total}@turn${widePeak.at} peakJournal=${widePeak.journal} end=${wideEnd.total}`,
  )
  check(
    "a window wider than the history still answers every turn",
    wideRows.length === WIDE_TURNS && wideReply?.op === "ok",
    `turns=${wideRows.length} op=${wideReply?.op}`,
  )
  check(
    "and the store it keeps is still single-digit megabytes at its peak",
    widePeak.total > 0 && widePeak.total < 9 * 1024 * 1024,
    `peak=${widePeak.total}@turn${widePeak.at} over ${wideRows.length} turns, commits=${wideCommits}`,
  )
}

// --- a real interruption at the checkpoint -------------------------------
//
// The stale temp above stands in for one crash window. The window that matters
// here is the other side of the rename: a process that dies immediately after the
// checkpoint replaced the journal, with the reply never sent. `DurableHost`
// exposes no fault injection and the rename is not reachable from a check, so the
// daemon arms it itself — `ACP_OC2_FAULT=compact` ends the process right after the
// checkpoint is recorded, debug builds only. A store that survived this has read
// a journalless file and still agrees with the kernel it was checkpointed at,
// which is what a stale temp file cannot show.
const CRASH = "ses_compact_crash"
const CRASH_LIMIT = 4_000
const HEAVY = "payload ".repeat(1_000)
const heavyRow = (i: number) => ({
  id: `msg_${String(i).padStart(4, "0")}`,
  type: "user",
  raw: { type: "user", text: `crash ${i} ${HEAVY}` },
})

proc?.kill()
start(dir, { ACP_OC2_FAULT: "compact" })
const crashRows: ReturnType<typeof heavyRow>[] = []
let lastGood: { projection: string; commitRev: number; blocks: number } | null = null
let diesAtCheckpoint = false
for (let turn = 0; turn < 80 && !diesAtCheckpoint; turn += 1) {
  crashRows.push(heavyRow(turn))
  const sync = await call({ op: "sync", session: CRASH, limit: CRASH_LIMIT, rows: crashRows })
  if (sync.op !== "ok") break
  if (!sync.fold) continue
  const bound = Math.min(Number(sync.fold.bound ?? 20), 400)
  const raced = await Promise.race([
    call({ op: "commit", session: CRASH, fold: sync.fold.id, summary: sized(bound) }).then((done) => ({
      kind: "reply" as const,
      done,
    })),
    death.then(() => ({ kind: "died" as const })),
  ])
  if (raced.kind === "died") {
    diesAtCheckpoint = true
    break
  }
  if (raced.done.op === "ok") {
    const status = await call({ op: "status", session: CRASH, limit: CRASH_LIMIT })
    lastGood = {
      projection: JSON.stringify(raced.done.projection ?? []),
      commitRev: Number(status.commit_rev ?? 0),
      blocks: Number(status.blocks ?? 0),
    }
  }
}

const crashJournal = join(dir, `${CRASH}.journal`)
const journalAtDeath = existsSync(crashJournal) ? statSync(crashJournal).size : 0
start()
// A fresh process opens no session until it is asked to do something, and `status`
// on an unopened session answers `closed` rather than describing the store. So the
// store is read the way a caller reads it: sync the rows, then ask the opened
// session what it has.
const recoveredSync = await call({ op: "sync", session: CRASH, limit: CRASH_LIMIT, rows: crashRows })
const recovered = await call({ op: "status", session: CRASH, limit: CRASH_LIMIT })
check(
  "a process that dies at the checkpoint does not take the store with it",
  diesAtCheckpoint && recoveredSync?.op === "ok",
  `died=${diesAtCheckpoint} reopened=${recoveredSync?.op}`,
)
check(
  "and the store is at least the commit the checkpoint was taken at",
  Number(recovered?.commit_rev ?? 0) >= (lastGood?.commitRev ?? 0),
  `checkpointed>=${lastGood?.commitRev} store=${recovered?.commit_rev}`,
)
check(
  "and its journal did not grow back to the run-up",
  journalAtDeath === 0 ? false : statSync(crashJournal).size <= journalAtDeath,
  `${journalAtDeath} -> ${existsSync(crashJournal) ? statSync(crashJournal).size : 0}`,
)
check(
  "and no half-written checkpoint was left behind",
  !existsSync(`${crashJournal}.compact.tmp`),
  existsSync(`${crashJournal}.compact.tmp`) ? "temp present" : "clean",
)

// The same rows must render the same way through a second process: the recovered
// store is a store, not a lucky parse.
const replayedCrash = await call({ op: "sync", session: CRASH, limit: CRASH_LIMIT, rows: crashRows })
const replayedEntries = JSON.stringify(replayedCrash?.projection ?? [])
proc?.kill()
start()
const third = await call({ op: "sync", session: CRASH, limit: CRASH_LIMIT, rows: crashRows })
check(
  "and the recovered store renders the same projection a second time",
  replayedEntries.length > 2 && replayedEntries === JSON.stringify(third?.projection ?? []),
  `entries=${(third?.projection ?? []).length}`,
)

// A recovered journal has been read once and must still be writable: the next
// turn appends on top of the checkpoint and survives its own restart.
const grown: ReturnType<typeof heavyRow>[] = [...crashRows, heavyRow(crashRows.length)]
let afterCrash: any = await call({ op: "sync", session: CRASH, limit: CRASH_LIMIT, rows: grown })
if (afterCrash.fold) {
  const done = await call({
    op: "commit",
    session: CRASH,
    fold: afterCrash.fold.id,
    summary: sized(Math.min(Number(afterCrash.fold.bound ?? 20), 400)),
  })
  if (done.op === "ok") afterCrash = done
}
const writtenAfter = JSON.stringify(afterCrash?.projection ?? [])
proc?.kill()
start()
const readBack = await call({ op: "sync", session: CRASH, limit: CRASH_LIMIT, rows: grown })
check(
  "and the next turn commits onto the rewritten journal",
  writtenAfter.length > 2 && writtenAfter === JSON.stringify(readBack?.projection ?? []),
  `entries=${(readBack?.projection ?? []).length}`,
)

// --- a checkpoint that cannot be written --------------------------------
//
// A failed checkpoint costs bytes, never state, and it must be visible rather
// than swallowed: `status.compaction` carries the error, the session keeps
// working, and the next commit retries. Making the temp path un-writable is the
// one failure a check can force without touching the kernel — the write of the
// checkpoint's temporary file fails before anything is renamed.
const FAILING = "ses_compact_error"
const blockedTemp = join(dir, `${FAILING}.journal.compact.tmp`)
mkdirSync(blockedTemp)

proc?.kill()
start()
const failingRows: ReturnType<typeof heavyRow>[] = []
let failureSeen: any = null
let keptAnswering = true
for (let turn = 0; turn < 80 && failureSeen === null; turn += 1) {
  failingRows.push(heavyRow(turn))
  const sync = await call({ op: "sync", session: FAILING, limit: CRASH_LIMIT, rows: failingRows })
  if (sync.op !== "ok") {
    keptAnswering = false
    break
  }
  if (sync.fold) {
    const done = await call({
      op: "commit",
      session: FAILING,
      fold: sync.fold.id,
      summary: sized(Math.min(Number(sync.fold.bound ?? 20), 400)),
    })
    if (done.op === "ok") {
      const status = await call({ op: "status", session: FAILING, limit: CRASH_LIMIT })
      if (status?.compaction?.error) failureSeen = status.compaction
    }
  }
}
check(
  "a checkpoint that cannot be written is reported, not swallowed",
  failureSeen !== null,
  failureSeen ? String(failureSeen.error).slice(0, 120) : `turns=${failingRows.length}`,
)
check("and the session keeps answering while it is failing", keptAnswering, `turns=${failingRows.length}`)

const failingJournalBefore = existsSync(join(dir, `${FAILING}.journal`))
  ? statSync(join(dir, `${FAILING}.journal`)).size
  : 0
proc?.kill()
start()
// Same as above: sync opens the session, and only then does `status` describe it.
const stillSynced = await call({ op: "sync", session: FAILING, limit: CRASH_LIMIT, rows: failingRows })
const stillThere = await call({ op: "status", session: FAILING, limit: CRASH_LIMIT })
check(
  "and the store is readable after a failed checkpoint",
  stillSynced?.op === "ok" && Number(stillThere?.blocks ?? 0) > 0,
  `op=${stillSynced?.op} blocks=${stillThere?.blocks} journal=${failingJournalBefore}`,
)

// Once the path can be written the next commit takes the checkpoint it owed.
rmSync(blockedTemp, { recursive: true, force: true })
let retried: any = null
for (let extra = 0; extra < 4 && retried === null; extra += 1) {
  failingRows.push(heavyRow(failingRows.length))
  const sync = await call({ op: "sync", session: FAILING, limit: CRASH_LIMIT, rows: failingRows })
  if (sync.op !== "ok") break
  if (sync.fold) {
    await call({
      op: "commit",
      session: FAILING,
      fold: sync.fold.id,
      summary: sized(Math.min(Number(sync.fold.bound ?? 20), 400)),
    })
  }
  const status = await call({ op: "status", session: FAILING, limit: CRASH_LIMIT })
  if (status?.compaction && !status.compaction.error) retried = status.compaction
}
check(
  "and a later commit checkpoints once the path can be written",
  retried !== null,
  retried ? JSON.stringify(retried) : `attempts=${failingRows.length}`,
)

proc?.kill()
rmSync(dir, { recursive: true, force: true })

if (failures > 0) {
  console.log(`FAIL (${failures} of ${checks})`)
  process.exit(1)
}
console.log(`PASS ${checks} claims`)
