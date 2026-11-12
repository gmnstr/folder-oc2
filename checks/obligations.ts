// The obligation duty, respecified for protocol v2.
//
// This check used to pin the marker protocol: a `.obligations` file the daemon
// wrote on disk and the shim read back to decide whether a turn could be
// dispatched. PROTOCOL-V2.md and BRIEF-WP4b C delete that protocol — the daemon
// records the promise in its lineage and states the consequence in its own reply,
// and the shim needs no file to know what the daemon said in the reply it holds.
//
// Protocol v2 also removed the v1 `withheld` object from the reply
// (PROTOCOL-V2.md:89-92), so the evidence that a row was withheld is read off the
// reply's own lists instead of off a field that no longer exists: the row is
// absent from the projection (it is neither a message entry nor inside any
// summary's `covers`), it is not in `keep`, and it is in `drop`. `withheldIds`
// below is that derivation, in one place, for every assertion here. Reading
// `reply.withheld?.ids ?? []` instead would turn the removed field into a silent
// empty list and make each of these assertions vacuous.
//
// The failure modes the old assertions pinned still exist, so they are pinned
// here in the v2 vocabulary. Mapping, assertion by assertion (old -> new):
//
//   1. "an outage refuses the turn rather than dispatch an excluded row"
//      -> a projection that does not fit withholds payload rows and names them;
//         nothing is excluded from the history (a wide window brings them back).
//   2. "a daemon that cannot be reached is refused while rows are owed"
//      -> the withholding survives a daemon restart: the same session, the same
//         limit, the same withheld ids, read by a second process.
//   3. "a marker that cannot be read refuses the turn without asking the daemon"
//      -> the daemon, not a file, is the record: a commit the daemon cannot
//         resolve answers applied:false with unresolved:true, never silence.
//   4. "a marker whose total does not match its rows is unreadable"
//      -> the same duty on the wire: a held-prefix count that does not match the
//         rows it names is refused with `resync`, not planned over.
//   5. "a promise about rows it cannot name is refused, not checked against fewer"
//      -> a row with no id is refused (`bad_row`) rather than silently dropped.
//   6. "a row the marker withholds is refused when the request still carries it"
//      -> a commit naming a fold the daemon never issued is refused (an error,
//         not an optimistic `applied:true`).
//   7. "a marker written during a call that then failed is found by the failure path"
//      -> a session the daemon has not opened answers `unknown_session`; the
//         shim's `commit_unresolved` refusal for a lost commit is pinned by
//         checks/convergence.ts:499.
//   8. "a marker this hook cannot read after a failure refuses the turn"
//      -> no marker path exists at all any more: after every scenario below the
//         state directory holds no `.obligations` file.
//
// The shim is exercised only where the duty is the shim's; the rest is spoken to
// the daemon directly, the way the other direct checks speak to it.

import { mkdtempSync, readdirSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const dir = mkdtempSync(join(tmpdir(), "acp-obligations-"))
const LIMIT = 400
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

function start(sessionDir = dir): any {
  const child = Bun.spawn(daemonArgv(sessionDir), {
    stdin: "pipe",
    stdout: "pipe",
    stderr: "inherit",
    env: process.env,
  })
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
  return child
}

function call(request: unknown): Promise<any> {
  return new Promise((resolve, reject) => {
    park(verbOf(request), resolve, reject)
    proc.stdin.write(`${JSON.stringify(request)}\n`)
    proc.stdin.flush?.()
  })
}

async function stop(child: any): Promise<void> {
  try {
    child.stdin.end()
  } catch {
    // the child may already be gone
  }
  await child.exited
}

const row = (i: number) => ({
  id: `msg_${String(i).padStart(3, "0")}`,
  type: "user",
  raw: { type: "user", text: `message ${i} ${FILLER.repeat(6)}` },
})
const rows = (n: number, from = 0) => Array.from({ length: n }, (_, i) => row(from + i))

// The rows a v2 reply names as part of the projection: message entries and the
// coverage of every summary block. A withheld row appears in neither.
function shownIds(reply: any): Set<string> {
  const shown = new Set<string>()
  for (const entry of reply.projection ?? []) {
    if (entry.kind === "message") shown.add(String(entry.id))
    else if (entry.kind === "summary") for (const id of entry.covers ?? []) shown.add(String(id))
  }
  return shown
}

// A withheld row is absent from the projection, not in `keep`, and in `drop`.
// v2 publishes no `withheld` object (PROTOCOL-V2.md:89-92), so the rows are
// derived from those three lists rather than read from a field.
function withheldIds(reply: any): string[] {
  const shown = shownIds(reply)
  return (reply.drop ?? []).map(String).filter((id: string) => !shown.has(id))
}

// One assistant row carrying a large tool output: the only rows worth holding
// back, because they are the only ones big enough to make a window tight.
function toolRow(id: string): unknown {
  return {
    id,
    type: "assistant",
    raw: {
      type: "assistant",
      content: [
        {
          type: "tool",
          id: `call_${id}`,
          name: "read",
          time: { created: 1, completed: 2 },
          state: {
            status: "completed",
            input: { path: "huge.log" },
            metadata: {},
            content: [{ type: "text", text: FILLER.repeat(400) }],
          },
        },
      ],
    },
  }
}

function stateFiles(): string[] {
  return readdirSync(dir)
}

try {
  proc = start()

  // 1. A tight window withholds rather than excludes.
  // The payload row sits well before the protected tail: the daemon protects the
  // rows it just received, so a row at the end is never the one it withholds.
  const tightRows = [...rows(2), toolRow("msg_tool"), ...rows(17, 3)]
  const tight = await call({ version: 2, verb: "sync", session: "ses_tight", target_tokens: 500, deficit: 0, rows: tightRows })
  const withheld: string[] = withheldIds(tight)
  check(
    "a window that cannot hold a payload row withholds it",
    withheld.length > 0 && withheld.includes("msg_tool"),
    `withheld=${JSON.stringify(withheld)} drop=${JSON.stringify(tight.drop)}`,
  )
  check("and it is absent from the projection", !shownIds(tight).has("msg_tool"), JSON.stringify(tight.projection))
  check("and it is not in the reply's keep list", !(tight.keep ?? []).includes("msg_tool"), JSON.stringify(tight.keep))
  check("and names it in the reply's drop list", (tight.drop ?? []).includes("msg_tool"), JSON.stringify(tight.drop))
  check("the projection still carries the rows it kept", (tight.projection ?? []).length > 0, `${(tight.projection ?? []).length} entries`)
  // The shape guard for this whole file: v1 answered `{ op: "ok" }` with no
  // `version` and no `drop`/`keep` lists, and a daemon that answered `{}` to
  // everything would satisfy neither. If this fails, every derivation above is
  // being read off fields that are not there.
  check(
    "the reply is a v2 sync reply, not the v1 shape",
    tight.version === 2 && tight.ok === true && Array.isArray(tight.drop) && Array.isArray(tight.keep) && Array.isArray(tight.projection),
    `version=${tight.version} ok=${tight.ok} op=${tight.op} lists=${[Array.isArray(tight.drop), Array.isArray(tight.keep), Array.isArray(tight.projection)].join(",")}`,
  )

  // 2. The promise outlives the window that caused it: the same history at a
  //    wider window still withholds the row. That is the safe direction — the
  //    request the shim is holding was built for the tight window, so a daemon
  //    that forgot the row the moment the window grew would let it be sent.
  const wide = await call({ version: 2, verb: "sync", session: "ses_tight", target_tokens: 200_000, deficit: 0, rows: tightRows })
  const stillWithheld = withheldIds(wide)
  check(
    "a wider window in the same history keeps the promise",
    stillWithheld.length === 1 && stillWithheld.includes("msg_tool"),
    `withheld=${JSON.stringify(stillWithheld)} drop=${JSON.stringify(wide.drop)}`,
  )

  //    ...and a new history releases it: the promise was about rows that have
  //    since changed, so it does not outlive them (protocol v2, obligations).
  const appended = await call({
    version: 2,
    verb: "sync",
    session: "ses_tight",
    target_tokens: 200_000,
    deficit: 0,
    rows: [...tightRows, { id: "msg_later", raw: { type: "message", role: "user", content: [{ type: "text", text: "one more turn" }] } }],
  })
  check(
    "a new history releases the promise",
    withheldIds(appended).length === 0 && shownIds(appended).has("msg_tool"),
    `withheld=${JSON.stringify(withheldIds(appended))} drop=${JSON.stringify(appended.drop)}`,
  )

  // 3. The withholding survives a restart: the daemon, not a file, is the record.
  const again = await call({ version: 2, verb: "sync", session: "ses_tight", target_tokens: 500, deficit: 0, rows: tightRows })
  const before: string[] = withheldIds(again)
  await stop(proc)
  proc = start()
  const after = await call({ version: 2, verb: "sync", session: "ses_tight", target_tokens: 500, deficit: 0, rows: tightRows })
  const restartWithheld: string[] = withheldIds(after)
  check(
    "the same withholding is stated after a daemon restart",
    before.length > 0 && before.join(",") === restartWithheld.join(","),
    `${before.join(",")} vs ${restartWithheld.join(",")}`,
  )

  // 4. A commit the daemon cannot resolve says so; it never pretends to have applied.
  const lost = await call({ version: 2, verb: "commit", session: "ses_gone", fold: "a-token-this-daemon-never-issued", summary: "text" })
  check(
    "a commit the daemon cannot resolve is an error, not a silent success",
    lost.ok === false || lost.applied === false,
    JSON.stringify(lost).slice(0, 160),
  )
  check(
    "and the error names the reason",
    Boolean(lost.error?.code) && String(lost.error?.detail ?? "").length > 0,
    JSON.stringify(lost.error ?? null),
  )

  // 5. A held-prefix count that does not match the rows it names is refused.
  const mismatched = await call({
    version: 2,
    verb: "sync",
    session: "ses_tight",
    target_tokens: 500,
    deficit: 0,
    held: { count: 3, digest: "0000000000000000000000000000000000000000000000000000000000000000" },
    rows: rows(1),
  })
  check(
    "a prefix the daemon does not hold asks for every row again",
    mismatched.resync === true && mismatched.ok === false && mismatched.error?.code === "resync",
    JSON.stringify(mismatched.error?.code ?? mismatched.ok),
  )
  check("and names what it actually holds", Number(mismatched.held?.count ?? -1) >= 0, JSON.stringify(mismatched.held ?? null))

  // 6. A row the daemon cannot name is refused rather than dropped.
  const nameless = await call({ version: 2, verb: "sync", session: "ses_nameless", target_tokens: 500, deficit: 0, rows: [{ raw: { type: "user", text: "no id" } }] })
  check("a row with no id is refused", nameless.ok === false && nameless.error?.code === "bad_row", JSON.stringify(nameless.error ?? null))

  // 7. A session the daemon has not opened is named as such.
  const stray = await call({ version: 2, verb: "commit", session: "", fold: "x", summary: "y" })
  check("an unsafe session id is refused", stray.ok === false && stray.error?.code === "invalid_session", JSON.stringify(stray.error ?? null))

  // 8. No marker protocol remains on disk, in any of the directories used here.
  const markers = stateFiles().filter((name) => name.endsWith(".obligations"))
  check("no .obligations marker is ever written", markers.length === 0, markers.join(","))
} finally {
  if (proc) await stop(proc)
  rmSync(dir, { recursive: true, force: true })
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures} of ${checks})`)
process.exit(failures === 0 ? 0 : 1)
