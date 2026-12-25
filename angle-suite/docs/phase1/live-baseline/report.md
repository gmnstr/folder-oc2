# Folder Angle Suite — live tier run report

- Mode: **live**
- Schedule: `sch-9d01b42a2338` (order digest `9d01b42a23385bf325086cc7b839b7bdec10ef5494c70b1ae4b719c1b596b7b0`)
- Model route: `minimax/DeepSeek-Flash` (canonical `deepseek/deepseek-v4.1-flash-1214`)
- Caps: max requests 1500, max tokens 60000000, max cost USD 20
- Budget final: requests 727, tokens 34531218, cost USD 1.328486
- Runs completed: 27/27

## Planned interleaved schedule

| idx | task | repeat | arm |
|---:|---|---:|---|
| 0 | long-coding | 1 | folder |
| 1 | long-coding | 1 | bili |
| 2 | long-coding | 1 | control |
| 3 | long-coding | 2 | bili |
| 4 | long-coding | 2 | control |
| 5 | long-coding | 2 | folder |
| 6 | long-coding | 3 | control |
| 7 | long-coding | 3 | folder |
| 8 | long-coding | 3 | bili |
| 9 | long-synthesis | 1 | folder |
| 10 | long-synthesis | 1 | bili |
| 11 | long-synthesis | 1 | control |
| 12 | long-synthesis | 2 | bili |
| 13 | long-synthesis | 2 | control |
| 14 | long-synthesis | 2 | folder |
| 15 | long-synthesis | 3 | control |
| 16 | long-synthesis | 3 | folder |
| 17 | long-synthesis | 3 | bili |
| 18 | needle | 1 | folder |
| 19 | needle | 1 | bili |
| 20 | needle | 1 | control |
| 21 | needle | 2 | bili |
| 22 | needle | 2 | control |
| 23 | needle | 2 | folder |
| 24 | needle | 3 | control |
| 25 | needle | 3 | folder |
| 26 | needle | 3 | bili |

## Per-run 12-angle summary

| run | task | arm | rep | status | latency ms | tokens | cost USD | quality | remembrance | false-recall | folds |
|---|---|---|---:|---|---:|---:|---:|---|---|---:|---|
| 000-long-coding-r1-folder | long-coding | folder | 1 | ok | 45515 | 374209 | 0.0198 | 1 | 0 | n/a | 0 |
| 001-long-coding-r1-bili | long-coding | bili | 1 | ok | 36203 | 179746 | 0.0067 | 1 | 0 | n/a | n/a |
| 002-long-coding-r1-control | long-coding | control | 1 | ok | 32465 | 270600 | 0.0085 | 1 | 0 | n/a | n/a |
| 003-long-coding-r2-bili | long-coding | bili | 2 | ok | 58930 | 364128 | 0.0117 | 1 | 0 | n/a | n/a |
| 004-long-coding-r2-control | long-coding | control | 2 | ok | 23967 | 155203 | 0.0054 | 1 | 0 | n/a | n/a |
| 005-long-coding-r2-folder | long-coding | folder | 2 | ok | 20558 | 143459 | 0.0047 | 1 | 0 | n/a | n/a |
| 006-long-coding-r3-control | long-coding | control | 3 | ok | 37641 | 331224 | 0.0125 | 1 | 0 | n/a | n/a |
| 007-long-coding-r3-folder | long-coding | folder | 3 | ok | 42692 | 326527 | 0.0112 | 1 | 0 | n/a | 0 |
| 008-long-coding-r3-bili | long-coding | bili | 3 | ok | 30992 | 139442 | 0.0057 | 1 | 0 | n/a | n/a |
| 009-long-synthesis-r1-folder | long-synthesis | folder | 1 | ok | 157839 | 794934 | 0.0772 | 1 | 0 | n/a | 0.3750 |
| 010-long-synthesis-r1-bili | long-synthesis | bili | 1 | ok | 170623 | 523897 | 0.0371 | 1 | 0 | n/a | 1 |
| 011-long-synthesis-r1-control | long-synthesis | control | 1 | failed | n/a | 3123235 | 0.0470 | 0.7826 | 0 | n/a | n/a |
| 012-long-synthesis-r2-bili | long-synthesis | bili | 2 | ok | 109188 | 759944 | 0.0279 | 1 | 0 | n/a | 1 |
| 013-long-synthesis-r2-control | long-synthesis | control | 2 | ok | 108026 | 1291287 | 0.0253 | 0 | 0 | n/a | n/a |
| 014-long-synthesis-r2-folder | long-synthesis | folder | 2 | ok | 90866 | 986793 | 0.0269 | 1 | 0 | n/a | 0 |
| 015-long-synthesis-r3-control | long-synthesis | control | 3 | failed | n/a | 2821650 | 0.0647 | 0.8261 | 0 | n/a | n/a |
| 016-long-synthesis-r3-folder | long-synthesis | folder | 3 | failed | n/a | 998270 | 0.1189 | n/a | 0 | n/a | 0.2667 |
| 017-long-synthesis-r3-bili | long-synthesis | bili | 3 | ok | 330764 | 1983698 | 0.0725 | 1 | 0 | n/a | 0.6667 |
| 018-needle-r1-folder | needle | folder | 1 | failed | n/a | 160863 | 0.0271 | n/a | 0 | 0 | 0.2000 |
| 019-needle-r1-bili | needle | bili | 1 | ok | 921212 | 5199495 | 0.1693 | 1 | 3 | 0 | 1 |
| 020-needle-r1-control | needle | control | 1 | ok | 103613 | 901297 | 0.0244 | 1 | 2 | 0 | n/a |
| 021-needle-r2-bili | needle | bili | 2 | ok | 120260 | 845813 | 0.0352 | 1 | 0 | 0 | 1 |
| 022-needle-r2-control | needle | control | 2 | ok | 57510 | 526613 | 0.0188 | 1 | 0 | 0 | n/a |
| 023-needle-r2-folder | needle | folder | 2 | ok | 123965 | 483468 | 0.0602 | 1 | 3 | 0 | 0.4000 |
| 024-needle-r3-control | needle | control | 3 | ok | 106355 | 1330802 | 0.0289 | 1 | 3 | 0 | n/a |
| 025-needle-r3-folder | needle | folder | 3 | ok | 262743 | 664227 | 0.0903 | 1 | 1 | 0 | 0.3571 |
| 026-needle-r3-bili | needle | bili | 3 | ok | 1298180 | 8850394 | 0.2907 | 0 | 0 | 0 | 0.9474 |

## Arm-level angle medians (measured runs only)

| task | arm | runs | quality median (n) | quality mean | latency median ms | tokens median | cost median USD | folds median (n) |
|---|---|---:|---|---:|---:|---:|---:|---|
| long-coding | bili | 3 | 1 (3/3) | 1 | 36203 | 179746 | 0.0067 | n/a (0/3) |
| long-coding | control | 3 | 1 (3/3) | 1 | 32465 | 270600 | 0.0085 | n/a (0/3) |
| long-coding | folder | 3 | 1 (3/3) | 1 | 42692 | 326527 | 0.0112 | 0 (2/3) |
| long-synthesis | bili | 3 | 1 (3/3) | 1 | 170623 | 759944 | 0.0371 | 1 (3/3) |
| long-synthesis | control | 3 | 0.7826 (3/3) | 0.5362 | 108026 | 2821650 | 0.0470 | n/a (0/3) |
| long-synthesis | folder | 3 | 1 (2/3) | 1 | 124352.5000 | 986793 | 0.0772 | 0.2667 (3/3) |
| needle | bili | 3 | 1 (3/3) | 0.6667 | 921212 | 5199495 | 0.1693 | 1 (3/3) |
| needle | control | 3 | 1 (3/3) | 1 | 103613 | 901297 | 0.0244 | n/a (0/3) |
| needle | folder | 3 | 1 (2/3) | 1 | 193354 | 483468 | 0.0602 | 0.3571 (3/3) |

Angle notes (measured vs unavailable):
- **latency**: measured
- **tokens**: measured
- **steps**: measured
- **cost**: measured
- **context-growth**: measured
- **cache-preservation**: measured
- **task-quality**: measured (25/27 runs; 2 not graded/not applicable)
- **remembrance**: measured
- **false-recall**: measured (9/27 runs; 18 not graded/not applicable)
- **fold-reliability**: measured (14/27 runs; 13 not graded/not applicable)
- **recall-retrieval**: measured (18/27 runs; 9 not graded/not applicable)
- **wasted-work**: measured

## Diagnostic coverage (extension5 fields; unpopulated means unavailable in raw evidence)
- plugin_estimate_tokens populated: 0/27 runs
- daemon_chars4_tokens populated: 0/27 runs
- notice-wall evidence populated: 0/27 runs (no notice-wall evidence captured; notice/wall inference remains unverified and is not treated as evidence)
- floor composition populated: 0/27 runs (floor fields unavailable in raw evidence)
- peak context/growth: derived from recorded provider request usage where requests exist (measured); no other raw event safely adds hidden context.

## Stop report

```json
{
  "capped": false,
  "cap_hit": null,
  "reason": null,
  "skipped": [],
  "completed": 27,
  "total": 27
}
```

## Evidence notes

- artifact folderDaemon matches runtime manifest sha256 8fd5f717a8d07506b80fa7633a12063fa036edccefd0986e6c3106ded08edda1
- runtime manifest: /tmp/work/angle-runtime/local-manifest.json
- raw run evidence stored under runs/<run_id>/raw.json, events.raw.jsonl (live) or events.redacted.json (fake), transcript.json, errors.json, server.redacted.log (live).
- mode=live; paidRequests=live adapter only

Secrets: never logged; generated clean env configs and logs are redacted; credential values excluded from evidence.
