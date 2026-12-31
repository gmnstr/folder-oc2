// Retirement of a child that will not leave.
//
// Run: bun checks/daemon-retire.ts
//
// The shim drops a child on any transport fault and spawns a fresh one on the next
// turn. Dropping used to mean `kill()` and nothing else. The state-directory `flock`
// is held by the child, not by the shim, so a daemon that had stopped answering and
// also stopped taking SIGTERM stayed alive holding the lock: the successor exited 3
// with `state_dir_locked` and every later turn failed, wedging the session until the
// plugin process restarted.
//
// This drives the shim against a real child that behaves that way: it answers nothing,
// ignores SIGTERM, and only SIGKILL ends it. The child is a spawned script, not a mock,
// because every assertion here is about process behaviour:
//
//   (a) the turn that times out still fails at once, with the timeout error;
//   (b) the shim escalates to SIGKILL after its grace — not before, and not never;
//   (c) the replacement is spawned only once the old child has exited. The replacement
//       itself records what it found: it tests the predecessor's pid and writes whether
//       it was still alive at that moment;
//   (d) the next turn succeeds on that replacement;
//   (e) the escalation itself is on stderr in the machine form checks/journal.ts emits
//       (`retire: escalated pid=<pid> after=<ms>`), read here the way a log scan reads it;
//   (f) a turn that arrives after `stop` resolved is refused by name instead of spawning a
//       successor the shim could never retire — the successor would hold the same lock;
//   (g) the grace and reap measured here are the adapter's own values, read out of
//       plugin/index.ts as text, so a copy that drifted fails here by name.
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const DIR = mkdtempSync(join(tmpdir(), "acp-daemon-retire-"))
const STUB = join(DIR, "stub.ts")
// Every state directory a leg gives a daemon of its own. The cleanup walks this list, so a
// leg cannot leave a child behind by starting it somewhere the cleanup does not look.
const DIRS: string[] = [DIR]

// The turn's own timeout. Long enough that the fault it reports is the timeout and not
// the child's own startup: SIGTERM has to arrive after the handler is installed.
const TURN_MS = 2_000
// `KILL_GRACE_MS` in plugin/index.ts: how long the shim gives a signalled child.
const GRACE_MS = 2_000
// `KILL_REAP_MS` in plugin/index.ts: how long the shim waits for the exit after SIGKILL.
const REAP_MS = 2_000
// How long the first child is watched for an exit before it is called a hang.
const OBSERVE_MS = 5_000
// The replacement turn's budget: a whole observation window plus the retirement, so a
// loaded host cannot make a correct replacement look late. The exchange timer only starts
// once `ensure` has finished retiring (`send` awaits `ensure` first), so the grace and reap
// are headroom here rather than a charge against this number.
const RETIRE_BUDGET_MS = GRACE_MS + REAP_MS + OBSERVE_MS
// How far past the grace the escalation record may be dated. The record is written after the
// SIGKILL, which is sent at the deadline, so what can sit behind its own instant is the reap
// plus the host's scheduler — the whole retirement, with slack on top.
const ESCALATION_SLACK_MS = 1_500
// How many samples the grace band may take. The band is the only host-timing claim on this
// page: a loaded host delays the observation without moving the grace, so a miss is
// re-measured on a daemon of its own instead of failing on one busy sample. A grace that
// actually regressed fails all of them.
const GRACE_ATTEMPTS = 3

// The fake daemon. Generation 1 is the wedged one: it reads and discards, never replies,
// and its SIGTERM handler only records the signal. Every later generation answers, so
// the turn after the retirement proves the shim recovered.
const stubSource = `#!/usr/bin/env bun
import { appendFileSync, existsSync, readFileSync } from "node:fs"
const log = process.argv[2] + "/children.log"
// Installed before anything else: a SIGTERM that lands during Bun's own startup would
// otherwise take its default action and end the child unrecorded.
process.on("SIGTERM", () => {
  appendFileSync(log, process.pid + " sigterm " + Date.now() + "\\n")
})
const lines = () => {
  if (!existsSync(log)) return []
  return readFileSync(log, "utf8").split("\\n").filter((line) => line.length > 0)
}
const before = lines()
const spawns = before.filter((line) => line.includes(" spawn ")).length
let predecessor = "none"
if (spawns > 0) {
  const pid = Number(before[before.length - 1].split(" ")[0])
  try {
    process.kill(pid, 0)
    predecessor = "alive:" + pid
  } catch {
    predecessor = "gone:" + pid
  }
}
appendFileSync(log, process.pid + " spawn " + (spawns + 1) + " " + predecessor + " " + Date.now() + "\\n")
const decoder = new TextDecoder()
const reader = Bun.stdin.stream().getReader()
let buffer = ""
for (;;) {
  const { done, value } = await reader.read()
  if (done) break
  if (spawns > 0) {
    buffer += decoder.decode(value, { stream: true })
    for (let nl = buffer.indexOf("\\n"); nl >= 0; nl = buffer.indexOf("\\n")) {
      const line = buffer.slice(0, nl)
      buffer = buffer.slice(nl + 1)
      if (!line.trim()) continue
      const seq = JSON.parse(line).seq
      process.stdout.write(JSON.stringify({ version: 2, ok: true, verb: "sync", seq: seq }) + "\\n")
    }
  }
}
`

writeFileSync(STUB, stubSource)
chmodSync(STUB, 0o755)

Bun.plugin({
  name: "stub-opencode-plugin",
  setup(build) {
    build.module("@opencode/plugin", () => ({
      loader: "object",
      exports: { Plugin: { define: (spec: unknown) => spec } },
    }))
  },
})

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  if (ok) console.log(`ok   ${name}`)
  else {
    console.log(`FAIL ${name}${detail ? ` ${detail}` : ""}`)
    failures += 1
  }
}

type Shim = {
  call(request: unknown, timeoutMs: number): Promise<any>
  stop(): Promise<void>
}

// O1: the shim always starts the daemon with a settings file; the stub child ignores
// its argv, so the shipped file is passed and only the spawn shape matters here.
const SHIPPED = join(import.meta.dir, "../project/settings-v3.json")

const { Backend } = (await import("../plugin/index.ts")) as {
  Backend: new (bin: string, stateDir: string, settingsFile: string) => Shim
}

// The shim reports an escalation on stderr, through `log`. That stream is read here the
// way a log scan would read it: the record's form is what has to be pinned, not the fact
// that the child died, which every other check on this page already covers.
const stderr: string[] = []
const realError = console.error
console.error = (...args: unknown[]) => {
  stderr.push(args.map((arg) => String(arg)).join(" "))
}

/** The escalation record the shim wrote for `pid`, in ms after its SIGTERM, or null
 * while it has not been written. */
function escalated(pid: number): number | null {
  for (const line of stderr) {
    const match = /retire: escalated pid=(\d+) after=(\d+)/.exec(line)
    if (match !== null && Number(match[1]) === pid) return Number(match[2])
  }
  return null
}

/** The stub's log in `at`: one line per event, `<pid> <kind> …`. */
const record = (at = DIR) => {
  const log = join(at, "children.log")
  return existsSync(log)
    ? readFileSync(log, "utf8")
        .split("\n")
        .filter((line) => line.length > 0)
    : []
}

interface Spawned {
  pid: number
  predecessor: string
  at: number
}

/** The spawn record of generation `gen`, or null while it has not been written. */
function spawned(gen: number, at = DIR): Spawned | null {
  for (const line of record(at)) {
    const parts = line.split(" ")
    if (parts[1] === "spawn" && Number(parts[2]) === gen) {
      return { pid: Number(parts[0]), predecessor: parts[3], at: Number(parts[4]) }
    }
  }
  return null
}

/** When this child received SIGTERM, or null while no signal has been recorded. */
function signalled(pid: number, at = DIR): number | null {
  for (const line of record(at)) {
    const parts = line.split(" ")
    if (parts[1] === "sigterm" && Number(parts[0]) === pid) return Number(parts[2])
  }
  return null
}

/** The same, waiting up to `ms` for the child to write it. The shim sends the signal and
 * the child records it: two processes, so a read right after the send can come first. The
 * wait is half the grace, so a record it finds was written before the SIGKILL was due. */
async function signalledWithin(pid: number, at = DIR, ms = GRACE_MS / 2): Promise<number | null> {
  await until(Date.now() + ms, () => signalled(pid, at) !== null)
  return signalled(pid, at)
}

/** The spawn record of generation `gen`, waiting up to `ms` for it to be written. */
async function spawnedWithin(gen: number, at = DIR, ms = 1_000): Promise<Spawned | null> {
  const seen = spawned(gen, at)
  if (seen !== null) return seen
  await until(Date.now() + ms, () => spawned(gen, at) !== null)
  return spawned(gen, at)
}

/** Poll until `condition` holds, and answer `Date.now()` at that point or null on expiry. */
async function until(deadline: number, condition: () => boolean): Promise<number | null> {
  while (Date.now() < deadline) {
    if (condition()) return Date.now()
    await Bun.sleep(20)
  }
  return null
}

const alive = (pid: number) => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

const backend: Shim = new Backend(STUB, DIR, SHIPPED)

async function attemptOn(target: Shim, seq: number, timeoutMs: number) {
  try {
    return { ok: true as const, reply: await target.call({ seq }, timeoutMs) }
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : String(error) }
  }
}

const attempt = (seq: number, timeoutMs: number) => attemptOn(backend, seq, timeoutMs)

/** The band the grace is measured in. The lower edge is tight because it is the claim: a
 * child that left before its grace was killed without one. The upper edge is the host's
 * timing — a 20 ms poll, the reap, a loaded scheduler — not the grace itself, so it is the
 * one thing here that can be sampled again. */
function inBand(lived: number | null): boolean {
  return lived !== null && lived >= GRACE_MS - 100 && lived <= GRACE_MS + 1_500
}

/** One whole wedge-and-retire cycle on a daemon of its own, answering the signal-to-exit
 * time, or null when that sample could not be taken: no spawn, no SIGTERM record, or no
 * exit inside the observation window. Used only to re-measure the band. */
async function wedgeOnce(): Promise<number | null> {
  const at = mkdtempSync(join(tmpdir(), "acp-daemon-grace-"))
  DIRS.push(at)
  const other: Shim = new Backend(STUB, at, SHIPPED)
  await attemptOn(other, 1, TURN_MS)
  // `fail` signals the child before it rejects the waiter, so this instant is the SIGTERM's,
  // to within a microtask — the same clock the first sample is dated from.
  const sentAt = Date.now()
  const first = await spawnedWithin(1, at)
  if (first === null || (await signalledWithin(first.pid, at)) === null) return null
  const diedAt = await until(sentAt + OBSERVE_MS, () => !alive(first.pid))
  return diedAt === null ? null : diedAt - sentAt
}

try {
  const first = await attempt(1, TURN_MS)
  // `fail` signals the child before it rejects the waiter, so this instant is the
  // SIGTERM's, to within a microtask. The grace is measured from here: dating it from
  // when the check got around to reading the log would let a regressed grace hide
  // behind a slow read, and would time a death that already happened.
  const sentAt = Date.now()
  check(
    "(a) the turn that times out fails with the timeout error",
    !first.ok && first.error.includes(`did not answer within ${TURN_MS}ms`),
    first.ok ? JSON.stringify(first.reply) : first.error,
  )

  const spawned1 = await spawnedWithin(1)
  const firstPid = spawned1?.pid ?? 0
  check("the wedged child was really spawned", spawned1 !== null, JSON.stringify(record()))

  // Issued while the old child is still being retired: this is the turn whose `ensure`
  // has to wait, and under the old code it is the turn that spawned into a live lock.
  const second = attempt(2, RETIRE_BUDGET_MS)

  const signalledAt = firstPid > 0 ? await signalledWithin(firstPid) : null
  check(
    "the shim sent SIGTERM to the child that timed out",
    signalledAt !== null,
    JSON.stringify(record()),
  )

  const diedAt =
    firstPid > 0 ? await until(sentAt + OBSERVE_MS, () => !alive(firstPid)) : null
  const lived = diedAt !== null ? diedAt - sentAt : null
  // The band pins the grace on both sides, and it pins them differently. The lower edge is
  // the claim: a child that left before its grace was killed without one. The upper edge is
  // what sits between the deadline and an observed exit — a 20 ms poll and the host's
  // scheduler — so on a loaded host it can lag without the grace having moved. That is why
  // this is the one assertion here that takes more than one sample: the first is this
  // daemon's own child, and a band miss is re-measured on daemons of their own, up to
  // `GRACE_ATTEMPTS` in all. A grace that regressed fails every sample; a busy host costs a
  // sample, not the check.
  const samples: Array<number | null> = [signalledAt === null ? null : lived]
  while (!samples.some((ms) => inBand(ms)) && samples.length < GRACE_ATTEMPTS) {
    samples.push(await wedgeOnce())
  }
  check(
    "(b) the child ignored SIGTERM and was killed after the grace",
    samples.some((ms) => inBand(ms)),
    `samples ${samples.map((ms) => (ms === null ? "none" : `${ms}ms`)).join(", ")} after SIGTERM ` +
      `(grace ${GRACE_MS}ms, band ${GRACE_MS - 100}..${GRACE_MS + 1_500}ms)`,
  )

  // Read after the child's death is observed: the record is written before the SIGKILL,
  // so it is already on the stream by the time the exit above is seen.
  const escalation = firstPid > 0 ? escalated(firstPid) : null
  check(
    "(e) the escalation is recorded in the machine form the journal check emits",
    escalation !== null &&
      escalation >= GRACE_MS - 100 &&
      escalation <= GRACE_MS + REAP_MS + ESCALATION_SLACK_MS,
    escalation === null
      ? `no "retire: escalated pid=${firstPid} after=<ms>" record: ${JSON.stringify(stderr.slice(-3))}`
      : `recorded after=${escalation}ms (grace ${GRACE_MS}ms)`,
  )

  const replied = await second
  check(
    "(d) the next turn succeeds on the replacement daemon",
    replied.ok && replied.reply?.seq === 2,
    replied.ok ? JSON.stringify(replied.reply) : replied.error,
  )

  const spawned2 = spawned(2)
  check("the replacement daemon was started", spawned2 !== null, JSON.stringify(record()))
  check(
    "(c) the replacement was spawned only after the old child had exited",
    spawned2 !== null && firstPid > 0 && spawned2.predecessor === `gone:${firstPid}`,
    spawned2 === null ? "no second spawn recorded" : `predecessor=${spawned2.predecessor}`,
  )

  // (f) The turn that arrives after `stop` resolved is the one the shim used to answer by
  // spawning a child it could never retire. Generation 1 of this daemon is wedged, so `stop`
  // meets a child mid-retirement rather than an idle shim: that is the shape the fix is
  // for, and the shape that used to leave a successor holding the state directory's lock.
  const stoppedDir = mkdtempSync(join(tmpdir(), "acp-daemon-stopped-"))
  DIRS.push(stoppedDir)
  const doomed: Shim = new Backend(STUB, stoppedDir, SHIPPED)
  const held = attemptOn(doomed, 1, TURN_MS)
  const wedged = await spawnedWithin(1, stoppedDir)
  const heldResult = await held
  await doomed.stop()
  const late = await attemptOn(doomed, 2, RETIRE_BUDGET_MS)
  const spawnsAfterStop = record(stoppedDir).filter((line) => line.split(" ")[1] === "spawn").length
  check(
    "(f) a turn after `stop` is refused by name instead of spawning a successor",
    wedged !== null &&
      !heldResult.ok &&
      late.ok === false &&
      late.error === "the backend is stopped; no successor is spawned" &&
      spawnsAfterStop === 1,
    late.ok
      ? `the turn ran on a new child: ${JSON.stringify(late.reply)}; spawns=${spawnsAfterStop}`
      : `${late.error}; spawns=${spawnsAfterStop}; wedged=${wedged?.pid ?? "none"}`,
  )

  // (h) The case the disposal flag exists for, and the one (f) cannot reach: a turn that was
  // already queued when the shim was disposed, whose `ensure` runs only after the stop's own
  // retirement has finished. (f) issues its turn after `stop` resolved, when the queue is
  // empty; here the turn is in the queue before `stop` is called, which is the shape that
  // used to spawn a successor holding a lock nothing would ever retire.
  const queuedDir = mkdtempSync(join(tmpdir(), "acp-daemon-queued-"))
  DIRS.push(queuedDir)
  const queuedShim: Shim = new Backend(STUB, queuedDir, SHIPPED)
  const queuedHeld = attemptOn(queuedShim, 1, TURN_MS)
  const queuedWedged = await spawnedWithin(1, queuedDir)
  // Registered before `stop` is called: `call` appends to the shim's queue synchronously, so
  // this turn is behind the wedged one and its `ensure` runs only once that turn has ended.
  const queuedTurn = attemptOn(queuedShim, 2, RETIRE_BUDGET_MS)
  const stopping = queuedShim.stop()
  const [queuedHeldResult, queuedResult] = await Promise.all([queuedHeld, queuedTurn])
  await stopping
  const spawnsAfterQueuedStop = record(queuedDir).filter((line) => line.split(" ")[1] === "spawn").length
  check(
    "(h) a turn already queued when `stop` was called is refused by name, not started",
    queuedWedged !== null &&
      !queuedHeldResult.ok &&
      queuedResult.ok === false &&
      queuedResult.error === "the backend is stopped; no successor is spawned" &&
      spawnsAfterQueuedStop === 1,
    queuedResult.ok
      ? `the queued turn ran on a new child: ${JSON.stringify(queuedResult.reply)}; spawns=${spawnsAfterQueuedStop}`
      : `${queuedResult.error}; spawns=${spawnsAfterQueuedStop}; wedged=${queuedWedged?.pid ?? "none"}`,
  )

  // (g) The grace and reap measured above are copies of the adapter's constants. A copy that
  // drifted would make the band measure the wrong thing and fail nothing, so the values are
  // read from the adapter's own source as text — this leg is about what the plugin says, and
  // it is text because the plugin is imported here through a shim of its own.
  const adapter = readFileSync(join(import.meta.dir, "../plugin/index.ts"), "utf8")
  const adapterConstant = (name: string): number | null => {
    const match = new RegExp(`const ${name} = ([0-9_]+)`).exec(adapter)
    return match === null ? null : Number(match[1].replace(/_/g, ""))
  }
  const adapterGrace = adapterConstant("KILL_GRACE_MS")
  const adapterReap = adapterConstant("KILL_REAP_MS")
  check(
    "(g) the check's grace matches the adapter's `KILL_GRACE_MS`",
    adapterGrace === GRACE_MS,
    `the check's grace does not match the adapter's: plugin/index.ts=${adapterGrace} check=${GRACE_MS}`,
  )
  check(
    "the check's reap matches the adapter's `KILL_REAP_MS`",
    adapterReap === REAP_MS,
    `the check's reap does not match the adapter's: plugin/index.ts=${adapterReap} check=${REAP_MS}`,
  )
} finally {
  // The stream belongs to the caller again before anything else here reports.
  console.error = realError
  // Nothing here may leave a child behind, including the wedged one when the shim failed to
  // end it: every pid the log names is killed outright — in every directory a leg started a
  // daemon in, not only the first.
  for (const at of DIRS) {
    for (const line of record(at)) {
      const parts = line.split(" ")
      if (parts[1] !== "spawn") continue
      const pid = Number(parts[0])
      if (!Number.isFinite(pid)) continue
      try {
        process.kill(pid, "SIGKILL")
      } catch {
        // already gone
      }
    }
    rmSync(at, { recursive: true, force: true })
  }
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
