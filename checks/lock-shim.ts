// The shim's half of the state-directory lock.
// Run: bun checks/lock-shim.ts
//
// The daemon's half is proven by checks/lock.ts: a second process on the same
// state directory is refused with `state_dir_locked`. This file asserts what the
// shim does with that refusal, in both shapes the hook can meet it in:
//
//   A. the host's request fits the window, so the shim dispatches it untended — the
//      array is dispatched exactly as OC2 built it, nothing about the lock is spent
//      on the turn, and the turn is recorded as `unmanaged`, never as an `admission`;
//   B. the request does not fit, so the shim has to refuse — and the refusal is
//      the only place an operator can learn which directory is contended.
//
// Both shapes must cost one daemon attempt: a replacement daemon on the same
// directory would meet the same lock, turning one failed turn into a loop.
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { ContextDeps } from "../plugin/index.ts"

Bun.plugin({
  name: "stub-opencode-plugin",
  setup(build) {
    build.module("@opencode/plugin", () => ({
      loader: "object",
      exports: { Plugin: { define: (spec: unknown) => spec } },
    }))
  },
})

const { handleContext, DaemonError } = (await import("../plugin/index.ts")) as typeof import("../plugin/index.ts")
const { readSettings } = await import("../plugin/settings.ts")
const shipped = await readSettings(`${import.meta.dir}/../project/settings-v3.json`)
// The shipped policy reserves 8,192 tokens for the answer and 2,048 as margin,
// which the small fixture window cannot afford; those numbers are exercised in
// checks/settings.ts and checks/admission.ts.
const settings = { ...shipped, output_reserve_floor: 0, admission_margin: 0, output_floor_tokens: 1 }

let failures = 0

function check(name: string, ok: boolean, detail = "") {
  if (ok) console.log(`ok   ${name}`)
  else {
    console.log(`FAIL ${name}${detail ? ` ${detail}` : ""}`)
    failures += 1
  }
}

// This run's own state directory. The refusal is stubbed, so nothing needs it to
// exist beforehand; it is removed on every exit path, including a failing one.
const STATE_DIR = mkdtempSync(join(tmpdir(), "folder-oc2-lock-shim-"))
process.on("exit", () => rmSync(STATE_DIR, { recursive: true, force: true }))

// A small conversation, and a large one: the second has to be refused on its own
// size before the daemon is asked, which is how the refusal path is reached.
const small = () => [
  { id: "msg_a", role: "user", content: [{ type: "text", text: "hello" }] },
  { id: "msg_b", role: "assistant", content: [{ type: "text", text: "hi" }] },
]
const large = () => [
  { id: "msg_big", role: "user", content: [{ type: "text", text: "word ".repeat(20_000) }] },
]

// A backend that answers every request with the lock refusal, and counts what it
// was asked and whether anything tried to tear it down.
interface Locked {
  calls: Array<{ request: any; timeoutMs: number }>
  stops: number
  call(request: unknown, timeoutMs: number): Promise<never>
  stop(): void
}

function locked(): Locked {
  const calls: Array<{ request: any; timeoutMs: number }> = []
  let stops = 0
  return {
    calls,
    get stops() {
      return stops
    },
    async call(request: unknown, timeoutMs: number): Promise<never> {
      calls.push({ request: request as any, timeoutMs })
      throw new DaemonError(
        "state_dir_locked",
        `the state directory ${STATE_DIR} is held by another daemon`,
      )
    },
    stop() {
      stops += 1
    },
  } as Locked
}

function deps(backend: Locked, contextLimit: number, recorded: Recorded[]): ContextDeps {
  return {
    backend,
    ctx: {
      session: { context: async () => small() },
      generate: { text: async () => ({ text: "unused" }) },
    },
    options: { contextLimit, stateDir: STATE_DIR },
    windows: new Map(),
    callTimeoutMs: 1_000,
    summaryTimeoutMs: 1_000,
    settings,
    // The event log is where an operator learns what a turn became, so the stub
    // records instead of discarding: a turn the daemon never saw must not appear
    // there as an admission.
    events: {
      append(kind: string, session: string, detail: Record<string, unknown>) {
        recorded.push({ kind, session, detail })
      },
    },
  } as unknown as ContextDeps
}

/** One line the shim would have written to its event log. */
interface Recorded {
  kind: string
  session: string
  detail: Record<string, unknown>
}

const event = (messages: Array<Record<string, unknown>>) => ({
  sessionID: "ses_lock_shim",
  model: { providerID: "prov", id: "model" },
  messages,
  system: [] as Array<Record<string, unknown>>,
})

/** Drive one turn against a locked daemon and collect what it printed and threw. */
async function turn(contextLimit: number, messages: Array<Record<string, unknown>>) {
  const printed: string[] = []
  const recorded: Recorded[] = []
  const realLog = console.log
  const realError = console.error
  console.log = (...parts: unknown[]) => void printed.push(parts.map(String).join(" "))
  console.error = (...parts: unknown[]) => void printed.push(parts.map(String).join(" "))

  const backend = locked()
  const ev = event(messages)
  const before = JSON.stringify(ev.messages)
  let thrown: any = undefined
  try {
    await handleContext(deps(backend, contextLimit, recorded), ev as any)
  } catch (error) {
    thrown = error
  } finally {
    console.log = realLog
    console.error = realError
  }
  return { printed, recorded, backend, ev, before, thrown }
}

// --- A. The request fits: the lock costs the turn nothing ----------------------
{
  const result = await turn(100_000, small())
  check(
    "a locked daemon leaves a fitting array exactly as OC2 built it",
    JSON.stringify(result.ev.messages) === result.before,
    `${result.before.slice(0, 120)} vs ${JSON.stringify(result.ev.messages).slice(0, 120)}`,
  )
  check(
    "a fitting turn is not a refusal",
    result.thrown === undefined,
    String(result.thrown?.code ?? result.thrown ?? ""),
  )
  check(
    "the shim tried the daemon exactly once",
    result.backend.calls.length === 1,
    `calls=${result.backend.calls.length}`,
  )
  check(
    "the shim did not stop the backend to start another",
    result.backend.stops === 0,
    `stops=${result.backend.stops}`,
  )
  check(
    "failing open reports the unmanaged turn without exposing daemon detail",
    result.printed.some(
      line =>
        line.includes("left the request untouched") &&
        line.includes("the daemon could not be asked") &&
        line.includes("unmanaged"),
    ),
    JSON.stringify(result.printed),
  )
  check("unmanaged logs omit the daemon's raw detail", result.printed.every(line => !line.includes(`the state directory ${STATE_DIR} is held by another daemon`)), JSON.stringify(result.printed))
  // Truthfulness of the record, which is the defect this check was extended for: a
  // request the daemon never answered was recorded as `admission`, so the log claimed
  // 22 managed turns for a session that folded nothing and measured nothing.
  const kinds = result.recorded.map(entry => entry.kind)
  check(
    "the untouched turn is recorded as unmanaged, not as an admission",
    kinds.length === 1 && kinds[0] === "unmanaged",
    JSON.stringify(kinds),
  )
  check(
    "no admission is recorded for a turn the daemon never answered",
    result.recorded.every(entry => entry.kind !== "admission"),
    JSON.stringify(result.recorded),
  )
  const record = result.recorded[0]?.detail ?? {}
  check(
    "the unmanaged record names the cause and the directory's session",
    record.cause === "state_dir_locked" && result.recorded[0]?.session === "ses_lock_shim",
    JSON.stringify(record),
  )
  check(
    "the unmanaged record says the daemon could not be asked",
    String(record.reason ?? "").includes("could not be asked") &&
      String(record.reason ?? "").includes("state_dir_locked"),
    String(record.reason ?? ""),
  )
  check(
    "the record still says what the host dispatched, so the cost is visible",
    record.dispatch === "host" && typeof record.est === "number" && typeof record.budget === "number",
    JSON.stringify(record),
  )
}

// --- B. The request does not fit: the refusal names the directory --------------
{
  const result = await turn(4_000, large())
  const managing = result.printed.filter(line => line.includes("managing nothing"))
  check(
    "a locked daemon is reported in one line",
    managing.length === 1,
    `lines=${managing.length} printed=${JSON.stringify(result.printed)}`,
  )
  check(
    "that line names the state directory that is held",
    managing.length === 1 && managing[0].includes(STATE_DIR),
    JSON.stringify(managing),
  )
  check(
    "the turn is refused rather than dispatched",
    result.thrown !== undefined && result.thrown?.code === "daemon_unavailable_over_budget",
    String(result.thrown?.code ?? result.thrown),
  )
  check(
    "the over-window turn still cost one daemon attempt",
    result.backend.calls.length === 1,
    `calls=${result.backend.calls.length}`,
  )
  check(
    "the refusal did not tear the backend down",
    result.backend.stops === 0,
    `stops=${result.backend.stops}`,
  )
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
