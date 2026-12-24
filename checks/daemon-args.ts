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

/** The debug daemon every check drives. `FOLDER_OC2D` names another build — an
 * artifact unpacked from an evidence bundle, or a baseline daemon — for a host
 * that has no toolchain. It selects which binary is executed and nothing else:
 * the argument vector, the policy file and every assertion stay as they are, so
 * a run under it means what the same run means in the tree. */
export const DAEMON =
  (process.env.FOLDER_OC2D ?? process.env.ACP_OC2D)?.trim() || `${import.meta.dir}/../project/target/debug/folder-oc2d`

/** The policy file the shipped plugin hands the daemon when the operator names none. */
export const SHIPPED_SETTINGS = `${import.meta.dir}/../project/settings-v3.json`

/** `argv` for one daemon: binary, state directory, the settings file it must read,
 * then anything the check adds after it. */
export function daemonArgv(
  stateDir: string,
  extra: ReadonlyArray<string> = [],
  settings: string = SHIPPED_SETTINGS,
): string[] {
  return [DAEMON, stateDir, "--settings", settings, ...extra]
}
