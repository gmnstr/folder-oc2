// Kernel pin check for `acp-oc2`.
//
// Run: bun checks/pin.ts
//
// `project/Cargo.toml` resolves the kernel by `path = "../../acp-rust"`, so a
// `cargo build` compiles whatever checkout happens to sit beside this repository.
// The suites below only mean what they say at one kernel revision, so the revision
// that was verified is recorded in `project/acp-rust.rev` and compared with the
// sibling checkout here.

import { readFileSync } from "node:fs"
import { join } from "node:path"

const root = join(import.meta.dir, "..")
const kernel = join(root, "..", "acp-rust")

const expected = readFileSync(join(root, "project", "acp-rust.rev"), "utf8").trim()

const proc = Bun.spawn(["git", "-C", kernel, "rev-parse", "HEAD"], {
  stdout: "pipe",
  stderr: "pipe",
})
const actual = (await new Response(proc.stdout).text()).trim()
const code = await proc.exited

if (code !== 0) {
  const error = (await new Response(proc.stderr).text()).trim()
  console.log(`pin: FAIL expected=${expected} actual=<git failed: ${error}>`)
  process.exit(1)
}

if (actual !== expected) {
  console.log(`pin: FAIL expected=${expected} actual=${actual}`)
  process.exit(1)
}

console.log(`pin: PASS ${actual}`)
