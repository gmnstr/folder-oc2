import { computeBackoffDelay } from "./backoff.ts";
import type { Job, RetryPolicy } from "./types.ts";

export function shouldRetry(job: Job, policy: RetryPolicy): boolean {
  return job.attempt < policy.maxAttempts;
}

export function nextRunAt(job: Job, policy: RetryPolicy, now: number): number | null {
  if (!shouldRetry(job, policy)) return null;
  const nextAttempt = job.attempt + 1;
  return now + computeBackoffDelay(nextAttempt, policy.baseMs, policy.maxMs);
}

export async function withRetry<T>(
  operation: (attempt: number) => Promise<T>,
  policy: RetryPolicy,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<T> {
  let attempt = 1;
  for (;;) {
    try {
      return await operation(attempt);
    } catch (error) {
      if (attempt >= policy.maxAttempts) throw error;
      attempt += 1;
      await sleep(computeBackoffDelay(attempt, policy.baseMs, policy.maxMs));
    }
  }
}
