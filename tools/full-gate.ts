// The in-repo full gate: every check under `checks/`, in the sanctioned order.
//
// Safety: read-only driver. It spawns `bun checks/<name>` and propagates exit
// codes; it writes nothing itself (checks stage their own scratch). Stops at
// the first non-zero exit — a SKIP or PEND now exits non-zero in every check,
// so a check that cannot run here fails the gate instead of passing silently.
//
// This is the same discovery and order the kernel's `verify.sh --oc2` uses in
// the test container (pin first — it refuses a wrong kernel before anything
// spawns against it — then every other `checks/*.ts` in byte order), kept
// in-repo so `bun run check:full` names the same gate anywhere. The daemon is
// hash-gated before the first spawner runs: `checks/daemon-args.ts` binds
// every `daemonArgv` spawn to the binary's sha256 and source freshness.

import { readdirSync } from "node:fs"
import { join } from "node:path"
import { gateDaemonBinary } from "../checks/daemon-args.ts"

const root = join(import.meta.dir, "..")
const checksDir = join(root, "checks")
const all = readdirSync(checksDir)
  .filter((name) => name.endsWith(".ts"))
  .sort()
// Not checks, so running them as checks would be wrong:
const excluded = new Set([
  "daemon-args.ts", // support module: exports daemonArgv/gateDaemonBinary, asserts nothing
  "mutants-rust.ts", // rebuilds cargo mutants — heavy and opt-in, never part of the gate run
])
const order = ["pin.ts", ...all.filter((name) => name !== "pin.ts" && !excluded.has(name))]

try {
  const gated = gateDaemonBinary()
  console.log(`full-gate: daemon under test ${gated.path} sha256=${gated.sha256}`)
} catch (error) {
  console.log(`full-gate: FAIL at daemon gate (${error instanceof Error ? error.message : String(error)})`)
  process.exit(1)
}

for (const name of order) {
  console.log(`full-gate: run checks/${name}`)
  const proc = Bun.spawnSync({ cmd: ["bun", join(checksDir, name)], cwd: root, stdout: "inherit", stderr: "inherit" })
  if (proc.exitCode !== 0) {
    console.log(`full-gate: FAIL at checks/${name} (exit ${proc.exitCode})`)
    process.exit(proc.exitCode === null ? 1 : proc.exitCode)
  }
}

console.log(`full-gate: PASS (${order.length} checks)`)
