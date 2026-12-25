# Monitoring and alerts

- Primary lag metric: **`sync_lag_seconds`**, exported as a histogram.
- SLO: p95 `sync_lag_seconds` <= **120 seconds**.
- Queue depth alert threshold: **2500** queued records for five minutes.
- Error-rate alert: >2% 5xx over 10 minutes.
