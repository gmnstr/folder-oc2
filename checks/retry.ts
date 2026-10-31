// Interrupted-transition replay checks for `acp-oc2d`.
//
// Run: bun checks/retry.ts
//
// A transition is not one write: the history is rewritten in memory, the kernel
// reconciles against it, the projection is re-committed, the floor advances — each
// one recorded separately. A crash between two of them used to leave a state no
// restart could describe: the journal had moved, the host's rows had not, and the
// next `sync` either reconciled a second time (renumbering, double-bumping the epoch)
// or refused to open at all.
//
// `ACP_OC2_FAULT` injects exactly one such failure per daemon process. This check
// drives a failed reconcile and a failed re-projection, then proves that the *next*
// daemon repairs the transition by replaying it — without `reset`, and with the rows
// settled afterwards.

import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const dir = mkdtempSync(join(tmpdir(), "acp-retry-"))
const session = "ses_retry_checks"

function daemon(fault?: string) {
  const env = { ...process.env }
  if (fault) env.ACP_OC2_FAULT = fault
  const proc = Bun.spawn([BIN, dir], { stdin: "pipe", stdout: "pipe", stderr: "inherit", env })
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
const rows = (n: number, mark = "") =>
  Array.from({ length: n }, (_, i) =>
    row(i, i % 3 === 2 ? "assistant" : "user", `message ${i} ${mark}${"lorem ipsum dolor sit amet ".repeat(12)}`),
  )

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

// --- a failed reconcile -----------------------------------------------------
const LIMIT = 500_000
const base = rows(12)
const drifted = rows(12).map((item, index) =>
  index === 3 ? row(3, "user", `message 3 REWRITTEN ${"lorem ipsum dolor sit amet ".repeat(12)}`) : item,
)

const reconcileDaemon = daemon("reconcile")
const boot = await reconcileDaemon.call({ op: "sync", session, limit: LIMIT, rows: base })
check("the first sync bootstraps", boot.op === "ok" && !boot.rewrite, boot.detail ?? `op=${boot.op}`)
const broke = await reconcileDaemon.call({ op: "sync", session, limit: LIMIT, rows: drifted })
check(
  "the injected reconcile failure surfaces",
  broke.op === "error" && broke.kind === "reconcile",
  `op=${broke.op} kind=${broke.kind} detail=${broke.detail}`,
)
await reconcileDaemon.stop()

const reconcileReplay = daemon()
const repaired = await reconcileReplay.call({ op: "sync", session, limit: LIMIT, rows: drifted })
check(
  "the next daemon repairs the interrupted rewrite by replaying it",
  repaired.op === "ok" && repaired.rewrite?.changed === 1,
  `op=${repaired.op} changed=${repaired.rewrite?.changed} epoch=${repaired.rewrite?.epoch}${
    repaired.op === "ok" ? "" : ` kind=${repaired.kind} detail=${repaired.detail}`
  }`,
)
const settled = await reconcileReplay.call({ op: "sync", session, limit: LIMIT, rows: drifted })
check("the rows are settled after the replay", settled.op === "ok" && !settled.rewrite, `rewrite=${JSON.stringify(settled.rewrite ?? null)}`)
const repairedStatus = await reconcileReplay.call({ op: "status", session })
check("the repaired session answers status", repairedStatus.op === "ok" && repairedStatus.messages === 12, `messages=${repairedStatus.messages}`)
await reconcileReplay.stop()

// --- a failed re-projection -------------------------------------------------
const reprojectSession = "ses_retry_reproject"
const foldRows = rows(12)
const reprojectDaemon = daemon("reproject")
const folded = await reprojectDaemon.call({ op: "sync", session: reprojectSession, limit: 1000, rows: foldRows })
check("a fold is proposed before the fault", Boolean(folded.fold), `tokens=${folded.tokens} fold=${folded.fold?.id}`)
const committed = folded.fold
  ? await reprojectDaemon.call({ op: "commit", session: reprojectSession, fold: folded.fold.id, summary: "a short summary of the folded prefix" })
  : { op: "error" }
check("the fold commits", committed.op === "ok", committed.detail ?? "")

// The rewrite drops the block that covered messages 0-8, which leaves those rows
// unaccounted until a re-projection runs. That is the step the fault kills.
const reprojectRows = foldRows.map((item, index) =>
  index === 3 ? row(3, "user", `message 3 REWRITTEN ${"lorem ipsum dolor sit amet ".repeat(12)}`) : item,
)
const reprojectBroke = await reprojectDaemon.call({ op: "sync", session: reprojectSession, limit: 1000, rows: reprojectRows })
check(
  "the injected re-projection failure surfaces",
  reprojectBroke.op === "error" && reprojectBroke.kind === "reproject",
  `op=${reprojectBroke.op} kind=${reprojectBroke.kind} detail=${reprojectBroke.detail}`,
)
await reprojectDaemon.stop()

const reprojectReplay = daemon()
const reprojected = await reprojectReplay.call({ op: "sync", session: reprojectSession, limit: 1000, rows: reprojectRows })
check(
  "the next daemon finishes the interrupted transition",
  reprojected.op === "ok" && reprojected.rewrite?.reproject?.mode === "committed",
  `op=${reprojected.op} kind=${reprojected.kind} detail=${reprojected.detail} reproject=${JSON.stringify(
    reprojected.rewrite?.reproject ?? null,
  )}`,
)
const reprojectedAgain = await reprojectReplay.call({ op: "sync", session: reprojectSession, limit: 1000, rows: reprojectRows })
check(
  "the re-projection is not repeated on the settled rows",
  reprojectedAgain.op === "ok" && !reprojectedAgain.rewrite,
  `rewrite=${JSON.stringify(reprojectedAgain.rewrite ?? null)}`,
)
const resumed = await reprojectReplay.call({ op: "sync", session: reprojectSession, limit: 1000, rows: reprojectRows })
check(
  "folding resumes once the accounting is restored",
  resumed.op === "ok" && Boolean(resumed.fold),
  `op=${resumed.op} tokens=${resumed.tokens} fold=${resumed.fold?.id} detail=${resumed.detail ?? ""}`,
)
const reprojectedStatus = await reprojectReplay.call({ op: "status", session: reprojectSession })
check(
  "the repaired session still answers status",
  reprojectedStatus.op === "ok" && reprojectedStatus.messages > 0,
  `messages=${reprojectedStatus.messages} blocks=${reprojectedStatus.blocks} commit_rev=${JSON.stringify(reprojectedStatus.commit_rev)}`,
)
await reprojectReplay.stop()

rmSync(dir, { recursive: true, force: true })
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
