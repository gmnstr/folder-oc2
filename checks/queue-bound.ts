// #45: the backend's request queue is bounded, and a settlement is never refused by syncs.
//
//   bun checks/queue-bound.ts      (stub child only; no daemon needed)
//
// Before the fix every request queued without limit, each holding its full history,
// so a slow daemon grew the queue for as long as the turns kept coming. Now:
//   - a sync over the request bound is refused at once with `QueueFull`, before its
//     rows are serialised;
//   - a sync over the byte bound is refused behind other work, and admitted alone;
//   - `commit` and `abandon` are admitted while syncs fill the sync bound;
//   - the counters return to zero after success, a timeout and dispose, and a
//     refused session's next request is admitted.
//
// The stub answers every line after 100 ms, so a queue of requests stays queued.

import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

const DIR = mkdtempSync(join(tmpdir(), "acp-queue-bound-"))
const STUB = `${DIR}/stub.ts`

writeFileSync(
  STUB,
  `#!/usr/bin/env bun
// Stub child: answers each line after 100 ms, in order, with the protocol version.
const decoder = new TextDecoder()
let buffer = ""
const reader = Bun.stdin.stream().getReader()
for (;;) {
  const { done, value } = await reader.read()
  if (done) break
  buffer += decoder.decode(value, { stream: true })
  for (let nl = buffer.indexOf("\\n"); nl >= 0; nl = buffer.indexOf("\\n")) {
    const line = buffer.slice(0, nl)
    buffer = buffer.slice(nl + 1)
    if (!line.trim()) continue
    const verb = JSON.parse(line).verb
    setTimeout(() => process.stdout.write(JSON.stringify({ version: 2, ok: true, verb }) + "\\n"), 100)
  }
}
`,
)
chmodSync(STUB, 0o755)

Bun.plugin({
  name: "stub-opencode-plugin",
  setup(build) {
    build.module("@opencode/plugin", () => ({
      loader: "object",
      exports: { Plugin: { define: (spec: unknown) => spec } },
    }))
  },
})

const module = (await import("../plugin/index.ts")) as any
const { Backend, PREBUILT_ROWS, QUEUE_SYNC_REQUESTS, QUEUE_SYNC_BYTES } = module
const SHIPPED = join(import.meta.dir, "..", "project", "settings-v3.json")

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const backend = new Backend(STUB, DIR, SHIPPED) as any

/** A sync request whose rows are prebuilt to `bytes` characters, as the caller builds them. */
function syncOf(bytes: number, tag: string) {
  const request: Record<string, unknown> = { verb: "sync", session: tag, target_tokens: 1, deficit: 0, rows: [] }
  // A valid JSON array of one string, so the stub can read the line.
  Object.defineProperty(request, PREBUILT_ROWS, { value: `["${"x".repeat(Math.max(0, bytes - 4))}"]`, enumerable: false })
  return request
}

const settle = (promise: Promise<unknown>): Promise<any> => promise.then(() => "ok", (error: any) => error)

// 1. The request bound: a sync for each session the daemon keeps is admitted, one more is
// refused at once.
{
  const started: Promise<unknown>[] = []
  for (let n = 0; n < QUEUE_SYNC_REQUESTS; n++) started.push(settle(backend.call({ verb: "sync", session: `s${n}`, rows: [] }, 5_000)))
  let serialised = 0
  const rowsProbe = { toJSON() { serialised++; return [] } }
  const t0 = Date.now()
  const extra: any = await settle(backend.call({ verb: "sync", session: "extra", rows: rowsProbe }, 5_000))
  const elapsed = Date.now() - t0
  check(
    "a sync over the request bound is refused with QueueFull",
    extra?.code === "queue_full",
    extra instanceof Error ? `${extra.name}: ${extra.message}` : "resolved",
  )
  check("the refusal is immediate, not behind the queue", elapsed < 100, `${elapsed} ms`)
  check("the refused request's rows are never serialised", serialised === 0, `serialised=${serialised}`)
  check(
    "the admitted requests are counted",
    backend.queued.requests === QUEUE_SYNC_REQUESTS,
    JSON.stringify(backend.queued),
  )

  // 2. Settlements are not refused while syncs fill their bound.
  const commit = settle(backend.call({ verb: "commit", session: "s0", fold: "f1", summary: "x" }, 5_000))
  const abandon = settle(backend.call({ verb: "abandon", session: "s0", fold: "f2" }, 5_000))
  check("a commit is admitted while the sync bound is full", (await commit) === "ok")
  check("an abandon is admitted while the sync bound is full", (await abandon) === "ok")
  await Promise.all(started)
}

// 3. The byte bound: a sync that would exceed the bytes waiting is refused, one that fits is not.
{
  const first = settle(backend.call(syncOf(QUEUE_SYNC_BYTES * 0.75, "big"), 5_000))
  const second = await settle(backend.call(syncOf(QUEUE_SYNC_BYTES * 0.5, "over"), 5_000))
  check(
    "a sync that would push the waiting bytes over the bound is refused",
    second?.code === "queue_full",
    second instanceof Error ? second.message : "resolved",
  )
  const third = settle(backend.call(syncOf(QUEUE_SYNC_BYTES * 0.125, "fits"), 5_000))
  check("a sync that fits the bytes bound is admitted", (await third) === "ok")
  check("the first large sync settles", (await first) === "ok")
}

// 4. A single request larger than the bytes bound runs when nothing is waiting.
{
  const alone = await settle(backend.call(syncOf(QUEUE_SYNC_BYTES * 1.25, "alone"), 5_000))
  check("a request larger than the bytes bound is admitted into an empty queue", alone === "ok", String(alone))
}

// 5. Counters return to zero after a timeout, and the refused session works again.
{
  const timedOut = await settle(backend.call({ verb: "sync", session: "slow", rows: [] }, 50))
  check("a request that times out fails with its own error", timedOut instanceof Error && (timedOut as any).code !== "queue_full")
  await Bun.sleep(300)
  check("counters are zero after a timeout", backend.queued.requests === 0 && backend.queued.bytes === 0, JSON.stringify(backend.queued))
  const again = await settle(backend.call({ verb: "sync", session: "again", rows: [] }, 5_000))
  check("the next request after a timeout is admitted and answered", again === "ok", String(again))
  check("counters are zero after success", backend.queued.requests === 0 && backend.queued.bytes === 0, JSON.stringify(backend.queued))
}

// 6. Counters return to zero after dispose, with requests still queued.
{
  const queued = [0, 1, 2].map((n) => settle(backend.call({ verb: "sync", session: `d${n}`, rows: [] }, 5_000)))
  await backend.stop()
  await Promise.all(queued)
  await Bun.sleep(50)
  check("counters are zero after dispose", backend.queued.requests === 0 && backend.queued.bytes === 0, JSON.stringify(backend.queued))
}

rmSync(DIR, { recursive: true, force: true })
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
