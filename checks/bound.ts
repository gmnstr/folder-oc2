// Bound checks for `folder-oc2d`.
//
// Run: bun checks/bound.ts
//
// A summary that is larger than the thing it replaces makes the projection worse,
// and a block standing for rows may only claim a share of the window. When the
// model returns more text than the proposal allowed, the commit is refused and the
// proposal is dropped — the projection keeps the state it had, and the session can
// still serve the turn.

import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { daemonArgv } from "./daemon-args.ts"
import { policyFile } from "./policy.ts"

// `fold.replaces`/`fold.bound` were v1 names for quantities protocol v2 states in
// the prompt and in `bound_tokens`. The prompt is the daemon's own sentence, so it
// is read back rather than inferred: "this fold stands for N tokens of history".
const standsFor = (fold: any): number => Number(/stands for (\d+) tokens/.exec(String(fold?.prompt ?? ""))?.[1] ?? 0)
const BIN = `${import.meta.dir}/../project/target/debug/folder-oc2d`
const dir = mkdtempSync(join(tmpdir(), "acp-bound-"))
const session = "ses_bound_checks"
const LIMIT = 1000
const FILLER = "lorem ipsum dolor sit amet "

// Every wait is bounded and every waiter carries the child it was issued on, so a
// request whose reply never arrives fails the suite by name inside the bound
// instead of hanging it (R26), and a reply from a replaced child is never read as
// the answer to a later request. The shape is the plugin's own (R22 sweep,
// plugin/index.ts:440-471).
const BOUND_MS = 15_000
let generations = 0
type Waiter = {
  generation: number
  verb: string
  settle: (reply: any) => void
  fail: (error: Error) => void
}

/** One child's request lane: bounded waits, and waiters tagged with the child. */
function transport(child: Bun.Subprocess<"pipe", "pipe", "pipe" | "inherit">, generation: number) {
  let buffer = ""
  let waiting: Waiter[] = []
  const decoder = new TextDecoder()
  const reader = (child.stdout as ReadableStream<Uint8Array>).getReader()
  const failOutstanding = (why: string) => {
    const doomed = waiting
    waiting = []
    if (doomed.length === 0) return
    const verbs = doomed.map((waiter) => waiter.verb).join(", ")
    for (const waiter of doomed) {
      waiter.fail(new Error(`${why}: ${doomed.length} request(s) outstanding (${verbs}) on child ${generation}`))
    }
  }
  const pump = (async () => {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) {
        failOutstanding("the daemon exited")
        return
      }
      buffer += decoder.decode(value, { stream: true })
      for (let nl = buffer.indexOf("\n"); nl >= 0; nl = buffer.indexOf("\n")) {
        const line = buffer.slice(0, nl)
        buffer = buffer.slice(nl + 1)
        if (!line.trim()) continue
        const waiter = waiting.shift()
        if (waiter === undefined) continue
        try {
          waiter.settle(JSON.parse(line))
        } catch (error) {
          waiter.fail(new Error(`the daemon's reply to "${waiter.verb}" is not JSON: ${String(error)}`))
        }
      }
    }
  })()
  const call = (request: unknown, boundMs = BOUND_MS): Promise<any> => {
    const verb = String((request as any)?.verb ?? "request")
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
      waiting.push(waiter)
      try {
        child.stdin.write(`${JSON.stringify(request)}\n`)
        const flushed = child.stdin.flush?.()
        if (flushed instanceof Promise) {
          void flushed.catch((error: unknown) =>
            waiter.fail(new Error(`the daemon's stdin refused a "${verb}" request: ${String(error)}`)),
          )
        }
      } catch (error) {
        waiter.fail(new Error(`the daemon's stdin refused a "${verb}" request: ${String(error)}`))
      }
    })
  }
  return { call, failOutstanding, pump }
}

const proc = Bun.spawn(daemonArgv(dir, [], policyFile()), { stdin: "pipe", stdout: "pipe", stderr: "inherit" })
const main = transport(proc, ++generations)

function call(request: unknown, boundMs = BOUND_MS): Promise<any> {
  // Protocol v2: every request carries `version: 2` (PROTOCOL-V2.md:7), so the
  // envelope is stamped at this one choke point and no call site can forget it.
  return main.call({ version: 2, ...(request as Record<string, unknown>) }, boundMs)
}

const rows = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: `msg_${String(i).padStart(3, "0")}`,
    type: "user",
    raw: { type: "user", text: `message ${i} ${FILLER.repeat(48)}` },
  }))
const text = (tokens: number) => `S ${"detail ".repeat(tokens)}`.slice(0, tokens * 4)

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const nine = rows(9)
const synced = await call({ verb: "sync", session, target_tokens: LIMIT, rows: nine })
check("a fold is proposed", Boolean(synced.fold))

// The leaf bound is a quarter of the window; ten times that cannot be accepted.
const refused = await call({ verb: "commit", session, fold: synced.fold.token, summary: text(5000) })
check("an over-bound summary is refused", refused.error?.code === "over_bound", JSON.stringify(refused.error ?? null))
check("the refusal names the size and the bound", /tokens; this proposal allowed \d+/.test(String(refused.detail ?? "")), String(refused.detail ?? ""))

const after = await call({ verb: "status", session })
check("the refused proposal is gone", !after.pending_fold, String(after.pending_fold))
check("no block was added", after.blocks === 0, `blocks=${after.blocks}`)
check("the history is untouched", after.messages === 9, `messages=${after.messages}`)

const again = await call({ verb: "commit", session, fold: synced.fold.token, summary: "SUMMARY" })
check("the dropped proposal cannot be committed later", again.error?.code === "no_fold", JSON.stringify(again.error ?? null))

// The same fold is offered again on the next sync, and this time it lands.
const retry = await call({ verb: "sync", session, target_tokens: LIMIT, rows: nine })
check("the fold is offered again", Boolean(retry.fold))
const accepted = await call({ verb: "commit", session, fold: retry.fold.token, summary: text(60) })
check("a summary inside the bound is accepted", accepted.accept === "committed", String(accepted.accept))
check("the accepted summary is in the projection", (accepted.projection ?? []).some((e: any) => e.kind === "summary"))

// Content that cannot be summarised is reported unsafe, never removed. A single
// row larger than the whole window has nothing to fold beside it and is the
// newest thing the user said: dropping it would answer a different question, so
// the projection is left alone and the budget says so.
const swollenSession = "ses_bound_tail"
const huge = [
  { id: "msg_huge", type: "user", raw: { type: "user", text: `message huge ${FILLER.repeat(200)}` } },
]
const stalled = await call({ verb: "sync", session: swollenSession, target_tokens: 400, rows: huge })
check("nothing is folded beside a single oversized row", !stalled.fold, JSON.stringify(stalled.fold ?? null))
// v2 publishes no `budget.dispatch`/`note` (PROTOCOL-V2.md:89-92): the same fact —
// the request is over its window and the daemon says it cannot fix that — is read
// from `state` and from `terminal`'s certificate, which counts what is in the way.
check("the request is reported over its window", stalled.state === "over", String(stalled.state))
check(
  "and the daemon says nothing it may do would change that",
  stalled.terminal?.kind === "irreducible" && Number(stalled.terminal?.certificate?.rows) === 1,
  JSON.stringify(stalled.terminal ?? null),
)
check("the row is still in the request", (stalled.projection ?? []).some((e: any) => e.id === "msg_huge"), JSON.stringify(stalled.projection))
check("no structural move was invented", stalled.structural === undefined, JSON.stringify(stalled.structural ?? null))
const repeated = await call({ verb: "sync", session: swollenSession, target_tokens: 400, rows: huge })
check("a second turn does not exclude it either", (repeated.projection ?? []).some((e: any) => e.id === "msg_huge"), JSON.stringify(repeated.projection))
check("it is still reported over its window", repeated.state === "over", String(repeated.state))

// --- material far larger than the window: the cap must be the window, not a fraction
// of the material.
//
// A fold of twelve six-hundred-token rows replaces some seven thousand tokens. A
// quarter of that is over seventeen hundred, which no request in a thousand-token
// window could ever hold: the summary has to be bounded by the window itself. This
// section distinguishes the absolute bound from the fractional one, so a formula
// that only divides the material cannot pass it.

const oversizeSession = "ses_bound_oversize"
const fatRows = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: `msg_${String(i).padStart(3, "0")}`,
    type: "user",
    raw: { type: "user", text: `message ${i} ${FILLER.repeat(90)}` },
  }))
{
  const synced = await call({ verb: "sync", session: oversizeSession, target_tokens: LIMIT, rows: fatRows(20) })
  const fold = synced.fold
  // `a014c1d` made the ceiling the caller's target: the daemon used to apply
  // `max_context_pressure` to the target a second time, so a caller that already
  // stated a pressure target was answered with a tenth of a tenth of the window
  // and asked for summaries that released nothing. This section pinned the old
  // three-quarters-of-the-window number and went red against every daemon
  // committed since; the ceiling is `LIMIT`, and the assertion below says so.
  const ceiling = LIMIT
  check("a fold is proposed over material far larger than the window", Boolean(fold), JSON.stringify(standsFor(fold) ?? null))
  check("the fold replaces several times the window", (standsFor(fold) ?? 0) >= 4 * ceiling, `replaces=${standsFor(fold)}`)
  check("the bound is the window's ceiling, not a share of the material", fold?.bound_tokens === ceiling, `bound=${fold?.bound_tokens} ceiling=${ceiling}`)
  check("a quarter of the material would have allowed more", Math.floor((standsFor(fold) ?? 0) / 4) > (fold?.bound_tokens ?? 0), `quarter=${Math.floor((standsFor(fold) ?? 0) / 4)} bound=${fold?.bound_tokens}`)
  check(
    "the ask sits under the bound it is accepted at",
    Number(fold?.summary_target_tokens ?? 0) >= 1 && Number(fold?.summary_target_tokens) < Number(fold?.bound_tokens),
    `ask=${fold?.summary_target_tokens} bound=${fold?.bound_tokens}`,
  )
  const refused = await call({ verb: "commit", session: oversizeSession, fold: fold?.token, summary: text(ceiling + 1) })
  check("a summary above the window is refused", refused.ok === false && refused.error?.code === "over_bound", JSON.stringify(refused))
  // The reply's own words, quoted back rather than a remembered sentence: the
  // refusal states `the summary is {size} tokens; this proposal allowed {bound}`
  // (project/src/main.rs:3586-3589), and that bound is the window's ceiling.
  check(
    "the refusal names the window bound it enforced",
    String(refused.detail ?? "").includes(`this proposal allowed ${String(fold?.bound_tokens)}`),
    String(refused.detail ?? ""),
  )
  const again = await call({ verb: "sync", session: oversizeSession, target_tokens: LIMIT, rows: fatRows(20) })
  // Above the ask, under the bound: the headroom is the point of asking for less,
  // so a summary the summariser overshot its instruction with must still land.
  const accepted = await call({ verb: "commit", session: oversizeSession, fold: again.fold?.token, summary: text(ceiling - 50) })
  check("a summary inside the window is accepted", accepted.accept === "committed", JSON.stringify(accepted.detail ?? accepted.accept))
}

// --- C2: the span bound is min(configured cap, share of the summariser input).
//
// The planner cuts a span so the prompt fits `prompt_chars`, which C2 states as
// the smaller of `summary_prompt_chars` and `floor(summary_input_share x
// summariser_input_tokens) x 4`. The pair below is discriminating: the first
// config is the shipped one, where the cap dominates; the second raises the cap
// so the share dominates; the third lowers the cap so it dominates again. A
// formula that used only one factor fails at least one of the three.

const chatty = (n: number, each: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: `msg_${String(i).padStart(3, "0")}`,
    type: "user",
    raw: { type: "user", text: `message ${i} ${"lorem ipsum dolor sit amet ".repeat(Math.ceil(each / 27))}`.slice(0, each) },
  }))

async function withSettings(tag: string, shape: (file: any) => void) {
  const policy = JSON.parse(await Bun.file(`${import.meta.dir}/../project/settings-v3.json`).text())
  shape(policy)
  const path = join(dir, `bound-${tag}.json`)
  await Bun.write(path, JSON.stringify(policy, null, 2))
  const scratch = join(dir, `state-${tag}`)
  const child = Bun.spawn([BIN, scratch, "--settings", path], { stdin: "pipe", stdout: "pipe", stderr: "pipe" })
  const lane = transport(child, ++generations)
  const ask = (request: unknown, boundMs = BOUND_MS) => lane.call({ version: 2, ...(request as object) }, boundMs)
  return { ask, stop: () => { lane.failOutstanding("the daemon was stopped"); child.kill() } }
}

const longHistory = chatty(50, 4_000) // 200,000 characters, 50 rows
{
  const shipped = await withSettings("shipped", () => {})
  const first = await shipped.ask({ verb: "sync", session: "ses_c2_shipped", target_tokens: 1000, rows: longHistory })
  const prompt = String(first.fold?.prompt ?? "")
  // PROTOCOL-V2: `sources` is the covered set, `span` the two-id descriptor that
  // bounds it. Counting `span` would count a descriptor, not the work.
  const firstSources: string[] = Array.isArray(first.fold?.sources) ? first.fold.sources.map(String) : []
  const firstSpan: string[] = Array.isArray(first.fold?.sources) ? first.fold.span.map(String) : []
  const covered = firstSources.length
  check("C2: a fold is proposed over a history larger than the prompt bound", Boolean(first.fold), `covered=${covered}`)
  check(
    "C2: the span descriptor bounds the covered sources",
    covered === 0 ? firstSpan.length === 0 : firstSpan.length === 2 && firstSpan[0] === firstSources[0] && firstSpan[1] === firstSources[covered - 1],
    `span=${JSON.stringify(firstSpan)} sources=${covered}`,
  )
  check("C2: the shipped cap cuts the span, it does not take the whole history", covered > 0 && covered < longHistory.length, `covered=${covered} of ${longHistory.length}`)
  check("C2: the shipped prompt fits summary_prompt_chars", prompt.length > 0 && prompt.length <= 120_000 + 4_000, `chars=${prompt.length} bound=120000`)
  check("C2: the shipped bound is the cap, not the whole summariser window", prompt.length <= 124_000, `chars=${prompt.length} window=800000`)
  shipped.stop()

  const loose = await withSettings("share", (file) => {
    file.summary_prompt_chars = 1_000_000
    file.summary_input_share = 0.1
  })
  const second = await loose.ask({ verb: "sync", session: "ses_c2_share", target_tokens: 1000, rows: longHistory })
  const sharePrompt = String(second.fold?.prompt ?? "")
  const shareCovered = Array.isArray(second.fold?.sources) ? second.fold.sources.length : 0
  check("C2: the share cuts the span when the cap is looser", shareCovered > 0 && shareCovered < covered, `covered=${shareCovered} cap=${covered}`)
  check("C2: the share prompt fits 0.1 x 200000 x 4", sharePrompt.length > 0 && sharePrompt.length <= 80_000 + 4_000, `chars=${sharePrompt.length} bound=80000`)
  loose.stop()

  const tightCap = await withSettings("cap", (file) => {
    // The v4 instructions take about 4,500 characters of this; the rest is for rows.
    file.summary_prompt_chars = 14_000
    file.summary_input_share = 0.75
    // The growth gate is not what this section measures: a two-row span is worth
    // fewer tokens than the shipped tier threshold, so the fold would be declined
    // as too small to be worth a model call. Stating a low threshold leaves the
    // bound as the only thing that decides where the span ends.
    file.tier_nudge_tokens = { t1: 100, t2: 100, t3: 100 }
    file.nudge_growth_tokens = 100
    file.min_growth_floor = 0
    file.min_growth_ratio = 0.01
    file.min_pressure_benefit_tokens = 100
    file.min_pressure_benefit_ratio = 0.001
  })
  const third = await tightCap.ask({ verb: "sync", session: "ses_c2_cap", target_tokens: 1000, rows: longHistory })
  const capPrompt = String(third.fold?.prompt ?? "")
  const capCovered = Array.isArray(third.fold?.sources) ? third.fold.sources.length : 0
  const capSpan: string[] = Array.isArray(third.fold?.sources) ? third.fold.span.map(String) : []
  const capSources: string[] = Array.isArray(third.fold?.sources) ? third.fold.sources.map(String) : []
  check(
    "C2: the cap's span descriptor bounds its covered sources",
    capCovered === 0 ? capSpan.length === 0 : capSpan.length === 2 && capSpan[0] === capSources[0] && capSpan[1] === capSources[capCovered - 1],
    `span=${JSON.stringify(capSpan)} sources=${capCovered}`,
  )
  check("C2: the cap cuts the span when the share is looser", capCovered > 0 && capCovered < shareCovered, `covered=${capCovered} share=${shareCovered}`)
  check("C2: the capped prompt fits summary_prompt_chars 14000", capPrompt.length > 0 && capPrompt.length <= 14_000, `chars=${capPrompt.length} bound=14000`)
  tightCap.stop()
}

proc.kill()
rmSync(dir, { recursive: true, force: true })
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
