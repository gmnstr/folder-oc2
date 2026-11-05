// A withheld row is a promise, not a discount: the daemon leaves payload rows
// out of the projection to fit the window, and it does so without asking the
// store to forget them. The old daemon made that omission permanent with
// `Op::Exclude`, which meant a single tight window could delete a tool output the
// agent still needed. The obligation is the replacement — a record of what one
// projection leaves out, keyed by the rows it was made under, dropped the moment
// the host's rows change.
//
// Three things can go wrong and each is checked here:
//
//   * The obligation is not durable, so a restart sends the rows again.
//   * The marker and the daemon disagree, so the shim stops checking.
//   * The daemon keeps shrinking a projection that is already sized, which is
//     the same failure as the window being tight forever.
//
// The shim is exercised directly, the way the session runs it: the stub below
// satisfies `@opencode/plugin`, so `plugin/index.ts` imports cleanly outside
// OpenCode.

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

Bun.plugin({
  name: "stub-opencode-plugin",
  setup(build) {
    build.module("@opencode/plugin", () => ({
      loader: "object",
      exports: { Plugin: { define: (spec: unknown) => spec } },
    }))
  },
})

const { handleContext } = (await import("../plugin/index.ts")) as typeof import("../plugin/index.ts")

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const dir = mkdtempSync(join(tmpdir(), "acp-obligations-"))
const LIMIT = 400
const FILLER = "lorem ipsum dolor sit amet "
const BIG = FILLER.repeat(150) // ~750 characters, ~188 tokens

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
let waiting: ((value: any) => void)[] = []
const decoder = new TextDecoder()

function start(sessionDir = dir, extraEnv: Record<string, string> = {}): any {
  const child = Bun.spawn([BIN, sessionDir], {
    stdin: "pipe",
    stdout: "pipe",
    stderr: "inherit",
    env: { ...process.env, ...extraEnv },
  })
  buffer = ""
  waiting = []
  const reader = child.stdout.getReader()
  const pump = async (): Promise<void> => {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return
      buffer += decoder.decode(value, { stream: true })
      for (;;) {
        const at = buffer.indexOf("\n")
        if (at < 0) break
        const line = buffer.slice(0, at)
        buffer = buffer.slice(at + 1)
        if (line.trim().length === 0) continue
        const reply = JSON.parse(line)
        const next = waiting.shift()
        if (next) next(reply)
      }
    }
  }
  void pump()
  return child
}

function call(request: unknown): Promise<any> {
  return new Promise((resolve) => {
    waiting.push(resolve)
    proc.stdin.write(`${JSON.stringify(request)}\n`)
    proc.stdin.flush?.()
  })
}

proc = start()

const row = (i: number) => ({
  id: `msg_${String(i).padStart(3, "0")}`,
  type: "user",
  raw: { type: "user", text: `message ${i} ${FILLER.repeat(6)}` },
})
const rows = (n: number, from = 0) => Array.from({ length: n }, (_, i) => row(from + i))
const payloadRow = (id: string, callId: string, text: string) => ({
  id,
  type: "tool",
  raw: { type: "tool", content: [{ type: "tool-result", id: callId, result: { output: text } }] },
})
const callRow = (id: string, callId: string, text: string) => ({
  id,
  type: "assistant",
  raw: {
    type: "assistant",
    content: [{ type: "tool-call", id: callId, name: "read", input: { path: text } }],
  },
})

/// A payload of exactly `tokens` tokens under the daemon's `chars / 4` estimate.
const payload = (tokens: number) => "p".repeat(tokens * 4)

/// A conversation built so one omission is both necessary and sufficient.
///
/// `ROOMY` is a window of 4 000 tokens: the ceiling is 3 000, the omission floor
/// is half that, 1 500. Two exchanges carry 1 600 tokens each — above the floor,
/// so each is a lawful candidate — and eight small rows sit behind them, inside
/// `KEEP_RECENT`, so the tail is never a candidate. The whole projection is about
/// 3 600 tokens: leaving one exchange out brings it to about 2 000, which fits.
/// A fixture sized this way asks the questions the section actually cares about:
/// did one move land, did it land whole, and did a second sync leave it alone.
const ROOMY = 4_000

function roomyConversation(): any[] {
  return [
    row(1),
    callRow("msg_call0", "call_0", "file 0"),
    payloadRow("msg_result0", "call_0", payload(1_600)),
    row(2),
    callRow("msg_call1", "call_1", "file 1"),
    payloadRow("msg_result1", "call_1", payload(1_600)),
    ...rows(8, 3),
  ]
}

/// Rows whose tool output alone is wider than the window, so the projection
/// cannot fit without leaving something out.
function toolConversation(n = 6): any[] {
  const out: any[] = []
  for (let i = 0; i < n; i += 1) {
    out.push(row(i))
    out.push(callRow(`msg_call${i}`, `call_${i}`, `file ${i}`))
    out.push(payloadRow(`msg_result${i}`, `call_${i}`, `${BIG} ${i}`))
  }
  out.push(row(100))
  return out
}

const withheldOf = (reply: any) => Number(reply?.withheld?.rows ?? 0)
const withheldNames = (reply: any): string[] =>
  Array.isArray(reply?.withheld?.ids) ? reply.withheld.ids.map(String) : []
const named = (reply: any): string[] => {
  const out: string[] = []
  for (const entry of Array.isArray(reply?.projection) ? reply.projection : []) {
    if (entry?.kind === "message") out.push(String(entry.id))
    else if (entry?.kind === "summary") out.push(...entry.covers.map(String))
  }
  return out
}

// ---------------------------------------------------------------- 1. omit, not exclude
{
  const session = "ses_omit"
  const rows1 = roomyConversation()
  const synced = await call({ op: "sync", session, limit: ROOMY, rows: rows1 })
  check(
    "a projection that cannot fit omits payload rows",
    synced.structural?.kind === "omit",
    JSON.stringify(synced.structural ?? null).slice(0, 120),
  )
  check(
    "and one move is enough to size it",
    Number(synced.structural?.rows ?? 0) === 2 && Number(synced.tokens ?? 0) <= Number(synced.budget?.ceiling ?? 0),
    `rows=${synced.structural?.rows} tokens=${synced.tokens} ceiling=${synced.budget?.ceiling}`,
  )
  check("and reports how many it left out", withheldOf(synced) > 0, `withheld=${withheldOf(synced)}`)
  const left = named(synced)
  const heldBack = (synced.withheld?.ids ?? []).map(String)
  check("the omitted rows are not named in the projection", heldBack.every((id: string) => !left.includes(id)), `gone=${heldBack.length}`)
  check(
    "and every remaining row is named exactly once",
    new Set(left).size === left.length && left.length > 0,
    `named=${left.length} unique=${new Set(left).size}`,
  )
  const status = await call({ op: "status", session })
  check(
    "no block was committed to make the omission stick",
    Number(status.blocks ?? 0) === 0,
    `blocks=${status.blocks}`,
  )
  const marker = JSON.parse(readFileSync(join(dir, `${session}.obligations`), "utf8"))
  check(
    "the marker records the promise with a total",
    Array.isArray(marker.rows) &&
      marker.rows.length === heldBack.length &&
      heldBack.every((id: string) => marker.rows.includes(id)) &&
      marker.count === marker.rows.length,
    JSON.stringify(marker).slice(0, 160),
  )
  check("and names none of them as unknown", Number(marker.unknown) === 0, `unknown=${marker.unknown}`)

  // ------------------------------------------------ 2. the promise survives a restart
  proc.kill()
  proc = start()
  const again = await call({ op: "sync", session, limit: ROOMY, rows: rows1 })
  check(
    "a restart keeps the rows out of the projection",
    withheldOf(again) === withheldOf(synced),
    `${withheldOf(again)} vs ${withheldOf(synced)}`,
  )
  check(
    "and the same rows are still the ones named",
    named(again).every((id) => left.includes(id)) && named(again).length === left.length,
    `named=${named(again).length}`,
  )

  // -------------------------------------------- 3. a sized turn is not shrunk again
  const steady = await call({ op: "sync", session, limit: ROOMY, rows: rows1 })
  check(
    "a second sync takes no further structural move",
    steady.structural === undefined || steady.structural === null,
    JSON.stringify(steady.structural ?? null).slice(0, 120),
  )
  check(
    "and the withheld set does not grow",
    withheldOf(steady) === withheldOf(synced),
    `${withheldOf(steady)} vs ${withheldOf(synced)}`,
  )
  check(
    "the projection now fits the window",
    Number(steady.tokens ?? 0) <= Number(steady.budget?.ceiling ?? 0),
    `tokens=${steady.tokens} ceiling=${steady.budget?.ceiling}`,
  )

  // ------------------------------------------- 4. the promise ends with the rows
  // A wider window is not a change of rows. The obligation was made under this
  // history and stands while it stands — otherwise a turn that merely reports a
  // bigger window would put back exactly the payload the last turn promised to
  // keep out, without the shim ever being told.
  const widerSame = await call({ op: "sync", session, limit: 200_000, rows: rows1 })
  check(
    "a wider window does not quietly resurrect a withheld row",
    withheldOf(widerSame) === withheldOf(synced),
    `${withheldOf(widerSame)} vs ${withheldOf(synced)}`,
  )
  const grown = [...rows1, row(11)]
  const changed = await call({ op: "sync", session, limit: 200_000, rows: grown })
  check(
    "the promise ends when the host's rows change",
    withheldOf(changed) === 0,
    `withheld=${withheldOf(changed)}`,
  )
  check(
    "and every row is dispatched again",
    named(changed).length === grown.length,
    `named=${named(changed).length} of ${grown.length}`,
  )
}

// ------------------------------------------------- 5. an exclusion is still permanent
{
  const session = "ses_exclude"
  const rows1 = toolConversation(3)
  const first = await call({ op: "sync", session, limit: 200_000, rows: rows1 })
  // A call and its result are one exchange: excluding the result alone would leave
  // a call the provider can see and an answer it never gets.
  const group = ["msg_call0", "msg_result0"]
  const excluded = await call({ op: "exclude", session, rows: group })
  check("an agent exclusion commits", excluded.accept === "committed", JSON.stringify(excluded).slice(0, 120))
  const after = await call({ op: "sync", session, limit: 200_000, rows: rows1 })
  check(
    "and the excluded exchange never comes back, even with room to spare",
    group.every((id) => !named(after).includes(id)),
    `withheld=${withheldOf(after)}`,
  )
  check(
    "while the rows the agent kept are still sent",
    named(after).length === rows1.length - group.length,
    `named=${named(after).length} of ${rows1.length - group.length}`,
  )
  const status = await call({ op: "status", session })
  check(
    "the exclusion is a row record, not a block",
    Number(status.blocks ?? 0) === 0,
    `blocks=${status.blocks}`,
  )

  // An exclusion is permanent in the store and invisible in the projection — which
  // is exactly the shape that needs a durable promise. If the shim cannot apply the
  // projection (it is refused, unreadable, or the daemon never answers) it falls
  // back to what the host built, and that carries the excluded exchange again. So
  // the write-ahead marker must name the excluded rows too, and a shim that reads it
  // must refuse rather than dispatch them.
  const markerFile = join(dir, `${session}.obligations`)
  const recorded = existsSync(markerFile) ? JSON.parse(readFileSync(markerFile, "utf8")) : null
  check(
    "the exclusion is written ahead for the shim",
    Boolean(recorded) &&
      Array.isArray(recorded.rows) &&
      group.every((id) => recorded.rows.includes(id)) &&
      Number(recorded.count) >= group.length,
    JSON.stringify(recorded ?? null).slice(0, 160),
  )

  // And it survives a restart of the daemon: the lineage, not the process, holds it.
  proc.kill()
  proc = start()
  const reopened = await call({ op: "sync", session, limit: 200_000, rows: rows1 })
  check(
    "the excluded exchange is still withheld after a restart",
    group.every((id) => !named(reopened).includes(id)),
    `withheld=${withheldOf(reopened)}`,
  )
  const survived = existsSync(markerFile) ? JSON.parse(readFileSync(markerFile, "utf8")) : null
  check(
    "and its marker is still there for a shim that has to fall back",
    Boolean(survived) && Number(survived.count) >= group.length,
    JSON.stringify(survived ?? null).slice(0, 160),
  )

  // The failure the promise exists for: no answer from the daemon at all, in the
  // state directory the exclusion was recorded in.
  let outage: unknown = "dispatched"
  try {
    await handleContext(
      {
        backend: { call: async () => { throw new Error("connection refused") }, stop() {} },
        ctx: {
          session: {
            context: async () => rows1.map((row) => ({ id: row.id, role: "user", content: [{ type: "text", text: row.raw.text }] })),
          },
          generate: { text: async () => ({ text: "" }) },
        },
        options: { contextLimit: 100_000, stateDir: dir },
        windows: new Map(),
        callTimeoutMs: 100,
        summaryTimeoutMs: 100,
      } as any,
      {
        sessionID: session,
        model: { providerID: "p", id: "m" },
        messages: rows1.map((row) => ({ id: row.id, role: "user", content: [{ type: "text", text: row.raw.text }] })),
        system: [],
      } as any,
    )
  } catch (error) {
    outage = error
  }
  check(
    "an outage refuses the turn rather than dispatch an excluded row",
    outage instanceof Error && /obligation marker still withholds/.test(String((outage as Error).message)),
    String(outage instanceof Error ? (outage as Error).message : outage).slice(0, 160),
  )
}

// ------------------------------------------------------ 6. the shim fails closed
{
  const stateDir = mkdtempSync(join(tmpdir(), "acp-obligations-shim-"))
  const messages = () =>
    rows(6).map((r) => ({ id: r.id, role: "user", content: [{ type: "text", text: r.raw.text }] }))
  const deps = (backend: any, generate: any) => ({
    backend,
    ctx: { session: { context: async () => messages() }, generate: { text: generate } },
    options: { contextLimit: 100_000, stateDir },
    windows: new Map(),
    callTimeoutMs: 100,
    summaryTimeoutMs: 100,
  })
  const silent = { call: async () => ({ op: "ok" }), stop() {} }

  // a marker, and a daemon that cannot be reached at all
  const owed = "ses_owed"
  writeFileSync(
    join(stateDir, `${owed}.obligations`),
    JSON.stringify({ rows: ["msg_000"], unknown: 0, count: 1, tokens: 12 }),
  )
  let threw: any = null
  try {
    await handleContext(deps({ call: async () => { throw new Error("connection refused") }, stop() {} }, async () => ({ text: "" })), {
      sessionID: owed,
      model: { providerID: "p", id: "m" },
      messages: messages(),
      system: [],
    } as any)
  } catch (error) {
    threw = error
  }
  check(
    "a daemon that cannot be reached is refused while rows are owed",
    threw instanceof Error && /obligation marker still withholds/.test(String(threw?.message)),
    String(threw?.message ?? "did not throw").slice(0, 140),
  )

  // the same outage with nothing owed is still fail-open
  let open: any = null
  try {
    await handleContext(deps({ call: async () => { throw new Error("connection refused") }, stop() {} }, async () => ({ text: "" })), {
      sessionID: "ses_free",
      model: { providerID: "p", id: "m" },
      messages: messages(),
      system: [],
    } as any)
  } catch (error) {
    open = error
  }
  check("and an outage with nothing owed stays fail-open", open === null, String(open?.message ?? ""))

  // a marker that cannot be parsed
  const corrupt = "ses_corrupt"
  writeFileSync(join(stateDir, `${corrupt}.obligations`), "{ not json")
  let asks = 0
  let corruptError: any = null
  try {
    await handleContext(
      deps({ call: async () => { asks += 1; return { op: "ok" } }, stop() {} }, async () => ({ text: "" })),
      { sessionID: corrupt, model: { providerID: "p", id: "m" }, messages: messages(), system: [] } as any,
    )
  } catch (error) {
    corruptError = error
  }
  check(
    "a marker that cannot be read refuses the turn without asking the daemon",
    corruptError instanceof Error && asks === 0,
    `asked=${asks}`,
  )

  // a marker whose rows do not add up to its total
  const short = "ses_short"
  writeFileSync(
    join(stateDir, `${short}.obligations`),
    JSON.stringify({ rows: ["msg_000"], unknown: 0, count: 3, tokens: 12 }),
  )
  let shortError: any = null
  try {
    await handleContext(deps(silent, async () => ({ text: "" })), {
      sessionID: short,
      model: { providerID: "p", id: "m" },
      messages: messages(),
      system: [],
    } as any)
  } catch (error) {
    shortError = error
  }
  check("a marker whose total does not match its rows is unreadable", shortError instanceof Error, String(shortError?.message ?? ""))

  // a marker that admits it cannot name every withheld row
  const unnamed = "ses_unnamed"
  writeFileSync(
    join(stateDir, `${unnamed}.obligations`),
    JSON.stringify({ rows: [], unknown: 2, count: 2, tokens: 12 }),
  )
  let unnamedThrew: any = null
  try {
    await handleContext(deps(silent, async () => ({ text: "" })), {
      sessionID: unnamed,
      model: { providerID: "p", id: "m" },
      messages: messages(),
      system: [],
    } as any)
  } catch (error) {
    unnamedThrew = error
  }
  check(
    "a promise about rows it cannot name is refused, not checked against fewer",
    unnamedThrew instanceof Error,
    String(unnamedThrew?.message ?? "did not throw").slice(0, 140),
  )

  // the marker is honoured even when the reply says nothing about it
  const quiet = "ses_quiet"
  writeFileSync(
    join(stateDir, `${quiet}.obligations`),
    JSON.stringify({ rows: ["msg_001"], unknown: 0, count: 1, tokens: 12 }),
  )
  let carried: any = null
  try {
    await handleContext(deps(silent, async () => ({ text: "" })), {
      sessionID: quiet,
      model: { providerID: "p", id: "m" },
      messages: messages(),
      system: [],
    } as any)
  } catch (error) {
    carried = error
  }
  check(
    "a row the marker withholds is refused when the request still carries it",
    carried instanceof Error && /still carries 1/.test(String(carried?.message)),
    String(carried?.message ?? "did not throw").slice(0, 140),
  )

  rmSync(stateDir, { recursive: true, force: true })
}

// ------------------------------------ 7. a marker written before the lineage is reconciled
{
  const stateDir = mkdtempSync(join(tmpdir(), "acp-obligations-crash-"))
  const crashDir = join(stateDir, "store")
  mkdirSync(crashDir, { recursive: true })
  // One daemon at a time: the harness shares one buffer and one waiter list, so
  // the previous child has to be gone before the next one starts reading.
  proc.kill()
  proc = start(crashDir)
  const rows1 = toolConversation(2)
  const first = await call({ op: "sync", session: "ses_ledger", limit: 200_000, rows: rows1 })
  check("the crash-window session opens", first.op === "ok", JSON.stringify(first).slice(0, 120))
  proc.kill()
  // The marker the daemon would have written ahead of a lineage that never
  // arrived: a promise about rows the store knows nothing about.
  const stale = join(crashDir, "ses_ledger.obligations")
  writeFileSync(stale, JSON.stringify({ rows: ["msg_000"], unknown: 0, count: 1, tokens: 12 }))
  proc = start(crashDir)
  const reconciled = await call({ op: "sync", session: "ses_ledger", limit: 200_000, rows: rows1 })
  check("a stale marker is cleared by the daemon that never recorded it", !existsSync(stale), `exists=${existsSync(stale)}`)
  check(
    "and the projection is whole again",
    withheldOf(reconciled) === 0 && named(reconciled).length === rows1.length,
    `withheld=${withheldOf(reconciled)} named=${named(reconciled).length}`,
  )
  proc.kill()
  rmSync(stateDir, { recursive: true, force: true })
}

// ------------- 8. a marker written *during* the call the shim is waiting on
{
  const stateDir = mkdtempSync(join(tmpdir(), "acp-obligations-midcall-"))
  const messages = () =>
    rows(6).map((r) => ({ id: r.id, role: "user", content: [{ type: "text", text: r.raw.text }] }))
  const deps = (backend: any, generate: any) => ({
    backend,
    ctx: { session: { context: async () => messages() }, generate: { text: generate } },
    options: { contextLimit: 100_000, stateDir },
    windows: new Map(),
    callTimeoutMs: 100,
    summaryTimeoutMs: 100,
  })

  // The daemon withholds rows, writes the marker, and then never answers: the
  // snapshot taken before the call said "this session owes nothing", and only a
  // read *after* the failure can see the promise it just made. Dispatching here
  // would send back exactly the rows the daemon had already committed to leaving
  // out, so the hook must refuse instead of falling back to the host's array.
  const midcall = "ses_midcall"
  const writesThenDies = {
    call: async () => {
      writeFileSync(
        join(stateDir, `${midcall}.obligations`),
        JSON.stringify({ rows: ["msg_001"], unknown: 0, count: 1, tokens: 12 }),
      )
      throw new Error("the daemon did not answer")
    },
    stop() {},
  }
  let midcallError: any = null
  try {
    await handleContext(deps(writesThenDies, async () => ({ text: "" })), {
      sessionID: midcall,
      model: { providerID: "p", id: "m" },
      messages: messages(),
      system: [],
    } as any)
  } catch (error) {
    midcallError = error
  }
  check(
    "a marker written during a call that then failed is found by the failure path",
    midcallError instanceof Error && /still withholds 1 rows/.test(String(midcallError?.message)),
    String(midcallError?.message ?? "did not throw").slice(0, 160),
  )

  // The same failure with a marker this hook cannot parse: it cannot tell whether
  // rows were withheld, and "cannot tell" is not permission to dispatch.
  const corrupt = "ses_midcall_corrupt"
  const writesGarbage = {
    call: async () => {
      writeFileSync(join(stateDir, `${corrupt}.obligations`), "{not json")
      throw new Error("the daemon did not answer")
    },
    stop() {},
  }
  let corruptError: any = null
  try {
    await handleContext(deps(writesGarbage, async () => ({ text: "" })), {
      sessionID: corrupt,
      model: { providerID: "p", id: "m" },
      messages: messages(),
      system: [],
    } as any)
  } catch (error) {
    corruptError = error
  }
  check(
    "a marker this hook cannot read after a failure refuses the turn rather than dispatching blind",
    corruptError instanceof Error && /cannot be read/.test(String(corruptError?.message)),
    String(corruptError?.message ?? "did not throw").slice(0, 160),
  )

  rmSync(stateDir, { recursive: true, force: true })
}

// --------------------- 9. a crash between the durable record and the reply
{
  // `ACP_OC2_FAULT=gap` ends the process inside `omit_payload`, after the marker
  // and the lineage are written and before the reply leaves. It is the real
  // ordering case: the promise is on disk, the turn never hears about it.
  proc.kill()
  proc = start(dir, { ACP_OC2_FAULT: "gap" })
  const rows1 = toolConversation(6)
  const raced = await Promise.race([
    call({ op: "sync", session: "ses_gap", limit: LIMIT, rows: rows1 }).then(() => "answered"),
    new Promise<string>((resolve) => setTimeout(() => resolve("silent"), 4_000)),
  ])
  check("the faulted daemon does not answer the turn", raced === "silent", `outcome=${raced}`)
  const marker = join(dir, "ses_gap.obligations")
  check("the promise it made is on disk anyway", existsSync(marker), `marker=${existsSync(marker)}`)
  const written = existsSync(marker) ? JSON.parse(readFileSync(marker, "utf8")) : null
  check(
    "and the marker counts the rows it withheld",
    Boolean(written) && Number(written?.count) > 0 && Number(written?.unknown) === 0,
    JSON.stringify(written ?? null).slice(0, 120),
  )
  proc.kill()
  // A fresh daemon, no fault: the lineage is the record, so the obligation the
  // dead process never got to announce is honoured rather than forgotten.
  proc = start(dir)
  const recovered = await call({ op: "sync", session: "ses_gap", limit: LIMIT, rows: rows1 })
  check("the restarted daemon opens the session", recovered.op === "ok", JSON.stringify(recovered).slice(0, 120))
  check(
    "and keeps withholding the rows the mark promised away",
    (written?.rows ?? []).every((id: string) => withheldNames(recovered).includes(String(id))),
    `withheld=${withheldOf(recovered)} promised=${written?.count} still=${withheldNames(recovered).filter((id: string) => (written?.rows ?? []).includes(id)).length}`,
  )
  check(
    "so the crash never put them back in the projection",
    (withheldOf(recovered) > 0 ? named(recovered).length + withheldOf(recovered) : 0) === rows1.length,
    `named=${named(recovered).length} withheld=${withheldOf(recovered)} rows=${rows1.length}`,
  )
}

// ------------------- 10. a payload a block already stands for is not withheld
{
  // Withholding a row a block covers makes the obligation name that row while
  // the block's summary still names it in `covers`, and the report refuses a
  // summary that reaches a withheld row. That refusal would then apply to every
  // later split, merge and fold over the block, so one tight window would wedge
  // the session for good. A covered row is never a candidate here.
  const session = "ses_pinned_payload"
  // Over the window while no exchange is worth withholding: the payloads are far
  // below the omission floor and the bulk of the turn is ordinary rows, so the
  // only move the daemon can make here is a fold — which is what has to carry the
  // payload into a block before the window shrinks.
  const wide = 800
  const tight = 150
  const payload = (tokens: number) => "p".repeat(tokens * 4)
  const sized = (tokens: number) => "s ".repeat(Math.max(1, tokens)).slice(0, Math.max(4, tokens * 4))
  const summaryCovers = (reply: any): string[] =>
    (Array.isArray(reply?.projection) ? reply.projection : [])
      .filter((entry: any) => entry?.kind === "summary")
      .flatMap((entry: any) => (entry.covers ?? []).map(String))
  const withheldIds = (reply: any): string[] =>
    Array.isArray(reply?.withheld?.ids) ? reply.withheld.ids.map(String) : []
  const ceilingOf = (reply: any, limit: number): number =>
    Number(reply?.budget?.ceiling ?? Math.floor((limit * 3) / 4))

  const rows1 = [
    // Payloads well below the omission floor: withholding them would not make the
    // turn fit, so the only legal move is a fold over them. (The floor is half the
    // working window, 300 tokens at `wide = 800`; each exchange here is ~95.)
    ...Array.from({ length: 4 }, (_, index) => [
      row(100 + index),
      callRow(`msg_call${index}`, `call_${index}`, `file ${index}`),
      payloadRow(`msg_result${index}`, `call_${index}`, payload(60)),
    ]).flat(),
    ...rows(14, 200),
  ]
  let reply = await call({ op: "sync", session, limit: wide, rows: rows1 })
  let offers = 0
  for (let step = 0; step < 8 && reply.fold; step += 1) {
    offers += 1
    const bound = Number(reply.fold.bound ?? 40)
    const committed = await call({
      op: "commit",
      session,
      fold: reply.fold.id,
      summary: sized(Math.min(bound, 40)),
    })
    if (committed.accept !== "committed") break
    reply = await call({ op: "sync", session, limit: wide, rows: rows1 })
  }
  const coveredPayload = summaryCovers(reply).filter((id) => id.startsWith("msg_result"))
  check(
    "a block stands for a tool payload before the window shrinks",
    coveredPayload.length > 0,
    `covers=${coveredPayload.join(",") || "none"} offers=${offers} tokens=${reply.tokens} withheld=${reply.withheld?.rows ?? 0} ids=${(reply.withheld?.ids ?? []).join("|")} structural=${JSON.stringify(reply.structural ?? null)}`,
  )

  let tightReply = await call({ op: "sync", session, limit: tight, rows: rows1 })
  let refused = 0
  let coveredWithheld = 0
  for (let step = 0; step < 5; step += 1) {
    if (tightReply.op !== "ok") {
      refused += 1
      break
    }
    const covers = summaryCovers(tightReply)
    const out = withheldIds(tightReply)
    coveredWithheld += out.filter((id) => covers.includes(id)).length
    if (!tightReply.fold) break
    const bound = Number(tightReply.fold.bound ?? 20)
    tightReply = await call({
      op: "commit",
      session,
      fold: tightReply.fold.id,
      summary: sized(Math.min(bound, 20)),
    })
    if (tightReply.op !== "ok") {
      refused += 1
      break
    }
    tightReply = await call({ op: "sync", session, limit: tight, rows: rows1 })
  }
  check(
    "the tight window keeps answering instead of refusing its own summary",
    refused === 0,
    `refused=${refused} type=${String(tightReply?.kind ?? "ok")}`,
  )
  check(
    "no summary names a row the projection left out",
    coveredWithheld === 0,
    `overlap=${coveredWithheld}`,
  )
  check(
    "and the covered payload was never the row withheld",
    withheldIds(tightReply).every((id) => !coveredPayload.includes(id)),
    `withheld=${withheldIds(tightReply).join(",")} covered=${coveredPayload.join(",")}`,
  )
  check(
    "the turn is either sized or honestly over",
    withheldOf(tightReply) > 0 || Number(tightReply.tokens ?? 0) <= ceilingOf(tightReply, tight),
    `withheld=${withheldOf(tightReply)} tokens=${tightReply.tokens} ceiling=${ceilingOf(tightReply, tight)}`,
  )
}

// ------------- 11. a later fold must not reach for a row already withheld
{
  // The same history can be asked for a projection more than once, and after an
  // omission it is still over the window, so a fold is offered in the same
  // breath. The withheld rows are still in the kernel's render, so a span built
  // from slots would happily cover one — and the summary would be refused from
  // then on. A withheld row is a wall on every fold path.
  const session = "ses_omit_then_fold"
  // Over the window with room for both moves: the payload is large enough to be
  // worth withholding, and the rows around it are small enough that a fold over
  // them is still offered once it is gone.
  const tight = 900
  const payload = (tokens: number) => "p".repeat(tokens * 4)
  const rows1 = [
    ...rows(6, 0),
    callRow("msg_call0", "call_0", "file 0"),
    payloadRow("msg_result0", "call_0", payload(1_400)),
    ...rows(14, 7),
  ]
  const summaryCovers = (reply: any): string[] =>
    (Array.isArray(reply?.projection) ? reply.projection : [])
      .filter((entry: any) => entry?.kind === "summary")
      .flatMap((entry: any) => (entry.covers ?? []).map(String))
  const withheldIds = (reply: any): string[] =>
    Array.isArray(reply?.withheld?.ids) ? reply.withheld.ids.map(String) : []
  const sized = (tokens: number) => "s ".repeat(Math.max(1, tokens)).slice(0, Math.max(4, tokens * 4))

  let reply = await call({ op: "sync", session, limit: tight, rows: rows1 })
  let sawWithheld = 0
  let sawFold = 0
  let overlap = 0
  let errors = 0
  for (let step = 0; step < 6; step += 1) {
    if (reply.op !== "ok") {
      errors += 1
      break
    }
    sawWithheld += withheldOf(reply)
    const covers = summaryCovers(reply)
    const out = withheldIds(reply)
    overlap += out.filter((id) => covers.includes(id)).length
    if (!reply.fold) {
      reply = await call({ op: "sync", session, limit: tight, rows: rows1 })
      continue
    }
    sawFold += 1
    const bound = Number(reply.fold.bound ?? 20)
    reply = await call({
      op: "commit",
      session,
      fold: reply.fold.id,
      summary: sized(Math.min(bound, 20)),
    })
    if (reply.op !== "ok") {
      errors += 1
      break
    }
    reply = await call({ op: "sync", session, limit: tight, rows: rows1 })
  }
  check("the omission lands first", sawWithheld > 0, `withheld=${sawWithheld}`)
  check(
    "and a fold is still offered under the same rows",
    sawFold > 0,
    `offers=${sawFold} type=${String(reply?.kind ?? "ok")}`,
  )
  check("no reply is an obligation refusal", errors === 0, `errors=${errors}`)
  check("no summary covers a withheld row", overlap === 0, `overlap=${overlap}`)
}

rmSync(dir, { recursive: true, force: true })

if (failures > 0) {
  console.log(`FAIL (${failures} of ${checks})`)
  process.exit(1)
}
console.log(`PASS ${checks} claims`)
// A daemon killed by the `gap` fault leaves its `child.exited` promise pending and
// an abandoned session process may still be holding the pipe open, so the runtime
// has nothing left to do but does not exit on its own. The claims are printed;
// exiting here is what makes the runner's verdict the claims and not the clock.
process.exit(0)
