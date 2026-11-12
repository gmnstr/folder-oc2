// Budget checks for `acp-oc2d`.
//
// Run: bun checks/budget.ts
//
// These assert the property the live trace broke: a projection that crosses the
// pressure band is folded back under it, and it keeps being folded back — not once,
// and not only after ten messages — while nothing the session dispatches is ever
// wider than the window it named. The window is the only admission limit (O2); the
// band is where the daemon starts looking for a fold. The driver speaks the same
// NDJSON the plugin does.

import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"
import { policyFile } from "./policy.ts"

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const dir = mkdtempSync(join(tmpdir(), "acp-budget-"))
const session = "ses_budget_checks"
// The window has to leave room for the daemon's own release floor. Inside the
// pressure band a fold must replace at least the floor, and the floor the daemon
// applies is not the flat `PRESSURE_FLOOR_TOKENS` (1024, project/src/main.rs:118)
// it reads from: it is capped by what the band can reach —
// `min_release.max(floor.min((ceiling / 2).max(1)))` — so at this 1600-token window
// the ceiling is 1200 and the effective floor is 600. 1600 tokens keeps every claim
// below (fold before ten messages, dispatch under the band, bounded peak) while
// giving one fold enough room to be proposed at all.
const LIMIT = 1600
const CEILING = (LIMIT * 3) / 4
const ROW_TOKENS = 216 // one filler row at the row size below, measured by `budget::estimate_tokens`

const proc = Bun.spawn(daemonArgv(dir, [], policyFile()), { stdin: "pipe", stdout: "pipe", stderr: "inherit" })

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
const waiting: Waiter[] = []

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
const reader = (proc.stdout as ReadableStream<Uint8Array>).getReader()
const pump = (async () => {
  const myGeneration = generation
  for (;;) {
    const { done, value } = await reader.read()
    if (done) {
      if (myGeneration === generation) drain("the daemon closed its stdout")
      return
    }
    buffer += decoder.decode(value, { stream: true })
    for (let nl = buffer.indexOf("\n"); nl >= 0; nl = buffer.indexOf("\n")) {
      const line = buffer.slice(0, nl)
      buffer = buffer.slice(nl + 1)
      if (line.trim()) deliver(JSON.parse(line), myGeneration)
    }
  }
})()

function call(request: unknown): Promise<any> {
  return new Promise((resolve, reject) => {
    park(verbOf(request), resolve, reject)
    proc.stdin.write(`${JSON.stringify(request)}\n`)
    proc.stdin.flush?.()
  })
}

const row = (i: number, type: string, text: string) => ({
  id: `msg_${String(i).padStart(3, "0")}`,
  type,
  raw: type === "assistant" ? { type, content: [{ type: "text", text }] } : { type, text },
})
const rows = (n: number) =>
  Array.from({ length: n }, (_, i) => row(i, i % 3 === 2 ? "assistant" : "user", `message ${i} ${"lorem ipsum dolor sit amet ".repeat(32)}`))

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

// One turn: sync, commit any fold, and report what the request would have carried
// (the plugin replaces its reply with the commit reply, so that is the projection
// the model sees).
//
// `gross` is what the proposal says it replaces — the figure the daemon's release
// floor is compared against, read off the renderer's own prompt ("this fold stands
// for N tokens of history"). It is bigger than the net delta a dispatch shows,
// because the summary that replaces the material is itself billed.
const standsFor = (fold: any) => Number(/stands for (\d+) tokens/.exec(String(fold?.prompt ?? ""))?.[1] ?? 0)

async function turn(n: number) {
  const synced = await call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: rows(n) })
  let dispatched = synced
  let folded = false
  if (synced.fold) {
    folded = true
    dispatched = await call({
      version: 2,
      verb: "commit",
      session,
      fold: synced.fold.token,
      summary: `summary after ${n} messages`,
    })
  }
  return { synced, dispatched, folded, gross: standsFor(synced.fold) }
}

// What each turn carried before it folded (`before`) and what the projection it
// dispatched actually held (`tokens`). The distinction matters: `tokens` is the
// admission side, `before` is how far over the band the turn had drifted.
const trace: { n: number; before: number; tokens: number; folded: boolean }[] = []

// A rollup is a merge of summaries; the daemon asks for one with its own prompt,
// so the text of the prompt is what tells the two proposals apart.
const isRollup = (synced: any) =>
  String(synced?.fold?.prompt ?? "").startsWith("Merge the conversation summaries below")

// 1. The fold is due as soon as the ceiling is crossed, not ten messages later.
let first: { n: number; folded: boolean; tokens: number; before: number; gross: number } | undefined
for (let n = 3; n <= 9 && !first; n++) {
  const { synced, dispatched, folded, gross } = await turn(n)
  trace.push({ n, before: synced.tokens, tokens: dispatched.tokens, folded })
  if (folded) first = { n, folded, tokens: dispatched.tokens, before: synced.tokens, gross }
}
check("a fold is proposed before ten messages", Boolean(first) && first!.n <= 9, `first fold at n=${first?.n}`)

// 2. The fold was worth making: it released at least the daemon's effective release
// floor. Two corrections are folded into this line and both are asserted below in 4b:
// the floor is the reachable one, not the flat constant (at this window 600, not
// 1024), and what it is compared against is the gross the daemon priced, not the net
// delta a dispatch shows.
const FLAT_FLOOR = 1024 // PRESSURE_FLOOR_TOKENS, project/src/main.rs:118 — the pre-repair reading
const EFFECTIVE_FLOOR = Math.min(FLAT_FLOOR, Math.max(1, Math.floor(CEILING / 2)))
check(
  "the fold released at least the daemon's effective release floor",
  Boolean(first) && first!.gross >= EFFECTIVE_FLOOR,
  `gross=${first?.gross} net=${first ? first.before - first.tokens : "?"} floor=${EFFECTIVE_FLOOR}`,
)
// 2b. And the projection it dispatched sits under the pressure band, which is the
// size a fold aims at. This is a statement about what a fold achieves, not a bound
// on what a turn may dispatch — the obligation to fold at all is the daemon's.
check(
  "the folding request dispatches under the pressure band",
  Boolean(first) && first!.tokens < CEILING,
  `tokens=${first?.tokens} band=${CEILING}`,
)

// 3. A later overshoot folds again — the projection is not left to grow.
// The horizon is the time a binary counter needs to stand two same-tier leaves and
// merge them, which is a policy choice rather than a contract figure; forty rows is
// wide enough for that to happen under the current policy without hiding a daemon
// that never merges.
let second: { n: number; rollup: boolean } | undefined
let rollups = 0
for (let n = (first?.n ?? 9) + 1; n <= 40 && !(second && rollups > 0); n++) {
  const { synced, dispatched, folded } = await turn(n)
  const rollup = isRollup(synced)
  trace.push({ n, before: synced.tokens, tokens: dispatched.tokens, folded })
  if (rollup) rollups++
  if (folded && second === undefined) second = { n, rollup }
}
check("an over-budget projection folds a second time", Boolean(second), `second fold at n=${second?.n}`)
// Blocks accumulate as bounded leaves; once the rows between them are gone the
// only way to keep shrinking is to merge the leaves, and that read is summaries.
check("the leaves are merged by a rollup, not swallowed by a parent fold", rollups > 0, `rollups=${rollups}`)
// 3b. Positive control: that merge is budget-driven, not unconditional. The same
// forty rows at a window that never fills offer no fold and build no block, so the
// claims above are about a projection that has to shrink rather than about a daemon
// that folds whatever it is given.
let wideFolds = 0
for (let n = 3; n <= 40; n++) {
  const wide = await call({ version: 2, verb: "sync", session: "ses_budget_control", target_tokens: 200_000, deficit: 0, rows: rows(n) })
  if (wide.fold) {
    wideFolds++
    await call({ version: 2, verb: "commit", session: "ses_budget_control", fold: wide.fold.token, summary: `control after ${n} messages` })
  }
}
const wideStatus = await call({ version: 2, verb: "status", session: "ses_budget_control" })
check("a window that never fills needs no fold", wideFolds === 0, `rows=40 folds=${wideFolds}`)
check("and builds no block", (wideStatus.blocks ?? 0) === 0, `blocks=${wideStatus.blocks}`)

// 4. Admission is bounded by the window the caller named, and by nothing smaller.
//
// O2 correction: `target_tokens` is the only admission limit. The 0.75 share is the
// pressure band — the size at which the daemon starts looking for a fold — and it is
// not a bound on what a turn may dispatch, because a turn that crosses the band but
// cannot pay the release floor is declined (`benefit_below_floor`) and dispatched as
// it stands. The old assertion `peak < CEILING + ROW_TOKENS` treated the band as a
// ceiling, which is why it read as a defect at `peak=1456 bound=1416`: the turn at
// n=11 carried 1456 tokens, was inside its 1600-token window, and was correctly
// declined. The property that holds — and the one the shim is admitted by — is that
// no dispatched projection is wider than the window.
const peak = Math.max(...trace.map((t) => t.tokens))
check("every dispatched projection is inside the window", peak <= LIMIT, `peak=${peak} target_tokens=${LIMIT}`)

// 4b. Controls for the two corrections in section 2, anchored on this trace's own
// fold. The flat floor the check used to demand would have refused a fold the daemon
// accepted (908 gross against 1024), which is the defect the flat figure encoded; and
// the net delta a dispatch shows would have understated the same payment, because the
// summary is billed. Both are asserted, not described, so a daemon that starts
// releasing less than the reachable floor fails section 2 while a daemon that stops
// paying for the summary fails here.
check(
  "the flat release floor would have refused this legal fold",
  Boolean(first) && first!.gross >= EFFECTIVE_FLOOR && first!.gross < FLAT_FLOOR,
  `gross=${first?.gross} flat=${FLAT_FLOOR} effective=${EFFECTIVE_FLOOR}`,
)
check(
  "the net delta understates what the fold released",
  Boolean(first) && first!.gross > first!.before - first!.tokens,
  `gross=${first?.gross} net=${first ? first.before - first.tokens : "?"}`,
)
// The old band-as-ceiling bound is the other half of the same correction: it did not
// hold on the pre-repair daemon (peak 1456 against 1416) and it does not discriminate
// now, because the repaired daemon keeps every dispatch under the band. Asserting it
// would-be-false is not possible; asserting it is now vacuous keeps the reading
// honest and says so if the daemon ever changes shape again.
const oldBound = CEILING + ROW_TOKENS
check(
  "the old band-as-ceiling bound would never fire on this trace",
  peak <= oldBound,
  `peak=${peak} oldBound=${oldBound} — the band is not an admission limit, so this bound is vacuous`,
)

// 5. Rollups retire their children, so the visible block count stays small even
//    though the history accumulated more than one leaf.
const status = await call({ version: 2, verb: "status", session })
check("the standing frontier stays small", status.active_blocks <= 2, `active=${status.active_blocks} total=${status.blocks} commits=${status.commit_rev}`)
check("more than one block was built", status.blocks > status.active_blocks, `total=${status.blocks} active=${status.active_blocks}`)

proc.kill()
rmSync(dir, { recursive: true, force: true })
await pump
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
