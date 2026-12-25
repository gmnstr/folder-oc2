# Folder Angle Suite — Curated Documentation and Evidence

Date: 2026-12-25

This directory is the curated, durable copy of selected Phase 1 reports, Phase 2 planning material, and provenance manifests from ephemeral `/tmp/work` runs plus the Vault phase-2 plan. Files are byte-for-byte copies of their sources unless marked as a note; the tables below report each copied file's source, size, and SHA-256. Raw run directories, environment files, grading packets, gateway/diagnostic logs, and credential-bearing files were not copied.

## Phase 1

| File (relative to `docs/`) | Description | Source | Bytes | SHA-256 |
|---|---|---|---:|---|
| `phase1/delta-analysis.md` | Delta analysis | `/tmp/work/phase1-analysis/delta.md` | 49623 | `5a2fee1ac87d74179e16003f31c549c4248af7ead549e6264df81c52e23a240f` |
| `phase1/blind-scores.json` | Blind score summary | `/tmp/work/phase1-analysis/scores-all.json` | 3136 | `a399493da3cb904ccfb13f58cec318d7dad5b0738a2aa572c68fa577f205f45a` |
| `phase1/packet-ids.txt` | Blind packet IDs | `/tmp/work/phase1-analysis/packet-ids.txt` | 425 | `7bf888edeef502a7dd83deb266747f0a149a1452cb1afc474ff04d1c9521deeb` |
| `phase1/scored-ids.txt` | Blind scored IDs | `/tmp/work/phase1-analysis/scored-ids.txt` | 425 | `7bf888edeef502a7dd83deb266747f0a149a1452cb1afc474ff04d1c9521deeb` |
| `phase1/live-baseline/report.md` | Live baseline report | `/tmp/work/angle-live/phase1-baseline-20261225T171800Z/report.md` | 7234 | `30d8b9511d2078d73080c82390ee9dcd6ad74525e4f6be4db5b9eaf2e2d8c95d` |
| `phase1/live-baseline/metrics.json` | Live baseline metrics | `/tmp/work/angle-live/phase1-baseline-20261225T171800Z/metrics.json` | 750870 | `49be4beb8aa1abfbecbeaeac88da73a1680f1557545018dc0fc457dfcc4ed21f` |
| `phase1/live-baseline/angles.json` | Live baseline angles | `/tmp/work/angle-live/phase1-baseline-20261225T171800Z/angles.json` | 260208 | `ee083fa463e89442ed7524e0bd051c6347550fe1987654309a0c97f2a57c89d2` |
| `phase1/live-baseline/meta.json` | Live baseline metadata | `/tmp/work/angle-live/phase1-baseline-20261225T171800Z/meta.json` | 12790 | `bf715603d66a5b100feb5790e689ef4a88d5077f91feb5f640cde37963c4becb` |
| `phase1/live-baseline/schedule.json` | Live baseline schedule | `/tmp/work/angle-live/phase1-baseline-20261225T171800Z/schedule.json` | 4689 | `57648f8670aee9d495463793b2d74ad1b614c66fc3e31b4c399f3f0c896fe2d6` |
| `phase1/live-baseline/stop-report.json` | Live baseline stop report | `/tmp/work/angle-live/phase1-baseline-20261225T171800Z/stop-report.json` | 110 | `0e4f853b92ebfd2a18b96c3b1b2771ac9b617f5363f1c47afc3683dd28e98c62` |
| `phase1/live-baseline/ledger.jsonl` | Live baseline ledger | `/tmp/work/angle-live/phase1-baseline-20261225T171800Z/ledger.jsonl` | 5094 | `9250bfbad57c39e69b01d1f70b1bb98cdb169138b31b3c8269b631aea0f3a9b1` |
| `phase1/live-baseline/grading/scores.json` | Live baseline grading scores | `/tmp/work/angle-live/phase1-baseline-20261225T171800Z/grading/scores.json` | 3647 | `5153505bc66306e6f1367dd965fb3e504352137d76924bf38490259c0a830a32` |
| `phase1/live-baseline/grading/manifest.json` | Live baseline grading manifest | `/tmp/work/angle-live/phase1-baseline-20261225T171800Z/grading/manifest.json` | 1061 | `c9fa30344ba802dd8b2fd73ef959787d860a5ffa0757637b602e590b692e99c8` |
| `phase1/live-baseline/grading/mapping.unlocked.json` | Live baseline unlocked grading mapping | `/tmp/work/angle-live/phase1-baseline-20261225T171800Z/grading/mapping.unlocked.json` | 4867 | `8b4dee8f7b373852a817bc88d982ed52316301c56f0d813bc97c90bca85cb1ad` |
| `phase1/offline-v2/replay/report.md` | Offline v2 replay report | `/tmp/work/angle-offline/phase1-v2-1798225302/replay/report.md` | 8902 | `28f79f9a247c3df01f9a7b7f7357bdcf348304b36353a570e8967243e3e0f96a` |
| `phase1/offline-v2/replay/metrics.json` | Offline v2 replay metrics | `/tmp/work/angle-offline/phase1-v2-1798225302/replay/metrics.json` | 346201 | `e90dde49751d170c908101ecadaf422feb2c526c075d6cf993d6be44a9ddd914` |
| `phase1/offline-v2/replay/plan.json` | Offline v2 replay plan | `/tmp/work/angle-offline/phase1-v2-1798225302/replay/plan.json` | 1836 | `37803e644e396b7db657d5c26129807ac6596fcfca3068183eaf792f8cbd31d3` |
| `phase1/offline-v2/replay/cases.json` | Offline v2 replay cases | `/tmp/work/angle-offline/phase1-v2-1798225302/replay/cases.json` | 7319 | `f4257a13cfd6c67babf465bbc11283917fc4745ebca7e8e9b76e802113762cff` |
| `phase1/offline-v2/scripted/report.md` | Offline v2 scripted report | `/tmp/work/angle-offline/phase1-v2-1798225302/scripted/report.md` | 8239 | `29aacb1f3aec89d583f5cb1b493dd5713bebecd5b4048b1db4da8bc7374ca8bc` |
| `phase1/offline-v2/scripted/metrics.json` | Offline v2 scripted metrics | `/tmp/work/angle-offline/phase1-v2-1798225302/scripted/metrics.json` | 303851 | `ce6a1295d91a0cc1632765674d9e041473f7a1db5270a9ce2fbf36cc0c7c0002` |
| `phase1/offline-v2/scripted/plan.json` | Offline v2 scripted plan | `/tmp/work/angle-offline/phase1-v2-1798225302/scripted/plan.json` | 1794 | `b76edad8c1cd2abcfca8bff6061a4b36b3f9fc786725e1869dae5971459febce` |
| `phase1/offline-v2/scripted/cases.json` | Offline v2 scripted cases | `/tmp/work/angle-offline/phase1-v2-1798225302/scripted/cases.json` | 7319 | `f4257a13cfd6c67babf465bbc11283917fc4745ebca7e8e9b76e802113762cff` |
| `phase1/offline-v2/replay-result.json` | Offline v2 replay result | `/tmp/work/angle-offline/phase1-v2-1798225302/replay-result.json` | 510 | `7f8c241202c1442d880f3ea9e5a7a32b8a09fff9af7d1970914ac6b9d01ef010` |
| `phase1/offline-v2/scripted-result.json` | Offline v2 scripted result | `/tmp/work/angle-offline/phase1-v2-1798225302/scripted-result.json` | 514 | `7618b8ccc20ceb1bbc53b6d5cff94baa497eaa10274a67b214d1d0b19c5dba75` |

### Phase 1 stop-cause investigation (recorded-event causes a–d, before fixes)

`phase1/stop-causes.md` is a byte-for-byte copy of `/tmp/work/phase2-plan/stop-causes.md`. It establishes the recorded-event stop causes **a–d** from the existing v2b and needle-pilot evidence **before any fixes**, with source anchors, confidence, ruled-out causes, and remaining gaps.

| File (relative to `docs/`) | Description | Source | Lines | Bytes | SHA-256 |
|---|---|---|---:|---:|---|
| `phase1/stop-causes.md` | Recorded-event stop causes a–d before fixes | `/tmp/work/phase2-plan/stop-causes.md` | 86 | 17443 | `e4d3f760b0668fe002e677da6cfdc6d6bbcb4f9dbd77dd68d61d71f89957624e` |

### Phase 1 task-side v2b — halted partial run (no blind grading)

Status: **partial/halted** (2026-12-25). Source: `/tmp/work/angle-live/phase1-tasks-v2b-20261225T193343Z`.

- Ledger is partial: **13 ledger lines** (`000`–`012`); the runner was halted by operator SIGTERM after run `012` wrote its ledger line; no final `stop-report.json` or `meta.json` was produced.
- `012-long-synthesis-r2-bili` is **invalid** (`arm_outcome: false`): provider quota 2056 / HTTP 429; environment/provider quota, not bili arm performance. Marker: `phase1/phase1-tasks-v2b/runs/012-long-synthesis-r2-bili/invalid.json`.
- `013-long-synthesis-r2-control` is **aborted**: operator halted live runs after run 012; only `session.created`-stage events were captured; no result. Marker: `phase1/phase1-tasks-v2b/runs/013-long-synthesis-r2-control/aborted.json`.
- **No blind grading** was performed and no packet/mapping files were copied.
- Curated copy: **21 files** — `ledger.jsonl`, `schedule.json`, 13 per-run `metrics.json` (runs `000`–`012`; run `013` has no metrics), 2 status markers (`invalid.json`, `aborted.json`), and 4 folder `plugin-events.jsonl` logs (`000`, `005`, `007`, `009`). All are byte-for-byte copies of the source files (21/21 `cmp` equal). Raw `runs/*` events/transcripts, `env/**` config/state, `server.redacted.log`, packets, and mapping are not copied. No `report.md` existed at source and none is copied.
- Secret scan of copied tree: 0 hits for credential/token/password/Authorization/Bearer/private-key patterns; all JSON files parse; long-string audit found only fixture paths, raw run paths, commit hashes, and order digest.

| File (relative to `docs/`) | Description | Source | Bytes | SHA-256 |
|---|---|---|---:|---|
| `phase1/phase1-tasks-v2b/ledger.jsonl` | v2b partial ledger (13 lines) | `/tmp/work/angle-live/phase1-tasks-v2b-20261225T193343Z/ledger.jsonl` | 3932 | `f1a29970a6b160a330cfcc2d6608b74a2278cf9a3f2bd0caee9dbe05a2117926` |
| `phase1/phase1-tasks-v2b/schedule.json` | v2b interleaved schedule/order | `/tmp/work/angle-live/phase1-tasks-v2b-20261225T193343Z/schedule.json` | 3385 | `bcfba212f788c8891fd60de4d0c2235672c24a813213c07d8afde7a01f9edccb` |
| `phase1/phase1-tasks-v2b/runs/000-long-coding-r1-folder/metrics.json` | v2b run 000 metrics | `/tmp/work/angle-live/phase1-tasks-v2b-20261225T193343Z/runs/000-long-coding-r1-folder/metrics.json` | 17742 | `5e4832d43cec644b11d8bb1cf62cd3d9d673cd66b9906ffc1b2918646ffdeb3e` |
| `phase1/phase1-tasks-v2b/runs/001-long-coding-r1-bili/metrics.json` | v2b run 001 metrics | `/tmp/work/angle-live/phase1-tasks-v2b-20261225T193343Z/runs/001-long-coding-r1-bili/metrics.json` | 49558 | `3ba2dfdc10f480d6b779f6465a968e38ed70bddab58da0b58b504e1d53381169` |
| `phase1/phase1-tasks-v2b/runs/002-long-coding-r1-control/metrics.json` | v2b run 002 metrics | `/tmp/work/angle-live/phase1-tasks-v2b-20261225T193343Z/runs/002-long-coding-r1-control/metrics.json` | 26935 | `f965e73c6df2816d4e78081bb42ace0a453310ea36caac05d834dd6a7a1bbe63` |
| `phase1/phase1-tasks-v2b/runs/003-long-coding-r2-bili/metrics.json` | v2b run 003 metrics | `/tmp/work/angle-live/phase1-tasks-v2b-20261225T193343Z/runs/003-long-coding-r2-bili/metrics.json` | 45396 | `fed360195b4665dd653cd632a7033bd047a327573143210443efa784b076e2b9` |
| `phase1/phase1-tasks-v2b/runs/004-long-coding-r2-control/metrics.json` | v2b run 004 metrics | `/tmp/work/angle-live/phase1-tasks-v2b-20261225T193343Z/runs/004-long-coding-r2-control/metrics.json` | 28842 | `37f6feb2a518ac8c10727093d553a8d115383516991c606d52a511011732e823` |
| `phase1/phase1-tasks-v2b/runs/005-long-coding-r2-folder/metrics.json` | v2b run 005 metrics | `/tmp/work/angle-live/phase1-tasks-v2b-20261225T193343Z/runs/005-long-coding-r2-folder/metrics.json` | 26392 | `c80943143fc510bf69400f6b9bf6a082a3b3d9051492910c886012f1a93aaf5e` |
| `phase1/phase1-tasks-v2b/runs/006-long-coding-r3-control/metrics.json` | v2b run 006 metrics | `/tmp/work/angle-live/phase1-tasks-v2b-20261225T193343Z/runs/006-long-coding-r3-control/metrics.json` | 31212 | `c080989a223c455055d350d0eed7b4f04e4156015face17656d4eb1de6fa13a0` |
| `phase1/phase1-tasks-v2b/runs/007-long-coding-r3-folder/metrics.json` | v2b run 007 metrics | `/tmp/work/angle-live/phase1-tasks-v2b-20261225T193343Z/runs/007-long-coding-r3-folder/metrics.json` | 75285 | `7b6ff082fdb7f46a2d22a446808d2afbb3c49c42cdb0d32e3141909a1a1583cb` |
| `phase1/phase1-tasks-v2b/runs/008-long-coding-r3-bili/metrics.json` | v2b run 008 metrics | `/tmp/work/angle-live/phase1-tasks-v2b-20261225T193343Z/runs/008-long-coding-r3-bili/metrics.json` | 68953 | `eae2f456ae1494d38e2cf08634519e7b278d87da402eaee5817759f047c8d566` |
| `phase1/phase1-tasks-v2b/runs/009-long-synthesis-r1-folder/metrics.json` | v2b run 009 metrics | `/tmp/work/angle-live/phase1-tasks-v2b-20261225T193343Z/runs/009-long-synthesis-r1-folder/metrics.json` | 25082 | `90cc9162c2b28e8d55021eebf52d37ed41169b6e4395c1dddfa28dd519b7c1e8` |
| `phase1/phase1-tasks-v2b/runs/010-long-synthesis-r1-bili/metrics.json` | v2b run 010 metrics | `/tmp/work/angle-live/phase1-tasks-v2b-20261225T193343Z/runs/010-long-synthesis-r1-bili/metrics.json` | 31153 | `7126e69a2fad85f3eeb0799db55866023882f76c0f7a766b55b747bfaf8e37e8` |
| `phase1/phase1-tasks-v2b/runs/011-long-synthesis-r1-control/metrics.json` | v2b run 011 metrics | `/tmp/work/angle-live/phase1-tasks-v2b-20261225T193343Z/runs/011-long-synthesis-r1-control/metrics.json` | 24546 | `ce669fa10edb1ef54965b7c1af809d62940e4724bd53993b428e7748a4a3b24a` |
| `phase1/phase1-tasks-v2b/runs/012-long-synthesis-r2-bili/metrics.json` | v2b run 012 metrics (invalid quota) | `/tmp/work/angle-live/phase1-tasks-v2b-20261225T193343Z/runs/012-long-synthesis-r2-bili/metrics.json` | 62260 | `5f9c26f36e816d4501273dd808a32d92227c57c2afe00d0f56337b6ce6b50d40` |
| `phase1/phase1-tasks-v2b/runs/012-long-synthesis-r2-bili/invalid.json` | v2b run 012 invalid marker (quota 2056) | `/tmp/work/angle-live/phase1-tasks-v2b-20261225T193343Z/runs/012-long-synthesis-r2-bili/invalid.json` | 130 | `c32934687ed0c283fa5b577218a9400f566141f9fef0893f52627ff811e1c41c` |
| `phase1/phase1-tasks-v2b/runs/013-long-synthesis-r2-control/aborted.json` | v2b run 013 aborted marker (operator halt) | `/tmp/work/angle-live/phase1-tasks-v2b-20261225T193343Z/runs/013-long-synthesis-r2-control/aborted.json` | 130 | `d3177ba2835c00a6013ba3c708b5a874bfed6557c00c3909c1d51f90147fdb1b` |
| `phase1/phase1-tasks-v2b/env/000-long-coding-r1-folder/manager-state/plugin-events.jsonl` | v2b folder run 000 event log | `/tmp/work/angle-live/phase1-tasks-v2b-20261225T193343Z/env/000-long-coding-r1-folder/manager-state/plugin-events.jsonl` | 5059 | `9a2a24ad4e241f51b45c75fc90b9a0be398d80a5293f2d9c64e4305dc96b777d` |
| `phase1/phase1-tasks-v2b/env/005-long-coding-r2-folder/manager-state/plugin-events.jsonl` | v2b folder run 005 event log (stop reason) | `/tmp/work/angle-live/phase1-tasks-v2b-20261225T193343Z/env/005-long-coding-r2-folder/manager-state/plugin-events.jsonl` | 12984 | `e142d4d874b68ee3b886d843ff35f3d4d1ad86c3e80559319ff90317c81c6d9e` |
| `phase1/phase1-tasks-v2b/env/007-long-coding-r3-folder/manager-state/plugin-events.jsonl` | v2b folder run 007 event log (stop reason) | `/tmp/work/angle-live/phase1-tasks-v2b-20261225T193343Z/env/007-long-coding-r3-folder/manager-state/plugin-events.jsonl` | 39610 | `ae7ae6b3ef80d108543cdf473c65f3b49a35dbd3715eb9f5203a9fcf49053055` |
| `phase1/phase1-tasks-v2b/env/009-long-synthesis-r1-folder/manager-state/plugin-events.jsonl` | v2b folder run 009 event log (stop reason) | `/tmp/work/angle-live/phase1-tasks-v2b-20261225T193343Z/env/009-long-synthesis-r1-folder/manager-state/plugin-events.jsonl` | 4614 | `8b46f7585449085e4fbb655089a0e27ef8a9bbf02090bab9560d68969169275c` |

## Phase 2

| File (relative to `docs/`) | Description | Source | Bytes | SHA-256 |
|---|---|---|---:|---|
| `phase2/plan.md` | Phase 2 plan (current) | `/mnt/vault/system/Meta/reports/2026-12-25-folder-angle-suite/phase2-plan.md` | 23911 | `460dfd916dd3a410961d4da54b5f07c496bdf0659ff0a222f3b0165255ae12f9` |
| `phase2/angle10.md` | Phase 2 planning companion | `/tmp/work/phase2-plan/angle10.md` | 54252 | `a021a0c0cf96e5d760e933b4c5837ee5a64c8234e113af945e714ee54a2215da` |
| `phase2/plan-draft.md` | Phase 2 plan draft (superseded) | `/tmp/work/phase2-plan/draft.md` | 23911 | `460dfd916dd3a410961d4da54b5f07c496bdf0659ff0a222f3b0165255ae12f9` |

`phase2/plan.md` is the plan persisted at `system/Meta/reports/2026-12-25-folder-angle-suite/phase2-plan.md`. `phase2/plan-draft.md` is included only as the superseded draft (source `/tmp/work/phase2-plan/draft.md`); the index label does not modify the file.

## Provenance and pricing/route evidence

| File (relative to `docs/`) | Description | Source | Bytes | SHA-256 |
|---|---|---|---:|---|
| `provenance/local-manifest.json` | Runtime local manifest | `/tmp/work/angle-runtime/local-manifest.json` | 9875 | `fd8f2bd5b141bc1ecbb214dde56b66de89ddaf8cbdf12c298f549f1775602eaf` |

| Authored note | Description | Bytes | SHA-256 |
|---|---|---:|---|
| `provenance/pricing-route-evidence.md` | Pricing/route pointer and evidence summary | 1138 | `cbe54aea7267aeb2c8c880d262d038eccb58094ee48677d6391d1292ef0bc6a2` |

- Canonical pricing/route evidence lives at [`../live/pricing.json`](../live/pricing.json) (1541 bytes, SHA-256 `d41aec1929195c76562a09d5e7f2f1f6053b4a7c16761f5900aa8120d556a599`), outside `docs/` in the same `angle-suite` tree. See [`provenance/pricing-route-evidence.md`](provenance/pricing-route-evidence.md).
- The ~7.5 MB upstream `/tmp/work/angle-pricing/modelsdev-api.json` snapshot was not copied; only the small curated pricing file is referenced.

## Ephemeral artifacts that remain only in `/tmp`

The following are ephemeral scratch outputs (or live state) and are **not** durable documentation. Do not cite them as durable; preserve anything needed by copying it via an authorized task path.

- `/tmp/work/angle-live/phase1-baseline-20261225T171800Z/env/`, `runs/`, `work/`, `grading/packets/`, `grading/mapping.key` — raw live-baseline run state and locked mapping; only curated files above were copied.
- `/tmp/work/angle-live/phase1-tasks-v2-20261225T190200Z/`, `/tmp/work/angle-live/phase1-tasks-v2-rerun-20261225T190634Z/`, and `/tmp/work/angle-live/phase1-tasks-v2b-20261225T193343Z/` — task-side live runs; the v2b run is the halted partial run whose curated subset is indexed above; its raw `runs/`, `env/`, console/PID files, and live port state remain ephemeral. Other live rerun process and console/PID files (`/tmp/work/angle-live/phase1-tasks-v2-rerun-console.log`, `/tmp/work/angle-live/phase1-tasks-v2-rerun.pid`, live port `18787`) remain ephemeral.
- Other `/tmp/work/angle-live/{pilot-needle*,probe-*,test-*,cap-*,full-*,t1a,suite-verify-*}` scratch directories.
- `/tmp/work/angle-offline/phase1-v2-1798225302/{replay,scripted}/{raw,cases,workspaces}` and all other `/tmp/work/angle-offline/*` runs — raw offline harness data.
- `/tmp/work/angle-blind-phase1-20261225T1900Z/{packets,reference}` — blind packet/reference material; only selected score summaries were copied.
- `/tmp/work/angle-runtime/` — local runtime tree and 14 MB archive (except the copied `local-manifest.json`); `/tmp/work/angle-*/` misc scratch including `/tmp/work/angle-fixtures/` and `/tmp/work/angle-pricing/modelsdev-api.json`.
- `/tmp/work/phase1-analysis/` and `/tmp/work/phase2-plan/` — working source directories for the curated copies (unselected partial/scratch files remain there only).
- Files under `/tmp/work/opencode/` — transient session/ledger scratch.
