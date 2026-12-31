// Focused check of build.rs watch paths for a branch in a linked worktree.
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const root = mkdtempSync(join(tmpdir(), "folder-oc2-watch-"))
function run(args: string[], cwd = root): string {
  const p = Bun.spawnSync(args, { cwd, stdout: "pipe", stderr: "pipe" })
  if (p.exitCode !== 0) throw new Error(`${args.join(" ")}: ${p.stderr.toString()}`)
  return p.stdout.toString().trim()
}
try {
  const repo = join(root, "kernel")
  const sibling = join(root, "folder")
  const project = join(root, "folder-oc2", "project")
  mkdirSync(repo, { recursive: true })
  mkdirSync(project, { recursive: true })
  run(["git", "init", "-q", repo])
  run(["git", "-C", repo, "config", "user.name", "test"])
  run(["git", "-C", repo, "config", "user.email", "test@example.invalid"])
  writeFileSync(join(repo, "file"), "fixture")
  run(["git", "-C", repo, "add", "file"])
  run(["git", "-C", repo, "commit", "-qm", "fixture"])
  run(["git", "-C", repo, "worktree", "add", "-qb", "watched-branch", sibling])
  const head = run(["git", "-C", sibling, "rev-parse", "HEAD"])
  const ref = run(["git", "-C", sibling, "rev-parse", "--path-format=absolute", "--git-path", "refs/heads/watched-branch"])
  writeFileSync(join(project, "folder.rev"), `${head}\n`)
  const executable = join(root, "build-script")
  run(["rustc", join(import.meta.dir, "../project/build.rs"), "--edition=2021", "-o", executable])
  const output = run([executable], project)
  if (!output.includes(`cargo:rerun-if-changed=${ref}`)) throw new Error(`missing common ref watch: ${ref}\n${output}`)
  console.log("PASS linked worktree watches its common branch ref")
} finally {
  rmSync(root, { recursive: true, force: true })
}
