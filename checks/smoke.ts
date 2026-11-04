/**
 * Smoke test for acp-oc2d. Drives the daemon exactly the way the plugin does:
 * one JSON request per stdin line, one JSON reply per stdout line.
 *
 * Run: bun checks/smoke.ts
 */
const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`

let failures = 0
function check(name: string, condition: boolean, detail?: unknown) {
  if (condition) {
    console.log(`ok   ${name}`)
    return
  }
  failures += 1
  console.log(`FAIL ${name}`, detail === undefined ? "" : JSON.stringify(detail).slice(0, 400))
}

class Daemon {
  private process: ReturnType<typeof Bun.spawn>
  private buffer = ""
  private ready: string[] = []
  private waiters: ((line: string) => void)[] = []

  constructor(stateDir: string) {
    this.process = Bun.spawn([BIN, stateDir], { stdin: "pipe", stdout: "pipe", stderr: "inherit" })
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
    const resolve = this.waiters.shift()
    if (resolve) resolve(line)
    else this.ready.push(line)
  }

  private nextLine(): Promise<string> {
    const line = this.ready.shift()
    if (line !== undefined) return Promise.resolve(line)
    return new Promise((resolve) => this.waiters.push(resolve))
  }

  async send(request: unknown): Promise<any> {
    this.process.stdin.write(`${JSON.stringify(request)}\n`)
    await this.process.stdin.flush()
    const line = await Promise.race([
      this.nextLine(),
      new Promise<string>((_, reject) => setTimeout(() => reject(new Error("daemon timeout")), 10_000)),
    ])
    return JSON.parse(line)
  }

  stop() {
    this.process.kill()
  }
}

function rows(count: number) {
  const out = []
  for (let i = 0; i < count; i += 1) {
    const type = i % 2 === 0 ? "user" : "assistant"
    const text = `turn ${i}: ${"detail ".repeat(28)}`
    out.push({
      id: `msg_${String(i).padStart(5, "0")}`,
      type,
      raw: type === "assistant" ? { type, content: [{ type: "text", text }] } : { type, text },
    })
  }
  return out
}

const dir = `/tmp/work/acp-oc2-smoke-${process.pid}`
const session = "ses_smoke"
const all = rows(12)

/** The projection's message ids, in the order the shim would send them. */
const ids = (reply: any): string[] =>
  (reply.projection ?? []).filter((entry: any) => entry.kind === "message").map((entry: any) => String(entry.id))
/** The projection's summary texts, in order. */
const texts = (reply: any): string[] =>
  (reply.projection ?? []).filter((entry: any) => entry.kind === "summary").map((entry: any) => String(entry.text))

// 1. Cold start, generous window: nothing is due.
{
  const daemon = new Daemon(dir)
  const reply = await daemon.send({ op: "sync", session, limit: 1_000_000, rows: all })
  check("cold sync ok", reply.op === "ok", reply)
  check("cold sync keeps everything", reply.drop.length === 0 && reply.keep.length === 12, reply)
  check(
    "cold projection is every row in order",
    ids(reply).join(",") === all.map((row: any) => row.id).join(",") && texts(reply).length === 0,
    { ids: ids(reply), texts: texts(reply) },
  )
  daemon.stop()
}

// 2. Restart, tight window: a fold is due and the prompt comes from the daemon.
let foldID = 0
{
  const daemon = new Daemon(dir)
  const reply = await daemon.send({ op: "sync", session, limit: 40, rows: all })
  check("tight sync ok", reply.op === "ok", reply)
  check("restart recovered the journal", reply.keep.length === 12 && reply.drop.length === 0, reply)
  check("tight sync proposes a fold", reply.fold && typeof reply.fold.prompt === "string", reply.fold)
  check("prompt quotes the transcript", (reply.fold?.prompt ?? "").includes("turn 0"), (reply.fold?.prompt ?? "").slice(0, 200))
  foldID = reply.fold?.id ?? 0

  const committed = await daemon.send({ op: "commit", session, fold: foldID, summary: "SUMMARY-OF-TURNS" })
  check("commit ok", committed.op === "ok", committed)
  check("commit drops the folded prefix", committed.drop.length > 0 && committed.keep.length > 0, {
    keep: committed.keep.length,
    drop: committed.drop.length,
  })
  check("folded prefix is the oldest rows", committed.drop[0] === "msg_00000", committed.drop)
  check(
    "the summary stands where its rows stood",
    committed.projection?.[0]?.kind === "summary" && texts(committed)[0] === "SUMMARY-OF-TURNS",
    committed.projection?.slice(0, 2),
  )
  check(
    "the rows after the summary are the ones it did not cover",
    ids(committed)[0] === `msg_${String(12 - ids(committed).length).padStart(5, "0")}`,
    ids(committed),
  )
  check("no second fold is proposed at once", committed.fold === null || committed.fold === undefined, committed.fold)
  daemon.stop()
}

// 3. Restart again: the committed fold is durable, and re-proposing the same
//    summary is not a new fold.
{
  const daemon = new Daemon(dir)
  const reply = await daemon.send({ op: "sync", session, limit: 1_000_000, rows: all })
  check(
    "durable projection after restart",
    texts(reply).includes("SUMMARY-OF-TURNS") && reply.drop.length > 0,
    { texts: texts(reply), drop: reply.drop.length },
  )
  const status = await daemon.send({ op: "status", session, limit: 1_000_000 })
  check("status reports a block", status.blocks >= 1, status)
  check("status reports one commit", status.commit_rev >= 1, status)

  // 4. Divergence: the host lost rows (revert, manual compaction). The daemon
  //    must start a fresh epoch instead of failing every request.
  const shrunk = await daemon.send({ op: "sync", session, limit: 1_000_000, rows: all.slice(0, 5) })
  check("shrink is absorbed", shrunk.op === "ok", shrunk)
  check("shrink resets the projection", shrunk.drop.length === 0 && shrunk.keep.length === 5, shrunk)
  check("shrink drops the old summary", texts(shrunk).length === 0, texts(shrunk))

  const grown = await daemon.send({ op: "sync", session, limit: 1_000_000, rows: all })
  check("regrowth after reset appends", grown.keep.length === 12 && grown.drop.length === 0, grown)

  // 5. Bad input must be a reply, not a crash.
  const bad = await daemon.send({ op: "sync", session, limit: 1_000_000, rows: [{ text: "no id" }] })
  check("row without id is refused", bad.op === "error", bad)
  const after = await daemon.send({ op: "status", session, limit: 1_000_000 })
  check("daemon survives bad input", after.op === "ok", after)
  daemon.stop()
}

console.log(failures === 0 ? "PASS" : `FAILURES: ${failures}`)
process.exit(failures === 0 ? 0 : 1)
