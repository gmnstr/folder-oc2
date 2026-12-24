// Batched folds for `folder-oc2d`.
//
// Run: bun checks/batching.ts
//
// The batched policy cuts the span the planner selected into deterministic work
// units and asks for one summary per unit in a single summariser request, then
// commits them as one proposal. This check drives that policy end to end and
// holds it to the six claims the change makes at the wire:
//
//   1. one request, several checkpoints — the fold carries more than one unit and
//      exactly one token, and every unit's rows are named once, in order;
//   2. one transaction — an accepted batch moves `commit_rev` by one and stands
//      as many blocks as it carried units, not one commit per unit;
//   3. all or nothing — a truncated answer commits nothing, and the same rows are
//      then offered once more as a single summary, which is the frozen shape;
//   4. a shared ask — the per-unit asks are a split of `summary_max_tokens`, not
//      that ask multiplied by the number of units, and a section over its own
//      bound refuses the whole answer;
//   5. derived, not stored — a daemon that never saw the store cuts the same
//      span into the same units, so a restart or a rewrite reproduces the cut;
//   6. one transaction under a fault — a commit interrupted between the applied
//      state and its floor still leaves every unit or none, and the store keeps
//      working across the restart that follows.
//
// With `span_target_tokens: 0` — the shipped value — none of this is reached:
// `checks/budget.ts` is the same daemon in its frozen shape, and this file only
// measures what the batched shape adds.

import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"
import { policyFile } from "./policy.ts"

const dir = mkdtempSync(join(tmpdir(), "acp-batching-"))
const session = "ses_batching_checks"

// A window wide enough for one span to want several 8,000-token units. At
// `target_tokens` 32,000 the pressure band is 24,000; with the protected floor
// lowered to 4,000 the release cap near the band is (24,000 − 6,048)·4/3 ≈ 23,900
// tokens, so the first span holds roughly three units. The row size is the one
// `checks/budget.ts` uses, 216 estimated tokens, so the arithmetic is readable.
const LIMIT = 32_000
const ROW_TOKENS = 216
const SPAN_TARGET = 8_000
const SUMMARY_MAX = 4_000 // `summary_max_tokens` in the shipped policy

const proc = Bun.spawn(daemonArgv(dir, [], policyFile({ span_target_tokens: SPAN_TARGET, protected_recent_tokens: 4_000 }, "batching")), {
  stdin: "pipe",
  stdout: "pipe",
  stderr: "inherit",
})

let buffer = ""
const CALL_TIMEOUT_MS = 10_000

interface Waiter {
  readonly verb: string
  settle(reply: any): void
  fail(error: Error): void
  done: boolean
}

const waiting: Waiter[] = []

function verbOf(request: unknown): string {
  const wire = request as Record<string, unknown> | null | undefined
  if (typeof wire?.verb === "string") return wire.verb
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
    waiter.fail(new Error(`the daemon did not answer ${verb} within ${CALL_TIMEOUT_MS}ms; ${waiting.length} call(s) outstanding`))
  }, CALL_TIMEOUT_MS)
  waiting.push(waiter)
}

function drain(reason: string): void {
  const parked = waiting.splice(0, waiting.length)
  for (const waiter of parked) waiter.fail(new Error(`${reason} before answering ${waiter.verb}`))
}

const decoder = new TextDecoder()
const reader = (proc.stdout as ReadableStream<Uint8Array>).getReader()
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
      if (line.trim()) {
        const next = waiting.shift()
        if (next) next.settle(JSON.parse(line))
      }
    }
  }
})()

function call(request: unknown): Promise<any> {
  return new Promise((resolve, reject) => {
    park(verbOf(request), resolve, reject)
    proc.stdin.write(`${JSON.stringify(request)}\n`)
    proc.stdin.flush?.()
  })
}

/// A second daemon. The harness above is bound to one process at module scope, so
/// the arms that need a store of their own — a daemon that has never seen this one,
/// and a store that survives a fault and a restart — bring their own reader and
/// their own waiters.
function attach(stateDir: string, settings: string, env: Record<string, string>) {
  const spawned = Bun.spawn(daemonArgv(stateDir, [], settings), {
    stdin: "pipe",
    stdout: "pipe",
    stderr: "inherit",
    env: { ...process.env, ...env },
  })
  const parked: Waiter[] = []
  let chunk = ""
  const reader = (spawned.stdout as ReadableStream<Uint8Array>).getReader()
  const pump = (async () => {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) {
        for (const waiter of parked.splice(0, parked.length)) waiter.fail(new Error(`the daemon closed its stdout before answering ${waiter.verb}`))
        return
      }
      chunk += decoder.decode(value, { stream: true })
      for (let nl = chunk.indexOf("\n"); nl >= 0; nl = chunk.indexOf("\n")) {
        const line = chunk.slice(0, nl)
        chunk = chunk.slice(nl + 1)
        if (line.trim()) {
          const next = parked.shift()
          if (next) next.settle(JSON.parse(line))
        }
      }
    }
  })()
  const ask = (request: unknown): Promise<any> =>
    new Promise((resolve, reject) => {
      const waiter: Waiter = {
        verb: verbOf(request),
        done: false,
        settle(reply: any) {
          if (waiter.done) return
          waiter.done = true
          clearTimeout(timer)
          const at = parked.indexOf(waiter)
          if (at >= 0) parked.splice(at, 1)
          resolve(reply)
        },
        fail(error: Error) {
          if (waiter.done) return
          waiter.done = true
          clearTimeout(timer)
          const at = parked.indexOf(waiter)
          if (at >= 0) parked.splice(at, 1)
          reject(error)
        },
      }
      const timer = setTimeout(() => {
        waiter.fail(new Error(`the daemon did not answer ${waiter.verb} within ${CALL_TIMEOUT_MS}ms`))
      }, CALL_TIMEOUT_MS)
      parked.push(waiter)
      spawned.stdin.write(`${JSON.stringify(request)}\n`)
      spawned.stdin.flush?.()
    })
  return { call: ask, kill: () => spawned.kill(), pump }
}

const row = (i: number, type: string, text: string) => ({
  id: `msg_${String(i).padStart(3, "0")}`,
  type,
  raw: type === "assistant" ? { type, content: [{ type: "text", text }] } : { type, text },
})
const rows = (n: number) =>
  Array.from({ length: n }, (_, i) => row(i, i % 3 === 2 ? "assistant" : "user", `message ${i} ${"lorem ipsum dolor sit amet ".repeat(32)}`))

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

/// The section headers a batched prompt asks for, in order. A frozen prompt has
/// none, which is how the fallback below is recognised.
const headers = (prompt: string) => [...String(prompt).matchAll(/=== section (\d+) of (\d+) ===/g)].map((match) => Number(match[1]))

const standsFor = (fold: any) => Number(/stands for (\d+) tokens/.exec(String(fold?.prompt ?? ""))?.[1] ?? 0)

// A rollup is a merge of summaries and asks for it with its own prompt. Under a
// batched policy it must not appear while there are rows left to fold: cutting the
// span is what removes the reason to merge early.
const isRollup = (fold: any) => String(fold?.prompt ?? "").startsWith("Merge the conversation summaries below")

/// One summariser answer, in the shape the prompt asked for. `bodies` is one body
/// per unit, and the header line is reproduced exactly.
const answer = (count: number, bodies: string[]) => bodies.map((body, index) => `=== section ${index + 1} of ${count} ===\n${body}`).join("\n")

let requests = 0 // summariser requests made: one per fold offered and answered
let commits = 0

/// Sync until a fold is offered, answering each one it offers so the projection
/// keeps moving. Returns the first fold seen at or after `from`.
async function nextFold(from: number, limit: number) {
  for (let n = from; n <= limit; n++) {
    const synced = await call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: rows(n) })
    if (synced.fold) return { n, synced }
  }
  return undefined
}

// 1. The first fold is a batch: more than one unit, one token, one prompt.
const first = await nextFold(3, 200)
check("a fold is offered at this window", Boolean(first), `rows=${first?.n}`)
const fold = first?.synced?.fold
const units = Array.isArray(fold?.units) ? fold.units : []
check("the fold carries more than one checkpoint", units.length >= 2, `units=${units.length}`)
check("and no rollup is offered while rows remain to fold", !isRollup(fold), `rollup=${isRollup(fold)}`)
check("and exactly one summariser token, so one request", typeof fold?.token === "string" && /^[0-9a-f]{32}-\d+$/.test(fold.token), `token=${String(fold?.token).length} chars`)

const asked = units.map((unit: any) => Number(unit?.summary_target_tokens ?? 0))
const bounds = units.map((unit: any) => Number(unit?.bound_tokens ?? 0))
const shared = asked.reduce((total: number, ask: number) => total + ask, 0)
check(
  "the asks are a split of summary_max_tokens, not one ask per unit",
  shared <= SUMMARY_MAX && asked.length === units.length && asked.every((ask: number) => ask >= 1),
  `asks=${JSON.stringify(asked)} sum=${shared} max=${SUMMARY_MAX} — one ask per unit would be ${SUMMARY_MAX * units.length}`,
)
check(
  "each checkpoint's acceptance bound is wider than its share of the ask",
  bounds.length === units.length && bounds.every((bound: number, index: number) => bound >= asked[index]),
  `bounds=${JSON.stringify(bounds)}`,
)

// The prompt names every section once, in order, and asks for that many sections.
const named = headers(String(fold?.prompt ?? ""))
check(
  "the prompt names each section once, in order",
  named.length === units.length && named.every((index, at) => index === at + 1),
  `headers=${JSON.stringify(named)} units=${units.length}`,
)
check(
  "the prompt states the section count the answer must reproduce",
  String(fold?.prompt ?? "").includes(`Answer with exactly ${units.length} sections`),
  `units=${units.length}`,
)

// The units partition the span: contiguous, in order, no row twice, no row missing.
const namedIds: string[] = units.flatMap((unit: any) => (Array.isArray(unit?.sources) ? unit.sources : []))
const spanIds: string[] = Array.isArray(fold?.sources) ? fold.sources : []
check(
  "the units name the span's rows once each, in order",
  namedIds.length === spanIds.length && namedIds.every((id, at) => id === spanIds[at]),
  `unit rows=${namedIds.length} span rows=${spanIds.length}`,
)
check(
  "every unit stands for less than the whole span",
  units.every((unit: any) => Number(unit?.sources?.length ?? 0) < spanIds.length),
  `span rows=${spanIds.length}`,
)

// 2. One transaction: the batch commits as many blocks as units, in one step.
const before = await call({ version: 2, verb: "status", session })
const bodies = units.map((unit: any, index: number) => `checkpoint ${index + 1} of ${units.length} stands for ${unit?.sources?.length ?? 0} rows`)
requests++
const committed = await call({ version: 2, verb: "commit", session, fold: fold.token, summary: answer(units.length, bodies) })
commits++
check("a well-formed batch is accepted", committed?.error === undefined, JSON.stringify(committed?.error ?? "").slice(0, 300))
const after = await call({ version: 2, verb: "status", session })
check(
  "the batch stands one block per checkpoint",
  Number(after?.blocks ?? 0) - Number(before?.blocks ?? 0) === units.length,
  `blocks ${before?.blocks} -> ${after?.blocks} for ${units.length} units`,
)
check(
  "and it moved the commit revision by one, not one per unit",
  Number(after?.commit_rev ?? 0) - Number(before?.commit_rev ?? 0) === 1,
  `commit_rev ${before?.commit_rev} -> ${after?.commit_rev}`,
)
check(
  "every checkpoint is active and named",
  Number(after?.active_blocks ?? 0) >= units.length,
  `active=${after?.active_blocks}`,
)
console.log(
  `MEASURE first-fitness prompts_chars=${String(fold?.prompt ?? "").length} units=${units.length} span_tokens=${standsFor(fold)} ` +
    `row_tokens=${ROW_TOKENS} bounds=${JSON.stringify(bounds)} asks=${JSON.stringify(asked)}`,
)

// 3. All or nothing: a truncated answer commits nothing.
const second = await nextFold(first?.n ?? 3, 240)
check("a later overshoot folds again", Boolean(second), `rows=${second?.n}`)
if (second?.synced?.fold) {
  const again = second.synced.fold
  const againUnits = Array.isArray(again?.units) ? again.units : []
  // Without this the truncation below would be a legal answer: a one-unit fold
  // has no sections to be missing, so "all or nothing" needs a real batch here.
  check(
    "the later fold is a batch too",
    againUnits.length >= 2 && !isRollup(again),
    `units=${againUnits.length} rollup=${isRollup(again)}`,
  )
  const beforeBad = await call({ version: 2, verb: "status", session })
  requests++
  const refused = await call({
    version: 2,
    verb: "commit",
    session,
    fold: again.token,
    summary: `=== section 1 of ${againUnits.length} ===\nthe first rows only\n`,
  })
  check(
    "a truncated batch is refused and says so",
    refused?.error?.code === "sections",
    JSON.stringify(refused?.error ?? refused).slice(0, 300),
  )
  const afterBad = await call({ version: 2, verb: "status", session })
  check(
    "and nothing was committed",
    Number(afterBad?.blocks ?? 0) === Number(beforeBad?.blocks ?? 0) &&
      Number(afterBad?.commit_rev ?? 0) === Number(beforeBad?.commit_rev ?? 0),
    `blocks ${beforeBad?.blocks} -> ${afterBad?.blocks} commit_rev ${beforeBad?.commit_rev} -> ${afterBad?.commit_rev}`,
  )

  // The same rows are offered once more — as the frozen single summary.
  const retired = await call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: rows(second.n) })
  const fallback = retired?.fold
  check("the refused rows are offered once more", Boolean(fallback), `fold=${Boolean(fallback)}`)
  const fallbackUnits = Array.isArray(fallback?.units) ? fallback.units : []
  check(
    "and that retry is a single summary, not a batch",
    Boolean(fallback) && headers(String(fallback?.prompt ?? "")).length === 0 && fallbackUnits.length <= 1,
    `headers=${JSON.stringify(headers(String(fallback?.prompt ?? "")))} units=${fallbackUnits.length}`,
  )
  if (fallback) {
    requests++
    const accepted = await call({ version: 2, verb: "commit", session, fold: fallback.token, summary: "one summary for the whole span" })
    commits++
    check("the single-summary retry is accepted", accepted?.error === undefined, JSON.stringify(accepted?.error ?? "").slice(0, 300))
  }
}

// 4. A section over its own bound refuses the whole batch.
const third = await nextFold(second?.n ?? 3, 380)
check("a third fold is offered", Boolean(third), `rows=${third?.n}`)
if (third?.synced?.fold) {
  const last = third.synced.fold
  const lastUnits = Array.isArray(last?.units) ? last.units : []
  check(
    "the third fold is a batch as well — a refusal does not turn batching off",
    lastUnits.length >= 2 && !isRollup(last),
    `units=${lastUnits.length} rollup=${isRollup(last)}`,
  )
  const beforeHeavy = await call({ version: 2, verb: "status", session })
  requests++
  const heavy = lastUnits.map((unit: any, index: number) =>
    index === 0 ? "w".repeat(Number(unit?.bound_tokens ?? 0) * 8 + 4_000) : `checkpoint ${index + 1}`,
  )
  const refused = await call({ version: 2, verb: "commit", session, fold: last.token, summary: answer(lastUnits.length, heavy) })
  check(
    "a section over its bound refuses the whole batch",
    refused?.error?.code === "over_bound" && String(refused?.error?.detail ?? refused?.error?.message ?? "").includes("section 1 of"),
    JSON.stringify(refused?.error ?? refused).slice(0, 400),
  )
  const afterHeavy = await call({ version: 2, verb: "status", session })
  check(
    "and that refusal committed nothing either",
    Number(afterHeavy?.blocks ?? 0) === Number(beforeHeavy?.blocks ?? 0),
    `blocks ${beforeHeavy?.blocks} -> ${afterHeavy?.blocks}`,
  )
}

// 5. The batch is derived from the rows and stored nowhere, so a daemon that has
// never seen this store cuts the same span into the same units.
{
  const twinDir = mkdtempSync(join(tmpdir(), "acp-batching-twin-"))
  const twinSettings = policyFile({ span_target_tokens: SPAN_TARGET, protected_recent_tokens: 4_000 }, "batching-twin")
  const twin = attach(twinDir, twinSettings, {})
  let twinFold: any = undefined
  for (let n = 3; n <= Number(first?.n ?? 3); n++) {
    const synced = await twin.call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: rows(n) })
    if (synced?.fold) twinFold = synced.fold
  }
  const twinUnits = Array.isArray(twinFold?.units) ? twinFold.units : []
  const same = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right)
  check(
    "a daemon that never saw this store cuts the same units from the same rows",
    Boolean(fold) &&
      twinUnits.length === units.length &&
      same(twinUnits.map((unit: any) => unit?.sources), units.map((unit: any) => unit?.sources)) &&
      same(twinUnits.map((unit: any) => unit?.summary_target_tokens), asked) &&
      same(twinUnits.map((unit: any) => unit?.bound_tokens), bounds) &&
      String(twinFold?.prompt ?? "") === String(fold?.prompt ?? ""),
    `units ${units.length} vs ${twinUnits.length}, same_asks=${same(twinUnits.map((unit: any) => unit?.summary_target_tokens), asked)}, same_prompt=${String(twinFold?.prompt ?? "") === String(fold?.prompt ?? "")}`,
  )
  twin.kill()
  rmSync(twinDir, { recursive: true, force: true })
  await twin.pump
}

// 6. One transaction under a fault. `FOLDER_OC2_FAULT=floor` applies the commit and
// then refuses to advance the floor, so the reply is a failure while the state is
// labelled: a restart shows whether every unit landed or none, and whether the
// store still folds afterwards.
{
  const faultDir = mkdtempSync(join(tmpdir(), "acp-batching-fault-"))
  const faultSettings = policyFile({ span_target_tokens: SPAN_TARGET, protected_recent_tokens: 4_000 }, "batching-fault")
  const armed = attach(faultDir, faultSettings, { FOLDER_OC2_FAULT: "floor" })
  let armedFold: any = undefined
  let armedAt = 0
  for (let n = 3; n <= 220; n++) {
    const synced = await armed.call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: rows(n) })
    if (synced?.fold) {
      armedFold = synced.fold
      armedAt = n
      break
    }
  }
  const armedUnits = Array.isArray(armedFold?.units) ? armedFold.units : []
  check("the fault arm reaches a batch", armedUnits.length >= 2, `units=${armedUnits.length} at n=${armedAt}`)
  const armedBodies = armedUnits.map((unit: any, index: number) => `fault arm checkpoint ${index + 1} of ${armedUnits.length}`)
  const injected = await armed.call({
    version: 2,
    verb: "commit",
    session,
    fold: armedFold?.token,
    summary: armedUnits.length > 1 ? answer(armedUnits.length, armedBodies) : "one summary",
  })
  const injectedCode = String(injected?.error?.code ?? "")
  check("the injected floor fault is reported, not hidden", injectedCode === "floor", JSON.stringify(injected?.error ?? injected).slice(0, 300))
  armed.kill()
  await armed.pump

  const recovered = attach(faultDir, faultSettings, {})
  // A restarted daemon holds no session until a sync opens one — `status` before
  // that is the "closed" refusal, not a state — so the first sync is what reads
  // the store back, and the status below describes the state it rebuilt.
  const reopened = await recovered.call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: rows(armedAt) })
  const revived = await recovered.call({ version: 2, verb: "status", session })
  check(
    "after a restart the whole batch stands, never a prefix of it",
    Number(revived?.blocks ?? 0) === armedUnits.length && Number(revived?.active_blocks ?? 0) >= armedUnits.length,
    `blocks=${revived?.blocks} active=${revived?.active_blocks} units=${armedUnits.length} first=${JSON.stringify(reopened?.error ?? "").slice(0, 200)}`,
  )
  check("and the batch moved the commit revision exactly once", Number(revived?.commit_rev ?? 0) === 1, `commit_rev=${revived?.commit_rev}`)

  let nextArmed: any = reopened?.fold ?? undefined
  for (let n = armedAt + 1; !nextArmed && n <= 380; n++) {
    const synced = await recovered.call({ version: 2, verb: "sync", session, target_tokens: LIMIT, deficit: 0, rows: rows(n) })
    if (synced?.fold) {
      nextArmed = synced.fold
      break
    }
  }
  check("the store folds again after the fault and the restart", Boolean(nextArmed), `fold=${Boolean(nextArmed)}`)
  if (nextArmed) {
    const nextUnits = Array.isArray(nextArmed.units) ? nextArmed.units : []
    const bodies = nextUnits.length > 1 ? nextUnits.map((unit: any, index: number) => `checkpoint ${index + 1}`) : ["one summary for the whole span"]
    const accepted = await recovered.call({
      version: 2,
      verb: "commit",
      session,
      fold: nextArmed.token,
      summary: nextUnits.length > 1 ? answer(nextUnits.length, bodies) : bodies[0],
    })
    check("the post-fault commit is accepted", accepted?.error === undefined, JSON.stringify(accepted?.error ?? "").slice(0, 300))
    const closed = await recovered.call({ version: 2, verb: "status", session })
    check(
      "and the batch after the fault is whole as well",
      Number(closed?.blocks ?? 0) === armedUnits.length + nextUnits.length,
      `blocks=${closed?.blocks} expected=${armedUnits.length + nextUnits.length}`,
    )
  }
  recovered.kill()
  rmSync(faultDir, { recursive: true, force: true })
  await recovered.pump
}

// 7. An answer the plugin gives up on is not always a refused answer. A batch the
// plugin abandons with `reason: "empty"` is a malformed answer like a truncated one:
// the same rows are offered once more as a single summary and then stood down. A
// silence is not a malformed answer — it says nothing about these rows — so an
// abandonment that still says `"timeout"` (an older shim, or a hand-driven one)
// records nothing: the same batch comes back with the same bounds and targets, and
// no number of timeouts stands the rows down. A cancellation — no `reason`,
// `"cancelled"`, `"superseded"` — records nothing either, because abandoning a
// proposal is not the same as failing to answer it.
{
  const ABANDON_LIMIT = 12_000
  const abandonArm = async (tag: string, reason: string | undefined) => {
    const armDir = mkdtempSync(join(tmpdir(), `acp-batching-${tag}-`))
    const settings = policyFile({ span_target_tokens: 2_500, protected_recent_tokens: 500 }, `batching-${tag}`)
    const arm = attach(armDir, settings, {})
    let at = 0
    let offered: any = undefined
    for (let n = 3; n <= 90 && !offered; n++) {
      const synced = await arm.call({ version: 2, verb: "sync", session, target_tokens: ABANDON_LIMIT, deficit: 0, rows: rows(n) })
      if (synced?.fold) {
        offered = synced.fold
        at = n
      }
    }
    const first = Array.isArray(offered?.units) ? offered.units : []
    check(`the ${tag} arm reaches a batch`, first.length >= 2, `units=${first.length} at n=${at}`)
    const request: any = { version: 2, verb: "abandon", session, fold: offered?.token }
    if (reason !== undefined) request.reason = reason
    const dropped = await arm.call(request)
    check(
      `the ${tag} abandon is accepted as a drop`,
      dropped?.dropped === true && dropped?.error === undefined,
      JSON.stringify(dropped).slice(0, 200),
    )
    const after = await arm.call({ version: 2, verb: "sync", session, target_tokens: ABANDON_LIMIT, deficit: 0, rows: rows(at) })
    const second = Array.isArray(after?.fold?.units) ? after.fold.units : []
    return { arm, armDir, at, first, after, second }
  }

  {
    const { arm, armDir, at, after, second } = await abandonArm("empty", "empty")
    check(
      `an abandon of reason "empty" offers the same rows once more as one summary, not a batch`,
      Boolean(after?.fold) && second.length <= 1,
      `units=${second.length} fold=${Boolean(after?.fold)} ${JSON.stringify(after?.error ?? "").slice(0, 200)}`,
    )
    const dropped = await arm.call({ version: 2, verb: "abandon", session, fold: after?.fold?.token, reason: "empty" })
    check(`the second empty abandon is accepted as a drop`, dropped?.dropped === true, JSON.stringify(dropped).slice(0, 200))
    const third = await arm.call({ version: 2, verb: "sync", session, target_tokens: ABANDON_LIMIT, deficit: 0, rows: rows(at) })
    check(
      `after the second empty abandon the rows are stood down, not offered again`,
      Boolean(third?.fold) === false,
      `fold=${Boolean(third?.fold)} state=${third?.state}`,
    )
    arm.kill()
    rmSync(armDir, { recursive: true, force: true })
    await arm.pump
  }

  {
    const { arm, armDir, at, first, after, second } = await abandonArm("timeout", "timeout")
    check(
      `a timeout abandon records no refusal: the same batch is offered again`,
      Boolean(after?.fold) && second.length === first.length,
      `units ${first.length} then ${second.length} fold=${Boolean(after?.fold)} ${JSON.stringify(after?.error ?? "").slice(0, 200)}`,
    )
    const pairs = (units: any[]) => JSON.stringify(units.map((unit: any) => [unit?.bound_tokens, unit?.summary_target_tokens]))
    check(
      `the silence did not shrink the ask: the same bounds and targets come back`,
      second.length === first.length && pairs(second) === pairs(first),
      `first=${pairs(first)} second=${pairs(second)}`,
    )
    const dropped = await arm.call({ version: 2, verb: "abandon", session, fold: after?.fold?.token, reason: "timeout" })
    check(`the second timeout abandon is accepted as a drop`, dropped?.dropped === true, JSON.stringify(dropped).slice(0, 200))
    const third = await arm.call({ version: 2, verb: "sync", session, target_tokens: ABANDON_LIMIT, deficit: 0, rows: rows(at) })
    const thirdUnits = Array.isArray(third?.fold?.units) ? third.fold.units : []
    check(
      `two silences are latency, not two refused summaries: the batch is still offered`,
      Boolean(third?.fold) && thirdUnits.length === first.length,
      `fold=${Boolean(third?.fold)} units=${thirdUnits.length} state=${third?.state}`,
    )
    arm.kill()
    rmSync(armDir, { recursive: true, force: true })
    await arm.pump
  }

  {
    const { arm, armDir, first, second } = await abandonArm("cancelled", undefined)
    const same = JSON.stringify(first.map((unit: any) => unit?.sources)) === JSON.stringify(second.map((unit: any) => unit?.sources))
    check(
      "an abandon with no reason records nothing: the same batch is offered again",
      second.length === first.length && same,
      `units ${first.length} vs ${second.length}, same_sources=${same}`,
    )
    arm.kill()
    rmSync(armDir, { recursive: true, force: true })
    await arm.pump
  }
}

console.log(`MEASURE summariser_requests=${requests} commits=${commits}`)
proc.kill()
rmSync(dir, { recursive: true, force: true })
await pump
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
