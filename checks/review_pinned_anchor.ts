// Where a summary stands in a projection.
//
// Run: bun checks/review_pinned_anchor.ts
//
// A projection is ordered, so a summary has to be pinned to the row it replaced:
// its `at` is the row whose arrival index it takes, that row is one of its own
// covers, and it is the first of them. Two summaries may share an anchor when
// their rows were adjacent — a summary anchored on the first row it covers can
// sit behind the row that stands for another block — so the rule is that anchors
// never go backwards, not that they strictly climb.
//
// The equal-anchor case is the one a `<=` comparison would refuse, and refusing
// it drops the whole projection and sends every row the daemon meant to leave
// out. The control below mutates this tree's own comparison to `<=` and shows
// that the same request is then refused, so the claim is tested against the
// predicate it replaces rather than against a hand-written stand-in.

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { applyProjection } from "../plugin/projection"
import { daemonArgv } from "./daemon-args.ts"

const dir = mkdtempSync(join(tmpdir(), "acp-pinned-anchor-"))
const FILLER = "lorem ipsum dolor sit amet "

let failures = 0
let checks = 0

function check(name: string, ok: boolean, detail = ""): void {
  checks += 1
  if (ok) {
    console.log(`ok   ${name}${detail ? `  ${detail}` : ""}`)
  } else {
    failures += 1
    console.log(`FAIL ${name} ${detail}`)
  }
}

let proc: any = null
let buffer = ""
// The bound every call is held to. A request with no reply inside it fails and
// names the verb and what was outstanding, so the report says what happened.
const CALL_TIMEOUT_MS = 10_000

interface Waiter {
  readonly verb: string
  settle(reply: any): void
  fail(error: Error): void
  done: boolean
}

// Bumped when the child that owns this `waiting` list is replaced, so the old
// reader cannot settle or fail the replacement's waiters.
let generation = 0
let waiting: Waiter[] = []

// A call that is never answered fails inside a bound rather than hanging: a dead
// or replaced daemon must read as a failure, not as a slow suite. A closed stdin
// rejects immediately with EPIPE, so that case never looks like a timeout.
function verbOf(request: unknown): string {
  const wire = request as Record<string, unknown> | null | undefined
  if (typeof wire?.verb === "string") return wire.verb
  if (typeof wire?.op === "string") return wire.op
  return "request"
}

function park(verb: string, resolve: (value: any) => void, reject: (error: Error) => void): void {
  const waiter: Waiter = {
    verb,
    done: false,
    settle(reply: any) {
      if (waiter.done) return
      waiter.done = true
      clearTimeout(timer)
      const at = waiting.indexOf(waiter)
      if (at >= 0) waiting.splice(at, 1)
      resolve(reply)
    },
    fail(error: Error) {
      if (waiter.done) return
      waiter.done = true
      clearTimeout(timer)
      const at = waiting.indexOf(waiter)
      if (at >= 0) waiting.splice(at, 1)
      reject(error)
    },
  }
  const timer = setTimeout(() => {
    waiter.fail(new Error(`the daemon did not answer ${verb} within ${CALL_TIMEOUT_MS}ms; ${waiting.length} call(s) outstanding and no reply line arrived`))
  }, CALL_TIMEOUT_MS)
  waiting.push(waiter)
}

function deliver(reply: any, at: number): void {
  if (at !== generation) return
  const next = waiting.shift()
  if (next) next.settle(reply)
}

function drain(reason: string): void {
  const parked = waiting.splice(0, waiting.length)
  for (const waiter of parked) {
    waiter.fail(new Error(`${reason} before answering ${waiter.verb}; ${parked.length} call(s) were outstanding`))
  }
}

const decoder = new TextDecoder()

function start(): void {
  const child = Bun.spawn(daemonArgv(dir), { stdin: "pipe", stdout: "pipe", stderr: "inherit" })
  buffer = ""
  drain("the daemon was replaced before this call was answered")
  generation += 1
  waiting = []
  const reader = child.stdout.getReader()
  const pump = async (): Promise<void> => {
  const myGeneration = generation
    for (;;) {
      const { done, value } = await reader.read()
      if (done) {
        if (myGeneration === generation) drain("the daemon closed its stdout")
        return
      }
      buffer += decoder.decode(value, { stream: true })
      for (;;) {
        const at = buffer.indexOf("\n")
        if (at < 0) break
        const line = buffer.slice(0, at)
        buffer = buffer.slice(at + 1)
        if (line.trim().length === 0) continue
        const reply = JSON.parse(line)
        deliver(reply, myGeneration)
      }
    }
  }
  void pump()
  proc = child
}

function call(request: unknown): Promise<any> {
  return new Promise((resolve, reject) => {
    park(verbOf(request), resolve, reject)
    proc.stdin.write(`${JSON.stringify(request)}\n`)
    proc.stdin.flush?.()
  })
}

const row = (i: number) => ({
  id: `msg_${String(i).padStart(3, "0")}`,
  type: "user",
  raw: { type: "user", text: `message ${i} ${FILLER.repeat(6)}` },
})
const rows = (n: number) => Array.from({ length: n }, (_, i) => row(i))
const sized = (tokens: number) => "s ".repeat(Math.max(1, tokens)).slice(0, Math.max(4, tokens * 4))
const summariesOf = (reply: any): any[] =>
  (Array.isArray(reply?.projection) ? reply.projection : []).filter((e: any) => e?.kind === "summary")
const rowOf = (id: string): number => Number(String(id).replace(/^msg_/, ""))

// ------------------------------------------------- 1. the daemon pins each summary
start()
const LIMIT = 300
const session = "ses_pinned_anchor"
const source = rows(30)
let reply = await call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: source })
for (let step = 0; step < 40 && summariesOf(reply).length < 2; step += 1) {
  if (!reply.fold) {
    // A second block needs rows that are not already behind the first one, and it
    // needs enough of them to fill the window again: one row is well under the
    // ceiling the first summary left behind.
    for (let extra = 0; extra < 4; extra += 1) source.push(row(source.length))
    reply = await call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: source })
    if (!reply.fold) continue
  }
  const bound = Number(reply.fold.bound_tokens ?? 20)
  const committed = await call({
    version: 2,
    verb: "commit",
    session,
    fold: reply.fold.token,
    summary: sized(Math.min(bound, 20)),
  })
  if (committed.ok !== true) break
  reply = committed
  if (summariesOf(reply).length < 2) {
    for (let extra = 0; extra < 4; extra += 1) source.push(row(source.length))
    reply = await call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: source })
  }
}

const projection: any[] = Array.isArray(reply.projection) ? reply.projection : []
check(
  "the wire carries an ordered projection",
  Array.isArray(reply.projection),
  Array.isArray(reply.projection) ? `entries=${reply.projection.length}` : "no projection field",
)
check(
  "and the turn that carried it is a v2 reply, not the v1 envelope",
  reply.version === 2 && reply.ok === true && reply.op === undefined,
  JSON.stringify({ version: reply.version, ok: reply.ok, op: reply.op }),
)
const summaries = summariesOf(reply)
// A summary the plugin builds carries `content`; a row it passes through carries
// whatever the host sent. One reader for both is what lets the claims below name
// a summary by its text.
const body = (message: any): string =>
  String(((message?.parts ?? message?.content ?? []) as any[]).map((part: any) => part?.text ?? "").join(""))
check("two blocks project two summaries", summaries.length >= 2, `summaries=${summaries.length}`)
check(
  "each summary is anchored on the first row it covers",
  summaries.every((entry) => entry.at === String((entry.covers ?? [])[0])),
  summaries.map((entry) => `${entry.at}<-${entry.covers?.[0]}`).join(" "),
)
check(
  "and its anchor is one of its own covers",
  summaries.every((entry) => (entry.covers ?? []).map(String).includes(String(entry.at))),
  summaries.map((entry) => String(entry.at)).join(","),
)
check(
  "the summaries climb through the projection",
  summaries.every((entry, i) => i === 0 || rowOf(entry.at) > rowOf(summaries[i - 1].at)),
  summaries.map((entry) => rowOf(entry.at)).join(","),
)
const messageIds: string[] = (reply.projection ?? [])
  .filter((entry: any) => entry?.kind === "message")
  .map((entry: any) => String(entry.id))
check(
  "and the rows they did not cover keep their order",
  messageIds.every((id, i) => i === 0 || rowOf(id) > rowOf(messageIds[i - 1])),
  messageIds.join(","),
)

// ------------------------------------- 2. the plugin puts them back where they stood
const input = source.map((entry) => ({
  // The id is what the plugin names a row by, and it reads it at the top level —
  // a fixture that buried it under `info` would hand the plugin a request of
  // unnamed rows and every anchor would fail to resolve.
  id: entry.id,
  info: { role: "user" },
  parts: [{ type: "text", text: entry.raw.text }],
}))
const materialised = applyProjection(input as any[], projection as any[]) as any[]
check(
  "the projection materialises instead of being refused",
  Array.isArray(materialised) && materialised.length > 0 && materialised.length < source.length,
  `messages=${Array.isArray(materialised) ? materialised.length : "none"} rows=${source.length}`,
)
// A summary the plugin builds carries `content`, not `parts`; a row it passes
// through carries whatever the host sent. Reading one field would see the
// summaries as empty strings and count none of them.
const texts = materialised.map((message: any) =>
  String((message.parts ?? []).map((part: any) => part.text ?? "").join("") || message.content?.map?.((part: any) => part?.text ?? "").join("") || ""),
)
const summaryTexts = summaries.map((entry: any) => String(entry.text))
const summarySlots = materialised
  .map((message: any, index: number) => (summaryTexts.includes(body(message)) ? index : -1))
  .filter((index: number) => index >= 0)
// The entry's index in the projection is the position it must occupy in the
// request: every entry before it produces exactly one message (each row here is
// named, so none is carried as an unnamed extra), which makes this the sharpest
// form of "it stood where its rows stood" — a summary hoisted to the head or
// appended at the tail lands on a different number.
const summaryPositions = projection
  .map((entry: any, index: number) => ({ entry, index }))
  .filter(({ entry }: any) => entry.kind === "summary")
  .map(({ index }: any) => index)
check(
  "each summary lands at its anchor, not at the head or the tail",
  summarySlots.length === summaries.length &&
    summarySlots.length === summaryPositions.length &&
    summarySlots.every((slot: number, i: number) => slot === summaryPositions[i]),
  `slots=${summarySlots.join(",")} expected=${summaryPositions.join(",")}`,
)
check(
  "and the surviving rows keep their original order around them",
  texts.every((text: string, index: number) => {
    const match = /^message (\d+)/.exec(text)
    if (!match) return true
    for (const later of texts.slice(index + 1)) {
      const other = /^message (\d+)/.exec(later)
      if (other && Number(other[1]) < Number(match[1])) return false
    }
    return true
  }),
  texts.slice(0, 6).join(" | ").slice(0, 160),
)

// --------------------------------- 3. equal anchors are legal, and a descent is not
// The rows the plugin is handed: an id at the top level is what it names a row
// by, and `parts` is what it reads the text from.
const plain = (i: number) => ({
  id: `msg_${String(i).padStart(3, "0")}`,
  info: { role: "user" },
  parts: [{ type: "text", text: `plain ${i}` }],
})
const plainRows = [0, 1, 2, 3, 4, 5].map(plain)
const equal = [
  { kind: "message", id: "msg_000" },
  { kind: "summary", block: 1, at: "msg_001", covers: ["msg_001", "msg_002"], text: "FIRST" },
  { kind: "summary", block: 2, at: "msg_002", covers: ["msg_002", "msg_003"], text: "SECOND" },
  { kind: "message", id: "msg_004" },
]
// Two summaries whose rows end and start at the same arrival index: the second
// is anchored on the row behind the first, which is the case `<=` refuses.
const crowded = [
  { kind: "message", id: "msg_000" },
  { kind: "summary", block: 1, at: "msg_001", covers: ["msg_001"], text: "FIRST" },
  { kind: "summary", block: 2, at: "msg_002", covers: ["msg_002"], text: "SECOND" },
  { kind: "message", id: "msg_003" },
]
const clamped = [
  { kind: "summary", block: 1, at: "msg_001", covers: ["msg_001", "msg_002"], text: "FIRST" },
  { kind: "summary", block: 2, at: "msg_001", covers: ["msg_001", "msg_003"], text: "SECOND" },
  { kind: "message", id: "msg_004" },
]

const pinned = [
  { kind: "message", id: "msg_000" },
  { kind: "message", id: "msg_001" },
  { kind: "summary", block: 3, at: "msg_001", covers: ["msg_001", "msg_002"], text: "PINNED" },
  { kind: "message", id: "msg_003" },
]

const accepted = applyProjection(plainRows as any[], equal as any[]) as any[]
check(
  "two summaries anchored on adjacent rows are both placed",
  accepted.filter((message: any) => /^(FIRST|SECOND)$/.test(body(message))).length === 2,
  accepted.map(body).join(","),
)
const crowdedOut = applyProjection(plainRows as any[], crowded as any[]) as any[]
check(
  "a summary anchored behind the previous one is refused only on a descent",
  crowdedOut.filter((message: any) => /^(FIRST|SECOND)$/.test(body(message))).length === 2,
  crowdedOut.map(body).join(","),
)
const sameAnchor = applyProjection(plainRows as any[], clamped as any[]) as any[]
check(
  "two summaries on one anchor are placed in their own order",
  sameAnchor
    .map(body)
    .filter((text: string) => /^(FIRST|SECOND)$/.test(text))
    .join(",") === "FIRST,SECOND",
  sameAnchor.map(body).join(","),
)
// The literal row-then-summary case: the row the summary stands at is also
// carried, so the two entries share one arrival index. This is the shape a
// summary-summary pair does not discriminate — a `<=` comparison drops it while
// `<` places both — and it is the one the user asked for: the pinned row stays in
// the request, immediately in front of the summary that stands at it.
const pinnedOut = applyProjection(plainRows as any[], pinned as any[]) as any[]
const pinnedBody = pinnedOut.map(body)
check(
  "a retained row is followed by the summary pinned at that same row",
  JSON.stringify(pinnedBody) === JSON.stringify(["plain 0", "plain 1", "PINNED", "plain 3"]),
  pinnedBody.join(","),
)
check(
  "and the projection was applied rather than refused",
  JSON.stringify(pinnedOut) !== JSON.stringify(plainRows),
  `messages=${pinnedOut.length}`,
)

const descending = applyProjection(plainRows as any[], [...equal].reverse() as any[]) as any[]
check(
  "a projection whose anchors go backwards is refused whole",
  JSON.stringify(descending) === JSON.stringify(plainRows),
  `messages=${descending.length}`,
)

// ------------------------------ 4. control: the `<=` predicate refuses the same turn
const sourcePath = `${import.meta.dir}/../plugin/projection.ts`
const original = readFileSync(sourcePath, "utf8")
const comparison = "out[index].at < out[index - 1].at"
check(
  "the ordering comparison this control mutates is where it is expected",
  original.includes(comparison),
  comparison,
)
const mutated = original.split(comparison).join("out[index].at <= out[index - 1].at")
const controlPath = join(dir, "projection_strict.ts")
writeFileSync(controlPath, mutated)
// The renderer imports its text from the generated module beside it, so the copy
// needs that module too or the import fails before any claim runs.
writeFileSync(join(dir, "checkpoint-text.ts"), readFileSync(`${import.meta.dir}/../plugin/checkpoint-text.ts`, "utf8"))
const control = (await import(controlPath)) as { applyProjection: typeof applyProjection }
const controlled = control.applyProjection(plainRows as any[], clamped as any[]) as any[]
check(
  "the committed predicate would drop that projection and send every row raw",
  controlled.filter((message: any) => /^(FIRST|SECOND)$/.test(body(message))).length === 0 &&
    JSON.stringify(controlled) === JSON.stringify(plainRows),
  `messages=${controlled.length}`,
)

proc?.kill()
rmSync(dir, { recursive: true, force: true })

if (failures > 0) {
  console.log(`FAIL (${failures} of ${checks})`)
  process.exit(1)
}
console.log(`PASS ${checks} claims`)
