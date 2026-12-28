// How a check starts the daemon.
//
// O1/N5: the daemon has no compiled policy to fall back on. `--settings <file>` is
// mandatory, and the file it is given is the only policy either side runs — the
// plugin resolves the same path to an absolute real path and always passes it
// (`plugin/index.ts` → `resolveSettingsFile`, `Backend#ensure`). A check that
// started the daemon without a file would be exercising a composition that no
// longer exists, and would fail at startup rather than test what it names.
//
// So every spawn in `checks/` goes through `daemonArgv`. A check that wants a
// *different* policy passes `settings` explicitly — the acceptance control for
// divergence (`checks/settings.ts`, R30) is an explicitly divergent file, never the
// absence of one.
//
// Every spawn is also hash-gated: `daemonArgv` first runs `gateDaemonBinary`,
// which prints the daemon's real sha256 and refuses a stale binary (older than
// the newest source it was built from). A verdict must bind to the bytes that
// produced it — a stage that keeps `target/` between runs can otherwise hand a
// check the previous tree's daemon and fake a green. An env-selected binary
// (`FOLDER_OC2D`) is hash-printed but not freshness-checked: the operator
// nominated that artifact, and the gate's job is to bind the run to its bytes.

import { createHash } from "node:crypto"
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs"

/** The debug daemon every check drives. `FOLDER_OC2D` names another build — an
 * artifact unpacked from an evidence bundle, or a baseline daemon — for a host
 * that has no toolchain. It selects which binary is executed and nothing else:
 * the argument vector, the policy file and every assertion stay as they are, so
 * a run under it means what the same run means in the tree. */
export const DAEMON =
  (process.env.FOLDER_OC2D ?? process.env.ACP_OC2D)?.trim() || `${import.meta.dir}/../project/target/debug/folder-oc2d`

/** The policy file the shipped plugin hands the daemon when the operator names none. */
export const SHIPPED_SETTINGS = `${import.meta.dir}/../project/settings-v3.json`

const PROJECT = `${import.meta.dir}/../project`

/** Whether `DAEMON` came from the `FOLDER_OC2D`/`ACP_OC2D` override. */
export const DAEMON_ENV_OVERRIDE = Boolean((process.env.FOLDER_OC2D ?? process.env.ACP_OC2D)?.trim())

/** Real sha256 of a file (not Bun's 64-bit hash, which several checks have
 * historically mislabelled `sha256=`). */
export function daemonSha256(path: string = DAEMON): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex")
}

function newestSource(): { path: string; mtimeMs: number } {
  let found = { path: "", mtimeMs: 0 }
  const consider = (path: string) => {
    try {
      const mtimeMs = statSync(path).mtimeMs
      if (mtimeMs > found.mtimeMs) found = { path, mtimeMs }
    } catch {}
  }
  const walk = (at: string): void => {
    let entries
    try {
      entries = readdirSync(at, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const path = `${at}/${entry.name}`
      if (entry.isDirectory()) walk(path)
      else consider(path)
    }
  }
  walk(`${PROJECT}/src`)
  for (const name of ["build.rs", "Cargo.toml", "folder.rev"]) consider(`${PROJECT}/${name}`)
  return found
}

let gated: { path: string; sha256: string } | null = null

/**
 * Bind every spawner to the daemon under test, once per process: the binary
 * must exist, its sha256 is printed into the run's output, and the tree-built
 * binary must be at least as new as every source it was built from. Throws on
 * a missing or stale binary — a check that cannot name its daemon's bytes has
 * nothing to assert.
 */
export function gateDaemonBinary(): { path: string; sha256: string } {
  if (gated) return gated
  if (!existsSync(DAEMON)) {
    throw new Error(
      `daemon-gate: no daemon binary at ${DAEMON}; build it first (cargo build --bin folder-oc2d in project/, inside the test container)`,
    )
  }
  const sha256 = daemonSha256()
  if (DAEMON_ENV_OVERRIDE) {
    console.log(`daemon-gate: env-selected binary ${DAEMON} sha256=${sha256} (hash binds the run; freshness vs project/src not applicable)`)
    gated = { path: DAEMON, sha256 }
    return gated
  }
  const source = newestSource()
  const binaryMtimeMs = statSync(DAEMON).mtimeMs
  if (source.mtimeMs > binaryMtimeMs) {
    throw new Error(
      `daemon-gate: stale daemon ${DAEMON} (sha256=${sha256}, mtime ${new Date(binaryMtimeMs).toISOString()}) predates ${source.path} (${new Date(source.mtimeMs).toISOString()}); rebuild with cargo build --bin folder-oc2d in project/`,
    )
  }
  console.log(`daemon-gate: ${DAEMON} sha256=${sha256} fresh (newest source ${source.path})`)
  gated = { path: DAEMON, sha256 }
  return gated
}

/** `argv` for one daemon: binary, state directory, the settings file it must read,
 * then anything the check adds after it. Hash-gates the binary first. */
export function daemonArgv(
  stateDir: string,
  extra: ReadonlyArray<string> = [],
  settings: string = SHIPPED_SETTINGS,
): string[] {
  gateDaemonBinary()
  return [DAEMON, stateDir, "--settings", settings, ...extra]
}
