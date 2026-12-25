# Phase 1 Folder Angle Suite — delta analysis (read-only)

Baseline: `/tmp/work/angle-live/phase1-baseline-20261225T171800Z` (27 runs = 3 tasks × 3 arms × 3 repeats, latin-square `schedule_id` `sch-9d01b42a2338`). All figures below are from `metrics.json`, `angles.json`, `runs/<run>/metrics.json`, `runs/<run>/raw.json`, `runs/<run>/errors.json`, `report.md`, `meta.json`, and `ledger.jsonl` unless a different source is named. No paid calls were rerun and no repository/Vault file was changed.

## 1. Pinned arms and constants recorded in run metadata

### 1.1 Execution identity, model, caps and budget spent

| Item | Recorded value |
|---|---|
| Folder arm commit | `212bd8ff8b70a2848eda4fda00ce6bb5ea104c5d` (folder daemon); folder-oc2 helper `3a5414cf6333a7b14f849cd6aac43aa80479bd13` |
| Bili arm commit | `4b3648318ac5dfed8cb99a7b4f92fbcac88bffb3` |
| OpenCode / runtime | OpenCode `2.5.1`; report/fixture commit `a5b85837af79cdc70e3f5d4a299711e93c90bb96`; runtime hash `opencode` `a0b030df37147d02d57cbcde2fcf981274f1aaa251e7bce0214af2498bf3e19d`; folder plugin hash prefix `8d7e1d4c…` |
| Model route | `minimax/DeepSeek-Flash` (provider `minimax`, id `DeepSeek-Flash`); canonical route `deepseek/deepseek-v4.1-flash-1214`; `recordedRoute: null`; `runtime_hashes` recorded in manifest |
| Output token cap | `OPENCODE_EXPERIMENTAL_OUTPUT_TOKEN_MAX=8000` on every run; model `output_limit` 8000, `output_token_max` 8000; recorded context_window 120000 |
| Price sheet | builtin-fallback: per million input uncached `$0.15`, input cached `$0.003`, output `$0.6`, reasoning `$0.6` (cache write null/unknown); limits context 1000000 / output 393216 |
| Run caps / stop | maxRequests `1500`; maxTokens `60000000`; maxCostUsd `20`; stop-report `capped=false`; completed 27/27 |
| Budget actually spent | providerRequests `727` (foreground `627` + summariser `100`); total tokens `34531218`; total cost USD `1.32848641` |
| Wall time | first start 2026-12-25T17:18:01.981Z → completed 18:40:47.335Z (schedule `sch-9d01b42a2338`, order digest `9d01b42a23385bf325086cc7b839b7bdec10ef5494c70b1ae4b719c1b596b7b0`) |
| Baseline assertion / daemon evidence | `baseline_assertion: phase1-pinned-baseline`; folderDaemon sha256 `8fd5f717a8d07506b80fa7633a12063fa036edccefd0986e6c3106ded08edda1` matches `/tmp/work/angle-runtime/local-manifest.json` |

### 1.2 Per-task fold start, window and arm constants

| Task | bili `foldStartTokens` | folder `contextLimit`/window | folder constants recorded | bili config recorded | control |
|---|---|---|---|---|---|
| long-coding | `60000` | `120000` | fold_range_tokens=20000, fold_keep_tail_tokens=8000, fold_target_tokens=2000, protected_recent_tokens=20000, nudge_growth_tokens=8000, min_growth_floor=8000, min_growth_ratio=0.45, tier_nudge_tokens t1=8000/t2=8000/t3=20000, tier_mass_share=0.35, summary_max_tokens=4000, summariser_input_tokens=200000, max_folds_per_turn=8 | settingsFoldStartAdjusted=false, maxContextLimit="13%", foldRangeTokens=20000, foldKeepTailTokens=8000, foldExecution="async", promptPack="lean", nudgeGrowthTokens=8000, tierNudgeTokens={t2:8000,t3:20000}, tierMassShare={t2:0.35}, minGrowthFloor=8000, minGrowthRatio=0.45, acknowledgePromptsRisk=true | `{}` (no constants) |
| long-synthesis | `60000` | `120000` | fold_range_tokens=20000, fold_keep_tail_tokens=8000, fold_target_tokens=2000, protected_recent_tokens=20000, nudge_growth_tokens=8000, min_growth_floor=8000, min_growth_ratio=0.45, tier_nudge_tokens t1=8000/t2=8000/t3=20000, tier_mass_share=0.35, summary_max_tokens=4000, summariser_input_tokens=200000, max_folds_per_turn=8 | settingsFoldStartAdjusted=false, maxContextLimit="13%", foldRangeTokens=20000, foldKeepTailTokens=8000, foldExecution="async", promptPack="lean", nudgeGrowthTokens=8000, tierNudgeTokens={t2:8000,t3:20000}, tierMassShare={t2:0.35}, minGrowthFloor=8000, minGrowthRatio=0.45, acknowledgePromptsRisk=true | `{}` (no constants) |
| needle | `40000` | `80000` | fold_range_tokens=20000, fold_keep_tail_tokens=8000, fold_target_tokens=2000, protected_recent_tokens=20000, nudge_growth_tokens=8000, min_growth_floor=8000, min_growth_ratio=0.45, tier_nudge_tokens t1=8000/t2=8000/t3=20000, tier_mass_share=0.35, summary_max_tokens=4000, summariser_input_tokens=200000, max_folds_per_turn=8 | settingsFoldStartAdjusted=false, maxContextLimit="13%", foldRangeTokens=20000, foldKeepTailTokens=8000, foldExecution="async", promptPack="lean", nudgeGrowthTokens=8000, tierNudgeTokens={t2:8000,t3:20000}, tierMassShare={t2:0.35}, minGrowthFloor=8000, minGrowthRatio=0.45, acknowledgePromptsRisk=true | `{}` (no constants) |

Folder arm options recorded per run: backend `/tmp/work/angle-runtime/bin/folder-oc2d`, nativeCompaction off, handoff off, profile `bili`. Bili `foldStartTokens` is recorded as 60000 for long-coding/long-synthesis and 40000 for needle; the bili daemon reports a `40.0K` route floor on needle (`fold offers start at 40.0K tokens on this route (context 33.3K)` in run 026 events).

### 1.3 Spent by task/arm (sum over repeats; failures included where measured)

| Task | Arm | Runs ok/failed | Requests | Tokens | Cost USD | Wall ms (sum) |
|---|---|---|---:|---:|---:|---:|
| long-coding | folder | 3/0 | 27 | 844195 | 0.03570640 | 108765 |
| long-coding | bili | 3/0 | 28 | 683316 | 0.02409276 | 126125 |
| long-coding | control | 3/0 | 29 | 757027 | 0.02646011 | 94073 |
| long-synthesis | folder | 2/1 | 59 | 2779997 | 0.22292627 | 498610 |
| long-synthesis | bili | 3/0 | 80 | 3267539 | 0.13750831 | 610575 |
| long-synthesis | control | 1/2 | 56 | 7236172 | 0.13696178 | 314460 |
| needle | folder | 2/1 | 50 | 1308558 | 0.17757749 | 474406 |
| needle | bili | 3/0 | 353 | 14895702 | 0.49521091 | 2339652 |
| needle | control | 3/0 | 45 | 2758712 | 0.07204238 | 267478 |

## 2. Per-angle delta table (all 12 angles, per task and arm)

Conventions: each cell gives **median** (over numeric/measured values), the three per-repeat values in repeat order r1/r2/r3, and counts `ok / unavailable / n/a`. For `false-recall` and `recall-retrieval`, `n/a` means the arm/angle is not applicable (e.g. control has no fold/retrieval surface; coding/synthesis have no false-recall probes). Failed-run latency angle values are null (source measured, reason `run not completed`); their `wallMs` is in §2.2 and appendix, and latency medians below therefore use completed runs only. Medians for `task-quality` include 0/quality-measured failures where a blind grade exists (011/015 are measured despite status failed). All other angles include failed runs where a numeric value was still recorded (tokens/cost/context).

Directions: latency, tokens, steps, cost, context-growth, false-recall, wasted-work: lower is better; cache-preservation, task-quality, remembrance, fold-reliability, recall-retrieval: higher is better.

### 2.1 long-coding

Run status per arm: folder: 3/3 ok, 0 failed; bili: 3/3 ok, 0 failed; control: 3/3 ok, 0 failed.

| Angle (unit, direction) | Folder (median; vals; ok/unavail/n/a) | Bili (median; vals; ok/unavail/n/a) | Control (median; vals; ok/unavail/n/a) |
|---|---|---|---|
| latency (ms, lower) | med=42692; vals=[45515, 20558, 42692]; 3/0/0 | med=36203; vals=[36203, 58930, 30992]; 3/0/0 | med=32465; vals=[32465, 23967, 37641]; 3/0/0 |
| tokens (tokens, lower) | med=326527; vals=[374209, 143459, 326527]; 3/0/0 | med=179746; vals=[179746, 364128, 139442]; 3/0/0 | med=270600; vals=[270600, 155203, 331224]; 3/0/0 |
| steps (count, lower) | med=9; vals=[9, 8, 9]; 3/0/0 | med=9; vals=[9, 11, 8]; 3/0/0 | med=10; vals=[10, 8, 11]; 3/0/0 |
| cost (USD, lower) | med=0.0112; vals=[0.0198, 0.0047, 0.0112]; 3/0/0 | med=0.0067; vals=[0.0067, 0.0117, 0.0057]; 3/0/0 | med=0.0085; vals=[0.0085, 0.0054, 0.0125]; 3/0/0 |
| context-growth (tokens (peak), lower) | med=52380; vals=[66682, 23113, 52380]; 3/0/0 | med=24322; vals=[24322, 46203, 21565]; 3/0/0 | med=40742; vals=[40742, 24708, 45830]; 3/0/0 |
| cache-preservation (hit ratio, higher) | med=0.8481; vals=[0.7435, 0.8481, 0.8527]; 3/0/0 | med=0.8614; vals=[0.8614, 0.8794, 0.8386]; 3/0/0 | med=0.8536; vals=[0.8600, 0.8536, 0.8178]; 3/0/0 |
| task-quality (ratio, higher) | med=1; vals=[1, 1, 1]; 3/0/0 | med=1; vals=[1, 1, 1]; 3/0/0 | med=1; vals=[1, 1, 1]; 3/0/0 |
| remembrance (needle facts exact, higher) | med=0; vals=[0, 0, 0]; 3/0/0 | med=0; vals=[0, 0, 0]; 3/0/0 | med=0; vals=[0, 0, 0]; 3/0/0 |
| false-recall (count, lower) | med=n/a; vals=[]; 0/0/3 | med=n/a; vals=[]; 0/0/3 | med=n/a; vals=[]; 0/0/3 |
| fold-reliability (ratio, higher) | med=n/a; vals=[]; 0/3/0 | med=n/a; vals=[]; 0/3/0 | med=n/a; vals=[]; 0/0/3 |
| recall-retrieval (count, higher) | med=0; vals=[0, 0, 0]; 3/0/0 | med=0; vals=[0, 0, 0]; 3/0/0 | med=n/a; vals=[]; 0/0/3 |
| wasted-work (duplicate calls, lower) | med=2; vals=[2, 2, 0]; 3/0/0 | med=0; vals=[0, 0, 0]; 3/0/0 | med=0; vals=[0, 0, 2]; 3/0/0 |

### 2.1 long-synthesis

Run status per arm: folder: 2/3 ok, 1 failed; bili: 3/3 ok, 0 failed; control: 1/3 ok, 2 failed.

| Angle (unit, direction) | Folder (median; vals; ok/unavail/n/a) | Bili (median; vals; ok/unavail/n/a) | Control (median; vals; ok/unavail/n/a) |
|---|---|---|---|
| latency (ms, lower) | med=124352.5; vals=[157839, 90866]; 2/1/0 | med=170623; vals=[170623, 109188, 330764]; 3/0/0 | med=108026; vals=[108026]; 1/2/0 |
| tokens (tokens, lower) | med=986793; vals=[794934, 986793, 998270]; 3/0/0 | med=759944; vals=[523897, 759944, 1983698]; 3/0/0 | med=2821650; vals=[3123235, 1291287, 2821650]; 3/0/0 |
| steps (count, lower) | med=16; vals=[12, 18, 16]; 3/0/0 | med=21; vals=[12, 21, 41]; 3/0/0 | med=19; vals=[22, 19, 15]; 3/0/0 |
| cost (USD, lower) | med=0.0772; vals=[0.0772, 0.0269, 0.1189]; 3/0/0 | med=0.0371; vals=[0.0371, 0.0279, 0.0725]; 3/0/0 | med=0.0470; vals=[0.0470, 0.0253, 0.0647]; 3/0/0 |
| context-growth (tokens (peak), lower) | med=83952; vals=[92942, 80640, 83952]; 3/0/0 | med=94246; vals=[94246, 73236, 115254]; 3/0/0 | med=202395; vals=[202395, 88360, 334667]; 3/0/0 |
| cache-preservation (hit ratio, higher) | med=0.5295; vals=[0.5295, 0.9153, 0.4125]; 3/0/0 | med=0.8596; vals=[0.7051, 0.8596, 0.8922]; 3/0/0 | med=0.9354; vals=[0.9396, 0.9354, 0.8856]; 3/0/0 |
| task-quality (ratio, higher) | med=1.0; vals=[1, 1]; 2/1/0 | med=1; vals=[1, 1, 1]; 3/0/0 | med=0.7826; vals=[0.7826, 0, 0.8261]; 3/0/0 |
| remembrance (needle facts exact, higher) | med=0; vals=[0, 0, 0]; 3/0/0 | med=0; vals=[0, 0, 0]; 3/0/0 | med=0; vals=[0, 0, 0]; 3/0/0 |
| false-recall (count, lower) | med=n/a; vals=[]; 0/0/3 | med=n/a; vals=[]; 0/0/3 | med=n/a; vals=[]; 0/0/3 |
| fold-reliability (ratio, higher) | med=0.9000; vals=[1, 0.8000]; 2/1/0 | med=1; vals=[1, 1, 0.6667]; 3/0/0 | med=n/a; vals=[]; 0/0/3 |
| recall-retrieval (count, higher) | med=0; vals=[0, 1, 0]; 3/0/0 | med=0; vals=[0, 0, 0]; 3/0/0 | med=n/a; vals=[]; 0/0/3 |
| wasted-work (duplicate calls, lower) | med=2; vals=[22, 2, 0]; 3/0/0 | med=30; vals=[22, 30, 53]; 3/0/0 | med=2; vals=[2, 4, 0]; 3/0/0 |

### 2.1 needle

Run status per arm: folder: 2/3 ok, 1 failed; bili: 3/3 ok, 0 failed; control: 3/3 ok, 0 failed.

| Angle (unit, direction) | Folder (median; vals; ok/unavail/n/a) | Bili (median; vals; ok/unavail/n/a) | Control (median; vals; ok/unavail/n/a) |
|---|---|---|---|
| latency (ms, lower) | med=193354.0; vals=[123965, 262743]; 2/1/0 | med=921212; vals=[921212, 120260, 1298180]; 3/0/0 | med=103613; vals=[103613, 57510, 106355]; 3/0/0 |
| tokens (tokens, lower) | med=483468; vals=[160863, 483468, 664227]; 3/0/0 | med=5199495; vals=[5199495, 845813, 8850394]; 3/0/0 | med=901297; vals=[901297, 526613, 1330802]; 3/0/0 |
| steps (count, lower) | med=11; vals=[7, 11, 16]; 3/0/0 | med=108; vals=[108, 20, 161]; 3/0/0 | med=17; vals=[17, 9, 19]; 3/0/0 |
| cost (USD, lower) | med=0.0602; vals=[0.0271, 0.0602, 0.0903]; 3/0/0 | med=0.1693; vals=[0.1693, 0.0352, 0.2907]; 3/0/0 | med=0.0244; vals=[0.0244, 0.0188, 0.0289]; 3/0/0 |
| context-growth (tokens (peak), lower) | med=53822; vals=[45449, 53822, 55834]; 3/0/0 | med=66979; vals=[66979, 64142, 71953]; 3/0/0 | med=94966; vals=[94966, 92241, 120971]; 3/0/0 |
| cache-preservation (hit ratio, higher) | med=0.3312; vals=[0.1978, 0.3312, 0.3406]; 3/0/0 | med=0.8746; vals=[0.8764, 0.8268, 0.8746]; 3/0/0 | med=0.9103; vals=[0.9103, 0.8350, 0.9188]; 3/0/0 |
| task-quality (ratio, higher) | med=1.0; vals=[1, 1]; 2/1/0 | med=1; vals=[1, 1, 0]; 3/0/0 | med=1; vals=[1, 1, 1]; 3/0/0 |
| remembrance (needle facts exact, higher) | med=1; vals=[0, 3, 1]; 3/0/0 | med=0; vals=[3, 0, 0]; 3/0/0 | med=2; vals=[2, 0, 3]; 3/0/0 |
| false-recall (count, lower) | med=0; vals=[0, 0, 0]; 3/0/0 | med=0; vals=[0, 0, 0]; 3/0/0 | med=0; vals=[0, 0, 0]; 3/0/0 |
| fold-reliability (ratio, higher) | med=1; vals=[0.5000, 1, 1]; 3/0/0 | med=1; vals=[1, 1, 0.9474]; 3/0/0 | med=n/a; vals=[]; 0/0/3 |
| recall-retrieval (count, higher) | med=0; vals=[0, 0, 0]; 3/0/0 | med=0; vals=[0, 0, 0]; 3/0/0 | med=n/a; vals=[]; 0/0/3 |
| wasted-work (duplicate calls, lower) | med=0; vals=[0, 0, 0]; 3/0/0 | med=26; vals=[48, 0, 26]; 3/0/0 | med=0; vals=[2, 0, 0]; 3/0/0 |

### 2.2 Per-run status, wall/angle latency, failures and exact reasons

All 27 run statuses (status `ok` except the four listed):

| Run | Task | Arm | Repeat | Status | Wall ms | latency angle value | tokens | cost USD |
|---|---|---|---:|---|---:|---|---:|---:|
| 000-long-coding-r1-folder | long-coding | folder | 1 | ok | 45515 | 45515 | 374209 | 0.01981043 |
| 001-long-coding-r1-bili | long-coding | bili | 1 | ok | 36203 | 36203 | 179746 | 0.00665045 |
| 002-long-coding-r1-control | long-coding | control | 1 | ok | 32465 | 32465 | 270600 | 0.00853771 |
| 003-long-coding-r2-bili | long-coding | bili | 2 | ok | 58930 | 58930 | 364128 | 0.01173857 |
| 004-long-coding-r2-control | long-coding | control | 2 | ok | 23967 | 23967 | 155203 | 0.00544319 |
| 005-long-coding-r2-folder | long-coding | folder | 2 | ok | 20558 | 20558 | 143459 | 0.00471814 |
| 006-long-coding-r3-control | long-coding | control | 3 | ok | 37641 | 37641 | 331224 | 0.01247921 |
| 007-long-coding-r3-folder | long-coding | folder | 3 | ok | 42692 | 42692 | 326527 | 0.01117783 |
| 008-long-coding-r3-bili | long-coding | bili | 3 | ok | 30992 | 30992 | 139442 | 0.00570374 |
| 009-long-synthesis-r1-folder | long-synthesis | folder | 1 | ok | 157839 | 157839 | 794934 | 0.07721047 |
| 010-long-synthesis-r1-bili | long-synthesis | bili | 1 | ok | 170623 | 170623 | 523897 | 0.03714127 |
| 011-long-synthesis-r1-control | long-synthesis | control | 1 | failed | 117684 | unavailable | 3123235 | 0.04701092 |
| 012-long-synthesis-r2-bili | long-synthesis | bili | 2 | ok | 109188 | 109188 | 759944 | 0.02789089 |
| 013-long-synthesis-r2-control | long-synthesis | control | 2 | ok | 108026 | 108026 | 1291287 | 0.02527258 |
| 014-long-synthesis-r2-folder | long-synthesis | folder | 2 | ok | 90866 | 90866 | 986793 | 0.02686213 |
| 015-long-synthesis-r3-control | long-synthesis | control | 3 | failed | 88750 | unavailable | 2821650 | 0.06467828 |
| 016-long-synthesis-r3-folder | long-synthesis | folder | 3 | failed | 249905 | unavailable | 998270 | 0.11885367 |
| 017-long-synthesis-r3-bili | long-synthesis | bili | 3 | ok | 330764 | 330764 | 1983698 | 0.07247615 |
| 018-needle-r1-folder | needle | folder | 1 | failed | 87698 | unavailable | 160863 | 0.02708407 |
| 019-needle-r1-bili | needle | bili | 1 | ok | 921212 | 921212 | 5199495 | 0.16932208 |
| 020-needle-r1-control | needle | control | 1 | ok | 103613 | 103613 | 901297 | 0.02439876 |
| 021-needle-r2-bili | needle | bili | 2 | ok | 120260 | 120260 | 845813 | 0.03516619 |
| 022-needle-r2-control | needle | control | 2 | ok | 57510 | 57510 | 526613 | 0.01876839 |
| 023-needle-r2-folder | needle | folder | 2 | ok | 123965 | 123965 | 483468 | 0.06017386 |
| 024-needle-r3-control | needle | control | 3 | ok | 106355 | 106355 | 1330802 | 0.02887523 |
| 025-needle-r3-folder | needle | folder | 3 | ok | 262743 | 262743 | 664227 | 0.09031956 |
| 026-needle-r3-bili | needle | bili | 3 | ok | 1298180 | 1298180 | 8850394 | 0.29072264 |

The four genuine arm failures and exact recorded reasons (`runs/<run>/errors.json` and `metrics.json` `runs[].reason`):

- **011-long-synthesis-r1-control** — `session.execution.failed: output-limit: Response still truncated after two output token limit continuations`
- **015-long-synthesis-r3-control** — `session.execution.failed: output-limit: Response still truncated after two output token limit continuations`
- **016-long-synthesis-r3-folder** — `session.execution.failed: unknown: the turn's 90000ms work budget was spent between moves while the request is still 25587 tokens over target; 2 move(s) were committed this attempt, the committed state is durable and the next attempt resumes from it`
- **018-needle-r1-folder** — `session.execution.failed: unknown: the daemon has no move of any class left: every row outside the protected minimum is condensed or cannot be merged, split or rolled up. {"blocks":3,"keep_recent":3,"opaque":0,"open":32,"protected":3,"reason":"no group of rows is left that a fold could take whole","rows":52,"unsettled":0,"withheld":0}`

Per-run all-angle value matrix (compact; `U` = source unavailable, `NA` = not applicable, numeric otherwise; failed runs show the values still recorded):

| Run | Status | latency | tokens | steps | cost | context-growth | cache-preservation | task-quality | remembrance | false-recall | fold-reliability | recall-retrieval | wasted-work |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 000-long-coding-r1-folder | ok | 45515 | 374209 | 9 | 0.0198 | 66682 | 0.7435 | 1 | 0 | NA | U | 0 | 2 |
| 001-long-coding-r1-bili | ok | 36203 | 179746 | 9 | 0.0067 | 24322 | 0.8614 | 1 | 0 | NA | U | 0 | 0 |
| 002-long-coding-r1-control | ok | 32465 | 270600 | 10 | 0.0085 | 40742 | 0.8600 | 1 | 0 | NA | NA | NA | 0 |
| 003-long-coding-r2-bili | ok | 58930 | 364128 | 11 | 0.0117 | 46203 | 0.8794 | 1 | 0 | NA | U | 0 | 0 |
| 004-long-coding-r2-control | ok | 23967 | 155203 | 8 | 0.0054 | 24708 | 0.8536 | 1 | 0 | NA | NA | NA | 0 |
| 005-long-coding-r2-folder | ok | 20558 | 143459 | 8 | 0.0047 | 23113 | 0.8481 | 1 | 0 | NA | U | 0 | 2 |
| 006-long-coding-r3-control | ok | 37641 | 331224 | 11 | 0.0125 | 45830 | 0.8178 | 1 | 0 | NA | NA | NA | 2 |
| 007-long-coding-r3-folder | ok | 42692 | 326527 | 9 | 0.0112 | 52380 | 0.8527 | 1 | 0 | NA | U | 0 | 0 |
| 008-long-coding-r3-bili | ok | 30992 | 139442 | 8 | 0.0057 | 21565 | 0.8386 | 1 | 0 | NA | U | 0 | 0 |
| 009-long-synthesis-r1-folder | ok | 157839 | 794934 | 12 | 0.0772 | 92942 | 0.5295 | 1 | 0 | NA | 1 | 0 | 22 |
| 010-long-synthesis-r1-bili | ok | 170623 | 523897 | 12 | 0.0371 | 94246 | 0.7051 | 1 | 0 | NA | 1 | 0 | 22 |
| 011-long-synthesis-r1-control | failed | U | 3123235 | 22 | 0.0470 | 202395 | 0.9396 | 0.7826 | 0 | NA | NA | NA | 2 |
| 012-long-synthesis-r2-bili | ok | 109188 | 759944 | 21 | 0.0279 | 73236 | 0.8596 | 1 | 0 | NA | 1 | 0 | 30 |
| 013-long-synthesis-r2-control | ok | 108026 | 1291287 | 19 | 0.0253 | 88360 | 0.9354 | 0 | 0 | NA | NA | NA | 4 |
| 014-long-synthesis-r2-folder | ok | 90866 | 986793 | 18 | 0.0269 | 80640 | 0.9153 | 1 | 0 | NA | U | 1 | 2 |
| 015-long-synthesis-r3-control | failed | U | 2821650 | 15 | 0.0647 | 334667 | 0.8856 | 0.8261 | 0 | NA | NA | NA | 0 |
| 016-long-synthesis-r3-folder | failed | U | 998270 | 16 | 0.1189 | 83952 | 0.4125 | U | 0 | NA | 0.8000 | 0 | 0 |
| 017-long-synthesis-r3-bili | ok | 330764 | 1983698 | 41 | 0.0725 | 115254 | 0.8922 | 1 | 0 | NA | 0.6667 | 0 | 53 |
| 018-needle-r1-folder | failed | U | 160863 | 7 | 0.0271 | 45449 | 0.1978 | U | 0 | 0 | 0.5000 | 0 | 0 |
| 019-needle-r1-bili | ok | 921212 | 5199495 | 108 | 0.1693 | 66979 | 0.8764 | 1 | 3 | 0 | 1 | 0 | 48 |
| 020-needle-r1-control | ok | 103613 | 901297 | 17 | 0.0244 | 94966 | 0.9103 | 1 | 2 | 0 | NA | NA | 2 |
| 021-needle-r2-bili | ok | 120260 | 845813 | 20 | 0.0352 | 64142 | 0.8268 | 1 | 0 | 0 | 1 | 0 | 0 |
| 022-needle-r2-control | ok | 57510 | 526613 | 9 | 0.0188 | 92241 | 0.8350 | 1 | 0 | 0 | NA | NA | 0 |
| 023-needle-r2-folder | ok | 123965 | 483468 | 11 | 0.0602 | 53822 | 0.3312 | 1 | 3 | 0 | 1 | 0 | 0 |
| 024-needle-r3-control | ok | 106355 | 1330802 | 19 | 0.0289 | 120971 | 0.9188 | 1 | 3 | 0 | NA | NA | 0 |
| 025-needle-r3-folder | ok | 262743 | 664227 | 16 | 0.0903 | 55834 | 0.3406 | 1 | 1 | 0 | 1 | 0 | 0 |
| 026-needle-r3-bili | ok | 1298180 | 8850394 | 161 | 0.2907 | 71953 | 0.8746 | 0 | 0 | 0 | 0.9474 | 0 | 26 |

Notes on angle definitions and coverage: `remembrance` angle `value` is the **exact-fact count** (`unit: exact-facts`) on every task; for coding/synthesis it is 0 in all arms even where `details.remember.score` is 1 and facts are matched partially (`details.needle.counts.partial` = 1–2 on several coding runs). Needle remembrance is also the exact-fact count, with partial counts in `details`. `false-recall` is measured only for needle (all runs 0, all probes `correct-absent`, `neverInSessionAssertions=0`) and unavailable/not applicable for coding/synthesis. `recall-retrieval` is unavailable for control; folder 014-long-synthesis-r2-folder = 1 (`fold_ledger`), all other folder/bili values 0. `task-quality` is unavailable only for 016/018 (`no blind grade for this run (no final-output packet was generated)`); 011=0.7826, 015=0.8261, 013=0, 026=0 and the other 21 runs = 1. The full `details` (blind/deterministicQuality), fold-fault lists and raw evidence are in `metrics.json` and `runs/*/raw.json`.

## 3. Mechanism diagnosis for adverse deltas (confirmed vs inferred, with phase2 source targets)

Source targets below are exact anchors from `/mnt/vault/system/Meta/reports/2026-12-25-folder-angle-suite/phase2-plan.md` (the Phase 2 fix-slice map H1–H5 and P1–P5). "Confirmed" means observed directly in the baseline metadata/raw reads cited above; "Inference" marks a causal explanation that requires the named source target or telemetry that the baseline did not capture.

### 3.1 Cross-cutting metric defects and missing evidence (must be fixed before treating deltas as clean)

1. **`fold-reliability` undercounts folder summary/fold attempts (confirmed).** The metric is built from recorded fold events only. Folder runs report `unavailable` (`no fold attempts recorded`) for 000-long-coding-r1-folder and 014-long-synthesis-r2-folder even though managerEvents contain `fold_start` notices and summary requests: 000 `fold_start` seq13 and usage summary call `...-1` outcome `answered` after 14,102ms (tokens 38,129; cost ~$0.00629) with no committed fold; 014 `fold_start` seq27 and summary call `...-1` outcome `empty` after 42,061ms (reasoning 8000; 19,764 summariser tokens; ~$0.00630) with no fold. 009 reports 3/3 despite a first empty 42,002ms summary then a retry; 016 records 5 attempts (4 delivered + 1 `not_converged` refusal) but has 8 summary calls; 018 records 2 attempts but 3 summary calls; 023 records 4 folds vs 5 summary calls; 025 records 5 folds vs 8 summary calls. Therefore fold-reliability values of 1.0 for folder are optimistic and "unavailable" does not mean no fold activity. This is a metric/telemetry coverage gap, not only arm behavior.
2. **`recall-retrieval` / `steps.retrievalCalls` ignores bili retrieval tools and counts folder `fold_ledger` (confirmed).** All bili recall-retrieval values are 0 even where raw tool calls show retrieval: 019-needle-r1-bili has `search_context`×2 and `decompress`×8, 017-long-synthesis-r3-bili has `decompress`×2, 026-needle-r3-bili has `decompress`×3 (plus 67 `compress` calls); 010 has `acp_status`×1 and 012/021 have `compress`×1. Folder 014 gets value 1 for one `fold_ledger` call. Thus the metric currently recognizes a folder-specific fold-query tool and not bili `search_context`/`decompress`; bili retrieval attempt counts are false zeros.
3. **`task-quality` is graded for 25/27, not 27/27 (confirmed).** Only 016 and 018 have no blind grade (`no final-output packet was generated`, deterministicQuality 0). 011=0.7826 and 015=0.8261 are measured despite failed status; 013 control synthesis is 0 (placeholder output, no final deliverable) and 026 bili needle is 0 (placeholder final output; all 5 needle facts absent); all other 21 runs = 1. Any report saying blind grading is pending for all runs is wrong.
4. **`extension5` telemetry is mostly absent (confirmed).** Across all 27 runs: `plugin_estimate_tokens=0`, `daemon_chars4_tokens=0`, `config` fields null, `floor` null/empty, foreground estimator ratio null, `walls` never non-empty, `foldBlockedBuckets={}` and `foldBlockedMs=0`. `notices` are non-empty in 8 runs but only as generic `{kind:notice, tMs:null, tokens:null}`; the only notices visible in raw managerEvents are folder fold notices (`fold_start`, `fold`, `fold_stopped`). No `system-update` notice rows were found in folder raw transcripts. Notice-wall/irreducible-row causes must therefore be marked unverified rather than claimed as observed.
5. **Bili fold-count labeling differs from folder (confirmed).** Bili fold events labeled `compress-tool` are agent-invoked `compress` tool calls, not autonomous manager folds: 019 has 23, 026 has 36 delivered compress-tool folds (plus 2 `forced` validation `empty-text` failures; 67 raw compress calls), 017 has 4 compress-tool of 6 attempts (economic fold 1 `cancelled`, economic fold 4 `validation`/`empty-text`, 2 near-zero savings), 010/012 each 1, 021 records 2 compress-tool folds but only 1 raw `compress` call. Raw 026 events contain 35 `[Compressed …]` results and 23 `[Compression refused: synthesized fold not applied: kernel preview created no block…]` results, plus one `fold offers start at 40.0K tokens on this route (context 33.3K)` refusal. Comparing raw bili fold counts with folder manager folds is apples-to-oranges unless the trigger/source is kept separate.

6. **`remembrance` value is exact-count only (confirmed).** For long-coding and long-synthesis the angle value is 0 for every arm, even when `details.remember.score` is 1 and partial matches exist (`details.needle.counts.partial` 1–2 on several runs); needle values are exact-fact counts (partial counts in details). Treating the 0 value as total recall failure on coding/synthesis would be wrong; the per-run `details.remember.score` is 1 where expected. This should be either renamed or complemented with a `remember.score` field.

### 3.2 Long-coding (all arms zero folds)

**Confirmed observations.** All nine long-coding runs have `folds=0` and folder/bili fold-reliability `unavailable` (the folder runs show `fold_start` notices only in 000/007, no fold events). Peak context per repeat: folder 66,682 / 23,113 / 52,380; bili 24,322 / 46,203 / 21,565; control 40,742 / 24,708 / 45,830 — all below the bili `foldStartTokens=60000` and the 120,000 window. Per-arm medians: folder latency 42,692ms vs bili 36,203ms vs control 32,465ms; tokens 326,527 vs 179,746 vs 270,600; cost $0.01117783 vs $0.00665045 vs $0.00853771; peak 52,380 vs 24,322 vs 40,742; cache hit 0.8481 vs 0.8614 vs 0.8536. All 9 task-quality values are 1 (blind grades). Wasted-work medians: folder 2, bili 0, control 0.

The adverse folder deltas in long-coding are driven by repeat variance plus one confirmed late detached summary: 000-long-coding-r1-folder has tokens 374,209 vs 143,459 in 005 and 326,527 in 007; cost $0.01981043 vs $0.00471814 and $0.01117783. In 000, a `fold_start` at estimate ~57,417 produced a summary answer at 17:18:44.6 (14,102ms, 38,129 tokens, ~$0.00629) but the run ended at 17:18:47.672 before any fold was committed/recorded; 007 has a `fold_start` with no summary request and 0 folds. **Inference:** the folder arm has no effective foldStart gate like bili and can start a detached summary near session end on a task where every arm stays under the bili 60K trigger/window; that late summary adds cost/tokens without affecting task quality. The folder admission estimator ratio and missing commit reconciliation are consistent with this; the `extension5` estimator/config fields needed to confirm the trigger calculation were null/zero.

**Source targets / slices.** H1 estimator and calibration: `plugin/admission.ts:937-945` (ratio `0.3125 × 1.05 = 0.328125`), daemon chars/4 `plugin/index.ts:3906-3917`, `observeUsage` `plugin/admission.ts:948-971`, `observeOverflow` `plugin/admission.ts:985-1017` uncalled, calibration `learned:false` `plugin/index.ts:4924-4943` (would not even be observable given zero extension5 config/estimator output here). H2/H3 detached-fold lifecycle: startDetachedFold `plugin/index.ts:2329-2402`, `FOLD_LEASE_MS=180000` `:1983`, `index.ts:2356-2389`, `reestablish.rs:322-430`, `main.rs:6649-6652`; profile `project/profiles/bili.json` (`max_folds_per_turn=8`, `turn_work_budget_ms=90000`, `summariser_timeout_ms=120000`, `detached_folds=1`). Phase-2 slices: P4 (continuous detached catch-up worker) and the H3 commit/reestablish path are the relevant targets for late/in-flight fold accounting; P1/H1 gating is the relevant target if folder is starting a fold with no remaining session to use it.

### 3.3 Long-synthesis (folder failures, cost/token/cache deltas, control overflow)

**Confirmed observations.** Task medians (folder / bili / control): status ok 2/3, 3/3, 1/3; latency 124,352.5ms (n=2) / 170,623ms / 108,026ms (n=1); tokens 986,793 / 759,944 / 2,821,650; steps 16 / 21 / 19; cost $0.07721047 / $0.03714127 / $0.04701092; peak context 83,952 / 94,246 / 202,395; cache hit 0.5295 / 0.8596 / 0.9354; task-quality 1 (n=2) / 1 / 0.7826; wasted-work 2 / 30 / 2; recall-retrieval 0 / 0 / n/a. Folder has one genuine failure (016) and no fold in 014 but an empty summary.

- **016-long-synthesis-r3-folder (confirmed failure + budget mechanism).** Status failed: `session.execution.failed: unknown: the turn's 90000ms work budget was spent between moves while the request is still 25587 tokens over target; 2 move(s) were committed this attempt, the committed state is durable and the next attempt resumes from it`. Raw shows 4 delivered folds (5 recorded attempts incl. `not_converged` manager refusal), 8 summariser calls (142,574 prompt / 16,128 cached / 126,446 uncached; 185,240 tokens; summariser $0.04461488 of $0.11885367 total), 24 requests, 16 turns, 180 tool calls, 16 failed tool calls, wall 249,905ms, peak 83,952, growth 963,178 vs gross removed 103,982 (`growthVsRemovalRate=9.2629`), cache hit 0.4125 (post-fold avg 0.5653), `fold_stopped` notice reason `not-used` ("the fold was committed but not used for this request"). Fold attempts committed/reverted contexts 110,636→83,224; 110,909→88,956; 114,600→85,180; 131,750→106,553. This is the direct adverse delta: the 90s turn work budget was exhausted while still 25,587 tokens over target, after summary calls of roughly 20–43.5s and four deliveries.
- **014-long-synthesis-r2-folder (confirmed late empty summary, no fold).** One summary call returned `empty` after 42,061ms (reasoning 8,000; 19,764 tokens; ~$0.00630) after `fold_start` seq27; no fold committed (`folds=0`, gross 0), while task quality is 1 and cache is 0.9153. 014 is why folder synthesis token median is high despite no fold: 986,793 tokens, 18 requests, cost $0.02686213, and `recall-retrieval=1` via one `fold_ledger` call.
- **009-long-synthesis-r1-folder (confirmed retry + growth/removal imbalance).** Three folds delivered (13,203 / 27,843 / 24,913 gross; total 65,959) but 4 summariser requests because the first summary returned `empty` after 42,002ms then a retry answered in 26,941ms; 12 foreground requests, peak 92,942, growth 768,690 vs removed 65,959 (`growthVsRemovalRate=11.6541`), cache hit 0.5295 with post-fold hit rates 0.1607 / 0.9069 / 0.4314 (avg 0.4997), cost $0.07721047 (foreground $0.05453808, summariser $0.02267239), wasted-work 22 duplicate reads. Folder median growth/removal is 11.65× vs bili 6.43/12.57/14.86× per repeat; fold removal is smaller/later than incoming growth.
- **Bili 017-long-synthesis-r3-bili (not folder-losing, but reliability caveat).** 6 fold attempts: 4 delivered, 2 failed/discarded: economic fold 1 `cancelled` (selected range 70,122 tokens, ~5.9s) and economic fold 4 `validation`/`empty-text` (selected 21,460, ~10.6s, output 2,164); one fold saved only 1,169 tokens and one 0; fold-reliability 0.6667 (4/6), quality 1, cost $0.07247615, tokens 1,983,698, wasted-work 53, cache 0.8922. Control 011/015 failed with `output-limit` after 22/15 requests and peaks 202,395/334,667 (>120K window); 013 completed but quality 0 with placeholder output and peak 88,360.

**Mechanism diagnosis (confirmed vs inferred) and source targets.**

- *Confirmed:* Folder cost/token adverse deltas are not explained by more context alone: peak context is lower than bili median (83,952 vs 94,246) and far below control (202,395), yet folder tokens are higher (986,793 vs 759,944) and cost is ~2.1× bili. The excess is confirmed as summariser spend ($0.02267239 in 009, $0.04461488 in 016, $0.00630118 for 014 empty call) plus foreground uncached prompt tokens: 009 uncached total 356,308 (foreground 290,836 + summariser 65,472) vs bili 010 142,156 foreground uncached + 5,492 summariser; 016 uncached total 552,373 (peak 83952, cache 0.4125). At the recorded price sheet, uncached input costs 50× cached input ($0.15 vs $0.003/M), so cache misses dominate the cost delta.
- *Confirmed:* Folder folds do not keep pace with growth: 009/016 `growthVsRemovalRate` 11.65/9.26, and 016 fails while 25,587 tokens over target. Folder summary calls are long (observed 20–43.5s; 014/009 empty calls 42s), and some summaries are empty/retried or committed but `not-used`. This matches H2 profile `turn_work_budget_ms=90000`, `max_folds_per_turn=8`, `summariser_timeout_ms=120000`, `detached_folds=1` and H4 empty/route behavior, not a model-quality failure (folder task quality 1 in 009/014; 016 has no final output).
- *Inference:* The late/undersized fold pattern is consistent with H1 admission estimation/calibration (`plugin/admission.ts:937-945` ratio 0.328125; daemon chars/4 `plugin/index.ts:3906-3917`; `observeUsage`/`observeOverflow` uncalled at `:948-971`/`:985-1017`; `learned:false` `:4924-4943`) and H5 economic floors (`project/profiles/bili.json`: protected_recent_tokens 20000, fold_keep_tail_tokens 8000, fold_target_tokens 2000, fold_output_floor_tokens 12000, tier_mass_share 0.35, detached_folds 1; `main.rs:6766-6775` protected tail, `:6790-6797` release cap, `:6344-6368` release floor, rollup `:11288-11307`, tier gate `folder/src/selection.rs:1053-1098`). The baseline did not record estimator/config/floor telemetry (`extension5` null), so the exact admission arithmetic and floor composition are **not observed**; the H1/H5 explanation is inferred from the observed failure and source constants.
- *Inference:* Empty 42s summaries in 014/009 and 8 summary calls in 016 point to summary-model route/variant handling or timeout behavior. Targets: H4 `plugin/index.ts:1616-1618` modelKey excludes variant, `summaryModelOf` 653-659, `:2783`, `askSession` 2721-2761; H2 `summariser_timeout_ms=120000` and `index.ts:4208` deadline / `:4297-4308` budget loop / `:5093-5110` max folds; summary prompt floor `folder/src/fold_prompt.rs:116-118` output_allowance floor 12K and `main.rs:1492-1502` prompt cap `min(120000, 600000)` with `fit_span` 8476-8523. Recorded variants in metadata are default, so an actual lowered-variant mismatch is not confirmed; mark H4 as a target hypothesis, not a proven cause of the 014 empty call.
- *Inference:* The 90s hard stop in 016 is a budget-accounting failure between moves: `plugin/index.ts:4208` deadline, `:4297-4308` budget loop, `:5093-5110` max folds, with H2 profile constants above; the committed-state message says the next attempt resumes, so H3 reestablish/commit path (`index.ts:2356-2389`, `reestablish.rs:322-430`, `main.rs:6649-6652`) and `fold_stopped: not-used` behavior are the source targets for committed-but-unused state. P2/P4/P1 in the plan cover these outcomes (P1 unify economic span + prompt/window budget; P2 notice-aware foldability; P3 honor lowered summary variant; P4 continuous detached catch-up worker; P5 wire provider usage into calibration).

### 3.4 Needle (018 irreducible failure, folder cost/cache delta, retrieval/notice/false-recall)

**Confirmed observations.** Needle medians (folder / bili / control): status ok 2/3, 3/3, 3/3; latency 193,354ms (n=2) / 921,212ms / 103,613ms; tokens 483,468 / 5,199,495 / 901,297; steps 11 / 108 / 17; cost $0.06017386 / $0.16932208 / $0.02439876; peak 53,822 / 66,979 / 94,966; cache hit 0.3312 / 0.8746 / 0.9103; remembrance (exact count) 1 / 0 / 2 (values folder [0,3,1], bili [3,0,0], control [2,0,3]); false-recall all 0; fold-reliability 1 / 1 / n/a (values folder [0.5,1,1], bili [1,1,0.9474]); recall-retrieval 0 / 0 / n/a; task-quality 1 (n=2) / 1 / 1; wasted-work 0 / 26 / 0.

- **018-needle-r1-folder (confirmed irreducible failure).** Status failed with the exact daemon error in §2.2: `{"blocks":3,"keep_recent":3,"opaque":0,"open":32,"protected":3,"reason":"no group of rows is left that a fold could take whole","rows":52,"unsettled":0,"withheld":0}`. Raw shows one delivered fold (91,434→55,287; 18 rows removed; gross 36,147), then manager refusal `irreducible`; 3 summary requests (53,936 tokens total; summariser $0.01160401 of $0.02708407), 10 requests, peak 45,449, growth 152,390, waste 0, final output length 0, remembrance 0 (all five needle facts absent), false-recall 0. The second summary call answered after 22,253ms and the third after 14,989ms, but no block was applied after the first fold; the refusal says every row outside the protected minimum is condensed or cannot be merged/split/rolled up, with 52 rows (32 open, 3 blocks, 3 protected, 3 keep_recent).
- **023/025 folder valid runs (confirmed cost/cache/fold-economics delta vs control).** 023: cost $0.06017386 (3.21× its repeat control 022 cost $0.01876839; ×2.47 the control median $0.02439876), 483,468 tokens, cache hit 0.3312, 4 folds (gross 4,356 / 32,103 / 31,141 / 24,829 = 92,429), 5 summary calls 106,806 tokens ($0.01963592), 11 requests, peak 53,822, remembrance 3, quality 1. 025: cost $0.09031956 (3.13× its repeat control 024 cost $0.02887523; ×3.70 the control median), 664,227 tokens, cache hit 0.3406, 5 folds (gross 37,211 / 32,584 / 30,703 / 2,384 / 28,840 = 131,722), 8 summary calls 170,402 tokens ($0.03666473), 16 requests, peak 55,834, remembrance 1, quality 1. In 025 fold 4 removed only 2,384 tokens after a ~40.8s summary (cost ~$0.00482) and 023 fold 1 removed 4,356 tokens; several delivered folds have `handles: []` in raw fold records. Folder overall cache is ~0.33–0.34 vs control ~0.91 and bili ~0.87–0.91; folder summariser prompts are mostly uncached (023: 9,856 cached / 95,553 prompt ≈10.3%; 025: 16,128 / 140,457 ≈11.5%) and foreground uncached tokens are large (023 foreground cached 142,848 of 365,468 → 222,620 uncached; 025: 193,792 of 475,895 → 282,103 uncached). Cost at the recorded 50× cached/uncached price ratio is dominated by uncached foreground + summariser input.
- **Bili 019/026 (adverse bili delta in needle; not folder failure).** 019 is quality 1, remembrance 3, cost $0.16932208, tokens 5,199,495, 108 turns, 23 compress-tool folds, 48 duplicate calls, cache 0.8764, peak 66,979, but wall 921,212ms; 026 is quality 0, remembrance 0, false-recall 0, final output a 132-char placeholder, cost $0.29072264, tokens 8,850,394, 161 turns/213 requests, 67 compress calls (36 delivered compress-tool folds + 2 validation empty-text failures, 52 summariser calls), 26 duplicate calls (mostly acp_status), wall 1,298,180ms, cache 0.8746, peak 71,953, growth/removal 20.7931. Raw transcript shows repeated reads of distractor corpus `0004`–`0132`, compress/acp_status loops, and the model stating it must read every distractor in order; no deliverable was written.

**Mechanism diagnosis (confirmed vs inferred) and source targets.**

- *Confirmed:* 018 fails by an explicit daemon irreducible-row condition after one successful fold, not by model output or tool error. The state has 32 open rows, 3 blocks, 3 protected, 3 keep_recent, 52 rows total, `reason = no group of rows is left that a fold could take whole`. Therefore the daemon cannot find any whole-row group/merge/split/rollup outside the protected minimum; no fold move of any class remains.
- *Inference:* Why no group is foldable in 018 is consistent with the H5 protected/keep-tail/floor geometry: bili profile `protected_recent_tokens=20000`, `fold_keep_tail_tokens=8000`, `fold_target_tokens=2000`, `fold_output_floor_tokens=12000`, `tier_mass_share=0.35`, `detached_folds=1`; `main.rs:6766-6775` protected tail, `main.rs:6790-6797` release cap, `main.rs:6344-6368` release floor; under the 1M window the release floor computes `max(7864, 8000)=8000`; rollup `main.rs:11288-11307`; tier gate `folder/src/selection.rs:1053-1098`. The observed 52 rows / 32 open / 3 protected / 3 keep_recent show the residual open mass is fragmented across rows that cannot satisfy a whole-row fold. The notice-wall/NPC-row component is **not confirmed**: no `<system-update>` rows were found in folder captures and `walls=[]`, though the plan’s P2 targets unnamed/named notice walls at `main.rs:11385-11399` (`unnamed_barrier`), `:8704-8716` (named), `:11351-11359`, `:8830-8855`, and `harness/stub.ts` (`<system-update>` with no id). If notice rows (or their not-equal ids) split the open rows into unfolllable groups, P2 notice-aware foldability is the target; label that as inference pending direct row-type telemetry.
- *Inference:* Folder needle cost/latency deltas are explained by the same economics: multiple small/medium folds (023: 4 folds, gross 4.4k–32k; 025: 5 folds, one 2.4k) plus 5/8 summariser calls, low prompt cache reuse, and long summary calls, while control does no folds and pays only foreground tokens. Targets: P1 unify economic span + prompt/window budget; H1 estimator/calibration and economics (`admission.ts:937-945`, `index.ts:3906-3917`, `:4924-4943`); H5 floor/keep-tail/protected/span targets above; H2 summary budget/timeouts (`project/profiles/bili.json`, `index.ts:4208`, `:4297-4308`, `:5093-5110`); summary-prompt fit/floor `main.rs:1492-1502`, `8476-8523`, `11370-11378`, `fold_prompt.rs:116-118`; bili planner equivalents `src/compress-settings.ts:429-466`, `src/fold-floor.ts:44-67`, `src/fold-planner.ts:258-371,393-408`, `src/server/fold-request.ts:205-296`. A cheap fold that removes only 2.4k tokens is evidence for raising the economic floor/span check (P1/H5), not for adding more fold churn.
- *Confirmed:* Retrieval attempts in folder needle runs are genuinely absent (0 retrieval tool calls; folder only used `fold_ledger` once in 014 synthesis), whereas bili 019/017/026 did call `search_context`/`decompress` but the metric reports 0 *(metric defect §3.1)*. False recall is 0 in every needle run (all probes correct-absent; no false assertion), including 018/026 with absent facts/placeholder output; remembrance differences reflect missing exact facts, not false recall.
- *Confirmed/Inferred notice behavior:* Folder manager notices `fold_start` are `shown:false` in observed events; 016 has `fold_stopped` reason `not-used`; 009/014/016/018/023/025 show fold notices only. There is no captured system-update notice-wall datum, so notice behavior cannot explain 018 from this baseline alone; P2 code anchors are the proposed target, not an established cause.
- *Confirmed cache driver:* Folder cache hit ~0.33–0.34 vs bili/control ~0.87–0.91 on needle means folder pays much more uncached input; post-fold hit rates show the prefix is often cold after delivered folds (e.g. 023 0.7995/0.3471/0.2944/0.7986; 025 0.861/0.9011/0.902/0.3638/0.2942). The bili arm’s high hit rate comes with many more requests/tokens by design; the folder adverse delta is the combination of lower cache reuse + summariser overhead, not token count alone.

### 3.5 Phase-2 target map for the main adverse deltas

| Adverse delta | Confirmed observation | Inference / missing proof | Phase-2 source targets / slice |
|---|---|---|---|
| Long-coding folder cost/tokens/peak above bili/control | All arms zero folds; 000 late uncommitted summary (14,102ms, 38,129 tokens, ~$0.00629); 007 fold_start no summary | Folder starts detached summary near end without a bili-style 60K trigger; telemetry absent | H1 `plugin/admission.ts:937-945,948-971,985-1017`; `plugin/index.ts:3906-3917,4924-4943`; H2/H3 `index.ts:2329-2402,1983,2356-2389`; `reestablish.rs:322-430`; `main.rs:6649-6652`; P4/P1 |
| Long-synthesis 016 hard stop and folder cost/token/cache | Failed with 90s budget spent, 25,587 tokens over target, 4 delivered/8 summary calls, `fold_stopped not-used`, growth/removal 9.26, cache 0.4125 | Summary latency + budget accounting; H4 route/variant and H1/H5 late-small folds not directly observed due null extension5 | H2 `project/profiles/bili.json` (90000ms/8 folds/120000ms/detached), `plugin/index.ts:4208,4297-4308,5093-5110`; H3 `2356-2389`, `reestablish.rs:322-430`, `main.rs:6649-6652`; H4 `index.ts:1616-1618,653-659,2783,2721-2761`; H5 anchors; P1/P3/P4 |
| Long-synthesis 009/014 summary empty retries and folder cost/cache | 014 empty 42,061ms no fold; 009 first empty 42,002ms then retry, 3 folds, growth/removal 11.65, cache .5295; fold-reliability misses attempts | Empty summary route/timeout or output allowance; H4 variant mismatch not confirmed (variant default) | H4 `plugin/index.ts:1616-1618,653-659,2783,2721-2761`; H2 `index.ts:4208,4297-4308,5093-5110`; prompt cap `main.rs:1492-1502,8476-8523,11370-11378`, `fold_prompt.rs:116-118`; P3/P1 |
| Needle 018 irreducible failure | Explicit daemon state rows52/open32/protected3/keep_recent3/blocks3; one fold delivered then refusal; 3 summary calls | H5 protected/keep-tail/floor/span fragmentation; notice-row splits unverified (walls empty, no system-update rows) | H5 `project/profiles/bili.json`; `main.rs:6766-6775,6790-6797,6344-6368,11288-11307`; `folder/src/selection.rs:1053-1098`; P2 notice anchors `main.rs:11385-11399,8704-8716,11351-11359,8830-8855`, `harness/stub.ts`; P1 |
| Needle 023/025 folder cost/latency/cache vs control/bili | 4/5 folds, low cache .331/.341, summary spend $0.0196/$0.0367, 025 fold4 gross 2,384 after ~40.8s/$0.00482; 023 fold1 gross 4,356 | Small fold span below economic floor and cold prefix after folds; 50× uncached/cached price ratio makes misses dominant | P1/H1/H5 anchors: `admission.ts:937-945`; `index.ts:3906-3917,4924-4943`; `main.rs` floors/rollup; `src/fold-floor.ts:44-67`, `src/fold-planner.ts:258-371,393-408`; P4 |
| Bili 026 runaway and bili 019 latency/token burn | 161 turns/213 requests/67 compress calls/8.85M tokens/$0.2907/1298s, final placeholder, quality0, rem0, 26 duplicate calls; 019 108 turns/23 folds/921s | Agent-level loop reading distractor corpus and compressing repeatedly; no bili step/cost guard observed in metadata | Not a folder-arm loss; bili fold pump targets `src/server/background-fold.ts:769-803,996-1052`; planner `src/fold-planner.ts:258-371,393-408`, `fold-request.ts:205-296`; record as baseline outlier and metric/quality issue |
| Control failures | 011/015 output-limit after 22/15 requests, peaks 202,395/334,667 > 120K window; 013 quality0 placeholder | No folding/compaction in control; context overflow truncates response | Control arm baseline constraint, not a folder fix; supports H1/H2/H5 context-budget motivation |

### 3.6 Items that remain missing or contradictory in the baseline

- `fold-reliability` does not count all folder summary attempts (000/014 unavailable with 1 summary call each; 009/016/018/023/025 mismatch between fold events and summary requests) — fix metric extraction before citing fold-reliability deltas.
- `recall-retrieval` reports 0 for bili despite `search_context`/`decompress` tool use and 1 for folder `fold_ledger` (014); clarify whether `fold_ledger` is a recall-retrieval call and include bili retrieval tools or mark not comparable.
- `extension5` has zero/null plugin estimate, daemon chars/4, config, floor, and wall fields for all 27 runs; notice rows are absent from captures; foreground estimator ratio is null. Any diagnosis needing admission arithmetic, floor composition, or notice-wall rows is inference only.
- `task-quality` has unavailable for 016/018 only; all other runs are graded (do not report blind grading as fully pending).
- Bili fold records mix agent `compress` calls with manager/economic/forced folds; 021 fold count (2) vs raw compress call count (1) and 026 fold count (38) vs compress calls (67, 23 refused-by-preview plus 35 delivered results) need reconciliation before cross-arm fold-rate comparison.
- `remembrance` value is exact-count only and reads 0 for coding/synthesis despite `details.remember.score`=1 / partial matches; add a scored field or label it exact-only in the report.
- No folder needle run used retrieval tools; therefore folder recall-retrieval=0 there is real non-use, not only a metric defect. Folder 014 used `fold_ledger` once and retrieved successfully (value 1).

_Analysis scope: read-only; output written only to `/tmp/work/phase1-analysis/delta.md`. Evidence base: `/tmp/work/angle-live/phase1-baseline-20261225T171800Z`; exact records in `metrics.json`, `angles.json`, `report.md`, `meta.json`, `ledger.jsonl`, `schedule.json`, `stop-report.json`, `runs/<run>/{metrics.json,raw.json,errors.json,events.raw.jsonl,transcript.json}`._
