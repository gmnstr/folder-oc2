# Folder Angle Suite — Offline Report

- mode: replay
- manifest: manifest (spec/manifest.json)
- metrics_hash: `74a7400d0b2823fa442f441784e0193b2fd50570d3044d6caf0044faba139da9`
- tokenizer: offline-char4-v1 (proxy)
- prices: default-offline-proxy-prices (offline proxy, not billed)
- source labels: `measured` = actual local binary/run observation; `offline-proxy` = simulated/tokenizer/price estimate; `unavailable` = not measured, never faked.

## Delta table (folder vs bili vs control)

| task | angle | metric | folder | bili | control | bili-folder | folder-control | sources (f/b/c) |
|---|---|---|---:|---:|---:|---:|---:|---|
| long-coding | latency | total_ms (ms) | 7948 | 33563 | 3865 | 25615 | 4083 | offline-proxy/offline-proxy/offline-proxy |
| long-coding | tokens | total_tokens (tokens) | 192762 | 180041 | 399573 | -12721 | -206811 | offline-proxy/offline-proxy/offline-proxy |
| long-coding | steps | main_requests (steps) | 12 | 12 | 12 | 0 | 0 | offline-proxy/offline-proxy/offline-proxy |
| long-coding | cost | total_usd (usd) | 0.1855089 | 0.194906 | 0.406968 | 0.0093971 | -0.2214591 | offline-proxy/offline-proxy/offline-proxy |
| long-coding | context-growth | peak_tokens (tokens) | 19195 | 13489 | 66138 | -5706 | -46943 | offline-proxy/offline-proxy/offline-proxy |
| long-coding | cache-preservation | changed_bytes_total (bytes) | 480289 | 532736 | 265043 | 52447 | 215246 | offline-proxy/offline-proxy/offline-proxy |
| long-coding | task-quality | score (fraction) | 1 | 1 | 1 | 0 | 0 | offline-proxy/offline-proxy/offline-proxy |
| long-coding | remembrance | score (fraction) | 1 | 1 | 1 | 0 | 0 | offline-proxy/offline-proxy/offline-proxy |
| long-coding | false-recall | false_recall_count (probes) | 0 | 0 | 0 | 0 | 0 | offline-proxy/offline-proxy/offline-proxy |
| long-coding | fold-reliability | delivery_rate (fraction) | 1 | 1 | n/a | 0 | n/a | offline-proxy/offline-proxy/offline-proxy |
| long-coding | recall-retrieval | succeeded (calls) | 0 | 0 | 0 | 0 | 0 | offline-proxy/offline-proxy/offline-proxy |
| long-coding | wasted-work | wasted_tokens (tokens) | 12000 | 12000 | 12000 | 0 | 0 | offline-proxy/offline-proxy/offline-proxy |
| long-synthesis | latency | total_ms (ms) | 7948 | 33563 | 3865 | 25615 | 4083 | offline-proxy/offline-proxy/offline-proxy |
| long-synthesis | tokens | total_tokens (tokens) | 192802 | 180083 | 399620 | -12719 | -206818 | offline-proxy/offline-proxy/offline-proxy |
| long-synthesis | steps | main_requests (steps) | 12 | 12 | 12 | 0 | 0 | offline-proxy/offline-proxy/offline-proxy |
| long-synthesis | cost | total_usd (usd) | 0.1855561 | 0.1949621 | 0.407015 | 0.009406 | -0.2214589 | offline-proxy/offline-proxy/offline-proxy |
| long-synthesis | context-growth | peak_tokens (tokens) | 19198 | 13492 | 66143 | -5706 | -46945 | offline-proxy/offline-proxy/offline-proxy |
| long-synthesis | cache-preservation | changed_bytes_total (bytes) | 480419 | 532927 | 265065 | 52508 | 215354 | offline-proxy/offline-proxy/offline-proxy |
| long-synthesis | task-quality | score (fraction) | 1 | 1 | 1 | 0 | 0 | offline-proxy/offline-proxy/offline-proxy |
| long-synthesis | remembrance | score (fraction) | 1 | 1 | 1 | 0 | 0 | offline-proxy/offline-proxy/offline-proxy |
| long-synthesis | false-recall | false_recall_count (probes) | 0 | 0 | 0 | 0 | 0 | offline-proxy/offline-proxy/offline-proxy |
| long-synthesis | fold-reliability | delivery_rate (fraction) | 1 | 0.8 | n/a | -0.2 | n/a | offline-proxy/offline-proxy/offline-proxy |
| long-synthesis | recall-retrieval | succeeded (calls) | 0 | 0 | 0 | 0 | 0 | offline-proxy/offline-proxy/offline-proxy |
| long-synthesis | wasted-work | wasted_tokens (tokens) | 6000 | 6000 | 6000 | 0 | 0 | offline-proxy/offline-proxy/offline-proxy |
| needle | latency | total_ms (ms) | 7948 | 23600 | 3192 | 15652 | 4756 | offline-proxy/offline-proxy/offline-proxy |
| needle | tokens | total_tokens (tokens) | 121781 | 108750 | 227821 | -13031 | -106040 | offline-proxy/offline-proxy/offline-proxy |
| needle | steps | main_requests (steps) | 10 | 10 | 10 | 0 | 0 | offline-proxy/offline-proxy/offline-proxy |
| needle | cost | total_usd (usd) | 0.1229591 | 0.116601 | 0.233983 | -0.0063581 | -0.1110239 | offline-proxy/offline-proxy/offline-proxy |
| needle | context-growth | peak_tokens (tokens) | 16287 | 11582 | 45108 | -4705 | -28821 | offline-proxy/offline-proxy/offline-proxy |
| needle | cache-preservation | changed_bytes_total (bytes) | 326477 | 311556 | 180777 | -14921 | 145700 | offline-proxy/offline-proxy/offline-proxy |
| needle | task-quality | score (fraction) | 1 | 0.909091 | 1 | -0.090909 | 0 | offline-proxy/offline-proxy/offline-proxy |
| needle | remembrance | score (fraction) | 1 | 0.8 | 1 | -0.2 | 0 | offline-proxy/offline-proxy/offline-proxy |
| needle | false-recall | false_recall_count (probes) | 0 | 0 | 0 | 0 | 0 | offline-proxy/offline-proxy/offline-proxy |
| needle | fold-reliability | delivery_rate (fraction) | 1 | 1 | n/a | 0 | n/a | offline-proxy/offline-proxy/offline-proxy |
| needle | recall-retrieval | succeeded (calls) | 3 | 3 | 0 | 0 | 3 | offline-proxy/offline-proxy/offline-proxy |
| needle | wasted-work | wasted_tokens (tokens) | 5000 | 5000 | 5000 | 0 | 0 | offline-proxy/offline-proxy/offline-proxy |

## Run status

| task | arm | status | source | reason |
|---|---|---|---|---|
| long-coding | folder | ok | offline-proxy | ok |
| long-coding | bili | ok | offline-proxy | ok |
| long-coding | control | ok | offline-proxy | ok |
| long-synthesis | folder | ok | offline-proxy | ok |
| long-synthesis | bili | ok | offline-proxy | ok |
| long-synthesis | control | ok | offline-proxy | ok |
| needle | folder | ok | offline-proxy | ok |
| needle | bili | ok | offline-proxy | ok |
| needle | control | ok | offline-proxy | ok |

## Context growth peak and token totals

| task | arm | peak_tokens | window | over_budget_count | total_tokens | cached_input | summariser_tokens | source |
|---|---|---:|---:|---:|---:|---:|---:|---|
| long-coding | folder | 19195 | 120000 | 0 | 192762 | 26669 | 50297+3330 | offline-proxy |
| long-coding | bili | 13489 | 120000 | 0 | 180041 | 14820 | 59740+7050 | offline-proxy |
| long-coding | control | 66138 | 120000 | 0 | 399573 | 0 | 0+0 | offline-proxy |
| long-synthesis | folder | 19198 | 120000 | 0 | 192802 | 26671 | 50302+3333 | offline-proxy |
| long-synthesis | bili | 13492 | 120000 | 0 | 180083 | 14821 | 59748+7055 | offline-proxy |
| long-synthesis | control | 66143 | 120000 | 0 | 399620 | 0 | 0+0 | offline-proxy |
| needle | folder | 16287 | 80000 | 0 | 121781 | 15931 | 32474+3333 | offline-proxy |
| needle | bili | 11582 | 80000 | 0 | 108750 | 11770 | 28071+4233 | offline-proxy |
| needle | control | 45108 | 80000 | 0 | 227821 | 0 | 0+0 | offline-proxy |

## Fold accounting

| task | arm | attempted | delivered | discarded | backlog | exactly_once | hard_stops | source |
|---|---|---:|---:|---:|---:|---|---:|---|
| long-coding | folder | 3 | 3 | 0 | 0 | true | 0 | offline-proxy |
| long-coding | bili | 5 | 5 | 0 | 0 | true | 0 | offline-proxy |
| long-coding | control | 0 | 0 | 0 | 0 | true | 0 | offline-proxy |
| long-synthesis | folder | 3 | 3 | 0 | 0 | true | 0 | offline-proxy |
| long-synthesis | bili | 5 | 4 | 1 | 0 | true | 0 | offline-proxy |
| long-synthesis | control | 0 | 0 | 0 | 0 | true | 0 | offline-proxy |
| needle | folder | 3 | 3 | 0 | 0 | true | 0 | offline-proxy |
| needle | bili | 3 | 3 | 0 | 0 | true | 0 | offline-proxy |
| needle | control | 0 | 0 | 0 | 0 | true | 0 | offline-proxy |

## Diagnostics / source availability

| task | arm | estimator | plan/refusal | notices | delayed_summary | floor | blocked_buckets |
|---|---|---|---|---|---|---|---|
| long-coding | folder | offline-proxy | offline-proxy | offline-proxy | offline-proxy | offline-proxy | offline-proxy |
| long-coding | bili | offline-proxy | offline-proxy | offline-proxy | offline-proxy | offline-proxy | offline-proxy |
| long-coding | control | offline-proxy | unavailable | offline-proxy | unavailable | offline-proxy | unavailable |
| long-synthesis | folder | offline-proxy | offline-proxy | offline-proxy | offline-proxy | offline-proxy | offline-proxy |
| long-synthesis | bili | offline-proxy | offline-proxy | offline-proxy | offline-proxy | offline-proxy | offline-proxy |
| long-synthesis | control | offline-proxy | unavailable | offline-proxy | unavailable | offline-proxy | offline-proxy |
| needle | folder | offline-proxy | offline-proxy | offline-proxy | offline-proxy | offline-proxy | offline-proxy |
| needle | bili | offline-proxy | offline-proxy | offline-proxy | offline-proxy | offline-proxy | offline-proxy |
| needle | control | offline-proxy | unavailable | offline-proxy | unavailable | offline-proxy | unavailable |

Raw per-request/per-fold/per-tool-call/per-manager-event data lives under `raw/<task>/<arm>/raw.json`.

