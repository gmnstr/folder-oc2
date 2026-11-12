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
//       (`retire: escalated pid=<pid> after=<ms>`), read here the way a log scan reads it.
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const DIR = mkdtempSync(join(tmpdir(), "acp-daemon-retire-"))
const LOG = join(DIR, "children.log")
const STUB = join(DIR, "stub.ts")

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

const { Backend } = (await import("../plugin/index.ts")) as {
  Backend: new (bin: string, stateDir: string) => {
    call(request: unknown, timeoutMs: number): Promise<any>
  }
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

const record = () =>
  existsSync(LOG) ? readFileSync(LOG, "utf8").split("\n").filter((line) => line.length > 0) : []

interface Spawned {
  pid: number
  predecessor: string
  at: number
}

/** The spawn record of generation `gen`, or null while it has not been written. */
function spawned(gen: number): Spawned | null {
  for (const line of record()) {
    const parts = line.split(" ")
    if (parts[1] === "spawn" && Number(parts[2]) === gen) {
      return { pid: Number(parts[0]), predecessor: parts[3], at: Number(parts[4]) }
    }
  }
  return null
}

/** When this child received SIGTERM, or null while no signal has been recorded. */
function signalled(pid: number): number | null {
  for (const line of record()) {
    const parts = line.split(" ")
    if (parts[1] === "sigterm" && Number(parts[0]) === pid) return Number(parts[2])
  }
  return null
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

const backend = new Backend(STUB, DIR)

async function attempt(seq: number, timeoutMs: number) {
  try {
    return { ok: true as const, reply: await backend.call({ seq }, timeoutMs) }
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : String(error) }
  }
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

  const spawned1 = spawned(1) ?? ((await until(Date.now() + 1_000, () => spawned(1) !== null)) === null ? null : spawned(1))
  const firstPid = spawned1?.pid ?? 0
  check("the wedged child was really spawned", spawned1 !== null, JSON.stringify(record()))

  // Issued while the old child is still being retired: this is the turn whose `ensure`
  // has to wait, and under the old code it is the turn that spawned into a live lock.
  const second = attempt(2, RETIRE_BUDGET_MS)

  const signalledAt = firstPid > 0 ? signalled(firstPid) : null
  check(
    "the shim sent SIGTERM to the child that timed out",
    signalledAt !== null,
    JSON.stringify(record()),
  )

  const diedAt =
    firstPid > 0 ? await until(sentAt + OBSERVE_MS, () => !alive(firstPid)) : null
  const lived = diedAt !== null ? diedAt - sentAt : null
  check(
    "(b) the child ignored SIGTERM and was killed after the grace",
    // The band pins the grace on both sides, and it pins the two sides differently.
    // The lower edge is tight (`- 100`) because it is the claim: a child that left
    // before its grace was killed without one. The upper edge is loose (3 s) because
    // what sits between the deadline and an observed exit is polling and the host's
    // scheduler, not the grace: the SIGKILL is sent at the deadline, but it is noticed
    // by a 20 ms poll and reaped by whatever else the host is doing, and a loaded host
    // can push that past a second and a half. A grace that regressed upward by a
    // second still fails; a busy host no longer does.
    lived !== null &&
      signalledAt !== null &&
      lived >= GRACE_MS - 100 &&
      lived <= GRACE_MS + 3_000,
    lived !== null
      ? `exited ${lived}ms after SIGTERM (grace ${GRACE_MS}ms)`
      : signalledAt === null
        ? "the child ended before its SIGTERM was recorded"
        : `still alive ${OBSERVE_MS}ms after SIGTERM: nothing escalated`,
  )

  // Read after the child's death is observed: the record is written before the SIGKILL,
  // so it is already on the stream by the time the exit above is seen.
  const escalation = firstPid > 0 ? escalated(firstPid) : null
  check(
    "(e) the escalation is recorded in the machine form the journal check emits",
    escalation !== null && escalation >= GRACE_MS - 100,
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
} finally {
  // The stream belongs to the caller again before anything else here reports.
  console.error = realError
  // Nothing here may leave a child behind, including the wedged one when the shim
  // failed to end it: every pid the log names is killed outright.
  for (const line of record()) {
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
  rmSync(DIR, { recursive: true, force: true })
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
