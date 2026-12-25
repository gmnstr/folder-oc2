export interface Job<T = unknown> {
  id: string;
  attempt: number;
  runAt: number;
  payload: T;
}

export interface RetryPolicy {
  /** Maximum number of attempts, counting the initial attempt. */
  maxAttempts: number;
  /** Base delay in milliseconds for the first retry. */
  baseMs: number;
  /** Upper bound in milliseconds for any single backoff delay. */
  maxMs: number;
}

export interface Clock {
  now(): number;
}
