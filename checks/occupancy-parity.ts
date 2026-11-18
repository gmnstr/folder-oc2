// Occupancy parity: the daemon and the shim price the same projection.
//
// Run: `bun checks/occupancy-parity.ts`
//
// `checks/envelope-parity.ts` proves the two sides render one text. This file
// proves they *count* it the same way once it is dispatched: a real sync reply
// carries the daemon's own price (`reply.tokens`, `rendered_tokens`) for the
// projection it would put in front of the host, and the shim's counter walks the
// array the host would receive — the same projection, wrapped by `enveloped` and
// placed by `applyProjection`. The two numbers must agree to within
// `max(5, 1% of the total)`.
//
// The comparison is stated on the daemon's own basis: one token per four
// characters (`budget::CHARS_PER_TOKEN`). A dispatch counts with the production
// calibration instead — `estimator_prior_tokens_per_char` times
// `estimator_safety_factor`, 0.3125 · 1.05 = 0.328125 per ASCII character — which
// is deliberately 31 % above the daemon's basis: the estimator must not
// under-count a request it is about to send, and the daemon is authoritative for
// what is billed (R8). Comparing the two at 0.328125 would measure that safety
// factor, not this change, so the shim side here passes `ratio: 0.25` and says so
// in the line it prints. The ~2-token basis difference on the em dash in the
// guidance (three UTF-8 bytes for the shim, one character for the daemon) is part
// of what the tolerance absorbs.
//
// Both placements are measured: `shared_guidance` 0 puts the retrieval guidance
// inside every block; 1 hoists it into one element per projection and leaves each
// block its notice head alone.

import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { countRequest } from "../plugin/admission.ts"
import {
  CHECKPOINT_SOURCE,
  applyProjection,
  checkpointEnvelope,
  checkpointHandle,
} from "../plugin/projection.ts"
import { daemonArgv } from "./daemon-args.ts"
import { policyFile } from "./policy.ts"

Bun.plugin({
  name: "stub-opencode-plugin",
  setup(build) {
    build.module("@opencode/plugin", () => ({
      loader: "object",
      exports: { Plugin: { define: (spec: unknown) => spec } },
    }))
  },
})

const { enveloped } = (await import("../plugin/index.ts")) as {
  enveloped: (projection: ReadonlyArray<Entry>, account?: string, shared?: boolean) => Entry[]
}

type Message = Parameters<typeof applyProjection>[0][number]
type Entry = Parameters<typeof applyProjection>[1][number]

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

/// One token per four characters: `budget::CHARS_PER_TOKEN` in the daemon, and the
/// basis `plugin/index.ts` measures a dispatch in (`Math.ceil(chars / 4)`). Named
/// here so the line this check prints says which basis agreed.
const DAEMON_RATIO = 0.25

// A window and a row size chosen so the two counters differ only by their
// rounding of the same text. The shim counts the serialised array — ids, roles and
// JSON punctuation included — while the daemon counts stored text, so a dispatch of
// a few hundred tokens would measure that framing rather than the envelope. With
// rows near 21,600 characters the framing is a fraction of a percent of the total
// and the envelope is the only thing left that can move the number.
const LIMIT = 60_000
const ROW_BODY = "lorem ipsum dolor sit amet ".repeat(800)

const row = (i: number, type: string, text: string) => ({
  id: `msg_${String(i).padStart(3, "0")}`,
  type,
  raw: type === "assistant" ? { type, content: [{ type: "text", text }] } : { type, text },
})

/// The same text on the host side, in the shape `applyProjection` walks.
const hostOf = (rows: ReadonlyArray<ReturnType<typeof row>>): Message[] =>
  rows.map((item) => {
    const content = "content" in item.raw ? (item.raw as { content: Array<{ text: string }> }).content : undefined
    const text = content ? content.map((part) => part.text).join("") : String((item.raw as { text: string }).text)
    return { id: item.id, role: item.type as "user" | "assistant", content: [{ type: "text", text }] }
  })

interface Waiter {
  readonly verb: string
  settle(reply: any): void
  fail(error: Error): void
}

/// One daemon on the wire, with its own reader and its own parked calls.
function attach(stateDir: string, settings: string) {
  const proc = Bun.spawn(daemonArgv(stateDir, [], settings), {
    stdin: "pipe",
    stdout: "pipe",
    stderr: "inherit",
  })
  const parked: Waiter[] = []
  let buffer = ""
  const decoder = new TextDecoder()
  const reader = (proc.stdout as ReadableStream<Uint8Array>).getReader()

  const drain = (reason: string): void => {
    for (const waiter of parked.splice(0, parked.length)) waiter.fail(new Error(reason))
  }

  const pump = (async () => {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) {
        drain("the daemon closed its stdout")
        return
      }
      buffer += decoder.decode(value, { stream: true })
      for (let nl = buffer.indexOf("\n"); nl >= 0; nl = buffer.indexOf("\n")) {
        const line = buffer.slice(0, nl)
        buffer = buffer.slice(nl + 1)
        if (!line.trim()) continue
        const next = parked.shift()
        if (next) next.settle(JSON.parse(line))
      }
    }
  })()

  const verbOf = (request: any): string => String(request?.verb ?? "")

  const call = (request: unknown): Promise<any> =>
    new Promise((resolve, reject) => {
      const verb = verbOf(request)
      const timer = setTimeout(() => {
        const index = parked.findIndex((waiter) => waiter.verb === verb)
        if (index >= 0) parked.splice(index, 1)
        reject(new Error(`the daemon did not answer ${verb} within 10000ms`))
      }, 10_000)
      parked.push({
        verb,
        settle: (reply) => {
          clearTimeout(timer)
          resolve(reply)
        },
        fail: (error) => {
          clearTimeout(timer)
          reject(error)
        },
      })
      proc.stdin.write(`${JSON.stringify(request)}\n`)
      proc.stdin.flush?.()
    })

  return {
    call,
    close: async () => {
      proc.stdin.end?.()
      proc.kill()
      await pump.catch(() => undefined)
    },
  }
}

const rows = (n: number) =>
  Array.from({ length: n }, (_, i) => row(i, i % 3 === 2 ? "assistant" : "user", `message ${i} ${ROW_BODY}`))

/// One measured dispatch: fold once, then ask again so the reply's projection
/// carries a summary, and price that projection on both sides.
async function measure(mode: 0 | 1) {
  const dir = mkdtempSync(join(tmpdir(), `acp-occupancy-${mode}-`))
  const session = `ses_occupancy_${mode}`
  const settings = policyFile({ shared_guidance: mode }, `occupancy-${mode}`)
  const daemon = attach(dir, settings)
  try {
    let offered: any
    let at = 0
    for (let n = 3; n <= 200; n++) {
      const synced = await daemon.call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: rows(n) })
      at = n
      if (synced.fold) {
        offered = synced
        break
      }
    }
    if (!offered) throw new Error(`no fold was offered for shared_guidance ${mode}`)
    const units = Array.isArray(offered.fold.units) ? offered.fold.units : []
    const summary = units.map((_unit: any, index: number) => `=== section ${index + 1} of ${units.length} ===\nA summary of the turns before this one.`).join("\n")
    const committed = await daemon.call({ version: 2, verb: "commit", session, fold: offered.fold.token, summary })
    if (committed?.code) throw new Error(`the commit was refused: ${JSON.stringify(committed)}`)

    const reply = await daemon.call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: rows(at) })
    const projection: Entry[] = Array.isArray(reply.projection) ? reply.projection : []
    const host = hostOf(rows(at))
    const entries = enveloped(projection, undefined, mode === 1)
    const dispatched = applyProjection(host, entries)
    if (dispatched === (host as unknown)) throw new Error(`the projection did not place for shared_guidance ${mode}`)

    const shim = countRequest(dispatched, { kind: "unbounded", ratio: DAEMON_RATIO, framingBytes: 0 }).est
    const priced = Number(reply.tokens ?? 0)
    const counted = dispatched.filter((message) => message.role === "user" || message.role === "assistant").length
    return { mode, at, projection, entries, dispatched, shim, priced, counted, units: units.length }
  } finally {
    await daemon.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

const zero = await measure(0)
const one = await measure(1)

for (const measured of [zero, one]) {
  const tolerance = Math.max(5, Math.round(measured.priced * 0.01))
  const gap = Math.abs(measured.shim - measured.priced)
  check(
    `shared_guidance ${measured.mode}: shim and daemon agree within max(5, 1%)`,
    gap <= tolerance,
    `shim=${measured.shim} daemon=${measured.priced} gap=${gap} tolerance=${tolerance} (chars/4 basis, ${measured.dispatched.length} messages, ${measured.at} rows)`,
  )

  const summaries = measured.entries.filter((entry) => entry.kind === "summary")
  check(`shared_guidance ${measured.mode}: the projection carries a block`, summaries.length >= 1, `blocks=${summaries.length}`)

  const guideCount = measured.dispatched.filter((message) =>
    message.content.some(
      (part) =>
        (part as { type?: string }).type === "text" &&
        String((part as { text?: string }).text ?? "").includes("<conversation-checkpoint-guide"),
    ),
  ).length
  check(
    `shared_guidance ${measured.mode}: ${measured.mode === 1 ? "one guide elements" : "no guide element"} in the dispatched array`,
    measured.mode === 1 ? guideCount === 1 : guideCount === 0,
    `guide=${guideCount}`,
  )

  const wrapped = measured.dispatched.filter((message) =>
    message.content.some(
      (part) =>
        (part as { type?: string }).type === "text" &&
        String((part as { text?: string }).text ?? "").startsWith(`<conversation-checkpoint source="${CHECKPOINT_SOURCE}" `),
    ),
  )
  check(`shared_guidance ${measured.mode}: every block is an envelope`, wrapped.length === summaries.length, `wrapped=${wrapped.length} blocks=${summaries.length}`)
}

// The block is head-only at 1 and carries the guidance at 0. Both are asserted on
// the bytes actually dispatched, not on a re-render of the projection.
const guidanceLine = "is, how many there are, and the exact call that fetches the next one."
const bodiesOf = (messages: Message[]): string[] =>
  messages
    .map((message) => message.content.map((part) => String((part as { text?: string }).text ?? "")).join(""))
    .filter((text) => text.startsWith(`<conversation-checkpoint source="${CHECKPOINT_SOURCE}" `))

const zeroBodies = bodiesOf(zero.dispatched)
const oneBodies = bodiesOf(one.dispatched)
check(
  "shared_guidance 0: every block still carries the retrieval guidance",
  zeroBodies.length > 0 && zeroBodies.every((text) => text.includes(guidanceLine)),
  `blocks=${zeroBodies.length}`,
)
check(
  "shared_guidance 1: no block carries the retrieval guidance",
  oneBodies.length > 0 && oneBodies.every((text) => !text.includes(guidanceLine)),
  `blocks=${oneBodies.length}`,
)
check(
  "shared_guidance 1: the block is the open tag, the notice head, the body and the close",
  oneBodies.every((text) => {
    const handle = /handle="([^"]*)"/.exec(text)?.[1] ?? ""
    const body = text.slice(text.indexOf("\n", text.indexOf("this handle:")) + 1, text.lastIndexOf("\n</conversation-checkpoint>"))
    return text.startsWith(checkpointEnvelope(handle, body, undefined, true))
  }),
  `blocks=${oneBodies.length}`,
)
check(
  "shared_guidance 1: the guide element is the one text `protocol/checkpoint-envelope.txt` states",
  one.dispatched.every((message) =>
    message.content.every((part) => {
      const text = String((part as { text?: string }).text ?? "")
      if (!text.includes("<conversation-checkpoint-guide")) return true
      return text.startsWith(`<conversation-checkpoint-guide source="${CHECKPOINT_SOURCE}">\n`) && text.endsWith("\n</conversation-checkpoint-guide>")
    }),
  ),
)
check(
  "shared_guidance 1: no handle appears inside the guide element",
  one.dispatched.every((message) =>
    message.content.every((part) => {
      const text = String((part as { text?: string }).text ?? "")
      if (!text.includes("<conversation-checkpoint-guide")) return true
      return !/handle="/.test(text.replace(/<conversation-checkpoint-guide[\s\S]*<\/conversation-checkpoint-guide>/, ""))
    }),
  ),
)

// The counter the shim would use on a real dispatch, beside the daemon's. Reported
// for both placements so a later reader can see the basis difference instead of
// taking it on faith.
for (const measured of [zero, one]) {
  const production = countRequest(measured.dispatched, { kind: "unbounded", ratio: 0.3125 * 1.05, framingBytes: 0 }).est
  console.log(
    `info shared_guidance ${measured.mode}: shim ${measured.shim} (chars/4) / ${production} (production ratio) vs daemon ${measured.priced}`,
  )
}

// A block at 1 is 398 characters smaller than at 0 — the guidance and the newline
// that separated it from the body. That is the whole point of the change, and it is
// asserted on bytes rather than on a count.
if (zeroBodies.length > 0 && oneBodies.length > 0) {
  const shortestZero = [...zeroBodies].sort((a, b) => a.length - b.length)[0]
  const shortestOne = [...oneBodies].sort((a, b) => a.length - b.length)[0]
  const handle = /handle="([^"]*)"/.exec(shortestOne)?.[1] ?? ""
  check(
    "a shared block is exactly the per-block envelope minus the guidance",
    shortestZero.length - shortestOne.length === 398,
    `${shortestZero.length} − ${shortestOne.length} = ${shortestZero.length - shortestOne.length} chars for ${checkpointHandle(Number(handle.replace("blk:", "")) || 0)}`,
  )
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
