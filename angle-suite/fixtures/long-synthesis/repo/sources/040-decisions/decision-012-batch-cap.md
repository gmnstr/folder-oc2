# Decision 012 — batch cap

Batches are capped at **500 records** per sync request. The cap exists because
the broker frame limit is **1 MiB**; a larger envelope can be dropped by the
broker with no client-visible error. This decision is still current.
