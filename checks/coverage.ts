// Coverage checks for the daemon guards no other check observes.
//
// Run: bun checks/coverage.ts
//
// `checks/mutants-rust.ts` found two rows no check could kill: the fold
// validator's many-roots guard and the budget's use of the shim's measurement.
// This file is where they are answered. One is observable on the wire and is
// asserted here; the other is not reachable from any request, and the reason is
// printed as a PEND rather than left as a silent survivor.
//
// A PEND is owed work: the acceptance criterion is not yet measurable, not met.
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"

const BIN = `${import.meta.dir}/../project/target/debug/folder-oc2d`
const SRC = `${import.meta.dir}/../project/src`
const dir = mkdtempSync(join(tmpdir(), "acp-coverage-"))
const session = "ses_coverage_checks"
const LIMIT = 1000

let failures = 0
let pends = 0
function check(name: string, ok: boolean, detail = "") {
  if (ok) console.log(`ok    ${name}${detail ? ` ${detail}` : ""}`)
  else {
    console.log(`FAIL  ${name}${detail ? ` ${detail}` : ""}`)
    failures += 1
  }
}
function pend(name: string, reason: string) {
  console.log(`PEND  ${name} (${reason})`)
  pends += 1
}

const row = (i: number, type: string, text: string) => ({
  id: `msg_c_${String(i).padStart(3, "0")}`,
  type,
  raw: type === "assistant" ? { type, content: [{ type: "text", text }] } : { type, text },
})
// A small history: a few hundred tokens, well under the window, so the only thing
// that can move the dispatch verdict is the measurement the shim sends with it.
const rows = (n: number) =>
  Array.from({ length: n }, (_, i) => row(i, i % 2 === 1 ? "assistant" : "user", `message ${i}`))

/** A measurement whose implied tokens-per-char is 0.5, far from the 0.3125 prior. */
function measured(chars: number, tokens: number, messages: number) {
  return { chars, tokens, messages }
}

// The daemon's own decisions are only observable against a binary built from the
// sources beside it: a stale binary answers a v1 shape and every assertion below
// would be measuring the old daemon. A stale or absent binary PENDs rather than
// failing, because the fix is a build and this check must not report the absence
// of a build as a daemon defect.
function freshness(): { ok: boolean; detail: string } {
  if (!existsSync(BIN)) return { ok: false, detail: `no daemon binary at ${BIN}` }
  let newest = 0
  let newestFile = ""
  for (const entry of readdirSync(SRC)) {
    const mtime = statSync(join(SRC, entry)).mtimeMs
    if (mtime > newest) {
      newest = mtime
      newestFile = `project/src/${entry}`
    }
  }
  const binary = statSync(BIN).mtimeMs
  if (newest > binary) {
    return { ok: false, detail: `the binary is older than ${newestFile}; build it (cargo build --offline) before running this check` }
  }
  return { ok: true, detail: `binary newer than ${newestFile || "every source"}` }
}

// The legs this file reports, declared once so the stale-binary path and the live
// path name exactly the same facts. A leg with a `reason` is one this file does
// not implement: it is printed as a PEND on both paths and never counted as
// coverage, so a green exit cannot imply coverage that does not exist.
const V1_PRICE =
  "v1 leg: PROTOCOL-V2.md:96-100 removes budget, dispatch, dispatch_tokens, observed and request_tokens, so the price this leg named is not on the v2 wire; the surviving fact is \"a measurement does not change the daemon's own estimate\", asserted live below"
const FOLD_LEGS = "not this file's leg: the fold proposal and its commit are asserted in checks/bound.ts and checks/limits.ts"
const LEGS: { name: string; reason?: string }[] = [
  // Implemented live below; the names here must match those checks verbatim.
  { name: "the daemon answers a sync" },
  { name: "a plain sync is priced from the projection" },
  { name: "the daemon states one estimate for the projection it returned" },
  { name: "and says where that lands against the target it restates" },
  { name: "a measurement does not change the daemon's own estimate" },
  // Declared, not implemented.
  { name: "with no measurement the dispatch tokens are this turn's projection", reason: V1_PRICE },
  { name: "a sync carrying a measurement is priced with it", reason: V1_PRICE },
  { name: "the measurement raises dispatch_tokens above the projection", reason: V1_PRICE },
  { name: "a measured request past the window is not called safe", reason: V1_PRICE },
  { name: "the measurement is dropped when the revision it described is gone", reason: V1_PRICE },
  { name: "the daemon proposes a fold to commit", reason: FOLD_LEGS },
  { name: "the fold commits", reason: FOLD_LEGS },
  { name: "the fold validator refuses a fold that names several roots", reason: "unreachable from the wire: fn admit at project/src/main.rs:6214 is called only from fn prepare at :6243, fed daemon-built proposals with one root" },
]

const fresh = freshness()
if (!fresh.ok) {
  for (const leg of LEGS) pend(leg.name, leg.reason ?? fresh.detail)
  if (existsSync(dir)) rmSync(dir, { recursive: true, force: true })
  console.log(`coverage: PEND (${pends} pend, 0 failed)`)
  console.log("a PEND is owed work: the acceptance criterion is not yet measurable, not met — the exit code is non-zero")
  process.exit(1)
}

const proc = Bun.spawn(daemonArgv(dir), { stdin: "pipe", stdout: "pipe", stderr: "inherit" })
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

try {
  const sync = (extra: Record<string, unknown> = {}, id = session, limit = LIMIT, carried = rows(4)) =>
    call({ version: 2, verb: "sync", session: id, limit, rows: carried, ...extra })

  const base = await sync()
  check("the daemon answers a sync", base?.ok === true && base?.version === 2, String(base?.error?.detail ?? ""))
  const plainTokens = Number(base?.tokens ?? 0)
  check("a plain sync is priced from the projection", plainTokens > 0 && plainTokens < LIMIT, `tokens=${plainTokens}`)
  // v2 publishes one number for the projection it returned and no dispatch price.
  // `budget.dispatch`, `budget.dispatch_tokens` and `budget.observed` are removed by
  // PROTOCOL-V2.md:89-92; the admission decision is the shim's own count of the array
  // it dispatches (R8), and checks/admission.ts asserts that. What remains here is the
  // fact a reader of this check still needs: the daemon states exactly one estimate,
  // and it is the projection it billed.
  check(
    "the daemon states one estimate for the projection it returned",
    base?.est_tokens === base?.tokens && typeof base?.est_tokens === "number",
    `est_tokens=${base?.est_tokens} tokens=${base?.tokens}`,
  )
  check(
    "and says where that lands against the target it restates",
    base?.target_tokens === LIMIT && base?.state === "within",
    `target=${base?.target_tokens} state=${base?.state}`,
  )

  // A measurement still travels on the wire (the shim sends what it counted), but the
  // daemon no longer uses it to price a request: there is no `budget.observed` to
  // carry it and no `dispatch` verdict derived from it. The assertion that matters is
  // that the daemon's own report is unmoved by it — a daemon that quietly started
  // billing the shim's number would be reintroducing the field v2 deleted.
  const observed = await sync({ measured: measured(20_000, 10_000, 40) })
  check(
    "a measurement does not change the daemon's own estimate",
    observed?.tokens === plainTokens && observed?.est_tokens === plainTokens,
    `tokens=${observed?.tokens} est=${observed?.est_tokens} plain=${plainTokens}`,
  )

  // The fold validator. `fn admit(ops)` refuses a fold that names several roots
  // with no children, but it is fed only by `fn prepare(host, def)`, and every
  // proposal the daemon builds carries exactly one root (`ops: vec![leaf_op(…)]`
  // at project/src/main.rs:3331). No request can put a second root in a fold, so
  // no wire-level check can observe the guard; a unit test inside project/** is
  // what closes it. Every declared-but-unimplemented leg is named here, from the
  // same list the stale-binary path uses.
  for (const leg of LEGS) if (leg.reason) pend(leg.name, leg.reason)
} finally {
  try {
    proc.kill()
  } catch {
    // the child may already be gone
  }
  await pump.catch(() => undefined)
  if (existsSync(dir)) rmSync(dir, { recursive: true, force: true })
}

console.log(`coverage: ${failures === 0 && pends === 0 ? "PASS" : "FAIL"} (${pends} pend, ${failures} failed)`)
if (pends > 0) console.log("a PEND is owed work: the acceptance criterion is not yet measurable, not met — the exit code is non-zero until every leg is implemented")
process.exit(failures === 0 && pends === 0 ? 0 : 1)
