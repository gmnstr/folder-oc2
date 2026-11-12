#!/usr/bin/env bun
// G9 — production-wired replay acceptance gate.
//
// Bare run executes the WHOLE committed matrix and exits non-zero unless every
// arm meets its expectation. verify.sh discovers this file through
// `checks/*.ts`, bounds it with CHECK_BUDGET_S and probes for leftover
// `acp-oc2d` processes afterwards, so this file must never need arguments to
// be a gate.
//
// The instrument itself lives in `checks/support/replay-prod.ts` (not
// discovered: verify.sh only globs `checks/*.ts`). It is one implementation,
// driven here with `--matrix`; the arm list and the category coverage that the
// verdict claims live in `checks/support/replay-prod-arms.ts`.
//
// Usage:
//   bun checks/replay-prod.ts                 # full matrix (the gate)
//   bun checks/replay-prod.ts --only a,b      # subset, for diagnosis
//   bun checks/replay-prod.ts --jobs 2        # parallelism (default 4)
//   bun checks/replay-prod.ts --list          # arm names + what they prove
//
// Evidence runs use the same command; RESULTS.md in the report directory
// records wall time per arm.

import { resolve } from "node:path"

const ROOT = resolve(import.meta.dir, "..")
const ENGINE = resolve(ROOT, "checks", "support", "replay-prod.ts")
const ARMS = resolve(ROOT, "checks", "support", "replay-prod-arms.ts")

const argv = process.argv.slice(2)

function value(name: string): string | undefined {
  const at = argv.indexOf(`--${name}`)
  return at >= 0 ? argv[at + 1] : undefined
}

if (argv.includes("--list")) {
  const { describeMapping } = await import(ARMS)
  console.log(describeMapping())
  process.exit(0)
}

// The engine's own coverage check, run before any child is spawned: a category
// without an arm, a duplicated name or an orphan arm is a gate defect and must
// fail here, not after ten minutes of replay.
const { assertMatrixCoverage, MATRIX } = await import(ARMS)
assertMatrixCoverage()

const passthrough = argv.filter((arg, at) => {
  if (arg === "--jobs" || arg === "--only") return false
  return at === 0 || (argv[at - 1] !== "--jobs" && argv[at - 1] !== "--only")
})

// `--jobs` is a bounded positive integer (the engine clamps to 16 and falls back
// to a CPU-derived default); `--only` names arms from the committed matrix.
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
}
if (jobs !== undefined) passthrough.push("--jobs", jobs)

console.log(`G9 replay matrix: ${MATRIX.length} arms, engine checks/support/replay-prod.ts`)
const started = performance.now()
const child = Bun.spawnSync({
  cmd: ["bun", ENGINE, "--matrix", ...passthrough],
  cwd: ROOT,
  stdout: "inherit",
  stderr: "inherit",
  env: { ...process.env },
})
const seconds = ((performance.now() - started) / 1000).toFixed(1)
console.log(`G9 replay matrix finished in ${seconds}s with exit ${child.exitCode}`)
process.exit(child.exitCode ?? 1)
