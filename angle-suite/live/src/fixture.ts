// Safety: materializes a task fixture into a fresh scratch directory. No network.
// Never removes existing directories: callers pass a fresh per-run work dir.

import { cpSync, existsSync, mkdirSync, readdirSync } from "node:fs"
import { join } from "node:path"
import type { ManifestDoc, TaskDef } from "./types"

export interface MaterializedFixture {
  path: string
  commit: string | null
  expectedCommit: string | null
  verified: boolean
  method: "builder" | "copy" | "none"
  builderOutput: Record<string, unknown> | null
  errors: string[]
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
