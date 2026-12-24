// The state directory is a path, not a name (N13/D12).
//
// Run: bun checks/state-dir.ts
//
// `.folder-oc2` used to travel to the daemon exactly as written. The daemon resolves a
// relative state directory against its own working directory, so a session whose
// host ran from two places would journal into two directories, and the event log
// the shim writes would sit in a third. The shim now resolves the directory once,
// at setup, and hands the same absolute value to the daemon argv, the event log and
// the lock message.
//
// No daemon is needed: the stub below records its argv and answers one reply, which
// is exactly the surface this repair is about.

import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { isAbsolute, join } from "node:path"

Bun.plugin({
  name: "stub-opencode-plugin",
  setup(build) {
    build.module("@opencode/plugin", () => ({ loader: "object", exports: { Plugin: { define: (x: unknown) => x } } }))
  },
})

const { FolderOpenCode } = await import("../plugin/index.ts")

const SHIPPED = `${import.meta.dir}/../project/settings-v3.json`
const dir = mkdtempSync(join(tmpdir(), "acp-state-dir-"))
const project = join(dir, "project")
mkdirSync(project, { recursive: true })

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

let tags = 0
/** A backend that records the argv it was spawned with and answers one reply.
 *
 * `$@` excludes `$0`, so the record starts at the state directory — the binary is
 * the stub itself and is not part of what the shim chose. */
function stub(): { bin: string; argv: () => string[] } {
  tags += 1
  const tag = `t${tags}`
  const record = join(dir, `argv-${tag}.txt`)
  const bin = join(dir, `stub-${tag}.sh`)
  writeFileSync(
    bin,
    `#!/bin/sh\nprintf '%s\\n' "$@" > "$(dirname "$0")/argv-${tag}.txt"\nread line\nprintf '{"version":2,"ok":true,"verb":"status"}\\n'\n`,
  )
  chmodSync(bin, 0o755)
  return {
    bin,
    argv: () => {
      if (!existsSync(record)) return []
      const argv = readFileSync(record, "utf8").split("\n")
      argv.pop() // the newline-terminated file leaves one empty tail element
      return argv
    },
  }
}

/** A host context that registers tools into `added`, optionally naming a project directory. */
function context(projectDirectory: string | undefined, options: Record<string, unknown>) {
  const added: any[] = []
  const ctx: any = {
    options,
    config: { get: async () => ({ compaction: { auto: false } }) },
    model: { list: async () => [] },
    session: { hook: async () => undefined, context: async () => [] },
    tool: {
      transform: async (fn: (value: unknown) => unknown) => {
        await fn({
          list: () => added.slice(),
          get: (name: string) => added.find((entry) => entry.name === name),
          namespace: () => undefined,
          add: (spec: any) => {
            added.push(spec)
            return spec
          },
          update: () => undefined,
          remove: () => undefined,
        })
        return added
      },
    },
  }
  if (projectDirectory !== undefined) ctx.directory = projectDirectory
  return { ctx, added }
}

/** Set the plugin up and make the child spawn, then report the argv it used. */
async function spawnWith(options: Record<string, unknown>, projectDirectory?: string): Promise<string[]> {
  const recorded = stub()
  const { ctx, added } = context(projectDirectory, { ...options, backend: recorded.bin, settingsFile: SHIPPED })
  await FolderOpenCode.setup(ctx)
  const expand = added.find((entry: any) => entry.name === "fold_expand")
  if (expand !== undefined) {
    await expand.execute({ handle: "blk:0" }, { sessionID: "ses_state" }).catch(() => undefined)
  }
  return recorded.argv()
}

// 1. No option and a host directory: the daemon is started in an absolute directory
//    under the host's project, and the event log's directory is created beside it.
{
  const argv = await spawnWith({}, project)
  check("a daemon is spawned with a state directory", argv.length === 3, JSON.stringify(argv))
  check("the state directory is absolute", isAbsolute(argv[0] ?? ""), JSON.stringify(argv[0]))
  check(
    "the state directory is the host's project directory plus the default name",
    argv[0] === join(project, ".folder-oc2"),
    JSON.stringify(argv[0]),
  )
  check("--settings still follows the state directory", argv[1] === "--settings", JSON.stringify(argv))
  check(
    "the event log's directory is the same absolute path, created at setup",
    existsSync(join(project, ".folder-oc2")),
    join(project, ".folder-oc2"),
  )
}

// 2. A relative option is absolutised rather than passed through.
{
  const argv = await spawnWith({ stateDir: "relative-state" }, project)
  check("a relative stateDir is not passed through raw", argv[0] !== "relative-state", JSON.stringify(argv[0]))
  check("a relative stateDir is made absolute", isAbsolute(argv[0] ?? ""), JSON.stringify(argv[0]))
  check(
    "a relative stateDir resolves against the process working directory",
    argv[0] === join(process.cwd(), "relative-state"),
    JSON.stringify(argv[0]),
  )
}

// 3. Two setups against the same host directory land in the same place: the value
//    does not drift with when the call happened.
{
  const first = await spawnWith({}, project)
  const second = await spawnWith({}, project)
  check(
    "the same host directory gives the same state directory",
    first[0] === second[0] && first[0] !== undefined,
    `${JSON.stringify(first[0])} vs ${JSON.stringify(second[0])}`,
  )
}

// 4. No option and no host directory: the process working directory is the only
//    honest answer left, and it is still absolute.
//    A directory of its own, so state left in the caller's does not decide this.
{
  const elsewhere = join(dir, "elsewhere")
  mkdirSync(elsewhere)
  process.chdir(elsewhere)
  const argv = await spawnWith({})
  check("a missing host directory still yields an absolute state directory", isAbsolute(argv[0] ?? ""), JSON.stringify(argv[0]))
  check(
    "the fallback is the process working directory plus the default name",
    argv[0] === join(process.cwd(), ".folder-oc2"),
    JSON.stringify(argv[0]),
  )
}

rmSync(dir, { recursive: true, force: true })
console.log(failures === 0 ? "PASS state-dir" : `FAIL state-dir (${failures})`)
process.exit(failures === 0 ? 0 : 1)
