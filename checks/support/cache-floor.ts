// Cache-break-even floor for a fold: how long a projection has to live before
// replacing `R` tokens with `S` ahead of an unchanged tail `T_tail` pays for itself.
//
// Run: imported by `checks/baseline-sweep.ts`; the assertions that pin it are there.
//
// `2026-11-30-acp-oc2-ledger-context-projections` spec § Cost model states the
// single-call input cost of a candidate projection as `|P| p_w − M (p_w − p_c)`,
// where `M` is the matched (cached) tokens, `p_c` the cached-read price and `p_w`
// the uncached write price. Holding future appended turns equal and replacing `R`
// tokens with `S` ahead of an unchanged tail of `T_tail` tokens, the net input
// change over a useful lifetime of `L` calls is
//
//   ΔC_in = L (R − S) p_c − (S + T_tail)(p_w − p_c)
//
// so the fold pays for itself once `L` exceeds
//
//   L* = ((S + T_tail) / (R − S)) · ((p_w − p_c) / p_c)
//
// before counting `C_step` or `C_recon` — the extra step and reconciliation costs
// the projection adds. This module deliberately models neither: the number it
// returns is a lower bound, and a policy that cannot clear the lower bound has no
// chance of paying for the fold at all.
//
// The three token inputs are measured, not assumed: the replay harness emits `R` as
// `hostEst` (the request as the host built it), `S` as `dispatchedEst` (what the
// plugin dispatched after folding) and `T_tail` as `tailBehindEst` (the estimated
// tokens after the newest checkpoint envelope), all per invocation in
// `records.jsonl`. The two prices are assumptions — no price constant exists in this
// repository — and the sweep report names the pair it uses and its sensitivity.

export interface FloorInputs {
  /** Estimated tokens of the request before the fold (`hostEst`). */
  R: number
  /** Estimated tokens dispatched after the fold (`dispatchedEst`). */
  S: number
  /** Estimated tokens of the unchanged tail behind the newest envelope. */
  tail: number
  /** Uncached write (fresh input) price per token. */
  pWrite: number
  /** Cached-read input price per token. */
  pCached: number
}

export type BreakEvenFloor =
  | {
      eligible: true
      /** `L*` exactly, in calls: a flat lifetime breaks even and a longer one gains. */
      calls: number
      /** The shortest integer lifetime that actually comes out ahead: `L > L*`. */
      lifetime: number
    }
  | {
      eligible: false
      /** Why no lifetime repays this fold; stated so a report cannot silently drop it. */
      reason: string
    }

/** `L*` for one fold, from the three measured token counts and two stated prices.
 *
 *  Two inputs can make the floor meaningless, and both are reported rather than
 *  turned into a number a reader would take at face value:
 *
 *  * `R <= S` — the projection did not shrink the request, so every call costs at
 *    least as much as before and no lifetime repays it. This is the ineligible case
 *    the ledger projections have to detect: a fold that dispatches as much as it
 *    replaced can only lose.
 *  * `p_c <= 0` — the ratio is undefined; a free cached read would make any shrink
 *    infinitely profitable, which no tariff states.
 *
 *  When `p_w <= p_c` the fold is not a bet at all: the write is no dearer than a
 *  cached read, so the first call already pays for it and the floor is 1. */
export function breakEvenFloor(input: FloorInputs): BreakEvenFloor {
  const { R, S, tail, pWrite, pCached } = input
  for (const [name, value] of [
    ["R", R],
    ["S", S],
    ["tail", tail],
    ["p_w", pWrite],
    ["p_c", pCached],
  ] as const) {
    if (!Number.isFinite(value)) return { eligible: false, reason: `${name} is not a finite number: ${value}` }
  }
  if (R <= S) return { eligible: false, reason: `no per-call saving: R (${R}) is not above S (${S})` }
  if (!(pCached > 0)) return { eligible: false, reason: `cached-read price p_c must be positive, got ${pCached}` }
  if (tail < 0) return { eligible: false, reason: `tail must not be negative, got ${tail}` }
  const ratio = (pWrite - pCached) / pCached
  if (ratio <= 0) return { eligible: true, calls: 0, lifetime: 1 }
  const calls = ((S + tail) / (R - S)) * ratio
  // `L = L*` breaks even exactly, so the shortest paying lifetime is the next
  // integer, never `L*` itself.
  return { eligible: true, calls, lifetime: Math.floor(calls) + 1 }
}
