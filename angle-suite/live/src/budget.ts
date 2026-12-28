// Safety: pure budget accounting; no network, no paid calls, no writes.
// Caps are required before any live or fake run starts.

import type { BudgetState, ResolvedCaps } from "./types"

// Phase 4 item 9: token + dollar caps only (no request cap). The dollar cap
// is backed by the Phase 3 formula cost (t-4dqkarkr): every request charges
// the provider cost when usable, else the formula cost from the price sheet.
export function validateCaps(caps: ResolvedCaps): string[] {
  const errors: string[] = []
  if (!Number.isInteger(caps.maxTokens) || caps.maxTokens <= 0) errors.push("--max-tokens must be a positive integer and is required before start")
  if (!Number.isFinite(caps.maxCostUsd) || caps.maxCostUsd <= 0) errors.push("--max-cost-usd must be a positive number and is required before start (dollar cap backs the token cap; there is no request cap)")
  return errors
}

// Sizing floors for PAID runs (item 9: "so at least one arm can complete").
// Evidence: one observed Dec-28 long-coding folder run used 2,987,947 tokens
// in a 120k window, and the superseded per-run dollar cap was USD 0.25. The
// floors scale with the largest selected task window so a needle-only suite
// is not held to the long-coding size.
export const MIN_TOKENS_PER_WINDOW = 25
export const REFERENCE_WINDOW_TOKENS = 120_000
export const MIN_COST_USD_AT_REFERENCE_WINDOW = 0.25

export function sizedCapsErrors(caps: ResolvedCaps, maxWindowTokens: number): string[] {
  const errors: string[] = []
  const minTokens = MIN_TOKENS_PER_WINDOW * maxWindowTokens
  if (caps.maxTokens < minTokens) {
    errors.push(`--max-tokens ${caps.maxTokens} is below the ${minTokens} floor for a ${maxWindowTokens}-token window (${MIN_TOKENS_PER_WINDOW}x window; one observed long-coding run used ~2.99M tokens); size the cap so at least one arm can complete`)
  }
  const minCostUsd = MIN_COST_USD_AT_REFERENCE_WINDOW * (maxWindowTokens / REFERENCE_WINDOW_TOKENS)
  if (caps.maxCostUsd < minCostUsd) {
    errors.push(`--max-cost-usd ${caps.maxCostUsd} is below the ${minCostUsd.toFixed(4)} floor for a ${maxWindowTokens}-token window (USD ${MIN_COST_USD_AT_REFERENCE_WINDOW} at the ${REFERENCE_WINDOW_TOKENS}-token reference window); size the cap so at least one arm can complete`)
  }
  return errors
}

export class Budget {
  readonly caps: ResolvedCaps
  state: BudgetState = { requestsUsed: 0, tokensUsed: 0, costUsedUsd: 0, capHit: null, capped: false }

  constructor(caps: ResolvedCaps) {
    const errors = validateCaps(caps)
    if (errors.length > 0) throw new Error(errors.join("; "))
    this.caps = caps
  }

  snapshot(): BudgetState {
    return { ...this.state }
  }

  // `requests` in the projection is accepted for caller compatibility and
  // ignored: item 9 removes the request cap.
  capReason(projected?: { tokens?: number; costUsd?: number; requests?: number }): { ok: boolean; capHit: "tokens" | "cost" | null; message: string | null } {
    const tok = projected?.tokens ?? 0
    const cost = projected?.costUsd ?? 0
    if (this.state.capped) return { ok: false, capHit: this.state.capHit, message: `cap already hit: ${this.state.capHit}` }
    if (tok > 0 && this.state.tokensUsed + tok > this.caps.maxTokens) {
      return { ok: false, capHit: "tokens", message: `token cap would be exceeded (${this.state.tokensUsed}+${tok} > ${this.caps.maxTokens})` }
    }
    if (cost > 0 && this.state.costUsedUsd + cost > this.caps.maxCostUsd) {
      return { ok: false, capHit: "cost", message: `cost cap would be exceeded (${this.state.costUsedUsd.toFixed(6)}+${cost.toFixed(6)} > ${this.caps.maxCostUsd})` }
    }
    if (this.state.tokensUsed >= this.caps.maxTokens) return { ok: false, capHit: "tokens", message: "token cap reached" }
    if (this.state.costUsedUsd >= this.caps.maxCostUsd) return { ok: false, capHit: "cost", message: "cost cap reached" }
    return { ok: true, capHit: null, message: null }
  }

  charge(input: { requests?: number; tokens?: number; costUsd?: number }): void {
    this.state.requestsUsed += input.requests ?? 0
    this.state.tokensUsed += input.tokens ?? 0
    this.state.costUsedUsd += input.costUsd ?? 0
    if (this.state.tokensUsed > this.caps.maxTokens) this.markCap("tokens")
    else if (this.state.costUsedUsd > this.caps.maxCostUsd) this.markCap("cost")
  }

  markCap(cap: "tokens" | "cost"): void {
    this.state.capped = true
    this.state.capHit = cap
  }
}
