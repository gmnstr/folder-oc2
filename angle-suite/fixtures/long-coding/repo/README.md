# orderflow-retry

A small TypeScript job queue and retry helper used by order-import adapters.

## Layout

- `src/types.ts` — shared job, policy, and clock types.
- `src/backoff.ts` — delay helpers.
- `src/queue.ts` — in-memory job queue with a drain window.
- `src/metrics.ts` — simple counters for runs and failures.
- `test/` — Bun tests.

Run `bun test` to exercise the suite.
