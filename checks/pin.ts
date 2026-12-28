// Kernel pin check for `folder-oc2`.
//
// Run: bun checks/pin.ts            (check-only; never writes)
//      bun checks/pin.ts --link     (also (re)creates project/.kernel)
//
// Cargo reads `project/.kernel/Cargo.toml` before `project/build.rs` can run,
// so a fresh tree in a non-Vault layout (classic sibling, nested, or an
// explicit FOLDER_OC2_KERNEL_DIR) must run `--link` once before its first
// cargo build: it resolves the folder.rev-pinned checkout exactly as the
// plain check does and points `project/.kernel` at it with a relative
// symlink. The plain mode remains check-only.
//
// `project/Cargo.toml` resolves the kernel through `project/.kernel`, a symlink
// `project/build.rs` (re)points at the verified checkout, so a `cargo build`
// compiles the checkout the pin verified — never whatever happens to sit beside
// this repository under a familiar name.
// The suites below only mean what they say at one kernel revision, so the revision
// that was verified is recorded in `project/folder.rev` and compared with the
// sibling checkout here.
//
// This check mirrors `project/build.rs` condition for condition. The build refuses
// to compile unless the revision file is readable, the sibling checkout exists, it
// is a git checkout whose HEAD is the pinned commit, and its tracked files are
// unmodified; the check fails on the same four conditions so a green suite cannot
// describe a kernel the build never looked at. `FOLDER_OC2_ALLOW_DIRTY=1` downgrades
// the dirty-tree condition alone, exactly as it does in the build.
//
// The kernel checkout is resolved in this one place, identically in the build:
// `FOLDER_OC2_KERNEL_DIR` (legacy `ACP_OC2_KERNEL_DIR` honoured) first, then the
// layouts at every checkout depth — `../../folder-angle` / `../../folder` (this
// repository in a Vault worktree: the kernel sits two levels above the worktree
// root), `../folder-angle` / `../folder` (classic sibling), `folder/` (kernel
// nested in this repository). A layout that exists but is not at the pinned
// revision is skipped, never accepted: first-existing would verify (and
// describe) whatever other checkout happens to share the name.

import { existsSync, lstatSync, readFileSync, statSync, symlinkSync, unlinkSync } from "node:fs"
import { join, relative } from "node:path"

const root = join(import.meta.dir, "..")
const allowDirty = (process.env.FOLDER_OC2_ALLOW_DIRTY ?? process.env.ACP_OC2_ALLOW_DIRTY) === "1"
const linkMode = process.argv.includes("--link")

const envOverride = process.env.FOLDER_OC2_KERNEL_DIR ?? process.env.ACP_OC2_KERNEL_DIR
const candidates = [
  join(root, "..", "..", "folder-angle"),
  join(root, "..", "..", "folder"),
  join(root, "..", "folder-angle"),
  join(root, "..", "folder"),
  join(root, "folder"),
]

/** HEAD of a candidate checkout, or null when it cannot be read as one. */
function headOf(dir: string): string | null {
  const proc = Bun.spawnSync(["git", "-C", dir, "rev-parse", "HEAD"], { stdout: "pipe", stderr: "pipe" })
  return proc.exitCode === 0 ? proc.stdout.toString().trim() : null
}

function resolveKernel(): { kernel: string; source: string } | null {
  if (envOverride) return { kernel: envOverride, source: "FOLDER_OC2_KERNEL_DIR" }
  // `expected` is read from folder.rev below, before this is called. A layout
  // that exists at the wrong revision is skipped: worktree depths put a
  // different `folder` checkout two levels up, and accepting the first
  // existing directory would pin-check the wrong kernel.
  for (const candidate of candidates) {
    if (!existsSync(candidate) || !statSync(candidate).isDirectory()) continue
    if (headOf(candidate) === expected) return { kernel: candidate, source: "layout" }
  }
  return null
}

let kernel = ""
let kernelSource = ""

function fail(reason: string): never {
  console.log(`pin: FAIL ${reason}`)
  process.exit(1)
}

function git(args: string[]): { code: number; out: string; err: string } {
  const proc = Bun.spawnSync(["git", "-C", kernel, ...args], { stdout: "pipe", stderr: "pipe" })
  return {
    code: proc.exitCode ?? 1,
    out: proc.stdout.toString().trim(),
    err: proc.stderr.toString().trim(),
  }
}

// 1. The pinned revision is readable and names a commit.
let expected: string
try {
  expected = readFileSync(join(root, "project", "folder.rev"), "utf8").trim()
} catch (error) {
  fail(`cannot read project/folder.rev: ${(error as Error).message}`)
}
if (!expected) fail("project/folder.rev is empty")

// 2. The sibling checkout exists at all: without it the path dependency resolves
// to nothing and the suite has no kernel to describe.
const resolved = resolveKernel()
if (!resolved) {
  fail(`no folder checkout at any layout (tried: ${candidates.join(", ")}; or set FOLDER_OC2_KERNEL_DIR)`)
}
kernel = resolved.kernel
kernelSource = resolved.source

// 3. It is a git checkout that can be read.
const head = git(["rev-parse", "HEAD"])
if (head.code !== 0) fail(`${kernel} is not a git checkout that can be read: ${head.err || `git exited ${head.code}`}`)

// 4. HEAD is exactly the pinned commit.
if (head.out !== expected) fail(`expected=${expected} actual=${head.out}`)

// 4b. --link only: (re)create project/.kernel as a relative symlink to the
// verified checkout, so Cargo can resolve the path dependency before any
// build script runs. A non-symlink directory there is refused outright.
if (linkMode) {
  const projectDir = join(root, "project")
  const linkPath = join(projectDir, ".kernel")
  const target = relative(projectDir, kernel)
  try {
    const existing = lstatSync(linkPath, { throwIfNoEntry: false })
    if (existing) {
      if (existing.isDirectory() && !existing.isSymbolicLink()) fail(`--link: ${linkPath} is a directory, not a symlink; remove it by hand and rerun`)
      unlinkSync(linkPath)
    }
    symlinkSync(target, linkPath, "dir")
  } catch (error) {
    fail(`--link: cannot create ${linkPath} -> ${target}: ${(error as Error).message}`)
  }
  console.log(`pin: link ${linkPath} -> ${target} (kernel=${kernel})`)
}

// 5. Tracked modifications mean the kernel that builds is not the kernel the
// pinned commit names. Untracked files cannot change what compiles, so they are
// ignored here too.
const status = git(["status", "--porcelain", "--untracked-files=no"])
if (status.code !== 0) fail(`git status failed in ${kernel}: ${status.err || `git exited ${status.code}`}`)
if (status.out) {
  const paths = status.out.split("\n").map((line) => line.trim()).filter(Boolean)
  if (!allowDirty) {
    fail(`folder has tracked modifications at ${expected}: ${paths.join(", ")} (set FOLDER_OC2_ALLOW_DIRTY=1 to build anyway)`)
  }
  console.log(`pin: dirty ${paths.length} tracked path(s) allowed by FOLDER_OC2_ALLOW_DIRTY=1`)
}

console.log(`pin: PASS ${head.out} kernel=${kernel} (${kernelSource})`)
