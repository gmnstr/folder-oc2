/**
 * Smoke test for folder-oc2d. Drives the daemon exactly the way the plugin does:
 * one JSON request per stdin line, one JSON reply per stdout line.
 *
 * Wire v2 only: every request carries `version: 2` and a `verb`, and every reply
 * is checked for `version: 2` before anything else is read. The daemon still
 * accepts the v1 `op` spelling as a fallback, so a check that sent `op` would pass
 * against a daemon that had stopped accepting `verb` altogether — which is exactly
 * the regression this file must not be able to miss (F14).
 *
 * Run: bun checks/smoke.ts
 */
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"
import { policyFile } from "./policy.ts"


let failures = 0
function check(name: string, condition: boolean, detail?: unknown) {
  if (condition) {
    console.log(`ok   ${name}`)
    return
  }
  failures += 1
  console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail).slice(0, 400))
}

/** Every reply this file reads must announce the protocol version it speaks. */
function v2(name: string, reply: any) {
  check(`${name} answers on the v2 wire`, reply?.version === 2 && typeof reply?.verb === "string", reply)
}

class Daemon {
  // The spawn call below asks for stdin "pipe", stdout "pipe" and stderr "inherit",
  // so those are the channels this field really holds. Spelled out, `stdin` is a
  // `FileSink`; left as `ReturnType<typeof Bun.spawn>` it collapses to the option
  // union (`FileSink | number | undefined`), and `write` / `flush` do not exist on
  // the other two arms.
  private process: Bun.Subprocess<"pipe", "pipe", "inherit">
  private buffer = ""
  private ready: string[] = []
  private waiters: { resolve: (line: string) => void; reject: (error: Error) => void }[] = []

  constructor(stateDir: string) {
    this.process = Bun.spawn(daemonArgv(stateDir, [], policyFile()), { stdin: "pipe", stdout: "pipe", stderr: "inherit" })
    void this.pump()
  }

  private async pump() {
    const reader = (this.process.stdout as ReadableStream<Uint8Array>).getReader()
    const decoder = new TextDecoder()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      this.buffer += decoder.decode(value, { stream: true })
      for (;;) {
        const i = this.buffer.indexOf("\n")
        if (i === -1) break
        const line = this.buffer.slice(0, i)
        this.buffer = this.buffer.slice(i + 1)
        if (line.trim()) this.deliver(line)
      }
    }
  }

  private deliver(line: string) {
    const waiter = this.waiters.shift()
    if (waiter) waiter.resolve(line)
    else this.ready.push(line)
  }

  private nextLine(): { line: Promise<string>; cancel: (error: Error) => void } {
    const ready = this.ready.shift()
    if (ready !== undefined) return { line: Promise.resolve(ready), cancel: () => {} }
    const waiter = { resolve: (_line: string) => {}, reject: (_error: Error) => {} }
    const line = new Promise<string>((resolve, reject) => {
      waiter.resolve = resolve
      waiter.reject = reject
    })
    this.waiters.push(waiter)
    return {
      line,
      cancel: (error) => {
        // Take the waiter back out before rejecting. A resolver left in the queue
        // is handed the next reply, so every later read would be one reply behind
        // — a desync that reads like a daemon fault instead of this file's timeout.
        this.waiters = this.waiters.filter((entry) => entry !== waiter)
        waiter.reject(error)
      },
    }
  }

  async send(request: unknown): Promise<any> {
    try {
      this.process.stdin.write(`${JSON.stringify(request)}\n`)
      await this.process.stdin.flush()
    } catch (error) {
      // A daemon that refuses the request's shape may close the pipe instead of
      // answering. That is a finding, not a crash in this file: it is reported as
      // the reply it never was, so the assertion that reads it fails with the
      // reason instead of the run dying on an unhandled EPIPE.
      return { version: null, ok: false, error: { code: "pipe_closed", detail: String(error) } }
    }
    const pending = this.nextLine()
    // The timer is cleared as soon as the reply lands, and the waiter is withdrawn
    // as soon as it fires: a losing `Promise.race` used to leave a rejection with
    // no handler once the run moved on.
    const timer = setTimeout(() => pending.cancel(new Error("daemon timeout")), 10_000)
    try {
      return JSON.parse(await pending.line)
    } finally {
      clearTimeout(timer)
    }
  }

  /** Kill, then wait for the child to actually go.
   *
   * `kill` is a request: it returns while the process is still alive, and the
   * state directory stays locked for as long as its owner is. Reusing the
   * directory before the exit lands hands the next spawn a dir the previous
   * daemon still holds — it refuses to start (`state_dir_locked`), the first
   * write goes nowhere (EPIPE) and the request reads as a ten-second timeout
   * instead of the shape it was meant to observe.
   */
  async stop(): Promise<void> {
    this.process.kill()
    await this.process.exited
  }

  /** `kill` only asks, so the observable proof that the child is gone is its exit
   * status: a signal is set even though `exitCode` stays null. These two readouts
   * expose exactly that, and nothing else, so the caller need not touch `process`.
   */
  get exitCode(): Bun.Subprocess["exitCode"] {
    return this.process.exitCode
  }

  get signalCode(): Bun.Subprocess["signalCode"] {
    return this.process.signalCode
  }
}

function rows(count: number) {
  const out = []
  for (let i = 0; i < count; i += 1) {
    const type = i % 2 === 0 ? "user" : "assistant"
    const text = `turn ${i}: ${"detail ".repeat(84)}`
    out.push({
      id: `msg_${String(i).padStart(5, "0")}`,
      type,
      raw: type === "assistant" ? { type, content: [{ type: "text", text }] } : { type, text },
    })
  }
  return out
}

// This run's own state directory, created fresh so no earlier run (or another user)
// can leave a stale or unwritable one behind. It is scratch, not evidence: removed
// on every exit path, including a thrown assertion.
const dir = mkdtempSync(join(tmpdir(), "folder-oc2-smoke-"))
process.on("exit", () => {
  try {
    rmSync(dir, { recursive: true, force: true })
  } catch {}
})
const session = "ses_smoke"
const all = rows(12)

/** A v2 sync. `target_tokens` is the message budget the daemon plans against. */
const sync = (daemon: Daemon, target: number, body: unknown[] = all) =>
  daemon.send({ version: 2, verb: "sync", session, target_tokens: target, deficit: 0, rows: body })
const status = (daemon: Daemon) => daemon.send({ version: 2, verb: "status", session })
const commit = (daemon: Daemon, token: unknown, summary: string) =>
  daemon.send({ version: 2, verb: "commit", session, fold: token, summary })

/** The projection's message ids, in the order the shim would send them. */
const ids = (reply: any): string[] =>
  (reply.projection ?? []).filter((entry: any) => entry.kind === "message").map((entry: any) => String(entry.id))
/** The projection's summary texts, in order. */
const texts = (reply: any): string[] =>
  (reply.projection ?? []).filter((entry: any) => entry.kind === "summary").map((entry: any) => String(entry.text))

// 1. Cold start, generous window: nothing is due and everything is in the plan.
{
  const daemon = new Daemon(dir)
  const reply = await sync(daemon, 1_000_000)
  v2("cold sync", reply)
  check("cold sync ok", reply.ok === true, reply)
  check(
    "cold projection is every row in order",
    ids(reply).join(",") === all.map((row: any) => row.id).join(",") && texts(reply).length === 0,
    { ids: ids(reply), texts: texts(reply) },
  )
  check("cold sync proposes no fold", reply.fold === null || reply.fold === undefined, reply.fold)
  await daemon.stop()
}

// 1b. The next daemon starts on this same state directory, so the lock the last
//     one held must be free before it is spawned. `kill` only asks: it returns
//     before the process is gone, and the directory is locked for as long as its
//     owner is alive. A daemon spawned into a directory the previous one still
//     holds refuses to start (state_dir_locked), its first write goes nowhere
//     (EPIPE) and the request reads as a ten-second timeout instead of the shape
//     it was meant to observe. This block is the direct observation of that
//     handover: a fresh daemon on the same directory must answer at all.
{
  const probe = new Daemon(dir)
  // `status` answers only inside an open session, so the probe opens one the way
  // a first caller does: by replaying the projection the cold daemon accepted.
  // Both replies are read through the lock the probe had to acquire first.
  const opened = await sync(probe, 1_000_000)
  v2("lock probe sync", opened)
  const reply = await status(probe)
  v2("lock probe status", reply)
  check("a fresh daemon acquires the state directory", opened.ok === true && reply.ok === true, reply)
  await probe.stop()
  // The lock check above is the outcome; this is the property that produces it.
  // `kill` only asks, so a `stop` that returns before the child is gone hands a
  // still-locked directory to the caller, and the next spawn races the teardown.
  // Once `stop` waits, the process is gone by the time it returns: it died of a
  // signal, so `signalCode` is set even though `exitCode` stays null.
  check(
    "the daemon has exited when stop returns",
    probe.exitCode !== null || probe.signalCode !== null,
    { exitCode: probe.exitCode, signalCode: probe.signalCode },
  )
}

// 2. Restart, tight window: a fold is due and the prompt comes from the daemon.
let foldToken: unknown = null
{
  const daemon = new Daemon(dir)
  const reply = await sync(daemon, 40)
  v2("tight sync", reply)
  check("tight sync ok", reply.ok === true, reply)
  check("restart recovered the history", ids(reply).length === 12, ids(reply))
  check("tight sync proposes a fold", reply.fold && typeof reply.fold.prompt === "string", reply.fold)
  check("prompt quotes the transcript", (reply.fold?.prompt ?? "").includes("turn 0"), (reply.fold?.prompt ?? "").slice(0, 200))
  // The commit is addressed by the token, which is the v2 name; `id` is the v1
  // spelling and must not be what this file sends, or a proposal that carried only
  // a token would look addressable.
  foldToken = reply.fold?.token ?? null
  check("the proposal carries a token", typeof foldToken === "string" || typeof foldToken === "number", reply.fold)

  const committed = await commit(daemon, foldToken, "SUMMARY-OF-TURNS")
  v2("commit", committed)
  check("commit ok", committed.ok === true, committed)
  check("commit accepted", committed.accept === "committed", committed)
  check("commit folds a prefix", texts(committed).length === 1 && ids(committed).length < 12, {
    keep: ids(committed).length,
    texts: texts(committed),
  })
  check("folded prefix is the oldest rows", ids(committed)[0] === `msg_${String(12 - ids(committed).length).padStart(5, "0")}`, ids(committed))
  check("the summary stands where its rows stood", committed.projection?.[0]?.kind === "summary" && texts(committed)[0] === "SUMMARY-OF-TURNS", committed.projection?.slice(0, 2))
  check("no second fold is proposed at once", committed.fold === null || committed.fold === undefined, committed.fold)
  await daemon.stop()
}

// 3. Restart again: the committed fold is durable, and re-proposing the same
//    summary is not a new fold.
{
  const daemon = new Daemon(dir)
  const reply = await sync(daemon, 1_000_000)
  v2("durable sync", reply)
  check("durable projection after restart", texts(reply).includes("SUMMARY-OF-TURNS") && ids(reply).length < 12, {
    texts: texts(reply),
    keep: ids(reply).length,
  })
  const state = await status(daemon)
  v2("status", state)
  check("status reports a block", state.blocks >= 1, state)
  check("status reports one commit", state.commit_rev >= 1, state)

  // 4. Divergence: the host lost rows (revert, manual compaction). The daemon
  //    must start a fresh epoch instead of failing every request.
  const shrunk = await sync(daemon, 1_000_000, all.slice(0, 5))
  v2("shrink sync", shrunk)
  check("shrink is absorbed", shrunk.ok === true, shrunk)
  check("shrink resets the projection", ids(shrunk).length === 5 && texts(shrunk).length === 0, {
    ids: ids(shrunk),
    texts: texts(shrunk),
  })

  const grown = await sync(daemon, 1_000_000)
  v2("regrowth sync", grown)
  check("regrowth after reset appends", ids(grown).length === 12 && texts(grown).length === 0, {
    ids: ids(grown).length,
    texts: texts(grown),
  })

  // 5. Bad input must be a typed reply, not a crash.
  const bad = await sync(daemon, 1_000_000, [{ text: "no id" }])
  v2("bad row", bad)
  check("row without id is refused", bad.ok === false && typeof bad.error?.code === "string", bad)
  const after = await status(daemon)
  check("daemon survives bad input", after.ok === true, after)
  await daemon.stop()
}

console.log(failures === 0 ? "PASS" : `FAILURES: ${failures}`)
process.exit(failures === 0 ? 0 : 1)
