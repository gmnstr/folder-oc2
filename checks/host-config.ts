// Native-compaction attestation across the host shapes that exist (F14/A).
//
// Run: bun checks/host-config.ts
//
// OpenCode 2.2.5 builds a server plugin context of `{app, location, options, agent,
// aisdk, command, credential, event, experimental, generate, model, provider,
// integration, mcp, permission, plugin, reference, rpc, skill, storage, tool, vcs,
// websearch, worktree, session, shell}` — there is no top-level `config` and `app`
// is only `{name, version, channel}`. Reading `ctx?.config?.get?.()` or
// `ctx?.app?.config?.get?.()` therefore answered `undefined` on the server, and the
// shim logged `managing nothing: …` for every session while the profile said
// `"compaction": {"auto": false}`.
//
// The server path is the explicit `nativeCompaction: "off"` plugin option (the same
// config entry). A CLI-shaped host can still expose `app.config.get` or the legacy
// `config.get`; those readers remain the fallback, and every refusal path is checked
// to still refuse. An explicit on/true/unknown value overrides a readable config.
//
// No daemon is needed: the stub backend records its argv and answers one reply, so a
// spawned child is the observable "this session is managed".

import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

Bun.plugin({
  name: "stub-opencode-plugin",
  setup(build) {
    build.module("@opencode/plugin", () => ({ loader: "object", exports: { Plugin: { define: (x: unknown) => x } } }))
  },
})

const { FolderOpenCode } = await import("../plugin/index.ts")

const SHIPPED = `${import.meta.dir}/../project/settings-v3.json`
const dir = mkdtempSync(join(tmpdir(), "acp-host-config-"))

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

let tags = 0
/** A backend that records the argv it was spawned with and answers one reply. */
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

/** A host context carrying exactly the config surface under test. */
function context(surface: Record<string, unknown>) {
  const added: any[] = []
  const ctx: any = {
    options: {},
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
    ...surface,
  }
  return { ctx, added }
}

interface Opened {
  registered: boolean
  argv: string[]
  printed: string[]
}

/** Set the plugin up over one host surface, make the child spawn, report what happened. */
async function open(surface: Record<string, unknown>, options: Record<string, unknown> = {}): Promise<Opened> {
  const recorded = stub()
  const stateDir = mkdtempSync(join(dir, "state-"))
  const { ctx, added } = context(surface)
  ctx.options = { backend: recorded.bin, settingsFile: SHIPPED, stateDir, ...options }

  // `managing nothing` is printed, not thrown: capture what the shim said, then put
  // console back before `check` uses it.
  const printed: string[] = []
  const log = console.log
  const error = console.error
  console.log = (...parts: unknown[]) => void printed.push(parts.map(String).join(" "))
  console.error = (...parts: unknown[]) => void printed.push(parts.map(String).join(" "))
  try {
    await FolderOpenCode.setup(ctx)
  } finally {
    console.log = log
    console.error = error
  }

  const expand = added.find((entry: any) => entry.name === "fold_expand")
  if (expand !== undefined) {
    await expand.execute({ handle: "blk:0" }, { sessionID: "ses_host_config" }).catch(() => undefined)
  }
  return { registered: expand !== undefined, argv: recorded.argv(), printed }
}

const off = { compaction: { auto: false } }

// 1. The real 2.2.5 context: `app.config.get`, no top-level `config`.
{
  const opened = await open({ app: { config: { path: "/tmp/opencode.json", get: async () => off } } })
  check("a host that exposes app.config.get is managed", opened.registered, JSON.stringify(opened.printed))
  check("and its session reaches a daemon", opened.argv.length === 3, JSON.stringify(opened.argv))
  check(
    "and nothing says the session went unmanaged",
    !opened.printed.some((line) => line.includes("managing nothing")),
    JSON.stringify(opened.printed),
  )
}

// 2. A reader that answers the SDK envelope `{data}` is unwrapped, not refused.
{
  const opened = await open({ app: { config: { get: async () => ({ data: off }) } } })
  check("an answer shaped {data} is read as the config", opened.registered, JSON.stringify(opened.printed))
  check("and that session reaches a daemon", opened.argv.length === 3, JSON.stringify(opened.argv))
}

// 3. The pre-2.2 surface still works: a host that exposes `config.get` is managed.
{
  const opened = await open({ config: { get: async () => off } })
  check("a host that only exposes config.get is still managed", opened.registered, JSON.stringify(opened.printed))
  check("and that session reaches a daemon", opened.argv.length === 3, JSON.stringify(opened.argv))
}

// 4. No reader at all: refuse, name what was looked for, spawn nothing.
{
  const opened = await open({})
  check("a host with no config reader is not managed", !opened.registered, JSON.stringify(opened.printed))
  check("and no daemon is spawned for it", opened.argv.length === 0, JSON.stringify(opened.argv))
  const said = opened.printed.join("\n")
  check("the refusal says no reader exists", said.includes("no effective config reader"), JSON.stringify(opened.printed))
  check("and it names both surfaces it looked for", said.includes("app.config.get") && said.includes("config.get"), said)
}

// 5. A reader that throws: refuse with the reason, not a guess.
{
  const opened = await open({
    app: {
      config: {
        get: async () => {
          throw new Error("config service unavailable")
        },
      },
    },
  })
  check("a reader that throws does not manage the session", !opened.registered, JSON.stringify(opened.printed))
  const said = opened.printed.join("\n")
  check("and the refusal carries the host's own words", said.includes("config service unavailable"), said)
}

// 6. Native compaction on: refuse and name it, whichever surface answered.
{
  for (const [label, surface] of [
    ["app.config.get", { app: { config: { get: async () => ({ compaction: { auto: true } }) } } }],
    ["config.get", { config: { get: async () => ({ compaction: { auto: true } }) } }],
  ] as const) {
    const opened = await open(surface as Record<string, unknown>)
    check(`native compaction on through ${label} is not managed`, !opened.registered, JSON.stringify(opened.printed))
    const said = opened.printed.join("\n")
    check(`and the refusal names compaction.auto true (${label})`, said.includes("compaction.auto is true"), said)
  }
}

// 7. The real server context has no config reader: the plugin option attests off.
{
  const opened = await open({}, { nativeCompaction: "off" })
  check("a server host that attests nativeCompaction off is managed", opened.registered, JSON.stringify(opened.printed))
  check("and its session reaches a daemon", opened.argv.length === 3, JSON.stringify(opened.argv))
  check(
    "and nothing says the session went unmanaged",
    !opened.printed.some((line) => line.includes("managing nothing")),
    JSON.stringify(opened.printed),
  )
}

// 8. An explicit on/true/unknown attestation overrides a readable config and refuses.
{
  for (const [label, value] of [
    ["on", "on"],
    ["true", true],
    ["unknown", "maybe"],
  ] as const) {
    const opened = await open({ app: { config: { get: async () => off } } }, { nativeCompaction: value })
    check(`nativeCompaction ${label} is not managed`, !opened.registered, JSON.stringify(opened.printed))
    const said = opened.printed.join("\n")
    check(
      `and the refusal names nativeCompaction ${JSON.stringify(value)}`,
      said.includes(`nativeCompaction is ${JSON.stringify(value)}`),
      said,
    )
  }
}

console.log(
  failures === 0
    ? "\nPASS — the effective config is read from the host surface that exists"
    : `\nFAIL (${failures}) — the effective config is not read as the host exposes it`,
)
process.exit(failures === 0 ? 0 : 1)
