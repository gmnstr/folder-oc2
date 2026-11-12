// Drift checks for `acp-oc2d`.
//
// Run: bun checks/drift.ts
//
// `Session::reconcile` used to compare identifiers only, so OC2 rewriting the
// text of an assistant or tool row under an unchanged `msg_…` id left the kernel
// holding stale bytes: summaries were written from them and the budget was sized
// from them. The only reaction to any mismatch was to retire the journal.
//
// Now the daemon compares `(id, text)` pairs. An unchanged prefix with new rows
// still appends; anything else is a declared rewrite — the kernel opens a new
// epoch, invalidates the blocks whose sources changed and keeps the rest — and
// the daemon re-projects the survivors so the projection stays renderable.

import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"
import { policyFile } from "./policy.ts"

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const LIMIT = 40

function daemon(dir: string) {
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
  const call = (request: unknown): Promise<any> =>
    new Promise((resolve, reject) => {
      park(verbOf(request), resolve, reject)
      proc.stdin.write(`${JSON.stringify(request)}\n`)
      proc.stdin.flush?.()
    })
  const stop = async () => {
    proc.kill()
    await pump
  }
  return { call, stop }
}

// A host row as it goes on the wire. An assistant row renders from its `content`
// parts and a user row from `text`, but the daemon compares `(id, text)`, so a
// rewrite sets `text` on either shape — on an assistant row that override is the
// drift signal rather than a second, exclusionary field.
interface RawRow {
  type: string
  content?: { type: string; text: string }[]
  text?: string
}
interface HostRow {
  id: string
  type: string
  raw: RawRow
}

const row = (i: number, type: string, text: string): HostRow => ({
  id: `msg_${String(i).padStart(3, "0")}`,
  type,
  raw: type === "assistant" ? { type, content: [{ type: "text", text }] } : { type, text },
})
const rows = (n: number): HostRow[] =>
  Array.from({ length: n }, (_, i) => row(i, i % 3 === 2 ? "assistant" : "user", `turn ${i}: ${"detail ".repeat(84)}`))

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

// --- a rewrite inside the folded prefix: both blocks go, the projection survives

const rewriteDir = mkdtempSync(join(tmpdir(), "acp-drift-rewrite-"))
const rewriteSession = "ses_drift_rewrite"
{
  const d = daemon(rewriteDir)
  const first = await d.call({ version: 2, verb: "sync", session: rewriteSession, target_tokens: LIMIT, rows: rows(16) })
  check("the first fold is proposed", Boolean(first.fold), `tokens=${first.tokens}`)
  const one = await d.call({
    version: 2,
    verb: "commit",
    session: rewriteSession,
    fold: first.fold?.token,
    summary: "FIRST-SUMMARY: the opening turns",
  })
  check("the first fold commits", one.ok === true && one.verb === "commit", one.error?.detail ?? "")

  const second = await d.call({ version: 2, verb: "sync", session: rewriteSession, target_tokens: LIMIT, rows: rows(24) })
  check("the second fold is proposed", Boolean(second.fold), `tokens=${second.tokens}`)
  const two = await d.call({
    version: 2,
    verb: "commit",
    session: rewriteSession,
    fold: second.fold?.token,
    summary: "SECOND-SUMMARY: the opening turns and what followed",
  })
  check("the second fold commits", two.ok === true && two.verb === "commit", two.error?.detail ?? "")

  const before = await d.call({ version: 2, verb: "status", session: rewriteSession })
  check("two blocks are held", before.blocks === 2, `blocks=${before.blocks}`)
  check("the projection renders before the rewrite", typeof before.tokens === "number", JSON.stringify(before))
  const commitsBefore = before.commit_rev

  // Same ids, same length, one row's text replaced — invisible to an id comparison.
  const sameIds = rows(24)
  const unchanged = await d.call({ version: 2, verb: "sync", session: rewriteSession, target_tokens: LIMIT, rows: sameIds })
  check(
    "an unchanged sync reports no rewrite",
    unchanged.ok === true && unchanged.rewrite === undefined,
    JSON.stringify(unchanged.rewrite ?? null),
  )

  const grown = await d.call({ version: 2, verb: "sync", session: rewriteSession, target_tokens: LIMIT, rows: rows(28) })
  check(
    "an append-only sync reports no rewrite",
    grown.ok === true && grown.rewrite === undefined,
    JSON.stringify(grown.rewrite ?? null),
  )

  const drifted = rows(28)
  drifted[3] = { ...drifted[3], raw: { ...drifted[3].raw, text: "turn 3: REWRITTEN BY THE HOST" } }
  const rewired = await d.call({ version: 2, verb: "sync", session: rewriteSession, target_tokens: LIMIT, rows: drifted })
  const rewrite = rewired.rewrite
  check("a same-id text change is reported as a rewrite", rewired.ok === true && Boolean(rewrite), rewired.error?.detail ?? "")
  check("the rewrite counts the changed row", rewrite?.changed === 1, JSON.stringify(rewrite))
  check("the rewrite reports no dropped rows", rewrite?.dropped === 0, JSON.stringify(rewrite))
  // Two leaves stand side by side, and a rewrite inside the first drops that
  // leaf alone. Dropping the sibling would throw away rows that did not change;
  // keeping the covering leaf would render the old bytes. These two checks
  // separate those mistakes, and the assertions further down prove the stale
  // bytes are gone from what is folded next.
  check("the leaf covering the row is dropped", rewrite?.blocks_dropped === 1, JSON.stringify(rewrite))
  check("the leaf that did not cover it survives", rewrite?.blocks_kept === 1, JSON.stringify(rewrite))
  check("the rewrite opens a new epoch", rewrite?.epoch >= 2, JSON.stringify(rewrite))
  check(
    "the survivors are re-projected in the same transaction chain",
    rewrite?.reproject?.mode === "committed" && typeof rewrite?.reproject?.commit_rev === "number",
    JSON.stringify(rewrite?.reproject ?? null),
  )

  const after = await d.call({ version: 2, verb: "status", session: rewriteSession })
  check("the projection is renderable again", typeof after.tokens === "number", JSON.stringify(after))
  check("the re-projection advanced the commit revision", after.commit_rev > commitsBefore, `${commitsBefore} -> ${after.commit_rev}`)

  const extended = [...drifted, ...rows(48).slice(drifted.length)]
  const resumed = await d.call({ version: 2, verb: "sync", session: rewriteSession, target_tokens: LIMIT, rows: extended })
  check("folding resumes without a reset", Boolean(resumed.fold), `tokens=${resumed.tokens}`)
  const prompt = String(resumed.fold?.prompt ?? "")
  check("the new fold summarises the new bytes", prompt.includes("REWRITTEN BY THE HOST"))
  check("the new fold does not carry the stale bytes", !prompt.includes("turn 3: detail"))
  await d.stop()
}
rmSync(rewriteDir, { recursive: true, force: true })

// --- a rewrite under a parent block: the child goes, and so does the block that consumed it

const orphanDir = mkdtempSync(join(tmpdir(), "acp-drift-orphan-"))
const orphanSession = "ses_drift_orphan"
{
  // Two leaves need their own material: the first fold takes everything before the
  // kept tail, so a second leaf only appears once the host has sent more rows.
  const N = 24
  const d = daemon(orphanDir)
  const first = await d.call({ version: 2, verb: "sync", session: orphanSession, target_tokens: LIMIT, rows: rows(16) })
  const one = await d.call({
    version: 2,
    verb: "commit",
    session: orphanSession,
    fold: first.fold?.token,
    summary: "FIRST-SUMMARY: the opening turns",
  })
  check("the parent case folds once", one.ok === true && one.verb === "commit", one.error?.detail ?? "")

  // A second leaf stands beside the first, and once two blocks are active the
  // ladder offers the merge before another fold. The merge is what makes a
  // parent here: a block whose children are blocks. Merging a block with the
  // rows behind it is not a move the daemon has any more.
  const sibling = await d.call({ version: 2, verb: "sync", session: orphanSession, target_tokens: LIMIT, rows: rows(N) })
  // v2 names a proposal by the ids it covers, not by a `parent` flag: `sources`
  // is the ordered list a commit consumes and `span` is the two-element pair
  // bounding it (project/src/main.rs:3213-3225). A leaf fold covers host rows,
  // so every source is a row id this check sent and the span is exactly the
  // first and last of them — a rollup, which covers blocks, states neither.
  const siblingSources = (sibling.fold?.sources ?? []) as string[]
  const siblingSpan = (sibling.fold?.span ?? null) as string[] | null
  const sentRow = (id: unknown) => typeof id === "string" && /^msg_\d{3}$/.test(id) && Number(id.slice(4)) < N
  check(
    "a second leaf is proposed beside the first",
    Boolean(sibling.fold) &&
      siblingSources.length >= 2 &&
      siblingSources.every(sentRow) &&
      Array.isArray(siblingSpan) &&
      siblingSpan.length === 2 &&
      siblingSpan[0] === siblingSources[0] &&
      siblingSpan[1] === siblingSources[siblingSources.length - 1],
    JSON.stringify(sibling.fold ?? null),
  )
  const two = await d.call({
    version: 2,
    verb: "commit",
    session: orphanSession,
    fold: sibling.fold?.token,
    summary: "SECOND-SUMMARY",
  })
  check("the second leaf commits", two.ok === true && two.verb === "commit", two.error?.detail ?? "")

  // A merge's summary is bounded by a third of the window, so this is a label
  // and nothing more: the parent this commits stands over a large body of rows
  // in a narrow window. That edge — a block that consumes two others — is what
  // the rewrite below is about: a retirement may not outlive the block it names.
  const nested = await d.call({ version: 2, verb: "sync", session: orphanSession, target_tokens: LIMIT, rows: rows(N) })
  // The merge is identified by what it covers, the only identity v2 publishes:
  // a rollup names one block handle per child it consumes, in child order
  // (`Plan::Rollup` in `Session::excerpt`, project/src/main.rs:3392-3400), and its
  // prompt is the daemon's own merge instruction. `span` is only the descriptor
  // `[sources[0], sources[last]]`; a fold over rows can never name `b<n>` handles.
  check(
    "a merge is proposed over the two standing blocks",
    Boolean(nested.fold) &&
      Array.isArray(nested.fold?.sources) &&
      nested.fold.sources.length === 2 &&
      nested.fold.sources.every((id: unknown) => /^b\d+$/.test(String(id))) &&
      Array.isArray(nested.fold?.span) &&
      nested.fold.span.length === 2 &&
      nested.fold.span[0] === nested.fold.sources[0] &&
      nested.fold.span[1] === nested.fold.sources[1] &&
      String(nested.fold?.prompt ?? "").startsWith("Merge the conversation summaries below"),
    JSON.stringify(nested.fold ?? null),
  )
  const three = await d.call({
    version: 2,
    verb: "commit",
    session: orphanSession,
    fold: nested.fold?.token,
    summary: "THIRD-SUMMARY: both halves",
  })
  check("the merge commits", three.ok === true && three.verb === "commit", three.error?.detail ?? "")

  const drifted = rows(N)
  drifted[2] = { ...drifted[2], raw: { ...drifted[2].raw, text: "turn 2: REWRITTEN IN THE CHILD" } }
  const rewired = await d.call({ version: 2, verb: "sync", session: orphanSession, target_tokens: LIMIT, rows: drifted })
  const rewrite = rewired.rewrite
  check("the rewrite under a parent is reported", rewired.ok === true && Boolean(rewrite), rewired.error?.detail ?? "")
  check("the covering child is dropped", (rewrite?.blocks_dropped ?? 0) >= 1, JSON.stringify(rewrite))
  check("the parent drops with its retired children", (rewrite?.blocks_dropped ?? 0) >= 2, JSON.stringify(rewrite))
  check("no block is left naming a block the rewrite removed", rewrite?.blocks_kept === 0, JSON.stringify(rewrite))
  check(
    "the survivors are re-projected instead of falling back",
    rewrite?.reproject?.mode === "committed" && typeof rewrite?.reproject?.commit_rev === "number",
    JSON.stringify(rewrite?.reproject ?? null),
  )
  check(
    "the re-projection carries every remaining row",
    rewrite?.reproject?.messages === N,
    JSON.stringify(rewrite?.reproject ?? null),
  )

  const after = await d.call({ version: 2, verb: "status", session: orphanSession })
  check("the projection renders after the nested rewrite", typeof after.tokens === "number", JSON.stringify(after))
  check("the nested rewrite advanced the commit revision", after.commit_rev === rewrite?.reproject?.commit_rev, `${after.commit_rev}`)

  // Durable recovery: a fresh process on the same directory must reopen the journal
  // the rewrite wrote and render the same projection.
  await d.stop()
  const reopened = daemon(orphanDir)
  // `sync` is what opens a session: the daemon binds the store, recovers the
  // journal and compares the rows the host holds against the bytes it bound.
  const replay = await reopened.call({ version: 2, verb: "sync", session: orphanSession, target_tokens: LIMIT, rows: drifted })
  check("the rewrite survives a restart", replay.ok === true && replay.verb === "sync" && replay.rewrite === undefined, JSON.stringify(replay.rewrite ?? replay.error?.detail ?? null))
  const recovered = await reopened.call({ version: 2, verb: "status", session: orphanSession })
  check("recovery renders the projection again", recovered.ok === true && typeof recovered.tokens === "number", JSON.stringify(recovered))
  check("recovery keeps the re-projection's revision", recovered.commit_rev === after.commit_rev, `${recovered.commit_rev} vs ${after.commit_rev}`)

  const resumed = await reopened.call({ version: 2, verb: "sync", session: orphanSession, target_tokens: LIMIT, rows: rows(N + 8) })
  check("folding resumes after the nested rewrite", Boolean(resumed.fold), `tokens=${resumed.tokens}`)
  const folded = await reopened.call({
    version: 2,
    verb: "commit",
    session: orphanSession,
    fold: resumed.fold?.token,
    summary: "THIRD-SUMMARY: the child rewrite and what followed",
  })
  check("the resumed fold commits", folded.ok === true && folded.verb === "commit", folded.error?.detail ?? "")
  await reopened.stop()
}
rmSync(orphanDir, { recursive: true, force: true })

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
