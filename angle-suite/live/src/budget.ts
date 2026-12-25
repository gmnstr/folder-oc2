// Safety: pure budget accounting; no network, no paid calls, no writes.
// Caps are required before any live or fake run starts.

import type { BudgetState, ResolvedCaps } from "./types"

export function validateCaps(caps: ResolvedCaps): string[] {
  const errors: string[] = []
  if (!Number.isFinite(caps.maxRequests) || caps.maxRequests <= 0) errors.push("--max-requests must be a positive integer and is required before start")
  if (!Number.isFinite(caps.maxTokens) || caps.maxTokens <= 0) errors.push("--max-tokens must be a positive integer and is required before start")
  if (caps.maxCostUsd !== null && (!Number.isFinite(caps.maxCostUsd) || caps.maxCostUsd <= 0)) errors.push("--max-cost-usd must be positive when provided")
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

  capReason(projected?: { tokens?: number; costUsd?: number; requests?: number }): { ok: boolean; capHit: "requests" | "tokens" | "cost" | null; message: string | null } {
    const req = projected?.requests ?? 1
    const tok = projected?.tokens ?? 0
    const cost = projected?.costUsd ?? 0
    if (this.state.capped) return { ok: false, capHit: this.state.capHit, message: `cap already hit: ${this.state.capHit}` }
    if (this.state.requestsUsed + req > this.caps.maxRequests) {
      return { ok: false, capHit: "requests", message: `request cap reached (${this.state.requestsUsed}/${this.caps.maxRequests})` }
    }
    if (tok > 0 && this.state.tokensUsed + tok > this.caps.maxTokens) {
      return { ok: false, capHit: "tokens", message: `token cap would be exceeded (${this.state.tokensUsed}+${tok} > ${this.caps.maxTokens})` }
    }
    if (cost > 0 && this.caps.maxCostUsd !== null && this.state.costUsedUsd + cost > this.caps.maxCostUsd) {
      return { ok: false, capHit: "cost", message: `cost cap would be exceeded (${this.state.costUsedUsd.toFixed(6)}+${cost.toFixed(6)} > ${this.caps.maxCostUsd})` }
    }
    if (this.state.tokensUsed >= this.caps.maxTokens) return { ok: false, capHit: "tokens", message: "token cap reached" }
    if (this.caps.maxCostUsd !== null && this.state.costUsedUsd >= this.caps.maxCostUsd) return { ok: false, capHit: "cost", message: "cost cap reached" }
    return { ok: true, capHit: null, message: null }
  }

  charge(input: { requests?: number; tokens?: number; costUsd?: number }): void {
    this.state.requestsUsed += input.requests ?? 0
    this.state.tokensUsed += input.tokens ?? 0
    this.state.costUsedUsd += input.costUsd ?? 0
    if (this.state.tokensUsed > this.caps.maxTokens) this.markCap("tokens")
    else if (this.caps.maxCostUsd !== null && this.state.costUsedUsd > this.caps.maxCostUsd) this.markCap("cost")
    else if (this.state.requestsUsed >= this.caps.maxRequests) this.markCap("requests")
  }

  markCap(cap: "requests" | "tokens" | "cost"): void {
    this.state.capped = true
    this.state.capHit = cap
  }
}
