// Lifecycle checks (WP9), against the real daemon binary — no stub daemon.
// Run: bun checks/lifecycle.ts
// A. What the daemon obeys about compaction: the settings document, the
//    adapter's `compaction.auto` switch, and the daemon's own checkpoint.
// B. A client-sent history rewrite is not an append: `sync` answers with a
//    `rewrite` whose `reproject.mode` is `committed`, the render shows the new
//    history, and the dropped rows stop being accounted for.
// One line per observable; a red line is a product finding, reported with the
// exact reply that produced it.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { tmpdir } from "node:os"
import { daemonArgv } from "./daemon-args.ts"

Bun.plugin({
  name: "stub-opencode-plugin",
  setup(build) {
    build.module("@opencode/plugin", () => ({
      loader: "object",
      exports: { Plugin: { define: (spec: unknown) => spec } },
    }))
  },
})

const { ACPOpenCode } = (await import("../plugin/index.ts")) as typeof import("../plugin/index.ts")

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const SHIPPED = `${import.meta.dir}/../project/settings-v2.json`
const BOUND_MS = 60_000
const WATCHDOG_MS = 600_000
type Reply = Record<string, any>
type Row = { id: string; type: string; raw: Record<string, unknown> }
let failures = 0
function check(name: string, ok: boolean, detail = "") {
  if (ok) console.log(`ok   ${name}`)
  else {
    console.log(`FAIL ${name}${detail ? ` ${detail}` : ""}`)
    failures += 1
  }
}

function bounded<T>(what: string, work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  return Promise.race([
    work.finally(() => {
      if (timer) clearTimeout(timer)
    }),
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${what} did not answer within ${BOUND_MS} ms`)), BOUND_MS)
    }),
  ])
}

const root = mkdtempSync(join(tmpdir(), "acp-lifecycle-"))
const live: Array<() => void> = []
const watchdog = setTimeout(() => {
  console.log(`FAIL the check did not finish within ${WATCHDOG_MS} ms`)
  process.exit(1)
}, WATCHDOG_MS)
watchdog.unref()
/** A daemon held open on one state directory. */
function start(dir: string, extra: string[] = []) {
  mkdirSync(dir, { recursive: true })
  const proc = Bun.spawn(daemonArgv(dir, extra), { stdin: "pipe", stdout: "pipe", stderr: "pipe" })
  const queue: string[] = []
  const waiting: Array<(line: string) => void> = []
  const decoder = new TextDecoder()
  let buffered = ""
  let stderr = ""
  void (async () => {
    for await (const chunk of proc.stderr) stderr += decoder.decode(chunk, { stream: true })
  })()
  const pump = (async () => {
    for await (const chunk of proc.stdout) {
      buffered += decoder.decode(chunk, { stream: true })
      for (let at = buffered.indexOf("\n"); at >= 0; at = buffered.indexOf("\n")) {
        const line = buffered.slice(0, at)
        buffered = buffered.slice(at + 1)
        if (!line.trim()) continue
        const waiter = waiting.shift()
        if (waiter) waiter(line)
        else queue.push(line)
      }
    }
  })()
  function next(): Promise<string> {
    if (queue.length) return Promise.resolve(queue.shift()!)
    return bounded("the daemon's reply", new Promise<string>((resolve) => waiting.push(resolve)))
  }
  async function ask(request: Record<string, unknown>): Promise<Reply> {
    proc.stdin.write(`${JSON.stringify({ version: 2, ...request })}\n`)
    await proc.stdin.flush()
    return JSON.parse(await next())
  }
  function stop() {
    try {
      proc.stdin.end()
    } catch {}
    try {
      proc.kill()
    } catch {}
  }
  live.push(stop)
  return { ask, stop, stderrOf: () => stderr, dir }
}

/** One daemon process that is expected to answer nothing and leave. */
async function runOnce(args: string[]) {
  const proc = Bun.spawn([BIN, ...args], { stdin: "pipe", stdout: "pipe", stderr: "pipe" })
  try {
    proc.stdin.end()
  } catch {}
  const [stdout, stderr, code] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
    proc.exited,
  ])
  return { code, stdout, stderr }
}

function firstLine(text: string): string {
  return text.trim().split("\n")[0] ?? ""
}

function turnRows(from: number, count: number, repeat: number): Row[] {
  return Array.from({ length: count }, (_, index) => {
    const turn = from + index
    return {
      id: `msg_${String(turn).padStart(3, "0")}`,
      type: "user",
      raw: { type: "user", text: `turn ${turn}: ${"context ".repeat(repeat)}` },
    }
  })
}

function journalBytes(dir: string, session: string): number {
  const path = join(dir, `${session}.journal`)
  return existsSync(path) ? statSync(path).size : 0
}

// ---------------------------------------------------------------- config leg

/** The adapter's own setup, with a fake host context that reports `value` as the
 * host config — the shape `checks/retrieval-shim.ts` drives, so this is the real
 * setup path, not a re-implementation. */
async function setUpPlugin(value: unknown, tag: string) {
  const stateDir = join(root, `plugin-${tag}`)
  mkdirSync(stateDir, { recursive: true })
  const hooks: string[] = []
  const notes: string[] = []
  const ctx = {
    options: { backend: BIN, stateDir, settingsFile: SHIPPED },
    config: { get: async () => value },
    model: { list: async () => [] },
    session: { hook: async (name: string) => void hooks.push(name), context: async () => [] },
    tool: {
      transform: async (fn: any) => {
        const registry = { list: () => [], get: () => undefined, namespace: () => undefined, add: (s: any) => s, update: () => undefined, remove: () => undefined }
        await fn(registry)
        return []
      },
    },
  }
  const oldError = console.error
  const oldInfo = console.info
  const note = (args: unknown[]) => void notes.push(args.map(String).join(" "))
  console.error = (...args: unknown[]) => note(args)
  console.info = (...args: unknown[]) => note(args)
  let teardown: unknown
  let thrown = ""
  try {
    teardown = await ACPOpenCode.setup(ctx as any)
  } catch (error) {
    thrown = String(error)
  } finally {
    console.error = oldError
    console.info = oldInfo
  }
  if (typeof teardown === "function") {
    try {
      ;(teardown as () => void)()
    } catch {}
  }
  return { hooks, notes, thrown }
}

async function configLeg() {
  const printed = await runOnce([join(root, "state-print"), "--settings", SHIPPED, "--print-settings"])
  let printedOk = true
  const printedSettings: Record<string, any> = (() => {
    try {
      return JSON.parse(printed.stdout)
    } catch {
      printedOk = false
      return {}
    }
  })()
  const compactionKeys = Object.keys(printedSettings).filter((key) => /compact|checkpoint/i.test(key))
  check(
    "A1 the shipped settings name no compaction switch",
    printed.code === 0 && printedOk && compactionKeys.length === 0,
    `exit=${printed.code} keys=${compactionKeys.join(",") || "none"} stderr=${firstLine(printed.stderr)}`,
  )

  const shipped = JSON.parse(readFileSync(SHIPPED, "utf8"))
  const settingsFile = (tag: string, body: unknown) => {
    const path = join(root, `settings-${tag}.json`)
    writeFileSync(path, `${JSON.stringify(body, null, 2)}\n`)
    return path
  }
  const off = await runOnce([join(root, "s-off"), "--settings", settingsFile("off", { ...shipped, compaction: { auto: false } })])
  const on = await runOnce([join(root, "s-on"), "--settings", settingsFile("on", { ...shipped, compaction: { auto: true } })])
  const plain = await runOnce([join(root, "s-plain"), "--settings", settingsFile("plain", shipped)])
  // A refusal is the whole document being turned away by name, never a silent
  // ignore: version 2 reads a fixed key list and a key it does not read is a policy
  // the operator believes is in force and is not (project/src/config.rs:408-421).
  const refusedAsUnknown = (result: { code: number; stderr: string }) =>
    result.code !== 0 && result.stderr.includes("unknown field `compaction`") && result.stderr.includes("version 2 reads")
  // A2: the switch settings-v2 would carry is not a policy this build reads, so the
  // daemon refuses the document whichever way the switch is set. A1 already covers
  // that the shipped file names no such switch; this leg covers the opposite answer.
  check(
    "A2 a settings document carrying a compaction switch is refused, whichever way the switch is set",
    refusedAsUnknown(off) && refusedAsUnknown(on),
    `false: exit=${off.code} stderr=${firstLine(off.stderr)} | true: exit=${on.code} stderr=${firstLine(on.stderr)}`,
  )
  check("A3 control: the same document without the switch starts", plain.code === 0, `exit=${plain.code} stderr=${firstLine(plain.stderr)}`)
  // A3b: the refusal must be attributable to the key and not to the file. The same
  // document with that one key removed is accepted by the same invocation, and the
  // refused run never reached its state directory — the policy is read before the
  // lock (`project/src/main.rs:271-302`), so a refusal that still created `s-off`
  // would have started first and refused later.
  check(
    "A3b control: without the key the same document is accepted, so the refusal names the key",
    plain.code === 0 && off.code !== 0 && existsSync(join(root, "s-plain")) && !existsSync(join(root, "s-off")),
    `without the key: exit=${plain.code} stderr=${firstLine(plain.stderr)} state=${existsSync(join(root, "s-plain"))} | ` +
      `with the key: exit=${off.code} stderr=${firstLine(off.stderr)} state=${existsSync(join(root, "s-off"))}`,
  )

  const managesNothing = (run: { hooks: string[]; notes: string[]; thrown: string }, auto: string) =>
    run.thrown === "" &&
    run.hooks.length === 0 &&
    run.notes.some((note) => note.includes("managing nothing") && note.includes(`compaction.auto is ${auto}`))
  const detailOf = (run: { hooks: string[]; notes: string[]; thrown: string }) =>
    `hooks=${run.hooks.join(",") || "none"} thrown=${run.thrown} notes=${run.notes.join(" | ")}`

  const autoTrue = await setUpPlugin({ compaction: { auto: true } }, "true")
  check("A4 compaction.auto=true: the adapter manages nothing", managesNothing(autoTrue, "true"), detailOf(autoTrue))
  const autoAbsent = await setUpPlugin({}, "absent")
  check("A5 compaction.auto absent: the adapter manages nothing", managesNothing(autoAbsent, "undefined"), detailOf(autoAbsent))
  const autoFalse = await setUpPlugin({ compaction: { auto: false } }, "false")
  check(
    "A6 compaction.auto=false: the adapter registers the context hook",
    autoFalse.thrown === "" && autoFalse.hooks.length === 1 && autoFalse.hooks[0] === "context" && !autoFalse.notes.some((note) => note.includes("managing nothing")),
    detailOf(autoFalse),
  )
  check(
    "A7 control: flipping compaction.auto changes the registered hook count",
    autoTrue.hooks.length !== autoFalse.hooks.length,
    `true=${autoTrue.hooks.length} false=${autoFalse.hooks.length}`,
  )

  // The daemon's own checkpoint, which is the only compaction it performs.
  const daemon = start(join(root, "daemon-state"))
  const quiet = turnRows(0, 6, 25)
  const quietSeed = await daemon.ask({ verb: "sync", session: "ses_quiet", target_tokens: 480, deficit: 0, rows: quiet })
  if (quietSeed.fold) {
    const bound = Number(quietSeed.fold.bound_tokens ?? 0)
    const chars = Math.max(120, Math.min(Math.floor((bound * 0.8) / 0.3125), 20_000))
    await daemon.ask({
      verb: "commit",
      session: "ses_quiet",
      fold: quietSeed.fold.token,
      summary: "QUIET " + "brief material. ".repeat(Math.ceil(chars / 16)).slice(0, chars),
    })
  }
  const quietStatus = await daemon.ask({ verb: "status", session: "ses_quiet" })
  // A8: version 2 states its compaction facts, not prose. Before the first
  // checkpoint the field is null — nothing has compacted since start — and that is
  // the whole statement. A9 covers the checkpoint that follows.
  const stated = quietStatus.compaction
  check(
    "A8 before any checkpoint status.compaction is null: nothing has compacted since start",
    quietStatus.ok === true && stated === null,
    `ok=${quietStatus.ok} compaction=${JSON.stringify(stated)} (null=${stated === null} undefined=${stated === undefined}) keys=${Object.keys(quietStatus).join(",")}`,
  )

  const SESSION = "ses_compact"
  let history: Row[] = []
  let rounds = 0
  for (; rounds < 8; rounds += 1) {
    history = history.concat(turnRows(rounds * 24, 24, 300))
    const synced = await daemon.ask({ verb: "sync", session: SESSION, target_tokens: 8000, deficit: 0, rows: history })
    if (!synced.fold) break
    const bound = Number(synced.fold.bound_tokens ?? 0)
    const chars = Math.max(200, Math.min(Math.floor((bound * 0.8) / 0.3125), 40_000))
    const summary = `ROUND-${rounds} ` + "folded material. ".repeat(Math.ceil(chars / 17)).slice(0, chars)
    const committed = await daemon.ask({ verb: "commit", session: SESSION, fold: synced.fold.token, summary })
    if (committed.ok !== true) break
  }
  const bigStatus = await daemon.ask({ verb: "status", session: SESSION })
  const done = bigStatus.compaction
  check(
    "A9 the daemon performs its own compaction and records it in status",
    !!done &&
      typeof done === "object" &&
      Number(done.records_removed) >= 1 &&
      Number(done.bytes_before) > Number(done.bytes_after),
    `journal=${journalBytes(join(root, "daemon-state"), SESSION)}B commits=${rounds} status.compaction=${JSON.stringify(done ?? null)}`,
  )
}

// --------------------------------------------------------------- rewrite leg

async function rewriteLeg() {
  const daemon = start(join(root, "rewrite-state"))
  const SESSION = "ses_rewrite"
  const base = turnRows(0, 14, 25)

  const seeded = await daemon.ask({ verb: "sync", session: SESSION, target_tokens: 480, deficit: 0, rows: base })
  const sources: string[] = Array.isArray(seeded.fold?.sources) ? seeded.fold.sources.map(String) : []
  check("B1 the seed offers a fold over known rows", !!seeded.fold && sources.length > 0, `tokens=${seeded.tokens} state=${seeded.state} fold=${JSON.stringify(seeded.fold ?? null)}`)
  if (!seeded.fold) return

  const bound = Number(seeded.fold.bound_tokens ?? 0)
  const chars = Math.max(120, Math.min(Math.floor((bound * 0.6) / 0.3125), 4000))
  const summary = "FOLDED-ORIGINAL " + "the early turns agreed. ".repeat(Math.ceil(chars / 23)).slice(0, chars)
  const committed = await daemon.ask({ verb: "commit", session: SESSION, fold: seeded.fold.token, summary })
  check(
    "B2 the fold commits",
    committed.ok === true && (committed.applied === true || committed.accept === "committed"),
    JSON.stringify(committed.error ?? committed),
  )

  const same = await daemon.ask({ verb: "sync", session: SESSION, target_tokens: 480, deficit: 0, rows: base })
  check(
    "B3 control: a byte-identical history is not reported as a rewrite",
    same.rewrite === undefined,
    `rewrite=${JSON.stringify(same.rewrite ?? null)}`,
  )

  const extra: Row = { id: "msg_extra", type: "user", raw: { type: "user", text: "turn extra: one more note" } }
  const appended = await daemon.ask({ verb: "sync", session: SESSION, target_tokens: 480, deficit: 0, rows: [...base, extra] })
  check(
    "B4 control: an appended row is not reported as a rewrite",
    appended.rewrite === undefined,
    `rewrite=${JSON.stringify(appended.rewrite ?? null)}`,
  )

  const dropId = sources[Math.floor(sources.length / 2)] ?? base[1].id
  const checkpoint: Row = {
    id: "msg_cp",
    type: "compaction",
    raw: { type: "compaction", status: "completed", summary: "CHECKPOINT: the host folded the early turns" },
  }
  const compacted = [...base.filter((row) => row.id !== dropId), extra, checkpoint]
  const reply = await daemon.ask({ verb: "sync", session: SESSION, target_tokens: 480, deficit: 0, rows: compacted })
  check(
    "B5 a history rewrite is reported as a rewrite, not an append",
    !!reply.rewrite && typeof reply.rewrite === "object",
    `keys=${Object.keys(reply).join(",")} rewrite=${JSON.stringify(reply.rewrite ?? null)}`,
  )
  check(
    "B6 the rewrite reprojects in committed mode",
    reply.rewrite?.reproject?.mode === "committed",
    `reproject=${JSON.stringify(reply.rewrite?.reproject ?? null)}`,
  )
  check(
    "B7 the rewrite reports the dropped row and the invalidated blocks",
    Number(reply.rewrite?.dropped) >= 1 && Number(reply.rewrite?.blocks_dropped) >= 1,
    `dropped=${JSON.stringify(reply.rewrite?.dropped ?? null)} blocks_dropped=${JSON.stringify(reply.rewrite?.blocks_dropped ?? null)}`,
  )

  const rendered = await daemon.ask({ verb: "sync", session: SESSION, target_tokens: 480, deficit: 0, rows: compacted })
  const entries: any[] = Array.isArray(rendered.projection) ? rendered.projection : []
  const shown = new Set(entries.filter((entry) => entry.kind === "message").map((entry) => String(entry.id)))
  const covers = new Set<string>(
    entries.filter((entry) => entry.kind === "summary").flatMap((entry) => (Array.isArray(entry.covers) ? entry.covers.map(String) : [])),
  )
  check(
    "B8 the render shows the rewritten history",
    shown.has("msg_cp") && shown.has("msg_extra"),
    `shown=${[...shown].join(",") || "none"}`,
  )
  check(
    "B9 the dropped row is gone from the render and from every block's covers",
    !shown.has(dropId) && !covers.has(dropId),
    `dropped=${dropId} shown=${shown.has(dropId)} covered=${covers.has(dropId)}`,
  )
  check(
    "B10 control: the rewrite settles — a repeated sync reports no further rewrite",
    rendered.rewrite === undefined,
    `rewrite=${JSON.stringify(rendered.rewrite ?? null)}`,
  )
}

try {
  await configLeg()
  await rewriteLeg()
} catch (error) {
  check(String(error), false)
} finally {
  for (const stop of live.splice(0)) {
    try {
      stop()
    } catch {}
  }
  clearTimeout(watchdog)
  rmSync(root, { recursive: true, force: true })
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
