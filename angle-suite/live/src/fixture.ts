// Safety: materializes a task fixture into a fresh scratch directory. No network.
// Never removes existing directories: callers pass a fresh per-run work dir.

import { cpSync, existsSync, mkdirSync, readdirSync } from "node:fs"
import { join } from "node:path"
import type { ManifestDoc, TaskDef } from "./types"
import { assertInsideScratchRoot, DEFAULT_SCRATCH_ROOT, validateScratchRoot } from "../../src/scratch"

export interface MaterializedFixture {
  path: string
  commit: string | null
  expectedCommit: string | null
  verified: boolean
  method: "builder" | "copy" | "none"
  builderOutput: Record<string, unknown> | null
  errors: string[]
}

// Phase 4 item 11: the fixture builder only accepts --out beneath the
// scratch root (/tmp/work/ on the Dec-28 runs, which blocked 12 runs when
// the suite --out was a reports directory). Preflight that rule — plus the
// copy-source fallback — before any paid run starts, with an error that
// names the fix instead of a mid-suite builder death.
export function preflightFixtureBuild(
  suiteDir: string,
  task: TaskDef,
  workDir: string,
  scratchRoot: string = DEFAULT_SCRATCH_ROOT,
): string[] {
  const errors: string[] = []
  let root: string
  try {
    root = validateScratchRoot(scratchRoot)
  } catch (err) {
    errors.push(err instanceof Error ? err.message : String(err))
    return errors
  }
  const repoDir = join(workDir, "repo")
  const builder = join(suiteDir, "fixtures", "build.ts")
  if (existsSync(builder)) {
    // Both roots bind: the suite's validated --scratch-root (the caller's
    // contract, `root` above) and the builder's own hardcoded /tmp/work
    // (fixtures/build.ts refuses any other --out). A custom root beneath
    // /tmp/work satisfies both; one outside /tmp/work is refused here with
    // the fix named, instead of dying mid-suite inside the builder.
    for (const bound of [root, DEFAULT_SCRATCH_ROOT]) {
      try {
        assertInsideScratchRoot(bound, repoDir, "fixture --out")
      } catch {
        errors.push(
          `fixture build for ${task.id} would be refused: --out ${repoDir} is not beneath the scratch root ${bound} (the builder requires beneath ${DEFAULT_SCRATCH_ROOT}; the live tier requires beneath the suite --scratch-root ${root}); ` +
          `point the suite --out (or --scratch-root) so fixture work dirs land under the scratch root`,
        )
        break
      }
    }
  } else {
    try {
      assertInsideScratchRoot(root, repoDir, "fixture --out")
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err))
    }
    if (!task.fixture_path || !existsSync(task.fixture_path)) {
      errors.push(`fixture source missing for ${task.id}: neither ${builder} nor ${task.fixture_path ?? "(fixture_path)"} exists`)
    }
  }
  return errors
}

function gitHead(dir: string): string | null {
  const proc = Bun.spawnSync(["git", "-C", dir, "rev-parse", "HEAD"], { stdout: "pipe", stderr: "pipe" })
  if (proc.exitCode !== 0) return null
  return proc.stdout.toString().trim() || null
}

export function materializeFixture(
  suiteDir: string,
  manifest: ManifestDoc,
  task: TaskDef,
  workDir: string,
  scratchRoot: string = DEFAULT_SCRATCH_ROOT,
): MaterializedFixture {
  const repoDir = join(workDir, "repo")
  if (existsSync(repoDir)) {
    return {
      path: repoDir,
      commit: null,
      expectedCommit: task.expected_commit ?? manifest.fixture_expected_commit,
      verified: false,
      method: "none",
      builderOutput: null,
      errors: [`fixture target already exists and will not be overwritten: ${repoDir}`],
    }
  }
  const expected = task.expected_commit ?? manifest.fixture_expected_commit
  const builder = join(suiteDir, "fixtures", "build.ts")
  const errors: string[] = []
  if (existsSync(builder)) {
    const preflightErrors = preflightFixtureBuild(suiteDir, task, workDir, scratchRoot)
    if (preflightErrors.length > 0) {
      return { path: repoDir, commit: null, expectedCommit: expected, verified: false, method: "builder", builderOutput: null, errors: preflightErrors }
    }
    mkdirSync(workDir, { recursive: true })
    const proc = Bun.spawnSync(["bun", builder, "--task", task.id, "--out", repoDir, "--apply"], {
      cwd: suiteDir,
      stdout: "pipe",
      stderr: "pipe",
      env: { PATH: "/usr/local/bin:/usr/bin:/bin", HOME: process.env.HOME ?? "/tmp/work/angle-live" },
    })
    const stdout = proc.stdout.toString()
    const stderr = proc.stderr.toString()
    if (proc.exitCode !== 0) {
      errors.push(`fixture builder failed (exit ${proc.exitCode}): ${stderr.slice(-800) || stdout.slice(-800)}`)
      return { path: repoDir, commit: null, expectedCommit: expected, verified: false, method: "builder", builderOutput: null, errors }
    }
    let parsed: Record<string, unknown> | null = null
    for (const line of stdout.trim().split("\n").reverse()) {
      try {
        const candidate = JSON.parse(line) as unknown
        if (candidate && typeof candidate === "object") {
          parsed = candidate as Record<string, unknown>
          break
        }
      } catch {
        // keep scanning upward for a JSON line
      }
    }
    const commit = gitHead(repoDir) ?? (typeof parsed?.commit === "string" ? parsed.commit : null)
    const verified = expected ? commit === expected : true
    if (expected && !verified) errors.push(`fixture commit mismatch for ${task.id}: expected ${expected}, got ${commit ?? "(none)"}`)
    return { path: repoDir, commit, expectedCommit: expected, verified, method: "builder", builderOutput: parsed, errors }
  }
  if (task.fixture_path && existsSync(task.fixture_path)) {
    // Same preflight as the builder branch (round-3 LOW): the copy fallback
    // asserts validated-scratch-root containment before copying anything.
    const preflightErrors = preflightFixtureBuild(suiteDir, task, workDir, scratchRoot)
    if (preflightErrors.length > 0) {
      return { path: repoDir, commit: null, expectedCommit: expected, verified: false, method: "copy", builderOutput: null, errors: preflightErrors }
    }
    mkdirSync(workDir, { recursive: true })
    cpSync(task.fixture_path, repoDir, { recursive: true })
    const hasGit = existsSync(join(repoDir, ".git"))
    const commit = hasGit ? gitHead(repoDir) : null
    const verified = expected ? commit === expected : true
    if (expected && commit !== expected) errors.push(`fixture commit mismatch for ${task.id}: expected ${expected}, got ${commit ?? "(no git commit)"}`)
    return { path: repoDir, commit, expectedCommit: expected, verified, method: "copy", builderOutput: null, errors }
  }
  errors.push(`fixture source missing for ${task.id}: neither ${builder} nor ${task.fixture_path ?? "(fixture_path)"} exists`)
  return { path: repoDir, commit: null, expectedCommit: expected, verified: false, method: "none", builderOutput: null, errors }
}

export function listFixtureTop(dir: string): string[] {
  try {
    return readdirSync(dir).sort()
  } catch {
    return []
  }
}
