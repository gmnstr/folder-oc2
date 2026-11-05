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

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const LIMIT = 40

function daemon(dir: string) {
  const proc = Bun.spawn([BIN, dir], { stdin: "pipe", stdout: "pipe", stderr: "inherit" })
  let buffer = ""
  const waiting: ((value: any) => void)[] = []
  const decoder = new TextDecoder()
  const reader = (proc.stdout as ReadableStream<Uint8Array>).getReader()
  const pump = (async () => {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return
      buffer += decoder.decode(value, { stream: true })
      for (let nl = buffer.indexOf("\n"); nl >= 0; nl = buffer.indexOf("\n")) {
        const line = buffer.slice(0, nl)
        buffer = buffer.slice(nl + 1)
        if (line.trim()) waiting.shift()?.(JSON.parse(line))
      }
    }
  })()
  const call = (request: unknown): Promise<any> =>
    new Promise((resolve) => {
      waiting.push(resolve)
      ;(proc.stdin as any).write(`${JSON.stringify(request)}\n`)
      ;(proc.stdin as any).flush?.()
    })
  const stop = async () => {
    proc.kill()
    await pump
  }
  return { call, stop }
}

const row = (i: number, type: string, text: string) => ({
  id: `msg_${String(i).padStart(3, "0")}`,
  type,
  raw: type === "assistant" ? { type, content: [{ type: "text", text }] } : { type, text },
})
const rows = (n: number) =>
  Array.from({ length: n }, (_, i) => row(i, i % 3 === 2 ? "assistant" : "user", `turn ${i}: ${"detail ".repeat(28)}`))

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
  const first = await d.call({ op: "sync", session: rewriteSession, limit: LIMIT, rows: rows(16) })
  check("the first fold is proposed", Boolean(first.fold), `tokens=${first.tokens}`)
  const one = await d.call({
    op: "commit",
    session: rewriteSession,
    fold: first.fold?.id,
    summary: "FIRST-SUMMARY: the opening turns",
  })
  check("the first fold commits", one.op === "ok", one.detail ?? "")

  const second = await d.call({ op: "sync", session: rewriteSession, limit: LIMIT, rows: rows(24) })
  check("the second fold is proposed", Boolean(second.fold), `tokens=${second.tokens}`)
  const two = await d.call({
    op: "commit",
    session: rewriteSession,
    fold: second.fold?.id,
    summary: "SECOND-SUMMARY: the opening turns and what followed",
  })
  check("the second fold commits", two.op === "ok", two.detail ?? "")

  const before = await d.call({ op: "status", session: rewriteSession })
  check("two blocks are held", before.blocks === 2, `blocks=${before.blocks}`)
  check("the projection renders before the rewrite", typeof before.tokens === "number", JSON.stringify(before))
  const commitsBefore = before.commit_rev

  // Same ids, same length, one row's text replaced — invisible to an id comparison.
  const sameIds = rows(24)
  const unchanged = await d.call({ op: "sync", session: rewriteSession, limit: LIMIT, rows: sameIds })
  check(
    "an unchanged sync reports no rewrite",
    unchanged.op === "ok" && unchanged.rewrite === undefined,
    JSON.stringify(unchanged.rewrite ?? null),
  )

  const grown = await d.call({ op: "sync", session: rewriteSession, limit: LIMIT, rows: rows(28) })
  check(
    "an append-only sync reports no rewrite",
    grown.op === "ok" && grown.rewrite === undefined,
    JSON.stringify(grown.rewrite ?? null),
  )

  const drifted = rows(28)
  drifted[3] = { ...drifted[3], raw: { ...drifted[3].raw, text: "turn 3: REWRITTEN BY THE HOST" } }
  const rewired = await d.call({ op: "sync", session: rewriteSession, limit: LIMIT, rows: drifted })
  const rewrite = rewired.rewrite
  check("a same-id text change is reported as a rewrite", rewired.op === "ok" && Boolean(rewrite), rewired.detail ?? "")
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

  const after = await d.call({ op: "status", session: rewriteSession })
  check("the projection is renderable again", typeof after.tokens === "number", JSON.stringify(after))
  check("the re-projection advanced the commit revision", after.commit_rev > commitsBefore, `${commitsBefore} -> ${after.commit_rev}`)

  const extended = [...drifted, ...rows(48).slice(drifted.length)]
  const resumed = await d.call({ op: "sync", session: rewriteSession, limit: LIMIT, rows: extended })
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
  const first = await d.call({ op: "sync", session: orphanSession, limit: LIMIT, rows: rows(16) })
  const one = await d.call({
    op: "commit",
    session: orphanSession,
    fold: first.fold?.id,
    summary: "FIRST-SUMMARY: the opening turns",
  })
  check("the parent case folds once", one.op === "ok", one.detail ?? "")

  // A second leaf stands beside the first, and once two blocks are active the
  // ladder offers the merge before another fold. The merge is what makes a
  // parent here: a block whose children are blocks. Merging a block with the
  // rows behind it is not a move the daemon has any more.
  const sibling = await d.call({ op: "sync", session: orphanSession, limit: LIMIT, rows: rows(N) })
  check("a second leaf is proposed beside the first", Boolean(sibling.fold) && sibling.fold?.parent === false, JSON.stringify(sibling.fold ?? null))
  const two = await d.call({
    op: "commit",
    session: orphanSession,
    fold: sibling.fold?.id,
    summary: "SECOND-SUMMARY",
  })
  check("the second leaf commits", two.op === "ok", two.detail ?? "")

  // A merge's summary is bounded by a third of the window, so this is a label
  // and nothing more: the parent this commits stands over a large body of rows
  // in a narrow window. That edge — a block that consumes two others — is what
  // the rewrite below is about: a retirement may not outlive the block it names.
  const nested = await d.call({ op: "sync", session: orphanSession, limit: LIMIT, rows: rows(N) })
  check("a merge is proposed over the two standing blocks", nested.fold?.parent === true, JSON.stringify(nested.fold ?? null))
  const three = await d.call({
    op: "commit",
    session: orphanSession,
    fold: nested.fold?.id,
    summary: "THIRD-SUMMARY: both halves",
  })
  check("the merge commits", three.op === "ok", three.detail ?? "")

  const drifted = rows(N)
  drifted[2] = { ...drifted[2], raw: { ...drifted[2].raw, text: "turn 2: REWRITTEN IN THE CHILD" } }
  const rewired = await d.call({ op: "sync", session: orphanSession, limit: LIMIT, rows: drifted })
  const rewrite = rewired.rewrite
  check("the rewrite under a parent is reported", rewired.op === "ok" && Boolean(rewrite), rewired.detail ?? "")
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

  const after = await d.call({ op: "status", session: orphanSession })
  check("the projection renders after the nested rewrite", typeof after.tokens === "number", JSON.stringify(after))
  check("the nested rewrite advanced the commit revision", after.commit_rev === rewrite?.reproject?.commit_rev, `${after.commit_rev}`)

  // Durable recovery: a fresh process on the same directory must reopen the journal
  // the rewrite wrote and render the same projection.
  await d.stop()
  const reopened = daemon(orphanDir)
  // `sync` is what opens a session: the daemon binds the store, recovers the
  // journal and compares the rows the host holds against the bytes it bound.
  const replay = await reopened.call({ op: "sync", session: orphanSession, limit: LIMIT, rows: drifted })
  check("the rewrite survives a restart", replay.op === "ok" && replay.rewrite === undefined, JSON.stringify(replay.rewrite ?? replay.detail ?? null))
  const recovered = await reopened.call({ op: "status", session: orphanSession })
  check("recovery renders the projection again", recovered.op === "ok" && typeof recovered.tokens === "number", JSON.stringify(recovered))
  check("recovery keeps the re-projection's revision", recovered.commit_rev === after.commit_rev, `${recovered.commit_rev} vs ${after.commit_rev}`)

  const resumed = await reopened.call({ op: "sync", session: orphanSession, limit: LIMIT, rows: rows(N + 8) })
  check("folding resumes after the nested rewrite", Boolean(resumed.fold), `tokens=${resumed.tokens}`)
  const folded = await reopened.call({
    op: "commit",
    session: orphanSession,
    fold: resumed.fold?.id,
    summary: "THIRD-SUMMARY: the child rewrite and what followed",
  })
  check("the resumed fold commits", folded.op === "ok", folded.detail ?? "")
  await reopened.stop()
}
rmSync(orphanDir, { recursive: true, force: true })

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
