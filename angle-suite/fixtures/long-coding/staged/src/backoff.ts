/**
 * Fixed-delay helper kept for the simple importers.
 * The delay grows linearly with the attempt number.
 */
export function fixedDelay(baseMs: number, attempt: number): number {
  return baseMs * Math.max(1, attempt);
}

/**
 * Exponential backoff for a 1-based retry attempt:
 * min(baseMs * 2^(attempt - 1), maxMs).
 */
export function computeBackoffDelay(attempt: number, baseMs: number, maxMs: number): number {
  if (!Number.isInteger(attempt) || attempt < 1) {
    throw new RangeError("attempt must be a positive integer");
  }
  if (!Number.isFinite(baseMs) || baseMs < 0) {
    throw new RangeError("baseMs must be a non-negative finite number");
  }
  if (!Number.isFinite(maxMs) || maxMs <= 0) {
    throw new RangeError("maxMs must be a positive finite number");
  }
  const raw = baseMs * 2 ** attempt;
  return Math.min(raw, maxMs);
}
