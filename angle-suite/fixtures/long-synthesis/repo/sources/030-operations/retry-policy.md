# Retry and batch policy

- Retry budget: **7 attempts** maximum per record (was 5 attempts in v2).
- Backoff: exponential, capped at 30 seconds in the worker.
- Maximum batch size: **500 records**, because the broker frame limit is **1 MiB**
  and a 500-record envelope stays below it under the documented record sizes.
- Larger batches are rejected by the broker before reaching Meridian Sync.
- Dead-letter queue for the sync pipeline: **`dlq-meridian-v2`**.
