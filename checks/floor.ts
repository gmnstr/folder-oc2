// Rollback-floor failure checks for `acp-oc2d`.
//
// Run: bun checks/floor.ts
//
// The journal and the floor are written in that order: the host may only advance
// the rollback position once the state it describes is durable. When the floor
// write fails the state is already applied, so the reply has to say so and the
// daemon must not keep a cache describing the history the commit replaced. An
// earlier version returned the same error but left the row map on the old
// history, so the next sync compared the host's rows against rows that were no
// longer there.
//
// The floor is made unreadable by replacing the file with a directory: `advance`
// reads the floor before it writes, so the read fails and nothing else in the
// daemon's state changes. (The write step itself is injected in
// `checks/floor-retry.ts` with a directory at the floor's temp path.)

import { mkdirSync, mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const LIMIT = 1000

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
  Array.from({ length: n }, (_, i) => row(i, i % 3 === 2 ? "assistant" : "user", `message ${i} ${"lorem ipsum dolor sit amet ".repeat(12)}`))

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

// A floor that cannot be read: `advance` reads it before writing, and a read of a
// directory fails on every platform this runs on.
// The two kernel revisions pinned by the trees here reject the directory at
// different points of the same read: `f7c288a` reports the open/read error
// (`floor read failed: IsADirectory`), `3732412` checks the length from the metadata
// first (`floor has 4096 bytes, expected 40`). Both happen before `write_record`.
function readSide(detail: unknown): boolean {
  if (typeof detail !== "string") return false
  const named = detail.includes("floor read failed") || /floor has \d+ bytes, expected \d+/.test(detail)
  return named && !detail.includes("floor temp failed")
}

function blockFloor(dir: string, session: string) {
  const path = join(dir, `${session}.floor`)
  rmSync(path, { force: true })
  mkdirSync(path, { recursive: true })
  return path
}

function unblockFloor(dir: string, session: string) {
  rmSync(join(dir, `${session}.floor`), { recursive: true, force: true })
}

// --- A failed floor on a commit -------------------------------------------------
{
  const dir = mkdtempSync(join(tmpdir(), "acp-floor-commit-"))
  const session = "ses_floor_commit"
  const daemonOne = daemon(dir)
  const first = await daemonOne.call({ op: "sync", session, limit: LIMIT, rows: rows(12) })
  check("the session proposes a fold", Boolean(first.fold), `tokens=${first.tokens}`)
  const committed = first.fold
    ? await daemonOne.call({ op: "commit", session, fold: first.fold.id, summary: "a short summary" })
    : { op: "error" }
  check("the first fold commits", committed.op === "ok", committed.detail ?? "")

  blockFloor(dir, session)
  // The first fold shrinks the projection, so a fixed row count may sit under the
  // budget again. Grow until a fold is due, and reuse that count for the replay.
  let grown = 16
  let sync: any = { op: "ok" }
  for (; grown <= 40 && !sync.fold; grown += 2) {
    sync = await daemonOne.call({ op: "sync", session, limit: LIMIT, rows: rows(grown) })
  }
  check("a later sync proposes a fold", Boolean(sync.fold), `rows=${grown} tokens=${sync.tokens}`)
  const blocked = sync.fold
    ? await daemonOne.call({ op: "commit", session, fold: sync.fold.id, summary: "a second short summary" })
    : { op: "error" }
  check("a commit whose floor cannot be read fails", blocked.op === "error", blocked.detail ?? "")
  check("the failure is reported as a floor failure", blocked.kind === "floor", `kind=${blocked.kind}`)
  check(
    "the failure is the read step, not the write",
    readSide(blocked.detail),
    blocked.detail ?? "",
  )
  check(
    "the failure says the commit was applied",
    typeof blocked.detail === "string" && blocked.detail.includes("is applied"),
    blocked.detail ?? "",
  )

  const after = await daemonOne.call({ op: "status", session })
  check("the daemon still answers after a failed floor", after.op === "ok", after.detail ?? "")

  // The fold is in the kernel, so the daemon must not present the spent token
  // again: a cleared pending fold yields a different id, or none at all.
  const resent = await daemonOne.call({ op: "sync", session, limit: LIMIT, rows: rows(grown) })
  check("the daemon does not re-propose the applied fold", resent.fold?.id !== sync.fold?.id, `was=${sync.fold?.id} now=${resent.fold?.id ?? "none"}`)

  unblockFloor(dir, session)
  const healed = await daemonOne.call({ op: "status", session })
  check("status works once the floor is writable again", healed.op === "ok", healed.detail ?? "")
  await daemonOne.stop()
  rmSync(dir, { recursive: true, force: true })
}

// --- A failed floor on a rewrite ------------------------------------------------
{
  const dir = mkdtempSync(join(tmpdir(), "acp-floor-rewrite-"))
  const session = "ses_floor_rewrite"
  const daemonTwo = daemon(dir)
  const first = await daemonTwo.call({ op: "sync", session, limit: LIMIT, rows: rows(12) })
  check("the rewrite session proposes a fold", Boolean(first.fold), `tokens=${first.tokens}`)
  if (first.fold) {
    await daemonTwo.call({ op: "commit", session, fold: first.fold.id, summary: "a short summary" })
  }

  const changed = rows(12)
  changed[3] = {
    ...changed[3],
    raw: { ...changed[3].raw, text: `${changed[3].raw.text} and one more sentence about the same message` },
  }
  blockFloor(dir, session)
  const rewrite = await daemonTwo.call({ op: "sync", session, limit: LIMIT, rows: changed })
  check("a rewrite whose floor cannot be read fails", rewrite.op === "error", rewrite.detail ?? "")
  check("the rewrite failure is a floor failure", rewrite.kind === "floor", `kind=${rewrite.kind}`)
  check(
    "the rewrite failure is the read step, not the write",
    readSide(rewrite.detail),
    rewrite.detail ?? "",
  )

  unblockFloor(dir, session)
  // The rewrite is applied, so replaying the same rows must not look like a second
  // rewrite: the daemon's id map has to describe the history that was written.
  const replay = await daemonTwo.call({ op: "sync", session, limit: LIMIT, rows: changed })
  check("the replay of a drifted history is not a rewrite", replay.rewrite === undefined, JSON.stringify(replay.rewrite ?? null))
  check("the replay still answers", replay.op === "ok", replay.detail ?? "")
  await daemonTwo.stop()
  rmSync(dir, { recursive: true, force: true })
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
