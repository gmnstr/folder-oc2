// Interaction checks C1-C8 over frozen tapes.
// Safety: pure functions only; no I/O, no network, no filesystem access.

import type { AngleId } from "./types"

export type Summary = {
  promptTokens: number
  cachedTokens: number
  outputTokens: number
  reasoningTokens: number | null
  outputLimit: number
  range?: string
  landed?: boolean
}

export type Main = { promptTokens: number; cachedTokens: number }

export type CheckResult = { ok: boolean; value: number | null; reason: string }

function sum(xs: number[]): number {
  return xs.reduce((a, b) => a + b, 0)
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

// C1 summary-shares-prefix
export function summarySharesPrefix(calls: Array<Pick<Summary, "promptTokens" | "cachedTokens">>): CheckResult {
  if (calls.length === 0) return { ok: true, value: null, reason: "no summary calls" }
  const prompt = sum(calls.map((c) => c.promptTokens))
  const cached = sum(calls.map((c) => c.cachedTokens))
  if (prompt === 0) return { ok: true, value: null, reason: "summary prompts total 0 tokens" }
  const value = cached / prompt
  return {
    ok: value >= 0.5,
    value,
    reason: `${calls.length} summary calls, cached ${cached} of ${prompt} prompt tokens (${value.toFixed(3)}); need >= 0.5`,
  }
}

// C2 one-break-per-backlog
export function oneBreakPerBacklog(mains: Main[]): CheckResult {
  const breaks: string[] = []
  let uncachedAtBreaks = 0
  for (let i = 1; i < mains.length; i++) {
    const prev = mains[i - 1]
    const cur = mains[i]
    if (prev.promptTokens < 10000) continue
    if (cur.cachedTokens < 0.75 * prev.promptTokens) {
      const uncached = cur.promptTokens - cur.cachedTokens
      uncachedAtBreaks += uncached
      breaks.push(`main ${i}: cached ${cur.cachedTokens} < 0.75 x previous prompt ${prev.promptTokens}, uncached ${uncached}`)
    }
  }
  const value = breaks.length
  const detail = breaks.length ? breaks.join("; ") : "no breaks"
  return {
    ok: value <= 1,
    value,
    reason: `${value} foreground break(s), uncached tokens at breaks ${uncachedAtBreaks}: ${detail}`,
  }
}

// C3 summary-output-room
export function summaryOutputRoom(
  summaries: Array<Pick<Summary, "outputTokens" | "reasoningTokens" | "outputLimit">>,
): CheckResult {
  const cut = summaries.filter((s) => s.outputTokens + (s.reasoningTokens ?? 0) >= s.outputLimit).length
  return {
    ok: cut === 0,
    value: cut,
    reason: `${cut} of ${summaries.length} summaries cut at the output limit`,
  }
}

// C4 no-stop-below-real-budget
export type StopInput = {
  estimateAtStop: number | null
  budget: number
  overhead: number
  pairs: Array<{ estimate: number; provider: number }>
}

export function noStopBelowBudget(input: StopInput): CheckResult {
  if (input.estimateAtStop === null) return { ok: true, value: null, reason: "no stop" }
  const last = input.pairs.slice(-3)
  if (last.length === 0) {
    throw new Error("noStopBelowBudget: a stop needs at least one estimate/provider pair")
  }
  const ratios = last.map((p) => (p.provider - input.overhead) / p.estimate)
  const factor = median(ratios)
  const corrected = input.estimateAtStop * factor
  return {
    ok: corrected > input.budget,
    value: Math.round(corrected),
    reason: `corrected ${Math.round(corrected)} (estimate ${input.estimateAtStop} x median ratio ${factor.toFixed(5)}) vs budget ${input.budget}`,
  }
}

// C5 no-repeat-payment
export type Generation = { range: string; landed: boolean }

export function noRepeatPayment(gens: Generation[]): CheckResult {
  let best = 0
  let run = 0
  let runRange: string | null = null
  for (const g of gens) {
    if (g.landed) {
      run = 0
      runRange = null
      continue
    }
    run = runRange === g.range ? run + 1 : 1
    runRange = g.range
    best = Math.max(best, run)
  }
  return {
    ok: best <= 2,
    value: best,
    reason: `longest run of non-landing generations for one range: ${best}; need <= 2`,
  }
}

// C6 backlog-drains-after-delay
export type DrainInput = {
  range: number
  tail: number
  contextAfterFold: number[]
  contextAtLateLanding: number
}

export function backlogDrainsAfterDelay(input: DrainInput): CheckResult {
  if (input.contextAfterFold.length === 0) return { ok: true, value: null, reason: "no folds" }
  const target = input.range + input.tail + 10000
  const idx = input.contextAfterFold.findIndex((c) => c <= target)
  const value = idx === -1 ? input.contextAfterFold.length + 1 : idx + 1
  return {
    ok: value === 1,
    value,
    reason: `folds needed to reach ${target} tokens: ${value}; context at late landing ${input.contextAtLateLanding}`,
  }
}

// C7 reads-repeated-after-fold
export type ReadsInput = {
  firstFoldLandedAtCall: number | null
  calls: Array<{ signature: string }>
}

export function readsRepeatedAfterFold(input: ReadsInput): CheckResult {
  if (input.firstFoldLandedAtCall === null) return { ok: true, value: null, reason: "no fold landed" }
  const start = input.firstFoldLandedAtCall
  const seen = new Set<string>()
  let repeats = 0
  input.calls.forEach((c, i) => {
    if (i >= start && seen.has(c.signature)) repeats++
    seen.add(c.signature)
  })
  return {
    ok: repeats <= 3,
    value: repeats,
    reason: `${repeats} call(s) at or after landing index ${start} repeat an earlier read; need <= 3`,
  }
}

// C8 folds-worth-their-call: a fold should remove enough to pay for its own summary call
export const MIN_WORTHWHILE_TOKENS = 4096

export function foldsWorthTheirCall(covered: number[]): CheckResult {
  if (covered.length === 0) return { ok: true, value: null, reason: "no folds" }
  const small = covered.filter((t) => t < MIN_WORTHWHILE_TOKENS).length
  const value = small / covered.length
  return {
    ok: value <= 0.25,
    value,
    reason: `${small} of ${covered.length} folds cover under ${MIN_WORTHWHILE_TOKENS} tokens; need a share <= 0.25`,
  }
}

export const INTERACTIONS: Array<{ id: string; angles: AngleId[]; title: string }> = [
  { id: "C1", angles: ["cache-preservation", "cost"], title: "summary-shares-prefix" },
  { id: "C2", angles: ["cache-preservation", "context-growth"], title: "one-break-per-backlog" },
  { id: "C3", angles: ["fold-reliability", "latency"], title: "summary-output-room" },
  { id: "C4", angles: ["fold-reliability", "tokens"], title: "no-stop-below-real-budget" },
  { id: "C5", angles: ["fold-reliability", "wasted-work", "cost"], title: "no-repeat-payment" },
  { id: "C6", angles: ["context-growth", "fold-reliability"], title: "backlog-drains-after-delay" },
  { id: "C7", angles: ["wasted-work", "remembrance"], title: "reads-repeated-after-fold" },
  { id: "C8", angles: ["wasted-work", "cost", "latency"], title: "folds-worth-their-call" },
]

/** The checks a live run's raw.json can answer by itself. C4, C5, C6 and C8 also need the manager's own log. */
export function checkLiveRaw(raw: any, outputLimit: number): Record<"C1" | "C2" | "C3" | "C7", CheckResult> {
  const requests: any[] = (raw.requests ?? []).filter((r: any) => r.promptTokens > 0)
  const cached = (r: any): number => r.usage?.cacheReadTokens ?? 0
  const summaries = requests.filter((r) => r.kind === "summary").map((r) => ({
    promptTokens: r.promptTokens, cachedTokens: cached(r),
    outputTokens: r.usage?.outputTokens ?? 0, reasoningTokens: r.usage?.reasoningTokens ?? null, outputLimit,
  }))
  const mains = requests.filter((r) => r.kind === "main").map((r) => ({ promptTokens: r.promptTokens, cachedTokens: cached(r) }))
  // raw.json does not place a fold among the tool calls, so every exact repeat of a run with a landed fold counts.
  const landed = (raw.folds ?? []).some((f: any) => f.delivered)
  const calls = (raw.toolCalls ?? []).filter((c: any) => c.category === "read" || c.name === "read").map((c: any) => ({ signature: String(c.inputSignature) }))
  return {
    C1: summarySharesPrefix(summaries),
    C2: oneBreakPerBacklog(mains),
    C3: summaryOutputRoom(summaries),
    C7: readsRepeatedAfterFold({ firstFoldLandedAtCall: landed ? 0 : null, calls }),
  }
}
