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
//     carries tool output, so `withheld.ids` must only ever name rows the
//     fixtures declare `carries: true`.
//
// Classification itself (kind, settled, opaque-never-foldable, split halves) is
// not on the wire and is asserted in `project/src/rows.rs` tests over the same
// corpus; this file asserts what a host can see.

import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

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

type Block = { id: string; label: string; text: string }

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
  raw: { type: "user", text: `filler ${i} `.repeat(20), time: 0 },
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
        const roomy = await daemon.send({ op: "sync", session, limit: 1_000_000, rows: wire })
        const total = Number(roomy?.tokens ?? 0)
        // 2. Overflow: the payload row is withheld instead of the fixture rows.
        const sink = await daemon.send({ op: "sync", session, limit: Math.max(2, Math.floor(total / 2)), rows: wire })
        const after = Number(sink?.tokens ?? total)
        // 3. At the post-omission size the projection is over its own ceiling but
        //    inside the window, which is where a leaf is proposed.
        let limit = 0
        let got: Block[] = []
        let withheld: string[] = (sink?.withheld?.ids ?? []).map(String)
        for (const candidate of [after, after + 1, Math.ceil(after * 1.1)]) {
          const attempt = await daemon.send({ op: "sync", session, limit: Math.max(2, candidate), rows: wire })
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
                  withheld: attempt?.withheld?.ids,
                  fold: attempt?.fold ? attempt.fold.id : null,
                  blocks: attempt?.fold?.prompt ? blocks(String(attempt.fold.prompt)).map((b) => b.id) : [],
                }),
              ).slice(0, 300),
            )
          }
          if (attempt?.fold?.prompt) {
            limit = candidate
            got = blocks(String(attempt.fold.prompt))
            withheld = (attempt.withheld?.ids ?? []).map(String)
            break
          }
        }
        sessions.push({ name: fixture.name, limit, blocks: got, withheld })
      } finally {
        daemon.stop()
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  return sessions
}

const first = await capture()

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
check("an embedded tool part is omitted as payload", folded.length > 0 && sunk.length === folded.length, {
  folded: folded.length,
  sunk: sunk.length,
  missing: folded.filter((session) => !session.withheld.includes(SINK.id)).map((session) => session.name),
})

// The same rows, the same window, the same bytes: twice.
const second = await capture()
check("classification and rendering are stable across two runs", JSON.stringify(first) === JSON.stringify(second), {
  first: first.map((session) => session.limit),
  second: second.map((session) => session.limit),
})

console.log(failures === 0 ? `ok   ${compared} rows rendered as before` : `FAIL rows: ${failures} failure(s)`)
process.exit(failures === 0 ? 0 : 1)
