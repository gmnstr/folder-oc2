// C10 differential test: the incremental path must plan exactly like the full path.
// Run: bun checks/incremental.ts
//
// R11/R13: the daemon computes `held:{count,digest}` over its own stored bytes and
// answers every sync reply with the pair; the shim stores it, echoes it next turn,
// and never computes a digest itself. This check therefore never hashes anything —
// it compares state the daemon reported, plus the bytes of the projection arrays.
//
// R12: journal bytes are comparable only WITHIN one session (they carry a
// per-session key/nonce), so the journal assertion runs one session id through two
// paths — every row sent each turn, and only the new rows after the first turn —
// and compares the two journals byte for byte. Across sessions the differential is
// projection bytes + `held` + `tokens` + `state`, and each assertion names which of
// those it reads.
//
// To enter incremental mode this check needs a pair the daemon will accept. An
// ordinary reply is supposed to carry one (R13) and is asserted to; while that is
// missing, the pair is bootstrapped from a deliberate resync, whose reply carries
// the daemon's current pair. That keeps the differential testable without inventing
// a digest here, and the missing-field assertion stays red until the daemon lands it.
import { spawn } from "node:child_process"
import { existsSync, mkdtempSync, readFileSync, statSync } from "node:fs"
import { readdirSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { DAEMON, daemonArgv } from "./daemon-args.ts"

const SRC = `${import.meta.dir}/../project/src`

let failures = 0
let pends = 0

function check(name: string, ok: boolean, detail = "") {
  if (ok) console.log(`ok   ${name}`)
  else {
    console.log(`FAIL ${name}${detail ? ` ${detail}` : ""}`)
    failures += 1
  }
}

// --- freshness -----------------------------------------------------------------
// A daemon older than its own sources answers a previous protocol, so every verdict
// below would be about a binary nobody ships — the way a stale daemon once faked ten
// reds in checks/accounting.ts.
function freshness(): { ok: boolean; detail: string } {
  if (!existsSync(DAEMON)) return { ok: false, detail: `${DAEMON} does not exist` }
  const newest = readdirSync(SRC)
    .filter(file => file.endsWith(".rs"))
    .map(file => ({ file, mtime: statSync(join(SRC, file)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime)[0]
  if (newest === undefined) return { ok: true, detail: "no sources to compare" }
  const binary = statSync(DAEMON)
  const detail =
    `binary: mtime=${new Date(binary.mtimeMs).toISOString()} bytes=${binary.size} ` +
    `newest-source=${newest.file}@${new Date(newest.mtime).toISOString()}`
  return { ok: binary.mtimeMs >= newest.mtime, detail }
}

const fresh = freshness()
console.log(fresh.detail)
check("the daemon binary is newer than every file under project/src", fresh.ok, fresh.detail)
if (!fresh.ok) {
  console.log("skip  the differential test: build the daemon (cargo build --offline) and run this again")
  console.log(`FAIL (${failures})`)
  process.exit(1)
}

// --- transport -----------------------------------------------------------------
interface Daemon {
  call(request: Record<string, unknown>, boundMs?: number): Promise<any>
  stop(): void
}

// Every wait is bounded and every waiter carries the child it was issued on, so a
// request whose reply never arrives fails the suite by name inside the bound
// instead of hanging it (R26), and a reply from a replaced child is never read as
// the answer to a later request. The shape is the plugin's own (R22 sweep,
// plugin/index.ts:440-471).
const BOUND_MS = 15_000
// Section D carries row sets up to 20 MiB, and a sync over that material is heavy
// legitimate work rather than a hang: it gets its own bound so the deadline
// measures a stuck daemon and not a large request. Any bound is still a bound — an
// unanswering daemon fails the suite by name inside it (R26).
const HEAVY_MS = 180_000
let generations = 0
type Waiter = {
  generation: number
  verb: string
  settle: (reply: any) => void
  fail: (error: Error) => void
}

function daemon(dir: string): Daemon {
  const generation = ++generations
  const [bin, ...args] = daemonArgv(dir)
  const child = spawn(bin, args, { stdio: ["pipe", "pipe", "inherit"] })
  let waiters: Waiter[] = []
  let buffer = ""
  const failOutstanding = (why: string) => {
    const doomed = waiters
    waiters = []
    if (doomed.length === 0) return
    const verbs = doomed.map((waiter) => waiter.verb).join(", ")
    for (const waiter of doomed) {
      waiter.fail(new Error(`${why}: ${doomed.length} request(s) outstanding (${verbs}) on child ${generation}`))
    }
  }
  child.stdout.setEncoding("utf8")
  child.stdout.on("data", (chunk: string) => {
    buffer += chunk
    for (;;) {
      const newline = buffer.indexOf("\n")
      if (newline < 0) break
      const line = buffer.slice(0, newline)
      buffer = buffer.slice(newline + 1)
      if (line.trim() === "") continue
      const waiter = waiters.shift()
      if (waiter === undefined) continue
      try {
        waiter.settle(JSON.parse(line))
      } catch (error) {
        waiter.fail(new Error(`the daemon's reply to "${waiter.verb}" is not JSON: ${String(error)}`))
      }
    }
  })
  child.on("exit", () => failOutstanding("the daemon exited"))
  return {
    call(request: Record<string, unknown>, boundMs = BOUND_MS) {
      const verb = String(request?.verb ?? "request")
      return new Promise((resolve, reject) => {
        let settled = false
        let timer: ReturnType<typeof setTimeout> | undefined
        const waiter: Waiter = {
          generation,
          verb,
          settle: (reply) => {
            if (settled) return
            settled = true
            clearTimeout(timer)
            resolve(reply)
          },
          fail: (error) => {
            if (settled) return
            settled = true
            clearTimeout(timer)
            reject(error)
          },
        }
        timer = setTimeout(() => {
          // A timeout is fatal to the transport, never just to this request: the
          // child would still write its answer and a later request would read it.
          failOutstanding(`the daemon did not answer "${verb}" within ${boundMs} ms`)
          child.kill()
        }, boundMs)
        waiters.push(waiter)
        child.stdin.write(`${JSON.stringify({ version: 2, ...request })}\n`, (error) => {
          if (error) waiter.fail(new Error(`the daemon's stdin refused a "${verb}" request: ${String(error)}`))
        })
      })
    },
    stop() {
      failOutstanding("the daemon was stopped")
      child.kill()
    },
  }
}

// --- fixtures ------------------------------------------------------------------
// A wire row is the id plus the raw message object: `rows_of` at
// project/src/main.rs:903 refuses a row without both, so a fixture that sends the
// message fields at the top level is rejected with `bad_row: row 0 has no raw
// message` and every assertion below would then be comparing two refusals.
const row = (i: number, text = `row ${i} carries a line of ordinary history`) => ({
  id: `msg_i_${String(i).padStart(5, "0")}`,
  raw: { role: "user", content: [{ type: "text", text }] },
})
const rows = (n: number) => Array.from({ length: n }, (_unused, i) => row(i))
const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value), "utf8")

function projectionOf(reply: any) {
  return Array.isArray(reply?.projection) ? reply.projection : null
}

function resynced(reply: any): boolean {
  return reply?.ok === false && reply?.resync === true && reply?.error?.code === "resync"
}

function pairOf(reply: any): { count: number; digest: string } | undefined {
  const held = reply?.held
  if (held === undefined || typeof held.count !== "number" || typeof held.digest !== "string") return undefined
  return { count: held.count, digest: held.digest }
}

/** The pair the daemon currently holds, read from a deliberate resync reply. */
async function bootstrap(target: Daemon, session: string, target_tokens: number, boundMs = BOUND_MS) {
  const refused = await target.call(
    {
      verb: "sync",
      session,
      target_tokens,
      deficit: 0,
      rows: [],
      held: { count: 0, digest: "not-a-digest" },
    },
    boundMs,
  )
  return resynced(refused) ? pairOf(refused) : undefined
}

const dir = mkdtempSync(join(tmpdir(), "acp-incremental-"))
const one = daemon(dir)

try {
  // --- A. the two paths plan identically, step by step -------------------------
  // Read: projection bytes + tokens + state (R12's cross-session triple).
  {
    const fullSession = "ses_incremental_full"
    const incSession = "ses_incremental_inc"
    const LIMIT = 20_000
    let pair: { count: number; digest: string } | undefined = undefined
    let identical = true
    let detail = ""

    for (const step of [4, 8, 12, 16, 20]) {
      const carried = rows(step)
      const full = await one.call({ verb: "sync", session: fullSession, target_tokens: LIMIT, deficit: 0, rows: carried })

      if (pair === undefined) pair = await bootstrap(one, incSession, LIMIT)
      const sent = pair === undefined ? carried : carried.slice(pair.count)
      const inc = await one.call({
        verb: "sync",
        session: incSession,
        target_tokens: LIMIT,
        deficit: 0,
        rows: sent,
        ...(pair === undefined ? {} : { held: { count: pair.count, digest: pair.digest } }),
      })

      const sameProjection = JSON.stringify(projectionOf(full)) === JSON.stringify(projectionOf(inc))
      const sameTokens = full?.tokens === inc?.tokens
      const sameState = full?.state === inc?.state
      const bothAnswered = full?.ok === true && inc?.ok === true
      if (!sameProjection || !sameTokens || !sameState || !bothAnswered) {
        identical = false
        detail =
          `step=${step} projection-equal=${sameProjection} tokens full=${full?.tokens} inc=${inc?.tokens} ` +
          `state full=${full?.state} inc=${inc?.state} ok full=${JSON.stringify(full?.ok ?? full?.error)} ` +
          `inc=${JSON.stringify(inc?.ok ?? inc?.error)}`
      }
      // Prefer the ordinary reply's pair; fall back to the bootstrap while the
      // daemon does not publish one (asserted below as an R13 gap).
      pair = pairOf(inc) ?? (await bootstrap(one, incSession, LIMIT))
    }

    check("incremental sync produces the same projection, tokens and state as a full sync", identical, detail)

    const last = await one.call({ verb: "sync", session: incSession, target_tokens: LIMIT, deficit: 0, rows: [] })
    if (last?.held === undefined) {
      check(
        "the daemon publishes held:{count,digest} on every sync reply",
        false,
        `the sync reply carried no held field; keys=${JSON.stringify(Object.keys(last ?? {}))}` +
          ` — R13 owes held:{count:0,digest:"<hex of empty>"} when nothing is held`,
      )
    } else {
      check(
        "the daemon publishes held:{count,digest} on every sync reply",
        typeof last.held.count === "number" && typeof last.held.digest === "string",
        JSON.stringify(last.held),
      )
    }
  }

  // --- B. journal bytes, within one session and one daemon ---------------------
  // R12 says the journals are comparable only within a session, and measurement
  // shows that is still too loose: the same session id on two daemons produced two
  // 720-byte journals with different bytes, because the journal carries a key/nonce
  // that is not derived from the session id alone. So the differential runs inside
  // one process: after the session holds its rows, an incremental sync (a pair plus
  // no new rows) and a full sync (every row again, no pair) must leave the journal
  // byte-identical to each other — neither may append a frame the other does not.
  {
    const journalSession = "ses_incremental_journal"
    const journalPath = join(dir, `${journalSession}.journal`)
    const carried = rows(8)
    await one.call({ verb: "sync", session: journalSession, target_tokens: 20_000, deficit: 0, rows: carried })
    const settled = existsSync(journalPath) ? readFileSync(journalPath) : null
    check("the session writes a journal this check can read", settled !== null, `${journalPath} absent`)

    const pair = await bootstrap(one, journalSession, 20_000)
    const incrementalReply = await one.call({
      verb: "sync",
      session: journalSession,
      target_tokens: 20_000,
      deficit: 0,
      rows: [],
      ...(pair === undefined ? {} : { held: { count: pair.count, digest: pair.digest } }),
    })
    const afterIncremental = existsSync(journalPath) ? readFileSync(journalPath) : null

    const fullReply = await one.call({ verb: "sync", session: journalSession, target_tokens: 20_000, deficit: 0, rows: carried })
    const afterFull = existsSync(journalPath) ? readFileSync(journalPath) : null

    check(
      "an incremental sync and a full sync of the same rows leave the journal byte-identical",
      afterIncremental !== null && afterFull !== null && afterIncremental.equals(afterFull),
      `settled=${settled?.length ?? "absent"} after-incremental=${afterIncremental?.length ?? "absent"} ` +
        `after-full=${afterFull?.length ?? "absent"} ` +
        `incremental-ok=${incrementalReply?.ok === true} full-ok=${fullReply?.ok === true} ` +
        `held=${JSON.stringify(pair ?? null)}`,
    )
  }

  // --- C. the four resync cases ------------------------------------------------
  // Each sends a pair the daemon cannot accept, requires `resync:true` with the
  // daemon's current pair, and then requires a full send to succeed.
  {
    const session = "ses_incremental_resync"
    const carried = rows(8)
    await one.call({ verb: "sync", session, target_tokens: 20_000, deficit: 0, rows: carried })
    const known = await bootstrap(one, session, 20_000)
    const count = known?.count ?? carried.length
    const pairs: Array<{ name: string; held: Record<string, unknown> }> = [
      { name: "a stale digest over the same count", held: { count, digest: "f".repeat(64) } },
      { name: "a count larger than the rows held", held: { count: count + 4, digest: known?.digest ?? "" } },
      { name: "a pair without a digest", held: { count } },
      { name: "a digest that covers a shorter prefix", held: { count: Math.max(1, count - 3), digest: known?.digest ?? "" } },
    ]
    for (const entry of pairs) {
      const reply = await one.call({ verb: "sync", session, target_tokens: 20_000, deficit: 0, rows: [], held: entry.held })
      check(
        `resync: ${entry.name} is refused with resync:true`,
        resynced(reply),
        `reply=${JSON.stringify({ ok: reply?.ok, resync: reply?.resync, error: reply?.error })}`,
      )
      check(
        `resync: ${entry.name} answers with the daemon's current held pair`,
        pairOf(reply) !== undefined,
        `held=${JSON.stringify(reply?.held)} keys=${JSON.stringify(Object.keys(reply ?? {}))}`,
      )
      const recovered = await one.call({ verb: "sync", session, target_tokens: 20_000, deficit: 0, rows: carried })
      check(
        `resync: a full send after ${entry.name} succeeds`,
        recovered?.ok === true,
        JSON.stringify({ ok: recovered?.ok, error: recovered?.error }),
      )
    }
  }

  // --- D. incremental sends strictly fewer row bytes ---------------------------
  // Read: the request body this check builds. The daemon's acceptance is asserted
  // separately, so a saving that came with a resync cannot pass as incremental.
  {
    const session = "ses_incremental_bytes"
    const sizes: Array<{ label: string; count: number }> = [
      { label: "1 MiB", count: 1 },
      { label: "5 MiB", count: 5 },
      { label: "20 MiB", count: 20 },
    ]
    for (const size of sizes) {
      const carried = Array.from({ length: size.count * 1024 }, (_unused, i) => row(i, "x".repeat(1024)))
      await one.call({ verb: "sync", session, target_tokens: 40_000_000, deficit: 0, rows: carried }, HEAVY_MS)
      const pair = await bootstrap(one, session, 40_000_000, HEAVY_MS)
      const next = Array.from({ length: 64 }, (_unused, i) => row(size.count * 1024 + i, "settled turn"))
      const fullBytes = bytes(carried.concat(next))
      const incBytes = bytes(next)
      const inc = await one.call(
        {
          verb: "sync",
          session,
          target_tokens: 40_000_000,
          deficit: 0,
          rows: next,
          ...(pair === undefined ? {} : { held: { count: pair.count, digest: pair.digest } }),
        },
        HEAVY_MS,
      )
      check(
        `incremental sends strictly fewer row bytes at ${size.label}`,
        incBytes < fullBytes && pair !== undefined && inc?.ok === true && !resynced(inc),
        `full=${fullBytes} incremental=${incBytes} accepted=${inc?.ok === true} resync=${resynced(inc)} ` +
          `held=${JSON.stringify(pair ?? null)}`,
      )
    }
  }

  // --- E. negative controls ----------------------------------------------------
  {
    const session = "ses_incremental_controls"
    const carried = rows(6)
    await one.call({ verb: "sync", session, target_tokens: 20_000, deficit: 0, rows: carried })
    // (i) a well-formed digest of the right shape must still be refused: length is
    // not evidence, content is.
    const stale = await one.call({
      verb: "sync",
      session,
      target_tokens: 20_000,
      deficit: 0,
      rows: [],
      held: { count: carried.length, digest: "a".repeat(64) },
    })
    check(
      "control: a well-formed stale digest is still refused",
      resynced(stale),
      JSON.stringify({ ok: stale?.ok, resync: stale?.resync }),
    )
    // (ii) a daemon that accepted a mismatch must turn this line red instead of
    // passing silently.
    const accepted = await one.call({
      verb: "sync",
      session,
      target_tokens: 20_000,
      deficit: 0,
      rows: [],
      held: { count: carried.length, digest: "b".repeat(64) },
    })
    check(
      "control: a daemon that accepted a mismatch would fail this line",
      resynced(accepted),
      JSON.stringify({ ok: accepted?.ok, resync: accepted?.resync, tokens: accepted?.tokens }),
    )
  }

  // --- F. this check never computes a digest (R11) -----------------------------
  {
    const own = readFileSync(new URL(import.meta.url), "utf8")
    // Spelled in pieces: a literal token would match itself and the control would
    // always fail, which is a check that measures its own spelling.
    const offenders = ["create" + "Hash(", "create" + "Hmac(", "Bun" + ".hash(", "subtle" + ".digest", "sha" + "256sum"].filter(
      token => own.includes(token),
    )
    check(
      "the check computes no digest itself",
      offenders.length === 0,
      `found ${JSON.stringify(offenders)} in its own text; the digest is the daemon's (R11)`,
    )
  }
} finally {
  one.stop()
}

// A PEND is owed work, not a pass: the file exits non-zero whenever anything
// pended, so a sweep can never read unmeasured criteria as a green leg.
const tail =
  failures > 0
    ? `FAIL (${failures}${pends > 0 ? `, ${pends} pend` : ""})`
    : pends > 0
      ? `PEND (${pends})`
      : "PASS"
console.log(tail)
if (pends > 0) console.log("a PEND is owed work: the acceptance criterion is not yet measurable, not met")
process.exit(failures === 0 && pends === 0 ? 0 : 1)
