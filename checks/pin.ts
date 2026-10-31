// Kernel pin check for `acp-oc2`.
//
// Run: bun checks/pin.ts
//
// `project/Cargo.toml` resolves the kernel by `path = "../../acp-rust"`, so a
// `cargo build` compiles whatever checkout happens to sit beside this repository.
// The suites below only mean what they say at one kernel revision, so the revision
// that was verified is recorded in `project/acp-rust.rev` and compared with the
// sibling checkout here.
//
// This check mirrors `project/build.rs` condition for condition. The build refuses
// to compile unless the revision file is readable, the sibling checkout exists, it
// is a git checkout whose HEAD is the pinned commit, and its tracked files are
// unmodified; the check fails on the same four conditions so a green suite cannot
// describe a kernel the build never looked at. `ACP_OC2_ALLOW_DIRTY=1` downgrades
// the dirty-tree condition alone, exactly as it does in the build.

import { readFileSync, statSync } from "node:fs"
import { join } from "node:path"

const root = join(import.meta.dir, "..")
const kernel = join(root, "..", "acp-rust")
const allowDirty = process.env.ACP_OC2_ALLOW_DIRTY === "1"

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
  expected = readFileSync(join(root, "project", "acp-rust.rev"), "utf8").trim()
} catch (error) {
  fail(`cannot read project/acp-rust.rev: ${(error as Error).message}`)
}
if (!expected) fail("project/acp-rust.rev is empty")

// 2. The sibling checkout exists at all: without it the path dependency resolves
// to nothing and the suite has no kernel to describe.
let isDir = false
try {
  isDir = statSync(kernel).isDirectory()
} catch {}
if (!isDir) fail(`no acp-rust checkout at ${kernel}`)

// 3. It is a git checkout that can be read.
const head = git(["rev-parse", "HEAD"])
if (head.code !== 0) fail(`${kernel} is not a git checkout that can be read: ${head.err || `git exited ${head.code}`}`)

// 4. HEAD is exactly the pinned commit.
if (head.out !== expected) fail(`expected=${expected} actual=${head.out}`)

// 5. Tracked modifications mean the kernel that builds is not the kernel the
// pinned commit names. Untracked files cannot change what compiles, so they are
// ignored here too.
const status = git(["status", "--porcelain", "--untracked-files=no"])
if (status.code !== 0) fail(`git status failed in ${kernel}: ${status.err || `git exited ${status.code}`}`)
if (status.out) {
  const paths = status.out.split("\n").map((line) => line.trim()).filter(Boolean)
  if (!allowDirty) {
    fail(`acp-rust has tracked modifications at ${expected}: ${paths.join(", ")} (set ACP_OC2_ALLOW_DIRTY=1 to build anyway)`)
  }
  console.log(`pin: dirty ${paths.length} tracked path(s) allowed by ACP_OC2_ALLOW_DIRTY=1`)
}

console.log(`pin: PASS ${head.out}`)
