# Decision 007 — cache warmer default

The cache warmer process is **disabled by default** in all environments.
It can be enabled per environment with `CACHE_WARMER_ENABLED=true`.

Reason: warming every tenant at startup caused a thundering herd against
LedgerStore after deploys in 2025. Lazy filling keeps startup latency bounded.
