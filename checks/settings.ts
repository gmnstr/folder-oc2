// Settings-path checks for `acp-oc2d` and the shim.
//
// Run: bun checks/settings.ts
//
// `--settings` names a file the daemon reads once, before it accepts a request.
// The shim carries whatever path it was given, so an explicitly empty
// `settingsFile` has to reach the daemon and be refused by name there. Dropping
// it in the shim — or accepting it in the daemon — would run the shipped policy
// against an option that says otherwise, and nothing would ever say so.

Bun.plugin({
  name: "stub-opencode-plugin",
  setup(build) {
    build.module("@opencode/plugin", () => ({ loader: "object", exports: { Plugin: { define: (x: unknown) => x } } }))
  },
})

import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const { Backend } = await import("../plugin/index.ts")

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const dir = mkdtempSync(join(tmpdir(), "acp-settings-"))

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

/** The daemon's verdict on an argv it should refuse: exit code and stderr. */
async function refusal(argv: string[]): Promise<{ code: number; stderr: string }> {
  const proc = Bun.spawn([BIN, ...argv], { stdin: "ignore", stdout: "ignore", stderr: "pipe" })
  const stderr = await new Response(proc.stderr as ReadableStream<Uint8Array>).text()
  const code = await Promise.race([proc.exited, Bun.sleep(5_000).then(() => -1)])
  if (code === -1) proc.kill()
  return { code, stderr }
}

/** A backend that records the argv it was spawned with and answers one request. */
function stub(tag: string): { bin: string; argv: () => string[] } {
  const record = join(dir, `argv-${tag}.txt`)
  const bin = join(dir, `stub-${tag}.sh`)
  // The record path is derived from the stub's own directory: the daemon is
  // spawned by the shim, so an environment variable set here would have to
  // survive that spawn, and a check that depends on it would be testing the
  // environment rather than the argv.
  writeFileSync(bin, `#!/bin/sh\nprintf '%s\\n' "$@" > "$(dirname "$0")/argv-${tag}.txt"\nread line\nprintf '{"op":"ok"}\\n'\n`)
  chmodSync(bin, 0o755)
  return {
    bin,
    argv: () => {
      const argv = readFileSync(record, "utf8").split("\n")
      argv.pop() // the newline-terminated file leaves one empty tail element
      return argv
    },
  }
}

// 1. An empty path is refused, and the message names what is wrong.
{
  const { code, stderr } = await refusal([dir, "--settings", ""])
  check("an empty --settings path stops the daemon", code === 2, `code ${code}`)
  check(
    "the refusal names the empty settingsFile path",
    stderr.includes("refusing to start") && stderr.includes("settingsFile path is empty"),
    JSON.stringify(stderr.trim()),
  )
}

// 2. `--settings` without a value is still refused as before.
{
  const { code, stderr } = await refusal([dir, "--settings"])
  check("a missing --settings value stops the daemon", code === 2, `code ${code}`)
  check("the refusal asks for a file path", stderr.includes("--settings needs a file path"), JSON.stringify(stderr.trim()))
}

// 3. The shim forwards an empty settingsFile instead of dropping it.
{
  const recorded = stub("empty")
  const backend = new Backend(recorded.bin, join(dir, "state"), "")
  const reply = (await backend.call({ op: "status" }, 5_000)) as { op?: string }
  check("the shim answers with an empty settingsFile", reply.op === "ok", JSON.stringify(reply))
  check(
    "an empty settingsFile is passed on rather than dropped",
    recorded.argv().length === 3 && recorded.argv()[1] === "--settings" && recorded.argv()[2] === "",
    JSON.stringify(recorded.argv()),
  )
}

// 4. Without the option the shipped argv is untouched.
{
  const recorded = stub("absent")
  const backend = new Backend(recorded.bin, join(dir, "state"))
  await backend.call({ op: "status" }, 5_000)
  check("no option leaves the shipped argv untouched", recorded.argv().length === 1, JSON.stringify(recorded.argv()))
}

rmSync(dir, { recursive: true, force: true })
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
