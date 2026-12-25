# orderflow-retry

A small TypeScript job queue and retry helper used by order-import adapters.

## Retry semantics introduced in the staged change

- `computeBackoffDelay(attempt, baseMs, maxMs)` uses 1-based attempts:
  the first retry (attempt 1) waits `baseMs`, each later attempt doubles the
  delay, and the result is capped at `maxMs`:
  `min(baseMs * 2^(attempt - 1), maxMs)`.
- `attempt` must be an integer >= 1; `baseMs` must be >= 0; `maxMs` must be > 0.
  Invalid inputs throw `RangeError`.
- `RetryPolicy.maxAttempts` counts the initial attempt: a job with attempt 1
  and maxAttempts 3 may be retried twice (attempts 2 and 3), and after attempt 3
  no further retry is scheduled.
- Adapters expose `scheduleRetry(job, policy, now)` and delegate to `nextRunAt`.
