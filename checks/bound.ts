// Bound checks for `acp-oc2d`.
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

const BIN = `${import.meta.dir}/../project/target/debug/acp-oc2d`
const dir = mkdtempSync(join(tmpdir(), "acp-bound-"))
const session = "ses_bound_checks"
const LIMIT = 1000
const FILLER = "lorem ipsum dolor sit amet "

const proc = Bun.spawn([BIN, dir], { stdin: "pipe", stdout: "pipe", stderr: "inherit" })

let buffer = ""
const waiting: ((value: any) => void)[] = []
const decoder = new TextDecoder()
const reader = (proc.stdout as ReadableStream<Uint8Array>).getReader()
void (async () => {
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

function call(request: unknown): Promise<any> {
  return new Promise((resolve) => {
    waiting.push(resolve)
    ;(proc.stdin as any).write(`${JSON.stringify(request)}\n`)
    ;(proc.stdin as any).flush?.()
  })
}

const rows = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: `msg_${String(i).padStart(3, "0")}`,
    type: "user",
    raw: { type: "user", text: `message ${i} ${FILLER.repeat(12)}` },
  }))
const text = (tokens: number) => `S ${"detail ".repeat(tokens)}`.slice(0, tokens * 4)

let failures = 0
function check(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`)
  if (!ok) failures++
}

const nine = rows(9)
const synced = await call({ op: "sync", session, limit: LIMIT, rows: nine })
check("a fold is proposed", Boolean(synced.fold))

// The leaf bound is a quarter of the window; ten times that cannot be accepted.
const refused = await call({ op: "commit", session, fold: synced.fold.id, summary: text(5000) })
check("an over-bound summary is refused", refused.kind === "over_bound", String(refused.kind ?? refused.op))
check("the refusal names the size and the bound", /tokens; this proposal allowed \d+/.test(String(refused.detail ?? "")), String(refused.detail ?? ""))

const after = await call({ op: "status", session })
check("the refused proposal is gone", !after.pending_fold, String(after.pending_fold))
check("no block was added", after.blocks === 0, `blocks=${after.blocks}`)
check("the history is untouched", after.messages === 9, `messages=${after.messages}`)

const again = await call({ op: "commit", session, fold: synced.fold.id, summary: "SUMMARY" })
check("the dropped proposal cannot be committed later", again.kind === "no_fold", String(again.kind ?? again.op))

// The same fold is offered again on the next sync, and this time it lands.
const retry = await call({ op: "sync", session, limit: LIMIT, rows: nine })
check("the fold is offered again", Boolean(retry.fold))
const accepted = await call({ op: "commit", session, fold: retry.fold.id, summary: text(60) })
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
const stalled = await call({ op: "sync", session: swollenSession, limit: 400, rows: huge })
check("nothing is folded beside a single oversized row", !stalled.fold, JSON.stringify(stalled.fold ?? null))
check("the request is reported unsafe", stalled.budget?.dispatch === "unsafe", JSON.stringify(stalled.budget?.dispatch))
check("the note explains the window", stalled.budget?.note === "a single message fills the window", JSON.stringify(stalled.budget?.note))
check("the row is still in the request", (stalled.projection ?? []).some((e: any) => e.id === "msg_huge"), JSON.stringify(stalled.projection))
check("no structural move was invented", stalled.structural === undefined, JSON.stringify(stalled.structural ?? null))
const repeated = await call({ op: "sync", session: swollenSession, limit: 400, rows: huge })
check("a second turn does not exclude it either", (repeated.projection ?? []).some((e: any) => e.id === "msg_huge"), JSON.stringify(repeated.projection))
check("it is still reported unsafe", repeated.budget?.dispatch === "unsafe", JSON.stringify(repeated.budget?.dispatch))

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
  const synced = await call({ op: "sync", session: oversizeSession, limit: LIMIT, rows: fatRows(20) })
  const fold = synced.fold
  check("a fold is proposed over material far larger than the window", Boolean(fold), JSON.stringify(fold?.replaces ?? null))
  check("the fold replaces several times the window", (fold?.replaces ?? 0) >= 4 * ((LIMIT * 3) / 4), `replaces=${fold?.replaces}`)
  check("the bound is the window's ceiling, not a share of the material", fold?.bound === Math.floor((LIMIT * 3) / 4), `bound=${fold?.bound} ceiling=${Math.floor((LIMIT * 3) / 4)}`)
  check("a quarter of the material would have allowed more", Math.floor((fold?.replaces ?? 0) / 4) > (fold?.bound ?? 0), `quarter=${Math.floor((fold?.replaces ?? 0) / 4)} bound=${fold?.bound}`)
  const refused = await call({ op: "commit", session: oversizeSession, fold: fold?.id, summary: text(900) })
  check("a summary above the window is refused", refused.kind === "over_bound", JSON.stringify(refused))
  check("the refusal names the window bound", String(refused.detail ?? "").includes(String(fold?.bound)), String(refused.detail ?? ""))
  const again = await call({ op: "sync", session: oversizeSession, limit: LIMIT, rows: fatRows(20) })
  const accepted = await call({ op: "commit", session: oversizeSession, fold: again.fold?.id, summary: text(700) })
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
  const policy = JSON.parse(await Bun.file(`${import.meta.dir}/../project/settings-v2.json`).text())
  shape(policy)
  const path = join(dir, `bound-${tag}.json`)
  await Bun.write(path, JSON.stringify(policy, null, 2))
  const scratch = join(dir, `state-${tag}`)
  const child = Bun.spawn([BIN, scratch, "--settings", path], { stdin: "pipe", stdout: "pipe", stderr: "pipe" })
  let text = ""
  const pending: ((value: any) => void)[] = []
  const dec = new TextDecoder()
  const reader = (child.stdout as ReadableStream<Uint8Array>).getReader()
  void (async () => {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) return
      text += dec.decode(value, { stream: true })
      for (let nl = text.indexOf("\n"); nl >= 0; nl = text.indexOf("\n")) {
        const line = text.slice(0, nl)
        text = text.slice(nl + 1)
        if (line.trim()) pending.shift()?.(JSON.parse(line))
      }
    }
  })()
  const ask = (request: unknown) =>
    new Promise<any>((resolve) => {
      pending.push(resolve)
      ;(child.stdin as any).write(`${JSON.stringify({ version: 2, ...(request as object) })}\n`)
      ;(child.stdin as any).flush?.()
    })
  return { ask, stop: () => child.kill() }
}

const longHistory = chatty(50, 4_000) // 200,000 characters, 50 rows
{
  const shipped = await withSettings("shipped", () => {})
  const first = await shipped.ask({ verb: "sync", session: "ses_c2_shipped", target_tokens: 1000, rows: longHistory })
  const prompt = String(first.fold?.prompt ?? "")
  const covered = Array.isArray(first.fold?.span) ? first.fold.span.length : 0
  check("C2: a fold is proposed over a history larger than the prompt bound", Boolean(first.fold), `covered=${covered}`)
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
  const shareCovered = Array.isArray(second.fold?.span) ? second.fold.span.length : 0
  check("C2: the share cuts the span when the cap is looser", shareCovered > 0 && shareCovered < covered, `covered=${shareCovered} cap=${covered}`)
  check("C2: the share prompt fits 0.1 x 200000 x 4", sharePrompt.length > 0 && sharePrompt.length <= 80_000 + 4_000, `chars=${sharePrompt.length} bound=80000`)
  loose.stop()

  const tightCap = await withSettings("cap", (file) => {
    file.summary_prompt_chars = 10_000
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
  const capCovered = Array.isArray(third.fold?.span) ? third.fold.span.length : 0
  check("C2: the cap cuts the span when the share is looser", capCovered > 0 && capCovered < shareCovered, `covered=${capCovered} share=${shareCovered}`)
  check("C2: the capped prompt fits summary_prompt_chars 10000", capPrompt.length > 0 && capPrompt.length <= 10_000 + 4_000, `chars=${capPrompt.length} bound=10000`)
  tightCap.stop()
}

proc.kill()
rmSync(dir, { recursive: true, force: true })
console.log(failures === 0 ? "PASS" : `FAIL (${failures})`)
process.exit(failures === 0 ? 0 : 1)
