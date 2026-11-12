// Row-model oracle for `project/src/rows.rs`.
//
// Run: bun checks/rows.ts
//
// Two things are checked here, and neither is internal state:
//
//   * Rendering. Every fixture row declares the text the daemon has always
//     produced for it (`expect.render` in `fixtures/oc2-v2/rows.json`, written
//     out from the pre-model renderer). A fold prompt carries the rows it would
//     cover whole, so `fold.prompt` is where the daemon's rendering is
//     observable; each block is compared byte for byte with the declaration.
//   * Payload omission. A row only becomes a withholdable payload when it
//     carries tool output, so the rows this check reads off a reply as withheld
//     must only ever name rows the fixtures declare `carries: true`. Protocol v2
//     removed the v1 `withheld` object from the reply (PROTOCOL-V2.md:89-92), so
//     the rows are derived from the reply's own lists — absent from the
//     projection, not in `keep`, named in `drop` — by `withheldIds` below.
//
// Classification itself (kind, settled, opaque-never-foldable, split halves) is
// not on the wire and is asserted in `project/src/rows.rs` tests over the same
// corpus; this file asserts what a host can see.

import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { FileSink } from "bun"
import { daemonArgv } from "./daemon-args.ts"
import { policyFile } from "./policy.ts"

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const FIXTURES = (await Bun.file(`${import.meta.dir}/fixtures/oc2-v2/rows.json`).json()) as {
  fixtures: Array<{
    name: string
    rows: Array<{ id: string; type: string; raw: Record<string, unknown>; expect: Expect }>
  }>
}

type Expect = {
  class: string
  settled: boolean
  foldable: boolean
  carries: boolean
  render?: string
}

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
  private stdin: FileSink
  private buffer = ""
  private ready: string[] = []
  private waiters: ((line: string) => void)[] = []

  constructor(stateDir: string) {
    const child = Bun.spawn(daemonArgv(stateDir, [], policyFile()), { stdin: "pipe", stdout: "pipe", stderr: "inherit" })
    this.process = child
    this.stdin = child.stdin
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
    this.stdin.write(`${JSON.stringify(request)}\n`)
    await this.stdin.flush()
    const line = await Promise.race([
      this.nextLine(),
      new Promise<string>((_, reject) => setTimeout(() => reject(new Error("daemon timeout")), 10_000)),
    ])
    return JSON.parse(line)
  }

  // A state dir is locked for as long as the daemon that owns it is alive, and
  // `kill` only asks. Without waiting for the exit, the next fixture's daemon is
  // spawned into a dir the previous one still holds: it refuses to start
  // (state_dir_locked), the first write goes nowhere (EPIPE) and the send reads
  // as a ten-second daemon timeout instead of the shape it was meant to observe.
  async stop(): Promise<void> {
    this.process.kill()
    await this.process.exited
  }
}

type Block = { id: string; label: string; text: string }

// The rows a v2 reply names as part of the projection: message entries and the
// coverage of every summary block. A withheld row appears in neither.
function shownIds(reply: any): Set<string> {
  const shown = new Set<string>()
  for (const entry of reply?.projection ?? []) {
    if (entry.kind === "message") shown.add(String(entry.id))
    else if (entry.kind === "summary") for (const id of entry.covers ?? []) shown.add(String(id))
  }
  return shown
}

// A withheld row is absent from the projection, not in `keep`, and in `drop`.
// v2 publishes no `withheld` object (PROTOCOL-V2.md:89-92), so reading
// `reply.withheld?.ids ?? []` would turn the removed field into a silent empty
// list and make the assertions below vacuous.
function withheldIds(reply: any): string[] {
  const shown = shownIds(reply)
  return (reply?.drop ?? []).map(String).filter((id: string) => !shown.has(id))
}

/** The rows a fold would cover, as the prompt body spells them. */
function blocks(prompt: string): Block[] {
  const out: Block[] = []
  for (const part of prompt.split("\n### ").slice(1)) {
    const nl = part.indexOf("\n")
    const head = nl === -1 ? part : part.slice(0, nl)
    let text = nl === -1 ? "" : part.slice(nl + 1)
    if (text.endsWith("\n")) text = text.slice(0, -1)
    const match = /^(.*) \(([^)]*)\)$/.exec(head)
    out.push({ id: match ? match[1] : head, label: match ? match[2] : "", text })
  }
  return out
}

// A fold must cover at least two rows (`model::Policy { min_covered: 2 }`), so a
// fixture of one row can never be proposed on its own; two plain anchors keep the
// fixture rows inside a coverable span. A row that carries tool output is also the
// first thing the omission pass takes when the window overflows, which would hide
// it from the prompt, so a bulky payload (`SINK`) stands in front of the fixture
// and is withheld instead.
const ANCHORS = [1, 2].map((n) => ({
  id: `msg_anchor_${n}`,
  type: "user",
  raw: { type: "user", text: `end of the sample ${n}`, time: 0 },
}))
const FILLER = Array.from({ length: 6 }, (_, i) => ({
  id: `msg_filler_${i}`,
  type: "user",
  // Enlarged from `.repeat(60)`: inside the pressure band a fold has to replace at
  // least PRESSURE_FLOOR_TOKENS (1024, project/src/main.rs:118), so the material
  // behind the sink must be worth more than that before any leaf can be proposed.
  raw: { type: "user", text: `filler ${i} `.repeat(180), time: 0 },
}))
const SINK = {
  id: "msg_sink",
  type: "assistant",
  raw: {
    type: "assistant",
    agent: "build",
    model: {},
    time: 0,
    content: [
      {
        type: "tool",
        id: "call_sink",
        name: "read",
        state: { status: "completed", input: {}, content: [{ type: "text", text: "s".repeat(4_000) }] },
        time: 0,
      },
    ],
  },
}

type Session = { name: string; limit: number; blocks: Block[]; withheld: string[] }

async function capture(): Promise<Session[]> {
  const dir = mkdtempSync(join(tmpdir(), "acp-rows-"))
  const sessions: Session[] = []
  try {
    for (const fixture of FIXTURES.fixtures) {
      // One daemon per fixture: a withheld row stays withheld for the life of the
      // host, so attempts cannot share one.
      const daemon = new Daemon(dir)
      try {
        const wire = [SINK, ...fixture.rows, ...FILLER, ...ANCHORS].map((row) => ({ id: row.id, type: row.type, raw: row.raw }))
        const session = `ses_rows_${fixture.name}`
        // 1. Roomy: the whole projection fits, nothing is withheld, no fold.
        const roomy = await daemon.send({ version: 2, verb: "sync", session, target_tokens: 1_000_000, deficit: 0, rows: wire })
        const total = Number(roomy?.tokens ?? 0)
        // 2. Overflow: the payload row is withheld instead of the fixture rows.
        const sink = await daemon.send({ version: 2, verb: "sync", session, target_tokens: Math.max(2, Math.floor(total / 2)), deficit: 0, rows: wire })
        const after = Number(sink?.tokens ?? total)
        // 3. At the post-omission size the projection is over its own ceiling but
        //    inside the window, which is where a leaf is proposed.
        let limit = 0
        let got: Block[] = []
        let withheld: string[] = withheldIds(sink)
        // A fold is proposed where the projection is over the target while its size
        // is already fixed by the omission pass, i.e. at targets at or below the
        // post-omission size. The upward probes stay for the case where nothing is
        // withheld; the downward ones are what find the band today.
        const candidates = [
          after,
          after + 1,
          Math.ceil(after * 1.1),
          Math.max(2, after - 1),
          Math.max(2, Math.floor(after * 0.9)),
          Math.max(2, Math.floor(after * 0.75)),
        ]
        for (const candidate of candidates) {
          const attempt = await daemon.send({ version: 2, verb: "sync", session, target_tokens: Math.max(2, candidate), deficit: 0, rows: wire })
          if (process.env.ROWS_DEBUG) {
            console.log(
              "debug",
              fixture.name,
              String(
                JSON.stringify({
                  total,
                  after,
                  candidate,
                  tokens: attempt?.tokens,
                  state: attempt?.state,
                  withheld: withheldIds(attempt),
                  fold: attempt?.fold ? attempt.fold.token : null,
                  blocks: attempt?.fold?.prompt ? blocks(String(attempt.fold.prompt)).map((b) => b.id) : [],
                }),
              ).slice(0, 300),
            )
          }
          if (attempt?.fold?.prompt) {
            limit = candidate
            got = blocks(String(attempt.fold.prompt))
            withheld = withheldIds(attempt)
            break
          }
        }
        sessions.push({ name: fixture.name, limit, blocks: got, withheld })
      } finally {
        await daemon.stop()
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  return sessions
}

const first = await capture()

// The shape guard for the whole file. v1 answered `{ op: "ok", withheld: {...} }`
// with no `version`; v2 answers `version`, `ok` and the `projection`/`keep`/`drop`
// lists. A daemon that regressed to the v1 envelope — or one that answered `{}` to
// everything — fails here instead of leaving every derivation below reading fields
// that are not there.
{
  const dir = mkdtempSync(join(tmpdir(), "acp-rows-shape-"))
  const daemon = new Daemon(dir)
  try {
    const reply = await daemon.send({
      version: 2,
      verb: "sync",
      session: "ses_rows_shape",
      target_tokens: 1_000_000,
      deficit: 0,
      rows: [SINK, ...ANCHORS].map((row) => ({ id: row.id, type: row.type, raw: row.raw })),
    })
    check(
      "the daemon answers a v2 sync reply, not the v1 envelope",
      reply.version === 2 &&
        reply.ok === true &&
        reply.op === undefined &&
        Array.isArray(reply.projection) &&
        Array.isArray(reply.keep) &&
        Array.isArray(reply.drop),
      JSON.stringify({ version: reply.version, ok: reply.ok, op: reply.op, keys: Object.keys(reply ?? {}) }),
    )
  } finally {
    await daemon.stop()
    rmSync(dir, { recursive: true, force: true })
  }
}

// Every row whose rendering is declared and whose shape a fold may cover has to
// appear with exactly the text the pre-model renderer produced.
let compared = 0
for (const fixture of FIXTURES.fixtures) {
  const session = first.find((entry) => entry.name === fixture.name)
  const seen = new Map(session?.blocks.map((block) => [block.id, block]) ?? [])
  for (const row of fixture.rows) {
    const expect = row.expect
    const observable = expect.settled && expect.foldable && expect.render !== undefined && row.id !== ""
    if (!observable) continue
    const block = seen.get(row.id)
    check(`fixture ${fixture.name} renders ${row.id} in the fold prompt`, block !== undefined, {
      window: session?.limit,
      blocks: [...seen.keys()],
    })
    if (block === undefined) continue
    const label = typeof row.raw.type === "string" ? String(row.raw.type) : "message"
    check(`fixture ${fixture.name} names ${row.id} as ${label}`, block.label === label, { label: block.label })
    check(`fixture ${fixture.name} renders ${row.id} as before`, block.text === expect.render, {
      expected: expect.render,
      actual: block.text,
    })
    compared += 1
  }
}
check("the corpus exercised the renderer", compared >= 15, { compared })

// Negative control: a row whose tool part is still `streaming` or `running` is
// unsettled — the host has not written its result yet — so the planner may never
// put it inside a fold. The fixtures that hold one must show it in no block at
// any window the check tried, while `tool-completed` shows the settled twin.
for (const name of ["tool-streaming", "tool-running"]) {
  const fixture = FIXTURES.fixtures.find((entry) => entry.name === name)
  const session = first.find((entry) => entry.name === name)
  const unsettled = (fixture?.rows ?? []).filter((row) => !row.expect.settled)
  check(`${name} has an unsettled row to test`, unsettled.length > 0, { name })
  // The control is only meaningful if that session still proposed a fold: the
  // window must be one where a span exists and the unsettled row is kept out of it.
  check(`${name} still proposed a fold`, (session?.blocks ?? []).length > 0, {
    blocks: (session?.blocks ?? []).map((block) => block.id),
  })
  for (const row of unsettled) {
    check(`${name} leaves ${row.id} out of every fold span`, !(session?.blocks ?? []).some((block) => block.id === row.id), {
      blocks: (session?.blocks ?? []).map((block) => block.id),
    })
  }
}

// Payload omission names only rows that carry tool output — or the row a
// carrying row is paired with. The daemon withholds a whole exchange under the
// name of its first row, so a split call row appears in `withheld.ids` when its
// result row is the one being withheld.
const carrying = new Set<string>()
for (const fixture of FIXTURES.fixtures) {
  for (const row of fixture.rows) if (row.expect.carries) carrying.add(row.id)
}
const paired = new Set<string>()
for (const fixture of FIXTURES.fixtures) {
  const carriedResults = new Set<string>()
  for (const row of fixture.rows) {
    if (!row.expect.carries) continue
    for (const part of (row.raw.content as any[]) ?? []) {
      if (part?.type === "tool-result" && typeof part.id === "string") carriedResults.add(part.id)
    }
  }
  for (const row of fixture.rows) {
    for (const part of (row.raw.content as any[]) ?? []) {
      if (part?.type === "tool-call" && carriedResults.has(String(part.id))) paired.add(row.id)
    }
  }
}
const withheld = first.flatMap((session) => session.withheld)
const stray = withheld.filter((id) => id !== SINK.id && !carrying.has(id) && !paired.has(id))
check("a withheld row always carries tool output", stray.length === 0, { stray, paired: [...paired] })
check("payload omission was observed at least once", withheld.length > 0, { withheld })

// The sink is an assistant row with a `tool` part, the shape OC2 actually stores.
// If the recogniser stops reading embedded tool parts, it stops being a payload
// and this is the first thing that notices.
const folded = first.filter((session) => session.limit > 0)
const sunk = folded.filter((session) => session.withheld.includes(SINK.id))
// A fixture whose own rows already carry tool parts sinks those instead of the
// sink: the omission pass takes the largest payload in the request, and those
// fixtures were built to be the payload. For every other fixture the sink is the
// only payload there is, so it must be the row that gets withheld — that is the
// property this case exists for, and it still reddens if the recogniser stops
// reading an embedded tool part out of an assistant row.
// A fixture whose own rows carry tool output sinks those instead of the sink: the
// omission pass takes a payload, and those fixtures were built to be one. For every
// other fixture the sink is the only embedded tool part in the request, so it must
// be the row withheld whenever a fold is proposed — that is the property this case
// exists for, and it still reddens if the recogniser stops reading a tool part out
// of an assistant row.
const selfPayload = new Set(
  FIXTURES.fixtures.filter((fixture) => fixture.rows.some((row) => row.expect?.carries === true)).map((fixture) => fixture.name),
)
const omitted = folded.filter((session) => selfPayload.has(session.name) || session.withheld.includes(SINK.id))
check("an embedded tool part is omitted as payload", folded.length > 0 && omitted.length === folded.length, {
  folded: folded.length,
  sunk: sunk.length,
  missing: folded.filter((session) => !omitted.includes(session)).map((session) => session.name),
  selfPayload: [...selfPayload],
})

// The same rows, the same window, the same bytes: twice.
const second = await capture()
check("classification and rendering are stable across two runs", JSON.stringify(first) === JSON.stringify(second), {
  first: first.map((session) => session.limit),
  second: second.map((session) => session.limit),
})

console.log(failures === 0 ? `ok   ${compared} rows rendered as before` : `FAIL rows: ${failures} failure(s)`)
process.exit(failures === 0 ? 0 : 1)
