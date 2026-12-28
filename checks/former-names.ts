// The names from before the folder rename are still read, and never written.
//
// Run: bun checks/former-names.ts
//      bun checks/former-names.ts --capture <daemon built before the rename>
//
// `checks/fixtures/former-names/` is a real store: the last daemon that wrote the
// former names (folder-oc2 49338b5) ran the session below — sync, fold, commit, two
// more rows — and `expected.json` is what that daemon then answered. This check hands
// the store to today's daemon and shim under the former directory name and asks for
// the same answers, the current names on disk afterwards, and nothing lost on the way:
//
//   * the default state directory `.acp-oc2` is moved to `.folder-oc2`, except while
//     a daemon still runs in it, and never over a directory that already exists;
//   * the headers `acp-oc2-held` and `acp-oc2-lineage` replay, and the first write
//     that touches a file leaves the current name;
//   * an `ACP_OC2_*` variable is honoured when its current name is unset, and said so.

import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv, gateDaemonBinary, SHIPPED_SETTINGS } from "./daemon-args.ts"
import { policyFile } from "./policy.ts"

Bun.plugin({
  name: "stub-opencode-plugin",
  setup(build) {
    build.module("@opencode/plugin", () => ({ loader: "object", exports: { Plugin: { define: (x: unknown) => x } } }))
  },
})
const { FolderOpenCode } = await import("../plugin/index.ts")

const FIXTURE = `${import.meta.dir}/fixtures/former-names`
const SESSION = "ses_former"
const CURRENT = ".folder-oc2"
const FORMER = ".acp-oc2"
const SUMMARY = "SUMMARY-BEFORE-THE-RENAME"
const FILES = ["held", "journal", "lineage"]
const root = realpathSync(mkdtempSync(join(tmpdir(), "folder-oc2-former-names-")))

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${!ok && detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const rows = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: `msg_${String(i).padStart(3, "0")}`,
    type: "user",
    raw: { type: "user", text: `message ${i} ${"lorem ipsum dolor sit amet ".repeat(32)}` },
  }))

const children = new Set<ReturnType<typeof Bun.spawn>>()

/** One daemon over newline-delimited JSON; every wait is bounded by the child's exit. */
function start(argv: string[], options: { cwd?: string; env?: Record<string, string> } = {}) {
  const child = Bun.spawn(argv, {
    cwd: options.cwd,
    env: { ...process.env, ...options.env },
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
  })
  children.add(child)
  const timer = setTimeout(() => child.kill("SIGKILL"), 20_000)
  const stderr = new Response(child.stderr as ReadableStream).text()
  const reader = (child.stdout as ReadableStream<Uint8Array>).getReader()
  const decoder = new TextDecoder()
  let buffer = ""
  return {
    async call(request: Record<string, unknown>): Promise<any> {
      ;(child.stdin as any).write(`${JSON.stringify({ version: 2, session: SESSION, ...request })}\n`)
      ;(child.stdin as any).flush()
      while (!buffer.includes("\n")) {
        const { done, value } = await reader.read()
        if (done) throw new Error(`the daemon ended before it answered ${String(request.verb)}: ${await stderr}`)
        buffer += decoder.decode(value, { stream: true })
      }
      const at = buffer.indexOf("\n")
      const line = buffer.slice(0, at)
      buffer = buffer.slice(at + 1)
      return JSON.parse(line)
    },
    /** End of input, then everything the child said on stderr. */
    async stop(): Promise<{ code: number; stderr: string }> {
      ;(child.stdin as any).end()
      const code = await child.exited
      clearTimeout(timer)
      children.delete(child)
      return { code, stderr: await stderr }
    },
  }
}

/** What the daemon says it holds, and the projection it stands behind. */
async function answers(daemon: ReturnType<typeof start>) {
  const held = (await daemon.call({ verb: "sync", target_tokens: 1_000_000, deficit: 0, rows: [], held: { count: 0, digest: "none" } })).held
  const reply = await daemon.call({ verb: "sync", limit: 1_000_000, rows: rows(16) })
  return { held: { count: held?.count, digest: held?.digest }, projection: reply.projection }
}

const header = (dir: string, kind: string) => readFileSync(join(dir, `${SESSION}.${kind}`), "utf8").split("\n")[0]

if (process.argv[2] === "--capture") {
  const old = process.argv[3]
  if (!old) throw new Error("--capture needs the daemon to capture from")
  const dir = join(root, "capture")
  const daemon = start([old, dir, "--settings", policyFile()])
  await daemon.call({ verb: "sync", limit: 1_000_000, rows: rows(12) })
  const offered = await daemon.call({ verb: "sync", limit: 40, rows: rows(14) })
  if (!offered.fold) throw new Error(`no fold was offered: ${JSON.stringify(offered).slice(0, 400)}`)
  const committed = await daemon.call({ verb: "commit", fold: offered.fold.token, summary: SUMMARY })
  if (committed.accept !== "committed") throw new Error(`the fold was not committed: ${JSON.stringify(committed).slice(0, 400)}`)
  await daemon.call({ verb: "sync", limit: 1_000_000, rows: rows(16) })
  const expected = await answers(daemon)
  await daemon.stop()
  mkdirSync(FIXTURE, { recursive: true })
  rmSync(join(dir, ".lock"))
  cpSync(dir, FIXTURE, { recursive: true })
  writeFileSync(join(FIXTURE, "expected.json"), `${JSON.stringify(expected, null, 2)}\n`)
  rmSync(root, { recursive: true, force: true })
  console.log(`captured ${FIXTURE}`)
  process.exit(0)
}

const expected = JSON.parse(readFileSync(join(FIXTURE, "expected.json"), "utf8"))

/** A project directory whose state still lives under the former name. */
function project(tag: string): string {
  const dir = join(root, tag)
  cpSync(FIXTURE, join(dir, FORMER), { recursive: true })
  rmSync(join(dir, FORMER, "expected.json"))
  return dir
}

/** Set the shim up in `directory` with the real daemon, as a host does, and end it. */
async function setup(directory: string, options: Record<string, unknown> = {}, backend = gateDaemonBinary().path) {
  const added: any[] = []
  const teardown = await FolderOpenCode.setup({
    options: { settingsFile: SHIPPED_SETTINGS, backend, ...options },
    directory,
    config: { get: async () => ({ compaction: { auto: false } }) },
    model: { list: async () => [] },
    session: { hook: async () => undefined, context: async () => [] },
    tool: {
      transform: async (fn: (value: unknown) => unknown) => {
        await fn({
          list: () => added.slice(),
          get: (name: string) => added.find((entry) => entry.name === name),
          namespace: () => undefined,
          add: (spec: any) => added.push(spec),
          update: () => undefined,
          remove: () => undefined,
        })
        return added
      },
    },
  } as any)
  return { added, teardown: teardown as () => void }
}

try {
  // 0. The fixture is what it claims to be.
  check("the fixture's held log carries the former name", header(FIXTURE, "held").includes('"acp-oc2-held"'))
  check("the fixture's lineage carries the former name", header(FIXTURE, "lineage").includes('"acp-oc2-lineage"'))
  check(
    "the fixture holds a fold",
    expected.projection.some((entry: any) => entry.kind === "summary" && entry.text === SUMMARY),
  )

  // 1. The daemon's own default: started with no directory, it moves the state and
  //    answers exactly what the former daemon answered.
  {
    const dir = project("default")
    const daemon = start([gateDaemonBinary().path, "--settings", policyFile()], { cwd: dir })
    const now = await answers(daemon)
    check("the rows held are the same rows", JSON.stringify(now.held) === JSON.stringify(expected.held), JSON.stringify(now.held))
    check("the projection is the same, fold included", JSON.stringify(now.projection) === JSON.stringify(expected.projection), JSON.stringify(now.projection).slice(0, 400))
    const block = expected.projection.find((entry: any) => entry.kind === "summary").block
    const read = await daemon.call({ verb: "expand", handle: `blk:${block}`, depth: "full", max_tokens: 100_000 })
    check("a fold made before the rename reads back its rows", JSON.stringify(read).includes("message 0 lorem"), JSON.stringify(read).slice(0, 300))
    await daemon.call({ verb: "sync", limit: 1_000_000, rows: rows(17) })
    const ended = await daemon.stop()
    check("the move is reported", ended.stderr.includes("moved the state directory"), ended.stderr)
    check("the state is under the current name only", existsSync(join(dir, CURRENT)) && !existsSync(join(dir, FORMER)))
    check("the held log now carries the current name", header(join(dir, CURRENT), "held") === '{"format":"folder-oc2-held","version":3}', header(join(dir, CURRENT), "held").slice(0, 80))
    check("the lineage now carries the current name", header(join(dir, CURRENT), "lineage") === '{"format":"folder-oc2-lineage","version":2}', header(join(dir, CURRENT), "lineage").slice(0, 80))

    const again = start([gateDaemonBinary().path, "--settings", policyFile()], { cwd: dir })
    const reply = await again.call({ verb: "sync", limit: 1_000_000, rows: rows(17) })
    check(
      "the converted store opens again with its fold and every row",
      reply.ok === true && !reply.rewrite && reply.projection.some((entry: any) => entry.text === SUMMARY) && reply.projection.at(-1)?.id === "msg_016",
      JSON.stringify(reply).slice(0, 400),
    )
    check("nothing is moved the second time", !(await again.stop()).stderr.includes("moved"))
  }

  // 2. A directory the caller names is opened as named, whatever it is called.
  {
    const dir = project("named")
    const daemon = start(daemonArgv(join(dir, FORMER), [], policyFile()))
    const now = await answers(daemon)
    await daemon.stop()
    check("a named former directory is used in place", JSON.stringify(now) === JSON.stringify(expected) && existsSync(join(dir, FORMER)) && !existsSync(join(dir, CURRENT)))
  }

  // 3. The shim moves it at setup, before its event log can create the current one.
  {
    const dir = project("shim")
    writeFileSync(join(dir, FORMER, "plugin-events.jsonl"), '{"seq":7}\n')
    const { added, teardown } = await setup(dir)
    check("setup moves the state", existsSync(join(dir, CURRENT, `${SESSION}.journal`)) && !existsSync(join(dir, FORMER)))
    check("the event log moved with it", readFileSync(join(dir, CURRENT, "plugin-events.jsonl"), "utf8").startsWith('{"seq":7}\n'))
    check("the tool is registered under the current name only", added.some((spec) => spec.name === "fold_expand") && !added.some((spec) => spec.name === "acp_expand"))
    check("no tool is registered under a former name", !added.some((spec) => String(spec.name).startsWith("acp")), added.map((spec) => String(spec.name)).join(", "))
    teardown()
  }

  // 3b. A plain file with the former name is not state: it stays, and is not used as a directory.
  {
    const dir = join(root, "plain-file")
    mkdirSync(dir)
    writeFileSync(join(dir, FORMER), "a note")
    const { teardown } = await setup(dir)
    check("a plain file with the former name is left alone", readFileSync(join(dir, FORMER), "utf8") === "a note")
    check("and the current directory is used", existsSync(join(dir, CURRENT)))
    teardown()
  }

  // 4. A daemon still running in the former directory keeps it, for this process's life.
  {
    const dir = project("locked")
    const running = start(daemonArgv(join(dir, FORMER), [], policyFile()))
    await running.call({ verb: "status" })
    const first = await setup(dir)
    check("a directory in use is not moved", existsSync(join(dir, FORMER)) && !existsSync(join(dir, CURRENT)))
    await running.stop()
    const second = await setup(dir)
    check("and later sessions of the process stay with it", existsSync(join(dir, FORMER)) && !existsSync(join(dir, CURRENT)))
    first.teardown()
    second.teardown()
  }

  // 5. A binary that cannot do the move leaves the state in use where it is.
  {
    const dir = project("no-binary")
    const { teardown } = await setup(dir, {}, join(root, "there-is-no-daemon-here"))
    check("a missing binary moves nothing and starts nothing empty", existsSync(join(dir, FORMER, `${SESSION}.journal`)) && !existsSync(join(dir, CURRENT)))
    teardown()
  }

  // 6. Both names present: the current one is the authority and neither is touched.
  {
    const dir = project("both")
    mkdirSync(join(dir, CURRENT))
    const { teardown } = await setup(dir)
    check("an existing current directory is never merged into", existsSync(join(dir, FORMER, `${SESSION}.journal`)) && !existsSync(join(dir, CURRENT, `${SESSION}.journal`)))
    teardown()
  }

  // 7. Environment: the former name works and says so, the current one wins quietly.
  {
    const traced = async (tag: string, env: Record<string, string>) => {
      const dir = join(root, tag)
      const daemon = start(daemonArgv(dir, [], policyFile()), { env })
      await daemon.call({ verb: "status" })
      const { stderr } = await daemon.stop()
      return { trace: existsSync(join(dir, "trace.log")), stderr }
    }
    const former = await traced("env-former", { ACP_OC2_TRACE: "1" })
    check("ACP_OC2_TRACE still traces", former.trace)
    check("and names its replacement once", former.stderr.split("ACP_OC2_TRACE is the former name of FOLDER_OC2_TRACE").length === 2, former.stderr)
    const current = await traced("env-current", { FOLDER_OC2_TRACE: "1", ACP_OC2_TRACE: "1" })
    check("FOLDER_OC2_TRACE traces without a notice", current.trace && !current.stderr.includes("former name"), current.stderr)
    check("neither set, nothing traced", !(await traced("env-none", {})).trace)
  }
} finally {
  for (const child of children) child.kill("SIGKILL")
  rmSync(root, { recursive: true, force: true })
}

check("the fixture has every file the store needs", FILES.every((kind) => existsSync(join(FIXTURE, `${SESSION}.${kind}`))))
console.log(failures === 0 ? "PASS former-names" : `FAIL former-names (${failures})`)
process.exit(failures === 0 ? 0 : 1)
