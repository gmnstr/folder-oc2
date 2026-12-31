// Projection digest checks for `folder-oc2d`.
//
// Run: bun checks/projection-digest.ts
//
// The reply states `projection_digest`: one canonical string over the whole
// materialised projection, so two readers holding the same digest hold the same
// entries. This file pins the canonicalisation itself — the rules are restated
// here as an independent encoder, byte for byte — and then pins the daemon to it:
// for every reply the daemon's digest must equal the digest this file computes
// from the very array the reply carries. That equality is what makes the daemon's
// digest mean something a second party can reproduce, rather than a number only
// the daemon can explain.
//
// The augmentation entry kind is another lane's (it does not exist yet). The
// canonical form is generic over entry kinds, so coverage does not depend on the
// kind existing: the mutation cases below add and edit an `augmentation` entry and
// assert the digest moves, and the daemon-equality assertion applies to whatever
// entries a reply carries on the day the kind arrives. A projection with no
// augmentation at all is exercised throughout, including across a restart.

import { mkdtempSync, rmSync } from "node:fs"
import { createHash } from "node:crypto"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"
import { policyFile } from "./policy.ts"

const TAG = "folder-oc2/projection-digest/1"

// --- The canonical form, restated independently -----------------------------
//
// Object: `{`, members sorted by the UTF-8 bytes of their names, each as
// `"name":value`, `,` between them, `}`. Array: elements in the given order.
// String: `"`, the UTF-8 bytes, with `"` as `\"`, `\` as `\\` and every byte below
// 0x20 as `\u00` plus two lowercase hex digits. Number: its decimal literal
// (every number a projection carries is an integer, checked below). true/false/
// null as those bytes. No whitespace anywhere.

const HEX = "0123456789abcdef"

function canonicalString(text: string): string {
  let out = '"'
  for (const ch of text) {
    const point = ch.codePointAt(0) ?? 0
    if (ch === '"') out += '\\"'
    else if (ch === "\\") out += "\\\\"
    else if (point < 0x20) out += `\\u00${HEX[(point >> 4) & 0xf]}${HEX[point & 0xf]}`
    else out += ch
  }
  return `${out}"`
}

function canonicalNumber(value: number): string {
  if (!Number.isInteger(value)) {
    throw new Error(`the canonical form only spells numbers as the decimal literal an integer has; got ${value}`)
  }
  return String(value)
}

function canonical(value: unknown): string {
  if (value === null) return "null"
  if (value === true) return "true"
  if (value === false) return "false"
  if (typeof value === "number") return canonicalNumber(value)
  if (typeof value === "string") return canonicalString(value)
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`
  if (typeof value === "object") {
    const members = Object.entries(value as Record<string, unknown>).sort((left, right) =>
      Buffer.compare(Buffer.from(left[0], "utf8"), Buffer.from(right[0], "utf8")),
    )
    return `{${members.map(([name, member]) => `${canonicalString(name)}:${canonical(member)}`).join(",")}}`
  }
  throw new Error(`the canonical form has no spelling for ${typeof value}`)
}

function canonicalBytes(entries: ReadonlyArray<unknown>): Uint8Array {
  let text = `${TAG} ${entries.length}\n`
  for (const entry of entries) text += `${canonical(entry)}\n`
  return new TextEncoder().encode(text)
}

function digestOf(entries: ReadonlyArray<unknown>): string {
  return createHash("sha256").update(canonicalBytes(entries)).digest("hex")
}

// --- Harness -----------------------------------------------------------------

const dir = mkdtempSync(join(tmpdir(), "acp-projection-digest-"))
const LIMIT = 1000

interface Daemon {
  call(request: unknown): Promise<any>
  kill(): Promise<void>
}

function start(): Daemon {
  const proc = Bun.spawn(daemonArgv(dir, [], policyFile()), { stdin: "pipe", stdout: "pipe", stderr: "inherit" })
  let buffer = ""
  const CALL_TIMEOUT_MS = 10_000
  interface Waiter {
    readonly verb: string
    settle(reply: any): void
    fail(error: Error): void
    done: boolean
  }
  let generation = 0
  const waiting: Waiter[] = []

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
      waiter.fail(new Error(`the daemon did not answer ${verb} within ${CALL_TIMEOUT_MS}ms; ${waiting.length} call(s) outstanding`))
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
  void (async () => {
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

  return {
    call: (request: unknown) =>
      new Promise((resolve, reject) => {
        park(verbOf(request), resolve, reject)
        proc.stdin.write(`${JSON.stringify(request)}\n`)
        proc.stdin.flush?.()
      }),
    async kill(): Promise<void> {
      proc.kill()
      await proc.exited
    },
  }
}

function verbOf(request: unknown): string {
  const wire = request as Record<string, unknown> | null | undefined
  if (typeof wire?.verb === "string") return wire.verb
  return "request"
}

const row = (i: number, type: string, text: string) => ({
  id: `msg_${String(i).padStart(3, "0")}`,
  type,
  raw: type === "assistant" ? { type, content: [{ type: "text", text }] } : { type, text },
})
const rows = (n: number, suffix = "") =>
  Array.from({ length: n }, (_, i) =>
    row(i, i % 3 === 2 ? "assistant" : "user", `message ${i} ${suffix}${"lorem ipsum dolor sit amet ".repeat(32)}`),
  )

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const hex64 = (digest: unknown): boolean => typeof digest === "string" && /^[0-9a-f]{64}$/.test(digest)
const augmented = (reply: any): any[] => (reply.projection ?? []).filter((entry: any) => entry.kind === "augmentation")

// A projection of the shape the daemon builds today: named rows, one summary
// standing where its rows stood, no augmentation entry anywhere.
const baseProjection = [
  { kind: "message", id: "msg_a" },
  { kind: "summary", block: 1, at: "msg_b", text: "CONDENSED", covers: ["msg_b", "msg_c"] },
  { kind: "message", id: "msg_d" },
]

// 1. The canonicalisation itself, before any daemon is started.
const baseDigest = digestOf(baseProjection)
check("a projection digests to 64 lowercase hex characters", hex64(baseDigest), baseDigest)
check("the same projection digests the same twice", digestOf(baseProjection) === baseDigest)
check("a projection with no entries still digests", hex64(digestOf([])), digestOf([]))
check("and it is not the digest of a projection with entries", digestOf([]) !== baseDigest)

const reordered = [baseProjection[2], baseProjection[1], baseProjection[0]]
check("reordering the entries changes the digest", digestOf(reordered) !== baseDigest, digestOf(reordered))

const respelled = baseProjection.map((entry) => {
  const members = Object.entries(entry).reverse()
  return Object.fromEntries(members)
})
check(
  "the spelling order of an object's members does not change the digest",
  digestOf(respelled) === baseDigest,
  digestOf(respelled),
)

// The augmentation entry kind does not exist in the daemon yet. The canonical
// form is generic, so adding one and editing it must move the digest now, and the
// daemon-equality assertion below covers the kind automatically once it lands.
const withAugmentation = [...baseProjection, { kind: "augmentation", at: "msg_a", text: "guide" }]
check(
  "adding an augmentation entry changes the digest",
  digestOf(withAugmentation) !== baseDigest,
  digestOf(withAugmentation),
)
const editedAugmentation = [
  ...baseProjection,
  { kind: "augmentation", at: "msg_a", text: "guidf" },
]
check(
  "one character changed in an augmentation entry changes the digest",
  digestOf(editedAugmentation) !== digestOf(withAugmentation),
  digestOf(editedAugmentation),
)
check(
  "one character changed in a summary's text changes the digest",
  digestOf(baseProjection.map((entry) => (entry.kind === "summary" ? { ...entry, text: "CONDENSEd" } : entry))) !== baseDigest,
)
check(
  "a character outside ASCII changes the digest too",
  digestOf(baseProjection.map((entry) => (entry.kind === "summary" ? { ...entry, text: "CONDENSEé" } : entry))) !== baseDigest,
)

// Escaping is part of the contract: a quote, a backslash and a control byte each
// have exactly one spelling, and nothing else is escaped.
const escaped = new TextDecoder().decode(canonicalBytes([{ kind: "marker", text: 'a\u001fb"c\\d\n' }]))
check(
  "a string is its UTF-8 with only quote, backslash and control bytes escaped",
  escaped === `${TAG} 1\n{"kind":"marker","text":"a\\u001fb\\"c\\\\d\\u000a"}\n`,
  JSON.stringify(escaped),
)

// --- The daemon --------------------------------------------------------------

let daemon = start()
let firstReply: any = null

try {
  const session = "ses_projection_digest_cold"
  const nine = rows(9)
  const cold = await daemon.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: nine })
  firstReply = cold
  check("a cold sync states a projection digest", hex64(cold.projection_digest), String(cold.projection_digest))
  check("the digest is the one the reply's own entries give", cold.projection_digest === digestOf(cold.projection ?? []))
  check("the cold projection carries no augmentation entry", augmented(cold).length === 0, `augmentation=${augmented(cold).length}`)
  check(
    "the digest is not the held prefix digest: they name different things",
    cold.projection_digest !== cold.held?.digest,
    `held=${String(cold.held?.digest)}`,
  )

  // The same rows sent again are the same projection, so the same digest; and the
  // held prefix over the same stored rows is unchanged, which is the existing
  // history-row prefix behaviour this change must not perturb.
  const again = await daemon.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: nine })
  check("the same projection twice gives an equal digest", again.projection_digest === cold.projection_digest)
  check("the same projection twice gives an equal entry list", JSON.stringify(again.projection) === JSON.stringify(cold.projection))
  check("the held prefix digest is unchanged by the added field", again.held?.digest === cold.held?.digest, String(again.held?.digest))
  check("the held prefix counts the same rows", again.held?.count === cold.held?.count, String(again.held?.count))

  // A fold replaces rows with a summary: different content, different digest.
  const folded = await daemon.call({ version: 2, verb: "commit", session, fold: cold.fold.token, summary: "SUMMARY-ONE" })
  check("a commit reply states a projection digest", hex64(folded.projection_digest), String(folded.projection_digest))
  check("the commit digest is the one its own entries give", folded.projection_digest === digestOf(folded.projection ?? []))
  check("the commit reply carries a summary", (folded.projection ?? []).some((entry: any) => entry.kind === "summary"))
  check("folding changes the digest", folded.projection_digest !== cold.projection_digest)

  // One character in one row is *not* a different projection while the row is
  // still named: a message entry carries the host id and nothing else, so the
  // text lives in the stored row the shim already holds, not in the projection.
  // This is the dividing line between the two digests on the reply — `held` moves
  // because the stored bytes moved, `projection_digest` does not because what the
  // model is shown did not.
  const tweakedSession = "ses_projection_digest_tweaked"
  const tweaked = await daemon.call({ version: 2, verb: "sync", session: tweakedSession, limit: LIMIT, rows: rows(9, "x") })
  check("the tweaked projection matches its own entries", tweaked.projection_digest === digestOf(tweaked.projection ?? []))
  check(
    "a row's text is not in the projection, so changing it leaves the digest alone",
    tweaked.projection_digest === cold.projection_digest,
    `${String(tweaked.projection_digest)} vs ${String(cold.projection_digest)}`,
  )
  check(
    "and the held prefix digest does move, so the two digests measure different things",
    tweaked.held?.digest !== cold.held?.digest,
    `${String(tweaked.held?.digest)} vs ${String(cold.held?.digest)}`,
  )

  await daemon.kill()

  // Determinism across process restarts, not merely within one process: a fresh
  // daemon on the same state directory must state the same digest for the same
  // projection, and that projection carries no augmentation entry.
  daemon = start()
  const replayed = await daemon.call({ version: 2, verb: "sync", session, limit: LIMIT, rows: nine })
  check("a second daemon process states the same digest", replayed.projection_digest === folded.projection_digest, `${String(replayed.projection_digest)} vs ${String(folded.projection_digest)}`)
  check("the restarted daemon's entries digest to that same digest", replayed.projection_digest === digestOf(replayed.projection ?? []))
  check("the restarted daemon still states a held prefix digest", hex64(replayed.held?.digest), String(replayed.held?.digest))
  check("that projection carries no augmentation entry", augmented(replayed).length === 0)
} finally {
  await daemon.kill()
  rmSync(dir, { recursive: true, force: true })
}

check("no reply ever carried an augmentation entry", firstReply === null || augmented(firstReply).length === 0)

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
