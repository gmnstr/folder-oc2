# Retry rollout notes

The staged change wires the new exponential backoff helper into the job queue and
adds one adapter module per upstream order source under `src/adapters/`.

## Adapter contract

Each adapter exports:

- a configuration object with `id`, `endpoint`, `batchSize`, and `maxAttempts`;
- `normalizeRecord` producing `{ recordId, amountCents, currency, occurredAt }`;
- `serializeJob` producing a stable string payload;
- `scheduleRetry(job, policy, now)` delegating to `nextRunAt`.

Adapters must remain side-effect free; network I/O stays outside this package.

## Review checklist

- Every adapter keeps its source-specific identifier prefix and batch size.
- `computeBackoffDelay` follows the 1-based formula in the README.
- Retry scheduling stops once `attempt === maxAttempts`.
