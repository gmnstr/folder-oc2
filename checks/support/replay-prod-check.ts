// Shared runner for the two discovered G9 gate checks.
//
// The committed matrix is split into two disjoint groups so neither check can
// exceed verify.sh's 900 s per-check budget on the DEBUG daemon the gate
// builds. The split is a scheduling decision only: both groups run the same
// engine, the same assertions and the same acceptance conditions, and
// `assertCheckGroups()` refuses to run when the groups are not a partition of
// the matrix (a dropped arm, a duplicated arm or an unknown name).
//
// Measured debug-daemon wall times (<test-host>, 4 cores) that motivated the split:
//   group a ~700-830 s (tools-60k, tools-200k, tools-200k-seed2, toolheavy-200k)
//   group b ~300-350 s (the other 14 arms, including the config and planted controls)
// Release-daemon times are ~9x lower; the budget is set by the debug build.

import { resolve } from "node:path"

export const ROOT = resolve(import.meta.dir, "..", "..")
export const ENGINE = resolve(ROOT, "checks", "support", "replay-prod.ts")
export const ARMS = resolve(ROOT, "checks", "support", "replay-prod-arms.ts")

export async function runCheck(group: "a" | "b"): Promise<never> {
  const argv = process.argv.slice(2)

  function value(name: string): string | undefined {
    const at = argv.indexOf(`--${name}`)
    return at >= 0 ? argv[at + 1] : undefined
  }

  const { assertMatrixCoverage, assertCheckGroups, CHECK_GROUPS, MATRIX, describeMapping } = await import(ARMS)

  if (argv.includes("--list")) {
    assertMatrixCoverage()
    assertCheckGroups()
    console.log(describeMapping())
    for (const [key, arms] of Object.entries(CHECK_GROUPS as Record<string, string[]>)) console.log(`check group ${key}: ${arms.join(", ")}`)
    process.exit(0)
  }

  // Both assertions run before any child is spawned: a category without an arm,
  // a duplicated name, an orphan arm or a group that is not a partition is a
  // gate defect and must fail here, not after ten minutes of replay.
  assertMatrixCoverage()
  assertCheckGroups()

  const groupArms: string[] = CHECK_GROUPS[group]

  const passthrough = argv.filter((arg, at) => {
    if (arg === "--jobs" || arg === "--only") return false
    return at === 0 || (argv[at - 1] !== "--jobs" && argv[at - 1] !== "--only")
  })

  // `--jobs` is a bounded positive integer (the engine clamps to 16 and falls
  // back to a CPU-derived default); `--only` names arms from the committed
  // matrix and is a diagnosis escape hatch, never the gate's own selection.
  const jobs = value("jobs")
  if (jobs !== undefined && !/^[1-9][0-9]{0,2}$/.test(jobs)) {
    console.log(`FAIL --jobs must be a positive integer, got ${JSON.stringify(jobs)}`)
    process.exit(2)
  }
  const only = value("only")
  if (only !== undefined) {
    const names = only.split(",").map((entry) => entry.trim()).filter((entry) => entry.length > 0)
    const known = new Set(MATRIX.map((arm: { name: string }) => arm.name))
    const unknown = names.filter((name) => !known.has(name))
    if (names.length === 0 || unknown.length > 0) {
      console.log(`FAIL --only must name committed arms${unknown.length > 0 ? `; unknown: ${unknown.join(", ")}` : ""}`)
      process.exit(2)
    }
    passthrough.push("--only", names.join(","))
  } else {
    passthrough.push("--only", groupArms.join(","))
  }
  if (jobs !== undefined) passthrough.push("--jobs", jobs)

  const label = only === undefined ? `group ${group}` : `subset of group ${group}`
  console.log(`G9 replay ${label}: ${only === undefined ? groupArms.length : only.split(",").length} arm(s), engine checks/support/replay-prod.ts`)
  const started = performance.now()
  const child = Bun.spawnSync({
    cmd: ["bun", ENGINE, "--matrix", ...passthrough],
    cwd: ROOT,
    stdout: "inherit",
    stderr: "inherit",
    env: { ...process.env },
  })
  const seconds = ((performance.now() - started) / 1000).toFixed(1)
  console.log(`G9 replay ${label} finished in ${seconds}s with exit ${child.exitCode}`)
  process.exit(child.exitCode ?? 1)
}
