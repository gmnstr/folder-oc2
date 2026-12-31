#!/usr/bin/env bun
/**
 * The augmentation entry, from the daemon's wire to the shim's projection.
 *
 * The entry is a row the caller maintains beside the conversation: the daemon
 * emits it at the head of the projection, never in place of a host row, and the
 * shim stands it at arrival index 0. What that buys is a row the projection
 * carries without the ledger deciding about it — so the checks here are mostly
 * about what augmentation must *not* touch: the keep/drop split, the rows a
 * fold removed, and the price of a turn before it was stated.
 *
 * Everything that can be read from a reply is read from a reply. The one
 * exception is the fold account: `removedRowsOf` is about the projection the
 * plugin holds, so it is driven with the plugin's own `applyProjection` over the
 * same entries the daemon emits.
 *
 * Kills the daemon it spawned; exits non-zero if any named assertion fails.
 */
import { mkdtempSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args"
import { policyFile } from "./policy"
import type { Message, ProjectionEntry } from "../plugin/projection"
import { applyProjection } from "../plugin/projection"

// `plugin/index.ts` imports `@opencode/plugin`, which only exists inside a host:
// the stub has to be registered before that module is evaluated, so it is
// imported dynamically below rather than beside the imports above.
Bun.plugin({
  name: "stub-opencode-plugin",
  setup(build) {
    build.module("@opencode/plugin", () => ({
      loader: "object",
      exports: { Plugin: { define: (value: unknown) => value } },
    }))
  },
})
const { enveloped, removedRowsOf } = (await import("../plugin/index.ts")) as {
  enveloped: (projection: ReadonlyArray<ProjectionEntry>, account?: string, shared?: boolean) => ProjectionEntry[]
  removedRowsOf: (
    projection: ReadonlyArray<ProjectionEntry>,
    bare: ReadonlyArray<ProjectionEntry>,
    messages: ReadonlyArray<Message>,
    probe: ReadonlyArray<Message>,
  ) => number
}

const CALL_TIMEOUT_MS = 10_000
let failures = 0

function check(name: string, ok: boolean, detail = ""): void {
  if (!ok) failures += 1
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
}

/** One request in flight at a time, matched by the verb it asked for. */
interface Waiter {
  verb: string
  settle: (reply: unknown) => void
  fail: (why: Error) => void
  timer: ReturnType<typeof setTimeout>
}

function openDaemon(dir: string) {
  const proc = Bun.spawn(daemonArgv(dir, [], policyFile()), {
    stdin: "pipe",
    stdout: "pipe",
    stderr: "inherit",
  })
  const waiting: Waiter[] = []
  let buffer = ""
  const decoder = new TextDecoder()

  const deliver = (reply: { verb?: string }): void => {
    const at = waiting.findIndex((waiter) => waiter.verb === reply.verb)
    if (at < 0) {
      throw new Error(`a ${String(reply.verb)} reply arrived with no request waiting for it`)
    }
    const [waiter] = waiting.splice(at, 1)
    clearTimeout(waiter!.timer)
    waiter!.settle(reply)
  }

  const drain = (reason: string): void => {
    for (const waiter of waiting.splice(0)) {
      clearTimeout(waiter.timer)
      waiter.fail(new Error(`${reason} before answering ${waiter.verb}; ${waiting.length} call(s) outstanding`))
    }
  }

  const reader = proc.stdout.getReader()
  void (async () => {
    try {
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        let at = buffer.indexOf("\n")
        while (at >= 0) {
          const line = buffer.slice(0, at)
          buffer = buffer.slice(at + 1)
          if (line.trim().length > 0) deliver(JSON.parse(line))
          at = buffer.indexOf("\n")
        }
      }
    } catch (error) {
      drain(`the daemon's output could not be read: ${String(error)}`)
      return
    }
    drain("the daemon closed its stdout")
  })()

  const call = (request: Record<string, unknown>): Promise<any> =>
    new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`the daemon did not answer ${String(request.verb)} within ${CALL_TIMEOUT_MS}ms`)),
        CALL_TIMEOUT_MS,
      )
      waiting.push({ verb: String(request.verb), settle: resolve, fail: reject, timer })
      proc.stdin.write(`${JSON.stringify(request)}\n`)
      void proc.stdin.flush()
    })

  return {
    call,
    close: (): void => {
      drain("the check closed the daemon")
      proc.kill()
    },
  }
}

const SESSION = "aug"
const LIMIT = 1000
/** Enough material that the daemon proposes a fold under this window, so the
 * keep/drop comparison can be made again on a projection a fold has changed. */
const ROWS = 9

const rows: { id: string; type: string; raw: Record<string, unknown> }[] = []
const hosts: Message[] = []
for (let index = 0; index < ROWS; index += 1) {
  const id = `msg_${String(index + 1).padStart(3, "0")}`
  const type = index % 3 === 2 ? "assistant" : "user"
  const text = `row ${index + 1} of the transcript ${"lorem ipsum dolor sit amet ".repeat(32)}`
  rows.push({
    id,
    type,
    raw: type === "assistant" ? { type, content: [{ type: "text", text }] } : { type, text },
  })
  hosts.push({ id, role: type, content: [{ type: "text", text }] } as Message)
}

/** The daemon's own price for one string: code points per four, rounded up. */
const price = (text: string): number => Math.ceil([...text].length / 4)
const augmentationOf = (reply: any): any[] =>
  (reply.projection as any[]).filter((entry) => entry.kind === "augmentation")
const kindsOf = (reply: any): string => (reply.projection as any[]).map((entry) => entry.kind).join(",")

const dir = mkdtempSync(join(tmpdir(), "folder-oc2-augmentation-"))
const daemon = openDaemon(dir)
const sync = (extra: Record<string, unknown> = {}): Promise<any> =>
  daemon.call({ version: 2, verb: "sync", session: SESSION, target_tokens: LIMIT, rows, ...extra })

try {
  // ---- the baseline: the same rows, no augmentation stated -------------------
  const base = await sync()
  check("baseline sync is ok", base.ok === true, JSON.stringify(base.error ?? "").slice(0, 200))
  const baseKeep = JSON.stringify(base.keep)
  const baseDrop = JSON.stringify(base.drop)
  const baseTokens: number = base.tokens
  const baseDigest: string = base.projection_digest
  check(
    "baseline keeps every row and has dropped none yet",
    (base.keep as string[]).length === ROWS && (base.drop as string[]).length === 0,
    `keep ${base.keep?.length}, drop ${base.drop?.length}`,
  )

  // ---- (a) the head, in slot order ------------------------------------------
  const stated = [
    { kind: "augmentation", slot: 2, text: "THIRD" },
    { kind: "augmentation", slot: 0, text: "FIRST" },
    { kind: "augmentation", slot: 1, text: "SECOND" },
  ]
  const carried = await sync({ augmentation: stated })
  check("(a) sync states a set", carried.ok === true, JSON.stringify(carried.error ?? "").slice(0, 200))
  const head = await sync({ augmentation: [{ kind: "augmentation", slot: 0, text: "ALPHA" }, { kind: "augmentation", slot: 1, text: "BETA" }] })
  const firstRow = (head.projection as any[]).findIndex((entry) => entry.kind !== "augmentation")
  check(
    "(a) augmentation entries stand at the head, before the first row",
    (head.projection as any[]).slice(0, 2).every((entry) => entry.kind === "augmentation") &&
      (head.projection as any[])[0]?.slot === 0 &&
      (head.projection as any[])[1]?.slot === 1 &&
      firstRow === 2 &&
      (head.projection as any[])[2]?.kind === "message",
    `kinds ${kindsOf(head)}; first non-augmentation at ${firstRow}`,
  )
  check(
    "(a) the daemon orders the set by slot, not by the order it arrived in",
    augmentationOf(carried).map((entry) => entry.text).join(",") === "FIRST,SECOND,THIRD",
    augmentationOf(carried).map((entry) => entry.text).join(","),
  )

  // ---- (b) keep/drop is byte-identical with and without ---------------------
  check(
    "(b) keep is byte-identical with augmentation present",
    JSON.stringify(head.keep) === baseKeep,
    `keep ${JSON.stringify(head.keep).slice(0, 120)}`,
  )
  check(
    "(b) drop is byte-identical with augmentation present",
    JSON.stringify(head.drop) === baseDrop,
    `drop ${JSON.stringify(head.drop).slice(0, 120)}`,
  )
  const placedHead = applyProjection(hosts, head.projection as ProjectionEntry[])
  check(
    "(b) the projection places the entries as messages ahead of every host row",
    placedHead.length === hosts.length + 2 &&
      placedHead[0]?.content?.[0]?.type === "text" &&
      placedHead.slice(2).every((message, at) => message.id === hosts[at]?.id),
    `placed ${placedHead.length} of ${hosts.length + 2}`,
  )

  // ---- (c) the price rises by exactly the entries' own estimate -------------
  const statedTokens = 2 // ALPHA + BETA
  const priceOfHead = augmentationOf(head).reduce((sum, entry) => sum + price(entry.text), 0)
  const wanted = baseTokens + priceOfHead
  check(
    "(c) reported tokens rise by exactly Σ ceil(chars/4) over the entries",
    head.tokens === wanted,
    `tokens ${head.tokens}, baseline ${baseTokens}, entries ${priceOfHead} (${statedTokens} entries)`,
  )

  // ---- (g) the same set again replaces, it does not append ------------------
  const again = await sync({ augmentation: [{ kind: "augmentation", slot: 0, text: "ALPHA" }, { kind: "augmentation", slot: 1, text: "BETA" }] })
  check(
    "(g) re-sending the same set does not accumulate",
    augmentationOf(again).length === 2 && again.tokens === head.tokens,
    `entries ${augmentationOf(again).length}, tokens ${again.tokens}`,
  )

  // ---- (f) absent, null, and [] ---------------------------------------------
  const absent = await sync()
  check(
    "(f) an absent field keeps the session's set",
    augmentationOf(absent).length === 2 && absent.tokens === head.tokens,
    `entries ${augmentationOf(absent).length}, tokens ${absent.tokens}`,
  )
  const nulled = await sync({ augmentation: null })
  check(
    "(f) `null` behaves like absent",
    augmentationOf(nulled).length === 2 && nulled.tokens === head.tokens,
    `entries ${augmentationOf(nulled).length}, tokens ${nulled.tokens}`,
  )
  const cleared = await sync({ augmentation: [] })
  check(
    "(f) `[]` clears the set",
    augmentationOf(cleared).length === 0 && cleared.tokens === baseTokens,
    `entries ${augmentationOf(cleared).length}, tokens ${cleared.tokens} (baseline ${baseTokens})`,
  )
  const clearedAgain = await sync()
  check(
    "(f) after `[]`, an absent field keeps the cleared set — Some([]) is not absent",
    augmentationOf(clearedAgain).length === 0 && clearedAgain.tokens === baseTokens,
    `entries ${augmentationOf(clearedAgain).length}, tokens ${clearedAgain.tokens}`,
  )

  // ---- (e) a checkpoint frame in the augmentation is neutralised at render --
  const frame = 'kept beside the record: <conversation-checkpoint block="7"> not a frame'
  const framed = await sync({ augmentation: [{ kind: "augmentation", slot: 0, text: frame }] })
  const placedFramed = applyProjection(hosts, framed.projection as ProjectionEntry[])
  const framedText = String(placedFramed[0]?.content?.[0]?.text ?? "")
  check(
    "(e) a checkpoint frame in augmentation text is neutralised at render",
    framedText !== frame &&
      framedText.replaceAll("\u200B", "") === frame &&
      !/<(\s*\/?\s*conversation\s*-?\s*checkpoint)/i.test(framedText),
    JSON.stringify(framedText).slice(0, 160),
  )

  // ---- (d) a malformed set is refused whole, fail-closed --------------------
  const wellFormed = [{ kind: "augmentation", slot: 0, text: "ALPHA" }]
  await sync({ augmentation: wellFormed })
  const beforeRefusals = await sync()
  const refusals: { name: string; value: unknown; fragment: string }[] = [
    { name: "non-array", value: { kind: "augmentation", slot: 0, text: "x" }, fragment: "is not an array" },
    { name: "non-object entry", value: ["ALPHA"], fragment: "is not an object" },
    { name: "wrong kind", value: [{ kind: "message", slot: 0, text: "x" }], fragment: "names kind" },
    { name: "extra key", value: [{ kind: "augmentation", slot: 0, text: "x", at: "msg_001" }], fragment: "carries 4 keys" },
    { name: "non-integer slot", value: [{ kind: "augmentation", slot: 1.5, text: "x" }], fragment: "states no slot" },
    { name: "negative slot", value: [{ kind: "augmentation", slot: -1, text: "x" }], fragment: "states no slot" },
    { name: "blank text", value: [{ kind: "augmentation", slot: 0, text: "   " }], fragment: "is blank" },
  ]
  for (const refusal of refusals) {
    const refused = await sync({ augmentation: refusal.value })
    check(
      `(d) ${refusal.name} is refused with code "augmentation"`,
      refused.ok === false &&
        refused.error?.code === "augmentation" &&
        String(refused.error?.detail ?? "").includes(refusal.fragment),
      `ok ${refused.ok}, code ${refused.error?.code}, detail ${JSON.stringify(refused.error?.detail ?? "").slice(0, 160)}`,
    )
  }
  const afterRefusals = await sync()
  check(
    "(d) every refusal left the session's set exactly as it was",
    JSON.stringify(augmentationOf(afterRefusals)) === JSON.stringify(augmentationOf(beforeRefusals)) &&
      afterRefusals.tokens === beforeRefusals.tokens &&
      JSON.stringify(afterRefusals.keep) === JSON.stringify(beforeRefusals.keep) &&
      JSON.stringify(afterRefusals.drop) === JSON.stringify(beforeRefusals.drop),
    `entries ${augmentationOf(afterRefusals).length}, tokens ${afterRefusals.tokens}`,
  )

  // ---- (h) a sync that carries only a fold token leaves everything alone ----
  const reconciling = await daemon.call({
    version: 2,
    verb: "sync",
    session: SESSION,
    target_tokens: LIMIT,
    rows,
    fold_token: "fold_this_daemon_never_minted",
  })
  check(
    "(h) a fold_token sync keeps augmentation, keep/drop and tokens as they were",
    reconciling.ok === true &&
      reconciling.reconciliation?.applied === false &&
      JSON.stringify(reconciling.projection) === JSON.stringify(afterRefusals.projection) &&
      JSON.stringify(reconciling.keep) === JSON.stringify(afterRefusals.keep) &&
      JSON.stringify(reconciling.drop) === JSON.stringify(afterRefusals.drop) &&
      reconciling.tokens === afterRefusals.tokens &&
      reconciling.projection_digest === afterRefusals.projection_digest,
    `ok ${reconciling.ok}, applied ${reconciling.reconciliation?.applied}, tokens ${reconciling.tokens}`,
  )

  // ---- (i) the digest is the frame: it moves with the text, and returns -----
  const noSet = await sync({ augmentation: [] })
  const oneText = await sync({ augmentation: [{ kind: "augmentation", slot: 0, text: "ALPHA" }] })
  const otherText = await sync({ augmentation: [{ kind: "augmentation", slot: 0, text: "OMEGA" }] })
  const backToNone = await sync({ augmentation: [] })
  check(
    "(i) the projection digest moves when augmentation text moves",
    oneText.projection_digest !== otherText.projection_digest,
    `${oneText.projection_digest} vs ${otherText.projection_digest}`,
  )
  check(
    "(i) the digest returns to the no-augmentation value after []",
    noSet.projection_digest === baseDigest && backToNone.projection_digest === baseDigest,
    `cleared ${noSet.projection_digest}, restored ${backToNone.projection_digest}, baseline ${baseDigest}`,
  )
  check(
    "(i) the digest covers the entries: a set and no set do not share one",
    oneText.projection_digest !== baseDigest,
    `${oneText.projection_digest} vs ${baseDigest}`,
  )

  // ---- (b) again, on a projection a fold has changed ------------------------
  //
  // Before a fold the split is (every row, none), which would let a bug that
  // charged augmentation to either list pass unnoticed. A commit takes rows off
  // the kept side, so the comparison is repeated where `drop` is not empty.
  const proposed = await sync()
  const token = proposed.fold?.token
  check(
    "(b) the fixture reaches the fold band and the daemon proposes a fold",
    typeof token === "string" && token.length > 0,
    `fold ${JSON.stringify(proposed.fold ?? null).slice(0, 120)}`,
  )
  const folded = await daemon.call({ version: 2, verb: "commit", session: SESSION, fold: token, summary: "SUMMARY-ONE" })
  check("(b) the proposed fold commits", folded.ok === true, JSON.stringify(folded.error ?? "").slice(0, 160))
  const foldedNone = await sync()
  const foldedSet = await sync({ augmentation: [{ kind: "augmentation", slot: 0, text: "ALPHA" }] })
  check(
    "(b) after a fold, keep/drop are byte-identical with and without augmentation",
    JSON.stringify(foldedSet.keep) === JSON.stringify(foldedNone.keep) &&
      JSON.stringify(foldedSet.drop) === JSON.stringify(foldedNone.drop),
    `keep ${JSON.stringify(foldedNone.keep)}, drop ${JSON.stringify(foldedNone.drop)}`,
  )
  check(
    "(b) the folded state has rows on the dropped side, so the comparison is real",
    (foldedNone.drop as string[]).length > 0 && (foldedNone.keep as string[]).length > 0,
    `keep ${foldedNone.keep?.length}, drop ${foldedNone.drop?.length}`,
  )
  check(
    "(b) the projection names exactly the kept rows, with augmentation beside them",
    (() => {
      const entries = foldedSet.projection as any[]
      const named = entries.filter((entry) => entry.kind === "message").map((entry) => entry.id).sort()
      const kept = (foldedNone.keep as string[]).slice().sort()
      const carried = entries.filter((entry) => entry.kind === "augmentation").length
      return JSON.stringify(named) === JSON.stringify(kept) && carried === 1
    })(),
    `named ${(foldedSet.projection as any[]).filter((entry) => entry.kind === "message").length}, keep ${foldedNone.keep?.length}`,
  )
  const foldedCleared = await sync({ augmentation: [] })
  check(
    "(b) clearing after the fold leaves keep/drop exactly as they were",
    JSON.stringify(foldedCleared.keep) === JSON.stringify(foldedNone.keep) &&
      JSON.stringify(foldedCleared.drop) === JSON.stringify(foldedNone.drop),
    `keep ${JSON.stringify(foldedCleared.keep).slice(0, 80)}`,
  )

  // ---- (j) the fold account does not charge augmentation to the fold -------
  const hostRows: Message[] = Array.from({ length: 12 }, (_, index) => ({
    id: `row_${index}`,
    role: "user",
    content: [{ type: "text", text: `host row ${index}` }],
  })) as Message[]
  const names = (from: number, to: number): ProjectionEntry[] =>
    hostRows.slice(from, to).map((message) => ({ kind: "message", id: message.id! }) as ProjectionEntry)
  const beside: ProjectionEntry[] = [{ kind: "augmentation", slot: 0, text: "carried beside the transcript" }]

  const removed = (projection: ProjectionEntry[]): number => {
    const bare = enveloped(projection, undefined, false)
    const probe = applyProjection(hostRows, bare)
    return removedRowsOf(projection, bare, hostRows, probe)
  }
  // Twelve rows, eight still named: the fold removed four. The augmentation
  // entry is placed beside them and is not one of the four.
  check(
    "(j) augmentation is not counted as a row the fold removed",
    removed([...beside, ...names(0, 8)]) === 4,
    `reported ${removed([...beside, ...names(0, 8)])}, expected 4`,
  )
  check(
    "(j) a projection carrying none is unchanged by the correction",
    removed(names(0, 8)) === 4,
    `reported ${removed(names(0, 8))}, expected 4`,
  )
  // The live path: a committing fold's summary carries `covers`, and that is the
  // number the notice and the model's account are about.
  const folding: ProjectionEntry = {
    kind: "summary",
    block: 1,
    at: hostRows[0]!.id!,
    text: "the four rows this stands for",
    covers: hostRows.slice(0, 4).map((message) => message.id!),
  }
  check(
    "(j) covers still answers the account when augmentation is beside it",
    (() => {
      try {
        return removed([...beside, folding, ...names(4, 8)]) === 4 && removed([folding, ...names(4, 8)]) === 4
      } catch (error) {
        return false
      }
    })(),
    `with ${(() => {
      try {
        return removed([...beside, folding, ...names(4, 8)])
      } catch (error) {
        return `error: ${String(error).slice(0, 80)}`
      }
    })()}, without ${(() => {
      try {
        return removed([folding, ...names(4, 8)])
      } catch (error) {
        return `error: ${String(error).slice(0, 80)}`
      }
    })()}`,
  )
} finally {
  daemon.close()
}

console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
