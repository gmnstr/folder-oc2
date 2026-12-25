/**
 * Fixed-delay helper kept for the simple importers.
 * The delay grows linearly with the attempt number.
 */
export function fixedDelay(baseMs: number, attempt: number): number {
  return baseMs * Math.max(1, attempt);
}
