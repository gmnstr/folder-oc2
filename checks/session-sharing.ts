// Two sessions, one state directory, one daemon.
// Run: bun checks/session-sharing.ts      (needs project/target/debug/folder-oc2d)
//
// The daemon takes an exclusive lock on `<state_dir>/.lock` for its whole life, so a
// second daemon started on the same directory exits 3 with `state_dir_locked` before
// it answers anything. The host calls `setup` once per session; a shim that builds a
// `Backend` inside `setup` therefore asks one directory for one daemon per session,
// and from the second session on every turn dies on its own lock. Live evidence: a
// 22-turn session logged `refusing to start: state_dir_locked` on every turn and
// finished with 22 `admission` events for zero folds, zero checkpoints and zero
// summaries.
//
// This check pins both halves of the repair:
//   * the registry — one backend per (binary, state directory, settings file), kept
//     alive by a lease per session and retired when the last lease is released;
//   * the wire — two sessions driven through one shared backend are both answered,
//     and exactly one child was spawned to do it.
// A negative control re-creates the old shape (a backend per session, `new Backend`
// twice) and requires the second child to die on the lock. That control is what makes
// the sharing assertions discriminating: on the unfixed code the "one spawn" and
// "both sessions answered" checks are the ones that fail.
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { gateDaemonBinary, SHIPPED_SETTINGS } from "./daemon-args.ts"

// The binary every spawn below names comes through the gate (freshness + the
// sha-256 binding printed once), never a bare path constant.
const DAEMON_BIN = gateDaemonBinary().path

Bun.plugin({
  name: "stub-opencode-plugin",
  setup(build) {
    build.module("@opencode/plugin", () => ({
      loader: "object",
      exports: { Plugin: { define: (spec: unknown) => spec } },
    }))
  },
})

type PluginModule = typeof import("../plugin/index.ts")
const firstModule = (await import("../plugin/index.ts")) as PluginModule
// The expression keeps TypeScript from resolving the query as a module path; Bun
// treats it as a distinct evaluation of the same entrypoint at runtime.
const secondModule = (await import("../plugin/index.ts" + "?instance=2")) as PluginModule
const { Backend, acquireBackend, releaseBackend, DaemonError } = firstModule

const CALL_TIMEOUT_MS = 15_000
const dir = mkdtempSync(join(tmpdir(), "acp-session-sharing-"))

let failures = 0
let passed = 0
function check(name: string, ok: boolean, detail = "") {
  if (ok) {
    passed += 1
    console.log(`ok   ${name}${detail ? ` ${detail}` : ""}`)
  } else {
    failures += 1
    console.log(`FAIL ${name}${detail ? ` ${detail}` : ""}`)
  }
}

const row = (id: string, text: string) => ({ id, type: "user", raw: { type: "user", text } })
const rowsFor = (tag: string) => [
  row(`msg_${tag}_a`, `alpha ${tag} `.repeat(120)),
  row(`msg_${tag}_b`, `bravo ${tag} `.repeat(120)),
]
const sync = (session: string, tag: string) => ({
  version: 2,
  verb: "sync",
  session,
  target_tokens: 4_000,
  deficit: 0,
  rows: rowsFor(tag),
})

/** A wrapper that records each spawn and then becomes the real daemon, so the child
 * count is observable without touching the binary. */
function wrapperAt(stateDir: string, counter: string): string {
  const path = join(stateDir, "daemon-wrapper.sh")
  writeFileSync(path, `#!/bin/sh\necho "$@" >> '${counter}'\nexec '${DAEMON_BIN}' "$@"\n`)
  chmodSync(path, 0o755)
  return path
}

function spawns(counter: string): number {
  if (!existsSync(counter)) return 0
  return readFileSync(counter, "utf8").split("\n").filter(line => line.trim().length > 0).length
}

try {
  // --- 1. The registry: one backend per directory, leased per session -----------
  const registryDir = join(dir, "registry-state")
  mkdirSync(registryDir, { recursive: true })

  const first = acquireBackend(DAEMON_BIN, registryDir, SHIPPED_SETTINGS)
  const second = acquireBackend(DAEMON_BIN, registryDir, SHIPPED_SETTINGS)
  check("two sessions that resolve one state directory get one backend", first === second)

  // A different settings file is a different daemon: it must not be shared, because
  // the daemon reads policy once, at spawn.
  const divergent = join(dir, "settings-divergent.json")
  writeFileSync(divergent, readFileSync(SHIPPED_SETTINGS))
  const other = acquireBackend(DAEMON_BIN, registryDir, divergent)
  check("a different settings file is a different backend", other !== first)
  releaseBackend(other)

  releaseBackend(first)
  const stillThere = acquireBackend(DAEMON_BIN, registryDir, SHIPPED_SETTINGS)
  check("one session letting go does not retire the daemon the other is using", stillThere === second)

  releaseBackend(second)
  releaseBackend(stillThere)
  const afterLast = acquireBackend(DAEMON_BIN, registryDir, SHIPPED_SETTINGS)
  check("the last session to let go retires the daemon", afterLast !== first)
  releaseBackend(afterLast)

  // --- 2. The wire: two sessions, one child ------------------------------------
  const sharedDir = join(dir, "shared-state")
  mkdirSync(sharedDir, { recursive: true })
  const counter = join(dir, "spawns.log")
  const wrapper = wrapperAt(sharedDir, counter)

  const shared = acquireBackend(wrapper, sharedDir, SHIPPED_SETTINGS)
  const alpha = (await shared.call(sync("ses_share_alpha", "alpha"), CALL_TIMEOUT_MS)) as any
  const bravo = (await shared.call(sync("ses_share_bravo", "bravo"), CALL_TIMEOUT_MS)) as any
  check("the first session on the shared daemon is answered", alpha.ok === true, JSON.stringify({ ok: alpha.ok }))
  check(
    "the second session on the same directory is answered too",
    bravo.ok === true,
    JSON.stringify({ ok: bravo.ok, error: bravo.error ?? null }),
  )
  check("one child served both sessions", spawns(counter) === 1, `spawns=${spawns(counter)}`)

  // The second session's history is its own: sharing a daemon must not share a
  // session's journal with the other one.
  const alphaAgain = (await shared.call(sync("ses_share_alpha", "alpha"), CALL_TIMEOUT_MS)) as any
  check(
    "each session keeps its own history across the shared child",
    alphaAgain.ok === true && Number(alphaAgain.tokens) === Number(alpha.tokens),
    JSON.stringify({ before: alpha.tokens, after: alphaAgain.tokens }),
  )
  check("the re-send still needed no second child", spawns(counter) === 1, `spawns=${spawns(counter)}`)

  // --- 3. Control: the old shape, a backend per session, still meets the lock ---
  const rival = new Backend(wrapper, sharedDir, SHIPPED_SETTINGS)
  let rivalError: any = undefined
  try {
    await rival.call(sync("ses_share_rival", "rival"), CALL_TIMEOUT_MS)
  } catch (error) {
    rivalError = error
  }
  check(
    "a second backend on the same directory is refused with state_dir_locked",
    rivalError instanceof DaemonError && rivalError.code === "state_dir_locked",
    String(rivalError?.code ?? rivalError ?? "no error"),
  )
  check(
    "and the refusal names the directory that is held",
    String(rivalError?.detail ?? rivalError?.message ?? "").includes(sharedDir),
    String(rivalError?.detail ?? rivalError?.message ?? ""),
  )
  check(
    "the control proves those are really two children",
    spawns(counter) === 2,
    `spawns=${spawns(counter)}`,
  )
  await rival.stop()

  // --- 3b. The child answers once, closes its input, and exits a moment later. The next
  // write fails first, and the caller still gets the reason the exit gives.
  const leaving = join(dir, "leaving")
  writeFileSync(leaving, `#!/bin/sh\nread line\necho '{"version":2,"ok":true}'\nexec 0<&-\nsleep 0.6\nexit 3\n`)
  chmodSync(leaving, 0o755)
  const refused = new Backend(leaving, join(dir, "leaving-state"), SHIPPED_SETTINGS)
  await refused.call(sync("ses_share_leaving", "first"), CALL_TIMEOUT_MS)
  await Bun.sleep(200)
  let reason: any = undefined
  try {
    await refused.call(sync("ses_share_leaving", "second"), CALL_TIMEOUT_MS)
  } catch (error) {
    reason = error
  }
  check("a failed write waits for the reason the exit gives", reason instanceof DaemonError && reason.code === "state_dir_locked", String(reason?.code ?? reason))
  await refused.stop()

  // --- 4. A stale lock file is diagnostic only ----------------------------------
  // The `.lock` file records `pid <n> started <unix seconds>` for an operator to read;
  // it must never be read to decide, and a file left behind by a dead daemon must not
  // stop a live one. Only the `flock` on the open file decides, and the kernel drops
  // that when the holder dies.
  const staleDir = join(dir, "stale-state")
  mkdirSync(staleDir, { recursive: true })
  writeFileSync(join(staleDir, ".lock"), "pid 999999 started 1\n")
  const stale = acquireBackend(DAEMON_BIN, staleDir, SHIPPED_SETTINGS)
  const afterStale = (await stale.call(sync("ses_share_stale", "stale"), CALL_TIMEOUT_MS)) as any
  check("a lock file left by a dead daemon does not stop a live one", afterStale.ok === true,
    JSON.stringify({ ok: afterStale.ok, error: afterStale.error ?? null }))
  releaseBackend(stale)

  // Releasing the last lease must hand the directory back: a successor answers,
  // which it cannot do while the retired child still holds the lock.
  releaseBackend(shared)
  const successor = acquireBackend(wrapper, sharedDir, SHIPPED_SETTINGS)
  const revived = (await successor.call(sync("ses_share_gamma", "gamma"), CALL_TIMEOUT_MS)) as any
  check("the directory is free again once the last lease is released", revived.ok === true)
  check("the successor is a child of its own", spawns(counter) === 3, `spawns=${spawns(counter)}`)
  releaseBackend(successor)

  // --- 5. Independent evaluations share one process registry --------------------
  // The host loader can drop `require.cache` and re-import this entrypoint, so two
  // module evaluations in one realm must still see one backend and one event writer.
  // Before the global registry, each evaluation had private maps: a second backend
  // would be created here, and two `EventLog` instances would write `seq` 1 twice.
  const crossDir = join(dir, "cross-eval-state")
  mkdirSync(crossDir, { recursive: true })
  check("the test really evaluated the plugin twice", firstModule !== secondModule)
  const acrossFirst = firstModule.acquireBackend(DAEMON_BIN, crossDir, SHIPPED_SETTINGS)
  const acrossSecond = secondModule.acquireBackend(DAEMON_BIN, crossDir, SHIPPED_SETTINGS)
  check("two independent evaluations share one backend", acrossFirst === acrossSecond)
  firstModule.releaseBackend(acrossFirst)
  secondModule.releaseBackend(acrossSecond)

  // A module with no shared writer is the pre-fix shape: `setup` called `EventLog.open`
  // from whichever evaluation ran it, so each evaluation kept its own `seq` counter over
  // one file. The fallback reproduces exactly that, which is what makes the two seqs
  // below the discriminator rather than an artefact of calling a symbol that is absent.
  const writer = (module: PluginModule, stateDir: string) => {
    const shared = (module as unknown as { sharedEventLog?: (path: string) => { append: (kind: string, session: string, detail: Record<string, unknown>) => void } }).sharedEventLog
    return typeof shared === "function" ? shared(stateDir) : module.EventLog.open(stateDir)
  }
  const logA = writer(firstModule, crossDir)
  const logB = writer(secondModule, crossDir)
  check("two independent evaluations share one event writer", logA === logB)
  logA.append("admission", "ses_cross_one", { probe: 1 })
  logB.append("admission", "ses_cross_two", { probe: 2 })
  const seqs = readFileSync(join(crossDir, "plugin-events.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map(line => (JSON.parse(line) as { seq: number }).seq)
  check("the shared writer keeps one sequence across evaluations", seqs.join(",") === "1,2", `seqs=${seqs.join(",")}`)

  // The shared backend was built by one evaluation and throws *that* evaluation's
  // `DaemonError`, so `instanceof` is false in the copy that catches it. A shim that
  // trusted `instanceof` alone would read the daemon's own code (`resync`,
  // `state_dir_locked`) as a generic "unavailable" on every turn the shared child
  // served, so the refusal is recognised structurally as well.
  const recognises = (module: PluginModule, error: unknown): boolean => {
    const predicate = (module as unknown as { isDaemonError?: (value: unknown) => boolean }).isDaemonError
    return typeof predicate === "function" && predicate(error) === true
  }
  const foreign = new firstModule.DaemonError("resync", "the held pair moved")
  check("each evaluation keeps its own DaemonError class", firstModule.DaemonError !== secondModule.DaemonError)
  check("a refusal from the other evaluation fails the plain instanceof test", !(foreign instanceof secondModule.DaemonError))
  check("and the shared-refusal predicate still recognises it", recognises(secondModule, foreign), `code=${String(foreign.code)}`)
  check("so the daemon's own code survives the evaluation boundary", foreign.code === "resync" && recognises(secondModule, foreign))
} finally {
  rmSync(dir, { recursive: true, force: true })
}

console.log(failures === 0 ? `PASS (${passed})` : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
