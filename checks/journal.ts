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
// whole directory, not an in-memory count. It requires the total to stay in
// single-digit megabytes at the eight-thousand-token window this loop pins: the
// figure is a property of that window, not of the store, and the wide leg below
// measures the same two-states-plus-a-checkpoint shape at two hundred thousand
// tokens, where one state alone is thirteen megabytes and the promise is the shape
// rather than the figure. It requires a real checkpoint to have happened
// (`records_removed > 0`, a smaller file after than before), plants a stale
// `<journal>.compact.tmp` up front to stand in for the file a process killed
// mid-checkpoint leaves behind and requires it to be gone, and replays the store
// in a fresh process because a store that is small because it is incomplete is
// not a saving.

import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"

const dir = mkdtempSync(join(tmpdir(), "acp-journal-"))
const FILLER = "lorem ipsum dolor sit amet "

// The daemon's own compaction budget, mirrored here because it is not on the
// wire: `const COMPACT_BYTES: u64 = 2 * 1024 * 1024;` at
// `project/src/main.rs:1141` is the journal length past which the next commit
// checkpoints. A size claim is "two states plus one checkpoint's worth", so the
// check has to name the second term rather than invent a total.
const COMPACT_BYTES = 2 * 1024 * 1024

// `const COMPACT_EVERY: u32 = 8;` at `project/src/main.rs:1113`: the number of
// commits between checkpoints. The cadence, not the turn count, is what bounds
// the store.
const COMPACT_EVERY = 8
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

// A call that never settles turns "the daemon is down" into "the suite is slow":
// when the child dies mid-request every parked promise waits forever, so a soak
// that hangs is indistinguishable from one that is working. Each call therefore
// carries its own bound, and the reader rejects whatever is still parked the
// moment the child closes its stdout or a restart replaces it.
const CALL_TIMEOUT_MS = 10_000

interface Waiter {
  /** The wire verb this waiter is waiting on: `verb` in v2, `op` in v1. */
  readonly verb: string
  /** The process generation this call was written to. A restart bumps it, and a
   * reader belonging to an older child must never answer or fail this waiter:
   * the reader of a killed child reports `done` only after the replacement has
   * started, and the waiters list is shared by both. */
  readonly generation: number
  settle(reply: any): void
  fail(error: Error): void
}

const verbOf = (request: unknown): string => {
  const wire = request as { verb?: unknown; op?: unknown } | null | undefined
  if (typeof wire?.verb === "string") return wire.verb
  if (typeof wire?.op === "string") return wire.op
  return "request"
}

function drain(parked: Waiter[], reason: string): void {
  for (const waiter of parked) waiter.fail(new Error(`${reason} (${waiter.verb} was outstanding)`))
}

let buffer = ""
let waiting: Waiter[] = []
// The child that holds the state directory. A start() on the same directory must
// reap it first, or the replacement refuses to start with "state_dir_locked" and
// the call written to it fails for a reason that has nothing to do with the check.
let live: any = null
let generation = 0
const decoder = new TextDecoder()

// SIGTERM, then SIGKILL after a bounded grace. A daemon that has stopped
// answering can also stop honouring SIGTERM, and a check that waits on it
// forever reports nothing: the hang is printed by name and the process is
// killed, so the rest of the check still runs and says what it saw.
//
// `KILL_GRACE_MS` in plugin/index.ts: how long a signalled child is given.
const KILL_GRACE_MS = 2000
// `KILL_REAP_MS` in plugin/index.ts: how long the child is given to be reaped after
// SIGKILL. The wait after the kill is bounded by the same pair as the whole
// retirement, `KILL_GRACE_MS + KILL_REAP_MS`: a child in uninterruptible sleep survives
// SIGKILL, and an unbounded `await child.exited` here would make this check the very
// hang it exists to detect.
const KILL_REAP_MS = 2000
const RETIRE_BUDGET_MS = KILL_GRACE_MS + KILL_REAP_MS

// Those two values are the adapter's, copied here because this check must not import the
// plugin to read them. A copy drifts, and a drifted copy silently widens or weakens every
// wait below without failing anything, so they are read back out of `plugin/index.ts` as
// text and compared: the same cross-check checks/daemon-retire.ts makes, on the same pair.
const ADAPTER = readFileSync(join(import.meta.dir, "../plugin/index.ts"), "utf8")

/** The literal value of `const <name> = <n>` in the adapter, or null when it is absent. */
function adapterConstant(name: string): number | null {
  const match = new RegExp(`const ${name} = ([0-9_]+)`).exec(ADAPTER)
  return match === null ? null : Number(match[1].replace(/_/g, ""))
}

const adapterGrace = adapterConstant("KILL_GRACE_MS")
check(
  "the check's grace matches the adapter's `KILL_GRACE_MS`",
  adapterGrace === KILL_GRACE_MS,
  `the check's grace does not match the adapter's: plugin/index.ts=${adapterGrace} check=${KILL_GRACE_MS}`,
)
const adapterReap = adapterConstant("KILL_REAP_MS")
check(
  "the check's reap matches the adapter's `KILL_REAP_MS`",
  adapterReap === KILL_REAP_MS,
  `the check's reap does not match the adapter's: plugin/index.ts=${adapterReap} check=${KILL_REAP_MS}`,
)

async function retire(child: any): Promise<void> {
  try {
    child.kill()
  } catch {
    // Already gone; the lock went with it.
  }
  const began = Date.now()
  // A child killed by a signal reports `exitCode === null` *and* a `signalCode`, so the
  // exit code alone never sees a SIGTERM death: the grace would run to its end and the
  // line below would call a departed child a hang. Both fields are death.
  const gone = (): boolean => child.exitCode !== null || child.signalCode !== null
  while (Date.now() < began + KILL_GRACE_MS) {
    if (gone()) return
    await Bun.sleep(20)
  }
  if (!gone()) {
    // Not a verdict: whether a stale daemon may ignore SIGTERM is
    // checks/daemon-retire.ts's subject, and this check stays green on it. The line is
    // machine-readable so a reader or a log scan cannot mistake an escalated
    // retirement for a clean one.
    console.error(`retire: escalated pid=${child.pid} after=${Date.now() - began}`)
    try {
      child.kill("SIGKILL")
    } catch {
      // Raced with the exit; the wait below settles either way.
    }
  }
  // The directory lock is released by the exit, not by the kill: spawning the
  // replacement before this settles makes it refuse to start with
  // "state_dir_locked", and the first call written to it dies with EPIPE. The wait is
  // bounded and never by the child: past the budget the child is named and left behind
  // instead of awaited forever, and the assertions below still run, so the verdict stays
  // theirs and is never the retirement's.
  //
  // The budget is one deadline dated from the start of the retirement,
  // `began + KILL_GRACE_MS + KILL_REAP_MS`, which is the shape of plugin/index.ts's own
  // bound: the grace before SIGKILL and the reap after it, so the leg after the kill gets
  // the remaining `KILL_REAP_MS`. The `<ms>` in the give-up line below reads against that
  // named sum, not against the kill.
  while (Date.now() < began + RETIRE_BUDGET_MS) {
    if (gone()) return
    await Bun.sleep(20)
  }
  console.error(
    `retire: gave up after ${Date.now() - began} pid=${child.pid} ` +
      `(the child did not exit; the rest of the check continues)`,
  )
  // Nothing is awaited on `child.exited` here any more: the wait is bounded above, and the
  // promise itself was already sunk where it was stored, so a child that dies by a signal
  // cannot surface as an unhandled rejection later.
}

async function start(at = dir, extraEnv: Record<string, string> = {}): Promise<void> {
  if (live !== null) await retire(live)
  const child = Bun.spawn(daemonArgv(at), {
    stdin: "pipe",
    stdout: "pipe",
    stderr: "inherit",
    env: { ...process.env, ...extraEnv },
  })
  // Stored already sunk. `child.exited` can reject — a child killed by a signal reports
  // that way — and the only reader of `death` asks one thing of it, "the wait ended", which
  // is the same answer either way. Sinking at storage is what keeps a death nobody is
  // racing at that moment (this check's own kill of the previous child, or a child that
  // dies between two call sites) from surfacing as an unhandled rejection later.
  death = child.exited.then(
    () => true,
    () => true,
  )
  buffer = ""
  generation += 1
  const mine = generation
  // Restarts are part of what this check pins: a waiter parked against the
  // process being replaced can never be answered, so it fails here rather than
  // being dropped on the floor.
  const replaced = waiting
  waiting = []
  drain(replaced, "the daemon was replaced before this call was answered")
  const reader = child.stdout.getReader()
  const pump = async (): Promise<void> => {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) {
        const parked = waiting.filter((waiter) => waiter.generation === mine)
        waiting = waiting.filter((waiter) => waiter.generation !== mine)
        drain(parked, `the daemon closed its stdout; the child exited with ${child.exitCode}`)
        return
      }
      buffer += decoder.decode(value, { stream: true })
      for (;;) {
        const at = buffer.indexOf("\n")
        if (at < 0) break
        const line = buffer.slice(0, at)
        buffer = buffer.slice(at + 1)
        if (line.trim().length === 0) continue
        const reply = JSON.parse(line)
        const next = waiting.findIndex((waiter) => waiter.generation === mine)
        if (next >= 0) waiting.splice(next, 1)[0].settle(reply)
      }
    }
  }
  void pump()
  proc = child
  live = child
}

function call(request: unknown): Promise<any> {
  const verb = verbOf(request)
  const child = proc
  const mine = generation
  const promise = new Promise<any>((resolve, reject) => {
    const finish = (error: Error | null, reply?: any): void => {
      clearTimeout(timer)
      const at = waiting.indexOf(waiter)
      if (at >= 0) waiting.splice(at, 1)
      if (error === null) resolve(reply)
      else reject(error)
    }
    const waiter: Waiter = {
      verb,
      generation: mine,
      settle: (reply) => finish(null, reply),
      fail: (error) => finish(error),
    }
    const timer = setTimeout(() => {
      const state =
        child?.exitCode === null || child?.exitCode === undefined
          ? "is still running"
          : `exited with ${child.exitCode}`
      finish(
        new Error(
          `the daemon did not answer ${verb} within ${CALL_TIMEOUT_MS}ms; ${waiting.length} call(s) outstanding; the child ${state}`,
        ),
      )
    }, CALL_TIMEOUT_MS)
    waiting.push(waiter)
    try {
      // Protocol v2: every request carries `version: 2` (PROTOCOL-V2.md:7), so the
      // envelope is stamped at this one choke point and no call site can forget
      // it — a request that names no version is refused, not read.
      child.stdin.write(`${JSON.stringify({ version: 2, ...(request as Record<string, unknown>) })}\n`)
      child.stdin.flush?.()
    } catch (error) {
      // The process is gone: the call fails here rather than waiting for a reply
      // that cannot come.
      finish(new Error(`the daemon's stdin is closed, so ${verb} was never sent: ${String(error)}`))
    }
  })
  // A waiter can be failed while nobody is awaiting it: the crash section races
  // this promise against the process dying and drops the losing side, and a
  // restart drains the waiters of the process it replaces. Marking the promise
  // handled keeps that expected loss from surfacing as an unhandled rejection;
  // the consumer that does await it still sees the failure.
  void promise.catch(() => {})
  return promise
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

// The state directory holds one journal per session, so a whole-directory sum is
// not a measurement of any one run: it also counts the journals every earlier leg
// of this suite left behind. A size claim about one session's store is measured
// over that session's own files — its journal plus the checkpoint temp a killed
// process can leave beside it.
function sessionBytes(session: string): { total: number; journal: number } {
  const files = bytes().files
  const journal = files[`${session}.journal`] ?? 0
  const temp = files[`${session}.journal.compact.tmp`] ?? 0
  return { total: journal + temp, journal }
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

await start()
for (let turn = 0; turn < TURNS; turn += 1) {
  source.push(row(turn))
  reply = await call({ verb: "sync", session: SESSION, target_tokens: LIMIT, deficit: 0, rows: source })
  if (reply.ok !== true) break
  if (reply.fold) {
    const bound = Number(reply.fold.bound_tokens ?? 20)
    const done = await call({
      verb: "commit",
      session: SESSION,
      fold: reply.fold.token,
      summary: sized(Math.min(bound, 24)),
    })
    if (done.ok === true) {
      committed += 1
      reply = done
      // The reply to a commit is a report, and a report carries no compaction
      // record; the count comes from `status`, which is the only op that shows
      // one. Asking after every commit is cheap — it sends no rows.
      const after = await call({ verb: "status", session: SESSION, limit: LIMIT })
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
const last = await call({ verb: "status", session: SESSION, limit: LIMIT })
const journalAtSample = atSample?.files[`${SESSION}.journal`] ?? 0
const journalAtEnd = end.files[`${SESSION}.journal`] ?? 0
console.log(
  `turns=${source.length} commits=${committed} checkpoints=${checkpointRevs.size} tokens=${reply?.tokens} ` +
    `journal: turn ${SAMPLE}=${journalAtSample} turn ${TURNS}=${journalAtEnd} total=${end.total} ` +
    `files: ${Object.entries(end.files)
      .map(([name, size]) => `${name}=${size}`)
      .join(" ")}`,
)

check("the session answers every turn", source.length === TURNS && reply?.ok === true, `turns=${source.length}`)
check("folds were committed along the way", committed > 0, `commits=${committed}`)
// v2 removed the reply's `budget` object, including `dispatch` and the echoed
// `ceiling` (PROTOCOL-V2.md:92), so the window the shim refuses on is no longer
// reported here. What the check can still prove is the fact it cares about: the
// projection the last turn returned fits the window this check stated. The
// daemon's own `state` compares against three quarters of that target, which is
// a different quantity and is asserted where that comparison is the subject.
check(
  "the projection fits the window it is given",
  Number(reply?.tokens) <= LIMIT,
  `tokens=${reply?.tokens} window=${LIMIT} state=${reply?.state}`,
)
check("a sample was taken half way through", atSample !== null, atSample ? `bytes=${atSample.total}` : "absent")

// The single-digit-megabyte figure, claimed only where it holds: this loop is the
// eight-thousand-token window, so two states plus a checkpoint fit inside it and
// the absolute form is a fact about this run. The shape it instances -- bounded by
// two states plus the checkpoint budget plus one turn, with no turn count in it --
// is what the wide leg below asserts at two hundred thousand tokens, where this
// same absolute figure could not hold. Nothing here is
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
  `peak=${peak.total}@turn${peak.at} end=${end.total} bytes over ${source.length} turns at a ${LIMIT}-token window`,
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
  // Protocol v2 adds three per-session records next to the journal: `.held` (the
  // rows this session holds, so an incremental sync can be verified after a
  // restart), `.applied` (the fold tokens already applied, so a replayed commit
  // answers instead of writing twice) and `.proposal` (the spans of proposals
  // still in flight, so a sync carrying a token whose reply was lost can say
  // whether the journal now covers it). `.stamps` holds one line per committed block:
  // which prompt template and policy it was written under. The marker protocol's `.obligations`
  // file is gone with v2 and must not come back.
  // `.lock` files are the store's writer locks: the kernel takes one per open
  // file so two writers cannot interleave, and they live beside the record they
  // guard. They carry no content and are not history, so they are named here as
  // a kind rather than matched loosely.
  Object.keys(end.files).every(
    (name) =>
      /\.(journal|lineage|floor|store|held|applied|proposal|stamps|lock)$/.test(name) || name.startsWith("."),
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
await start()
const replayed = await call({ verb: "sync", session: SESSION, target_tokens: LIMIT, deficit: 0, rows: source })
const after: string = JSON.stringify(replayed?.projection ?? [])
check("a fresh process reads the store back", replayed?.ok === true, String(replayed?.op))
check(
  "and reproduces the same projection",
  before === after && before.length > 2,
  `entries=${(replayed?.projection ?? []).length}`,
)
// The block count lives in `status`, not in a report: a sync reply describes the
// projection, a status describes the store.
const replayedStatus = await call({ verb: "status", session: SESSION, limit: LIMIT })
check(
  "with the same blocks in play",
  Number(replayedStatus?.blocks ?? -1) === blocksBefore,
  `${blocksBefore} -> ${replayedStatus?.blocks}`,
)

// A reopen sets the cadence one short of due, because the counter is in memory
// only: the first commit after a restart checkpoints a journal that is as long as
// the session's whole life. Require that a further commit does write one.
let reopenedCheckpoint: any = null
let reopenedTurns = 0
for (let extra = 0; extra < 64 && reopenedCheckpoint === null; extra += 1) {
  reopenedTurns = extra + 1
  source.push(row(TURNS + extra))
  const sync = await call({ verb: "sync", session: SESSION, target_tokens: LIMIT, deficit: 0, rows: source })
  if (sync.ok !== true) break
  if (sync.fold) {
    const done = await call({
      verb: "commit",
      session: SESSION,
      fold: sync.fold.token,
      summary: sized(Math.min(Number(sync.fold.bound_tokens ?? 20), 24)),
    })
    if (done.ok === true) reply = done
  }
  const status = await call({ verb: "status", session: SESSION, limit: LIMIT })
  if (status?.compaction && !status.compaction.error) reopenedCheckpoint = status.compaction
}
const journalBeforeRestartWork = end.files[`${SESSION}.journal`] ?? 0
if (journalBeforeRestartWork >= 256 * 1024) {
  check(
    "a reopened store checkpoints on its next commit",
    reopenedCheckpoint !== null,
    reopenedCheckpoint
      ? JSON.stringify(reopenedCheckpoint)
      : `journal=${journalBeforeRestartWork} bytes and no checkpoint in ${reopenedTurns} further turns`,
  )
} else {
  check(
    "a journal below the checkpoint floor is left alone",
    reopenedCheckpoint === null,
    `journal=${journalBeforeRestartWork} bytes, checkpoints=${reopenedCheckpoint === null ? 0 : 1}`,
  )
}

// --- (a) the checkpoint leg ----------------------------------------------
//
// The size promise is a function of the window and of the records since the last
// checkpoint, never of the number of turns: `project/src/main.rs` (the `COMPACT_BYTES`
// doc comment) states it as "two states plus this much plus the records of the turn
// in flight", and names the magnitude as window-dependent -- about thirteen
// megabytes per state at a two-hundred-thousand-token window, a couple in total at
// eight thousand. So this leg crosses the daemon's own cadence constant at a window
// whose two states fit inside a single-digit-megabyte total, and measures what a
// checkpoint actually delivers rather than restating the bound.
//
// Controls that turn it red: a run that never crosses the cadence (no checkpoint
// at all), a checkpoint that removes no records, and a checkpoint that does not
// shrink the journal.
{
  const CADENCE_SESSION = "ses_journal_cadence"
  const CADENCE_LIMIT = 60_000
  const CADENCE_TURNS = 64
  // Rows large enough that the window is exceeded early: at four thousand-odd
  // tokens a row this loop crosses the window near turn fourteen, so one commit
  // per turn carries it past the cadence well inside the bound.
  const cadenceRow = (i: number) => ({
    id: `msg_c${String(i).padStart(4, "0")}`,
    type: "user",
    raw: { type: "user", text: `cadence ${i} ${FILLER.repeat(640)}` },
  })
  const cadenceRows: ReturnType<typeof cadenceRow>[] = []
  let cadenceCommits = 0
  let cadenceReply: any = null
  for (let turn = 0; turn < CADENCE_TURNS && cadenceCommits <= COMPACT_EVERY; turn += 1) {
    cadenceRows.push(cadenceRow(turn))
    cadenceReply = await call({ verb: "sync", session: CADENCE_SESSION, target_tokens: CADENCE_LIMIT, deficit: 0, rows: cadenceRows })
    if (cadenceReply?.ok !== true) break
    if (cadenceReply.fold) {
      const done = await call({
        verb: "commit",
        session: CADENCE_SESSION,
        fold: cadenceReply.fold.token,
        summary: sized(Math.min(Number(cadenceReply.fold.bound_tokens ?? 20), 24)),
      })
      if (done.ok === true) {
        cadenceCommits += 1
        cadenceReply = done
      }
    }
  }
  // A commit reply is a report of the commit; the checkpoint record is published
  // on `status` (the same place the narrow-window section reads it), so the leg
  // asks there rather than assuming a commit reply carries it.
  const cadenceStatus = await call({ verb: "status", session: CADENCE_SESSION })
  const cadenceCheckpoint = cadenceStatus?.compaction && !cadenceStatus.compaction.error ? cadenceStatus.compaction : null
  const cadenceState = Number(cadenceCheckpoint?.bytes_after ?? 0)
  const removed = Number(cadenceCheckpoint?.records_removed ?? 0)
  const shrinkFrom = Number(cadenceCheckpoint?.bytes_before ?? 0)
  const settled = sessionBytes(CADENCE_SESSION).total
  console.log(
    `checkpoint cadence: turns=${cadenceRows.length} commits=${cadenceCommits} records_removed=${removed} ` +
      `bytes_before=${shrinkFrom} bytes_after=${cadenceState} store=${settled}`,
  )
  check(
    "a run that crosses the checkpoint cadence checkpoints",
    cadenceCheckpoint !== null && cadenceCommits >= COMPACT_EVERY,
    `commits=${cadenceCommits} cadence=${COMPACT_EVERY} checkpoint=${cadenceCheckpoint === null ? "none" : "landed"}`,
  )
  check(
    "the checkpoint removes records and shrinks the journal it replaces",
    removed >= 1 && shrinkFrom > cadenceState,
    `records_removed=${removed} before=${shrinkFrom} after=${cadenceState}`,
  )
  check(
    "after a checkpoint the cadence session's journal is two states plus one checkpoint's worth",
    settled > 0 && cadenceState > 0 && settled <= 2 * cadenceState + COMPACT_BYTES,
    `journal=${settled} two-states=${2 * cadenceState} compact=${COMPACT_BYTES}`,
  )
}

// --- (b) the scale leg ----------------------------------------------------
//
// The window is wider than the history the loop reaches in any one turn, which
// is the shape where the daemon commits rarely and each state is most of the
// conversation. The bound is computed from this run's own reported state size
// plus the daemon's checkpoint budget plus the largest single turn's growth — a
// turn count appears nowhere in it, and doubling the turns must not move it.
//
// Controls that turn it red: a bound that tracks turns rather than state, a
// checkpoint that never lands (state size 0), and a store that grows past the
// two-states-plus-one-checkpoint shape.
{
  const WIDE_SESSION = "ses_journal_wide"
  const WIDE_LIMIT = 200_000
  const WIDE_TURNS = 240
  const wideRow = (i: number) => ({
    id: `msg_w${String(i).padStart(4, "0")}`,
    type: "user",
    raw: { type: "user", text: `wide ${i} ${FILLER.repeat(320)}` },
  })
  const wideRows: ReturnType<typeof wideRow>[] = []
  let widePeak = { total: 0, journal: 0, at: 0 }
  let wideCommits = 0
  let wideState = 0
  let wideStep = 0
  let wideReply: any = null
  for (let turn = 0; turn < WIDE_TURNS; turn += 1) {
    const turnStart = sessionBytes(WIDE_SESSION).total
    wideRows.push(wideRow(turn))
    wideReply = await call({ verb: "sync", session: WIDE_SESSION, target_tokens: WIDE_LIMIT, deficit: 0, rows: wideRows })
    if (wideReply?.ok !== true) break
    if (wideReply.fold) {
      const done = await call({
        verb: "commit",
        session: WIDE_SESSION,
        fold: wideReply.fold.token,
        summary: sized(Math.min(Number(wideReply.fold.bound_tokens ?? 20), 24)),
      })
      if (done.ok === true) {
        wideCommits += 1
        wideReply = done
      }
    }
    const now = sessionBytes(WIDE_SESSION)
    const journalNow = now.journal
    if (now.total > widePeak.total) widePeak = { total: now.total, journal: journalNow, at: turn }
    if (now.total - turnStart > wideStep) wideStep = now.total - turnStart
  }
  const wideEnd = sessionBytes(WIDE_SESSION)
  // The state size this run actually reached, from the daemon's own report: a
  // checkpoint record's `bytes_after` is the state it settled on, so the bound is
  // this run's number rather than a constant the check guesses.
  const wideStatus = await call({ verb: "status", session: WIDE_SESSION })
  const wideCheckpoint = wideStatus?.compaction && !wideStatus.compaction.error ? wideStatus.compaction : null
  wideState = Number(wideCheckpoint?.bytes_after ?? 0)
  const bound = 2 * wideState + COMPACT_BYTES + wideStep
  console.log(
    `wide window: turns=${wideRows.length} commits=${wideCommits} tokens=${wideReply?.tokens} ` +
      `peak=${widePeak.total}@turn${widePeak.at} peakJournal=${widePeak.journal} end=${wideEnd.total} ` +
      `state=${wideState} step=${wideStep} bound=${bound}`,
  )
  check(
    "a window wider than the history still answers every turn",
    wideRows.length === WIDE_TURNS && wideReply?.ok === true,
    `turns=${wideRows.length} ok=${wideReply?.ok}`,
  )
  check(
    "the wide run reports a state size of its own",
    wideState > 0 && wideCommits >= COMPACT_EVERY,
    `state=${wideState} commits=${wideCommits} cadence=${COMPACT_EVERY}`,
  )
  check(
    "and its journal's peak is two states plus one checkpoint plus one turn, with the turn count nowhere in it",
    widePeak.total > 0 && widePeak.total <= bound,
    `peak=${widePeak.total}@turn${widePeak.at} bound=${bound} two-states=${2 * wideState} ` +
      `compact=${COMPACT_BYTES} step=${wideStep} over ${wideRows.length} turns, commits=${wideCommits}`,
  )
}

// --- a real interruption at the checkpoint -------------------------------
//
// The stale temp above stands in for one crash window. The window that matters
// here is the other side of the rename: a process that dies immediately after the
// checkpoint replaced the journal, with the reply never sent. `DurableHost`
// exposes no fault injection and the rename is not reachable from a check, so the
// daemon arms it itself — `FOLDER_OC2_FAULT=compact` ends the process right after the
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
await start(dir, { FOLDER_OC2_FAULT: "compact" })
const crashRows: ReturnType<typeof heavyRow>[] = []
let lastGood: { projection: string; commitRev: number; blocks: number } | null = null
let diesAtCheckpoint = false
for (let turn = 0; turn < 80 && !diesAtCheckpoint; turn += 1) {
  crashRows.push(heavyRow(turn))
  const sync = await call({ verb: "sync", session: CRASH, target_tokens: CRASH_LIMIT, deficit: 0, rows: crashRows })
  if (sync.ok !== true) break
  if (!sync.fold) continue
  const bound = Math.min(Number(sync.fold.bound_tokens ?? 20), 400)
  const raced = await Promise.race([
    call({ verb: "commit", session: CRASH, fold: sync.fold.token, summary: sized(bound) }).then(
      (done) => ({ kind: "reply" as const, done }),
      // The reply to a commit can never arrive when the process dies at the
      // checkpoint: the waiter is now rejected when stdout closes instead of
      // being parked forever, and for this race that is the same outcome the
      // `death` arm reports.
      () => ({ kind: "died" as const }),
    ),
    death.then(() => ({ kind: "died" as const })),
  ])
  if (raced.kind === "died") {
    diesAtCheckpoint = true
    break
  }
  if (raced.done.ok === true) {
    const status = await call({ verb: "status", session: CRASH, limit: CRASH_LIMIT })
    lastGood = {
      projection: JSON.stringify(raced.done.projection ?? []),
      commitRev: Number(status.commit_rev ?? 0),
      blocks: Number(status.blocks ?? 0),
    }
  }
}

const crashJournal = join(dir, `${CRASH}.journal`)
const journalAtDeath = existsSync(crashJournal) ? statSync(crashJournal).size : 0
await start()
// A fresh process opens no session until it is asked to do something, and `status`
// on an unopened session answers `closed` rather than describing the store. So the
// store is read the way a caller reads it: sync the rows, then ask the opened
// session what it has.
const recoveredSync = await call({ verb: "sync", session: CRASH, target_tokens: CRASH_LIMIT, deficit: 0, rows: crashRows })
const recovered = await call({ verb: "status", session: CRASH, limit: CRASH_LIMIT })
check(
  "a process that dies at the checkpoint does not take the store with it",
  diesAtCheckpoint && recoveredSync?.ok === true,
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
const replayedCrash = await call({ verb: "sync", session: CRASH, target_tokens: CRASH_LIMIT, deficit: 0, rows: crashRows })
const replayedEntries = JSON.stringify(replayedCrash?.projection ?? [])
proc?.kill()
await start()
const third = await call({ verb: "sync", session: CRASH, target_tokens: CRASH_LIMIT, deficit: 0, rows: crashRows })
check(
  "and the recovered store renders the same projection a second time",
  replayedEntries.length > 2 && replayedEntries === JSON.stringify(third?.projection ?? []),
  `entries=${(third?.projection ?? []).length}`,
)

// A recovered journal has been read once and must still be writable: the next
// turn appends on top of the checkpoint and survives its own restart.
const grown: ReturnType<typeof heavyRow>[] = [...crashRows, heavyRow(crashRows.length)]
let afterCrash: any = await call({ verb: "sync", session: CRASH, target_tokens: CRASH_LIMIT, deficit: 0, rows: grown })
if (afterCrash.fold) {
  const done = await call({
    verb: "commit",
    session: CRASH,
    fold: afterCrash.fold.token,
    summary: sized(Math.min(Number(afterCrash.fold.bound_tokens ?? 20), 400)),
  })
  if (done.ok === true) afterCrash = done
}
const writtenAfter = JSON.stringify(afterCrash?.projection ?? [])
proc?.kill()
await start()
const readBack = await call({ verb: "sync", session: CRASH, target_tokens: CRASH_LIMIT, deficit: 0, rows: grown })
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
await start()
const failingRows: ReturnType<typeof heavyRow>[] = []
let failureSeen: any = null
let keptAnswering = true
for (let turn = 0; turn < 80 && failureSeen === null; turn += 1) {
  failingRows.push(heavyRow(turn))
  const sync = await call({ verb: "sync", session: FAILING, target_tokens: CRASH_LIMIT, deficit: 0, rows: failingRows })
  if (sync.ok !== true) {
    keptAnswering = false
    break
  }
  if (sync.fold) {
    const done = await call({
      verb: "commit",
      session: FAILING,
      fold: sync.fold.token,
      summary: sized(Math.min(Number(sync.fold.bound_tokens ?? 20), 400)),
    })
    if (done.ok === true) {
      const status = await call({ verb: "status", session: FAILING, limit: CRASH_LIMIT })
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
await start()
// Same as above: sync opens the session, and only then does `status` describe it.
const stillSynced = await call({ verb: "sync", session: FAILING, target_tokens: CRASH_LIMIT, deficit: 0, rows: failingRows })
const stillThere = await call({ verb: "status", session: FAILING, limit: CRASH_LIMIT })
check(
  "and the store is readable after a failed checkpoint",
  stillSynced?.ok === true && Number(stillThere?.blocks ?? 0) > 0,
  `op=${stillSynced?.op} blocks=${stillThere?.blocks} journal=${failingJournalBefore}`,
)

// Once the path can be written the next commit takes the checkpoint it owed.
rmSync(blockedTemp, { recursive: true, force: true })
let retried: any = null
for (let extra = 0; extra < 4 && retried === null; extra += 1) {
  failingRows.push(heavyRow(failingRows.length))
  const sync = await call({ verb: "sync", session: FAILING, target_tokens: CRASH_LIMIT, deficit: 0, rows: failingRows })
  if (sync.ok !== true) break
  if (sync.fold) {
    await call({
      verb: "commit",
      session: FAILING,
      fold: sync.fold.token,
      summary: sized(Math.min(Number(sync.fold.bound_tokens ?? 20), 400)),
    })
  }
  const status = await call({ verb: "status", session: FAILING, limit: CRASH_LIMIT })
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
