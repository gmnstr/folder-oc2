# Folder Angle Suite — Offline Report

- mode: scripted
- manifest: manifest (spec/manifest.json)
- metrics_hash: `2fa0a9e794a85f4dfefef19e6b94fc66b8c8222ca5d6ed3ec4a41a5b5ca375bc`
- tokenizer: offline-char4-v1 (proxy)
- prices: default-offline-proxy-prices (offline proxy, not billed)
- source labels: `measured` = actual local binary/run observation; `offline-proxy` = simulated/tokenizer/price estimate; `unavailable` = not measured, never faked.

## Delta table (folder vs bili vs control)

| task | angle | metric | folder | bili | control | bili-folder | folder-control | sources (f/b/c) |
|---|---|---|---:|---:|---:|---:|---:|---|
| long-coding | latency | total_ms (ms) | 4401 | 1883 | 333 | -2518 | 4068 | measured/measured/measured |
| long-coding | tokens | total_tokens (tokens) | 926706 | 927323 | 1257247 | 617 | -330541 | offline-proxy/offline-proxy/offline-proxy |
| long-coding | steps | main_requests (steps) | 15 | 15 | 15 | 0 | 0 | measured/measured/measured |
| long-coding | cost | total_usd (usd) | 0.943575 | 0.934298 | 1.257616 | -0.009277 | -0.314041 | offline-proxy/offline-proxy/offline-proxy |
| long-coding | context-growth | peak_tokens (tokens) | 73961 | 76477 | 164700 | 2516 | -90739 | measured/measured/measured |
| long-coding | cache-preservation | changed_bytes_total (bytes) | 3612768 | 1486745 | 695761 | -2126023 | 2917007 | measured/measured/measured |
| long-coding | task-quality | score (fraction) | 1 | 1 | 1 | 0 | 0 | offline-proxy/offline-proxy/offline-proxy |
| long-coding | remembrance | score (fraction) | 1 | 1 | 1 | 0 | 0 | offline-proxy/offline-proxy/offline-proxy |
| long-coding | false-recall | false_recall_count (probes) | 0 | 0 | 0 | 0 | 0 | offline-proxy/offline-proxy/offline-proxy |
| long-coding | fold-reliability | delivery_rate (fraction) | 1 | 1 | n/a | 0 | n/a | measured/measured/measured |
| long-coding | recall-retrieval | succeeded (calls) | 0 | 0 | 0 | 0 | 0 | measured/measured/measured |
| long-coding | wasted-work | wasted_tokens (tokens) | 0 | 0 | 0 | 0 | 0 | measured/measured/measured |
| long-synthesis | latency | total_ms (ms) | 4299 | 1890 | 302 | -2409 | 3997 | measured/measured/measured |
| long-synthesis | tokens | total_tokens (tokens) | 914981 | 915590 | 1240945 | 609 | -325964 | offline-proxy/offline-proxy/offline-proxy |
| long-synthesis | steps | main_requests (steps) | 15 | 15 | 15 | 0 | 0 | measured/measured/measured |
| long-synthesis | cost | total_usd (usd) | 0.93185 | 0.922565 | 1.241314 | -0.009285 | -0.309464 | offline-proxy/offline-proxy/offline-proxy |
| long-synthesis | context-growth | peak_tokens (tokens) | 73255 | 75548 | 162798 | 2293 | -89543 | measured/measured/measured |
| long-synthesis | cache-preservation | changed_bytes_total (bytes) | 3569748 | 1472598 | 666170 | -2097150 | 2903578 | measured/measured/measured |
| long-synthesis | task-quality | score (fraction) | 1 | 1 | 1 | 0 | 0 | offline-proxy/offline-proxy/offline-proxy |
| long-synthesis | remembrance | score (fraction) | 1 | 1 | 1 | 0 | 0 | offline-proxy/offline-proxy/offline-proxy |
| long-synthesis | false-recall | false_recall_count (probes) | 0 | 0 | 0 | 0 | 0 | offline-proxy/offline-proxy/offline-proxy |
| long-synthesis | fold-reliability | delivery_rate (fraction) | 1 | 1 | n/a | 0 | n/a | measured/measured/measured |
| long-synthesis | recall-retrieval | succeeded (calls) | 0 | 0 | 0 | 0 | 0 | measured/measured/measured |
| long-synthesis | wasted-work | wasted_tokens (tokens) | 0 | 0 | 0 | 0 | 0 | measured/measured/measured |
| needle | latency | total_ms (ms) | 3423 | 3457 | 235 | 34 | 3188 | measured/measured/measured |
| needle | tokens | total_tokens (tokens) | 503541 | 717903 | 833571 | 214362 | -330030 | offline-proxy/offline-proxy/offline-proxy |
| needle | steps | main_requests (steps) | 12 | 12 | 12 | 0 | 0 | measured/measured/measured |
| needle | cost | total_usd (usd) | 0.517038 | 0.731412 | 0.833868 | 0.214374 | -0.31683 | offline-proxy/offline-proxy/offline-proxy |
| needle | context-growth | peak_tokens (tokens) | 46326 | 51495 | 136404 | 5169 | -90078 | measured/measured/measured |
| needle | cache-preservation | changed_bytes_total (bytes) | 1475237 | 1788749 | 560018 | 313512 | 915219 | measured/measured/measured |
| needle | task-quality | score (fraction) | 1 | 1 | 1 | 0 | 0 | offline-proxy/offline-proxy/offline-proxy |
| needle | remembrance | score (fraction) | 1 | 1 | 1 | 0 | 0 | offline-proxy/offline-proxy/offline-proxy |
| needle | false-recall | false_recall_count (probes) | 0 | 0 | 0 | 0 | 0 | offline-proxy/offline-proxy/offline-proxy |
| needle | fold-reliability | delivery_rate (fraction) | 1 | 1 | n/a | 0 | n/a | measured/measured/measured |
| needle | recall-retrieval | succeeded (calls) | 0 | 0 | 0 | 0 | 0 | measured/measured/measured |
| needle | wasted-work | wasted_tokens (tokens) | 0 | 0 | 0 | 0 | 0 | measured/measured/measured |

## Run status

| task | arm | status | source | reason |
|---|---|---|---|---|
| long-coding | folder | ok | measured | ok |
| long-coding | bili | ok | measured | ok |
| long-coding | control | ok | measured | ok |
| long-synthesis | folder | ok | measured | ok |
| long-synthesis | bili | ok | measured | ok |
| long-synthesis | control | ok | measured | ok |
| needle | folder | ok | measured | ok |
| needle | bili | ok | measured | ok |
| needle | control | ok | measured | ok |

## Context growth peak and token totals

| task | arm | peak_tokens | window | over_budget_count | total_tokens | cached_input | summariser_tokens | source |
|---|---|---:|---:|---:|---:|---:|---:|---|
| long-coding | folder | 73961 | 120000 | 0 | 926706 | 0 | 122732+5500 | measured |
| long-coding | bili | 76477 | 120000 | 0 | 927323 | 0 | 179578+2202 | measured |
| long-coding | control | 164700 | 120000 | 4 | 1257247 | 0 | 0+0 | measured |
| long-synthesis | folder | 73255 | 120000 | 0 | 914981 | 0 | 120649+5500 | measured |
| long-synthesis | bili | 75548 | 120000 | 0 | 915590 | 0 | 177469+2202 | measured |
| long-synthesis | control | 162798 | 120000 | 4 | 1240945 | 0 | 0+0 | measured |
| needle | folder | 46326 | 80000 | 0 | 503541 | 0 | 96516+4400 | measured |
| needle | bili | 51495 | 80000 | 0 | 717903 | 0 | 254441+4404 | measured |
| needle | control | 136404 | 80000 | 5 | 833571 | 0 | 0+0 | measured |

## Fold accounting

| task | arm | attempted | delivered | discarded | backlog | exactly_once | hard_stops | source |
|---|---|---:|---:|---:|---:|---|---:|---|
| long-coding | folder | 5 | 5 | 0 | 0 | true | 0 | measured |
| long-coding | bili | 2 | 2 | 0 | 0 | true | 0 | measured |
| long-coding | control | 0 | 0 | 0 | 0 | true | 0 | measured |
| long-synthesis | folder | 5 | 5 | 0 | 0 | true | 0 | measured |
| long-synthesis | bili | 2 | 2 | 0 | 0 | true | 0 | measured |
| long-synthesis | control | 0 | 0 | 0 | 0 | true | 0 | measured |
| needle | folder | 4 | 4 | 0 | 0 | true | 0 | measured |
| needle | bili | 4 | 4 | 0 | 0 | true | 0 | measured |
| needle | control | 0 | 0 | 0 | 0 | true | 0 | measured |

## Diagnostics / source availability

| task | arm | estimator | plan/refusal | notices | delayed_summary | floor | blocked_buckets |
|---|---|---|---|---|---|---|---|
| long-coding | folder | measured | unavailable | measured | unavailable | measured | unavailable |
| long-coding | bili | unavailable | unavailable | unavailable | unavailable | measured | unavailable |
| long-coding | control | unavailable | unavailable | unavailable | unavailable | measured | unavailable |
| long-synthesis | folder | measured | unavailable | measured | unavailable | measured | unavailable |
| long-synthesis | bili | unavailable | unavailable | unavailable | unavailable | measured | unavailable |
| long-synthesis | control | unavailable | unavailable | unavailable | unavailable | measured | unavailable |
| needle | folder | measured | unavailable | measured | unavailable | measured | unavailable |
| needle | bili | unavailable | unavailable | unavailable | unavailable | measured | unavailable |
| needle | control | unavailable | unavailable | unavailable | unavailable | measured | unavailable |

Raw per-request/per-fold/per-tool-call/per-manager-event data lives under `raw/<task>/<arm>/raw.json`.

