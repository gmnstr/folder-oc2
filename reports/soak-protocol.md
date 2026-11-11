# WP16 — paired soak protocol (pass/fail)

Status of this document: **executable as written for the unspent half; the paid half is
specified but not implemented here.** §12 is the authority on what has actually been run.
Nothing in this file authorises provider spend.

Governing rule (ACCEPTANCE.md §3D, row D4): *any provider-bound structural error, or any
unrecoverable loss of authoritative material, in a candidate turn is a failure of the run —
not a metric to be averaged away.* The analyser enforces that ordering: hard-failure
predicates are evaluated per row first, and `verdict.pass` is `failures.length === 0`.
Averages (completion, tokens, latency, folds) are printed for the operator and explicitly
do not soften the verdict.

## 1. Artifacts

| Path | Role |
|---|---|
| `reports/soak-rows.ts` | row + manifest schema shared by writer and analyser (`acp-oc2-soak/v1`) |
| `reports/soak-stub-provider.ts` | loopback OpenAI-compatible provider with plantable defect modes |
| `reports/soak-drive.ts` | paired replay driver (`ENGINE = "replay"`) |
| `reports/soak-analyse.ts` | read-only analyser; §3D verdict, markdown + JSON |
| `checks/soak.ts` | harness self-check: clean run must pass, every planted defect must be caught |
| `checks/fixtures/soak/build.ts` | regenerates the fixture corpus from the D9 strata |
| `checks/fixtures/soak/corpus/*.jsonl` | frozen corpus, one file per session |
| `checks/fixtures/soak/corpus-manifest.json` | exact export schema, sha256-pinned |
| `checks/fixtures/soak/pairs.json` | frozen pair plan: seed, model, gate, budget, arm order |

## 2. Corpus

Source of truth for a real run is the frozen export of the quality corpus — never live
sessions:

```sh
bun reports/quality-corpus.ts --export <ids-file> <out-dir>
```

`<ids-file>` is one session id per line; `<out-dir>` receives `<session>.jsonl` plus
`manifest.json` (schema `acp-oc2-quality-corpus/v1`, per-session `sha256`, `rows`, `chars`).
The export opens `/var/opencode-db/opencode.db` read-only (`create: false`) and writes the
full recorded transcript — treat the output as sensitive, keep it under the isolated run dir.

Strata (D9, `DECISIONS.md:98-110`): `long-with-tools`, `overflow-boundary`, `tool-heavy`,
`compaction-adjacent`. D9 itself is operator-BLOCKED: the corpus defines what summary
quality is measured on, so its contents and size are not decided here.

For the unspent half this repo ships a synthetic corpus with the **same row shape** as the
real export (`{ seq, id, type, raw }`, `raw = { id, role, content: parts[] }`), so an
operator's export replaces `corpus/` file-for-file and only the pins change:

```sh
bun checks/fixtures/soak/build.ts      # regenerates corpus/, corpus-manifest.json, pairs.json
```

Manifest pins are checked by the driver before any request is sent; a drifted fixture makes
every downstream verdict meaningless and aborts the run.

## 3. Pair plan

`pairs.json` freezes, once and in the file (never recomputed at run time):

- `seed` — recorded per pair and per row;
- `model` — `{ name, kind }`, one provider/model per stratum (D9);
- `gate` — `estimate` or `upper_bound`;
- `budget` — the input budget both arms run under;
- `order` — `["baseline","candidate"]` or `["candidate","baseline"]`, derived from
  `sha256("<seed>:<session>")` first-byte parity.

Each session runs twice: **baseline** (production adapter) and **candidate** (this build),
same provider, model, prompts, budget and gate; only the arm differs. Randomised order per
pair removes warm-cache and ordering bias.

## 4. Isolation

Hard requirements, checked before the run:

1. No `acp-oc2d` process of the lab profile is alive:
   `pgrep -af acp-oc2d` must return nothing matching the lab state dir.
2. The live instance on `:4096`, `/var/opencode-db` and operator workspaces are never
   used by the run. Dedicated `HOME`, `XDG_CONFIG_HOME`, `XDG_STATE_HOME`,
   `OPENCODE_CONFIG_DIR` and a dedicated state dir per arm.
3. The live DB row count is recorded before and after:
   `SELECT count(*) FROM session_message;` against `/var/opencode-db/opencode.db`
   **read-only**. Any change means the boundary was crossed; the run is void.
4. No network beyond loopback for the unspent half. The stub binds `127.0.0.1:0`.

Post-run check asserts (3) unchanged and that the run dir holds only files the manifest
lists. `checks/soak.ts` itself only ever writes under `/tmp/work/soak-checks`.

## 5. Unspent run shape (replay engine)

```sh
bun reports/soak-drive.ts /tmp/work/soak/run
```

Defaults: corpus `checks/fixtures/soak/`, pair plan `checks/fixtures/soak/pairs.json`,
stub under `<out>/stub/`, output `<out>/runs/<pair>--<arm>.jsonl` + `<out>/run.json`
(`acp-oc2-soak-run/v1`) + `<out>/engine.json` = `{"engine":"replay"}`.

Per pair, per arm the driver walks the corpus turn by turn:

1. builds the hook message array up to that turn;
2. admits it with the **real** `countRequest` + `decide` from `plugin/admission.ts`
   (budget `120000`, gate `estimate`, kind `bounded`, calibration start `0.275`,
   `safetyFactor 1.05`, `overflowStep 0.05`, `maxOverflows 2`);
3. refused → turn row only, `terminal_state: "refused"`, `refused_reason` = verdict reason;
4. admitted → one provider request (`/v1/chat/completions`, headers `x-soak-turn`,
   `x-soak-purpose`), one request row + one turn row;
5. `observeUsage` folds measured usage back into the ratio for later turns (running
   maximum, never lowered), exactly as the plugin does;
6. a turn that does not end `completed` stops that arm's replay — the remaining turns are
   not fabricated.

**The replay engine drives no daemon.** `project/target/debug/acp-oc2d` is stale relative
to `project/src` and `/var/opencode-db` is out of bounds for WP16, so no fold, commit,
summary or restore path is exercised. In replay output `folds`, `commits` are `0` and
`commit_unresolved` / `authoritative_loss` are `false` unless a negative control plants
them. `engine.json` carries that fact and the analyser prints it in the report header:
replay output is **not** candidate-build evidence.

## 6. Paid run shape (operator-gated, not implemented)

A real soak keeps the same row contract and swaps the engine. What must exist before the
first paid request:

1. **Two isolated instances**, identical version/model/provider config:
   - candidate: this build, ACP on, native compaction off;
   - baseline: production billion-context version with production config.
   Each on its own loopback port, own state dir, own DB copy, own `HOME`/`XDG_*`.
2. **An emitter** that writes `acp-oc2-soak/v1` rows (schema in `reports/soak-rows.ts`) to
   `<out>/runs/<pair>--<arm>.jsonl`, plus `<out>/run.json` and `<out>/engine.json`
   `{"engine":"live"}`. Source of each field is fixed:
   - `wire.sha256` / `wire.bytes` — from the `http.request` hook body, before send;
   - `usage` — from `http.response` usage (`prompt_tokens`, cached, `completion_tokens`);
   - `admission.*` — the plugin's admission verdict, tier, calibration ratio and budget in force;
   - `folds`, `commits`, `commit_unresolved` — the adapter's own counters for that turn;
   - `terminal_state`, `failure.*` — `classifyFailure` over the final error, or `completed`;
   - `wall_ms` — turn wall clock; `peak_input_tokens` — max measured input so far.
3. **The same corpus and pairs.json**, same seed, same budget and gate for both arms.

The analyser does not care how rows were produced: it verifies the manifest sha256s and
applies §3D unchanged. Until (1)–(3) exist, no paid run may be claimed as exercised.

## 7. JSONL contract

One JSONL per pair/arm; first a `request` row per dispatched request, then a `turn` row per
turn (request rows precede their turn row in the file). Every row carries: `schema`,
`type`, `run`, `pair`, `arm`, `seed`, `session`, `stratum`, `turn`, `at`.

Request row (`type: "request"`):

| field | meaning |
|---|---|
| `index` | 1-based provider request index within the run |
| `purpose` | `turn` or `summary` |
| `kind` | model kind the estimate was computed under (`bounded`/`validated`/`unbounded`); constant per run |
| `wire` | `{ sha256, bytes }` of the exact request body sent (prompt text is not duplicated) |
| `est` / `est_chars` | admitted estimate in tokens, and the character count it was computed from |
| `admission` | `{ decision: admitted\|refused, tier: certain\|estimated\|null, reason, calibration_ratio, budget, gate }` |
| `usage` | `{ input_tokens, cached_tokens, output_tokens }` or `null` |
| `http_status` | provider status |
| `terminal_state` | one of `completed, refused, structural_error, provider_overflow, stream_truncated, rate_limited, provider_error, transport_error` |
| `failure` | `{ class, provider_overflow, detail }` or `null` |
| `folds` / `commits` / `commit_unresolved` | adapter bookkeeping for the turn |
| `wall_ms` | request wall clock |

Turn row (`type: "turn"`): the same identity fields plus `request_index` (null when
refused), `est`, `budget`, `input_tokens`, `output_tokens`, `peak_input_tokens`, `folds`,
`commits`, `commit_unresolved`, `terminal_state`, `refused_reason`,
`authoritative_loss: { detected, evidence }`, `wall_ms`.

No prompt or completion text beyond what the corpus's own export already contains.

## 8. Failure capture (row-level, never averaged)

The analyser fails a candidate row for: a structural terminal state (`structural_error`,
`stream_truncated`, `provider_error`, `transport_error`), read from the turn row or its
linked request row; `commit_unresolved`; a detected `authoritative_loss`; a refusal,
`provider_overflow`, or `rate_limited` on a turn the baseline completed — the last one
failing even on the final turn, where `candidate_stopped` cannot fire; and
`divergence.terminal_state` when the request row and the turn row disagree. It fails the
pair for an incomplete record: `no_rows`, `missing_arm`, `gap`, `missing_request`,
`orphan_request`, `candidate_stopped`, `duplicate_turn`; for a vacuous record:
`empty_manifest` (no files or no declared pairs) and `empty_run` (no turn rows); and for
evidence tampering (`file_missing`, `sha_mismatch`). The same structural condition on the
baseline arm is a non-fatal note (`baseline.<state>`) because it does not evidence an
adapter defect in the candidate. The code list is fixed in `reports/soak-rows.ts`.

## 9. Analysis

```sh
bun reports/soak-analyse.ts <run-dir> [--json <path>] [--md <path>]
```

Exit `0` = pass, `1` = §3D failure, `2` = usage error. Output: per-arm table (turns,
completed, refused, peak/mean/p95 context, folds, wire bytes, p95 wall), candidate
terminal-state census, measured/estimate ratio distribution (p50/p95/max + buckets
`<=0.90`, `0.90-1.00`, `1.00-1.10`, `1.10-1.25`, `>1.25`), the failure table, and the
non-fatal notes table. Machine form: the `Analysis` object (`--json`).

## 10. Negative controls

```sh
bun checks/soak.ts
```

Runs the harness end to end fourteen times against the stub. Defects are planted **on the
wire**, candidate arm only, so the reported failure is a real provider-bound outcome; the
stub ledger is checked to prove the planted mode was actually served.

| scenario | plant | expected failure code |
|---|---|---|
| clean | none | none — exit 0 |
| structural400 | 400 `invalid request:` on candidate turn 3 | `structural.structural_error` |
| context_overflow | 400 `maximum context length` on candidate turn 4 | `overflow.where_baseline_completed` |
| truncated | SSE ends with no `finish_reason` / no `[DONE]`, turn 5 | `structural.stream_truncated` |
| commit-unresolved | adapter flag, turn 3 | `commit_unresolved` |
| authoritative-loss | adapter flag with evidence, turn 4 | `authoritative_loss` |
| missing-request | one request row deleted, manifest sha re-pinned | `incomplete.missing_request` |
| over-budget | candidate budget 6000, baseline untouched | `refused.where_baseline_completed` |
| rate429 | 429 on candidate turn 2 | `incomplete.candidate_stopped` (state `rate_limited`) |
| rate429-last | 429 on the candidate's **final** turn | `rate_limited.where_baseline_completed` |
| empty-pairs | `pairs: []`, no evidence files | `incomplete.empty_manifest`, `incomplete.empty_run` |
| empty-files | `manifest.files: []` with pairs still declared | `incomplete.empty_manifest` |
| pair-no-rows | one ghost pair declared, no files | `incomplete.empty_run` |
| duplicate-turn | the same turn row appended twice, sha re-pinned | `incomplete.duplicate_turn` |
| divergence | request row says `structural_error`, turn row says `completed` | `divergence.terminal_state` |

A harness that passes a run containing a planted structural error is broken; the clean run
is the positive control and every other row is a negative control.

## 11. Size-gate reading (ACCEPTANCE §2 P-Z)

Every dispatched request's measured input count is compared with the admitted estimate and
the budget by tier. `estimate`-tier admissions can still be rejected by the provider; those
appear as `provider_overflow` rows with their class, never folded into a success rate.
`certain`-tier admissions should never overflow: an overflow there is a census row, and it
becomes a §3D failure (`overflow.where_baseline_completed`) when the baseline completed the
same turn — the analyser never converts either tier's overflow into a rate.

## 12. Executed vs spend-gated

Executed on the live host (2026-11-11), no spend, loopback only:

- fixture corpus build (`bun checks/fixtures/soak/build.ts`) and its sha256 pins;
- `bun checks/soak.ts` — all nine scenarios, exit 0;
- `bun reports/soak-analyse.ts` on the clean run (exit 0) and on the planted-failure runs
  (exit 1 each).

Requires spend / operator authority (see §13):

- the two real instances, the real provider, the real corpus export;
- the live emitter described in §6;
- workload size and duration, thresholds, and whether the soak gates cutover.

## 13. Operator-gated parameters (reserved, not decided here)

Provider and model per stratum; corpus contents and quality rubric (D9); workload size,
duration and seed count (D1); comparison method and allowable performance cost (D3); the
tolerated `provider_overflow` rate in the estimated tier and the consecutive-escalation
bound; whether the soak gates cutover; total spend.

## 14. Limits and residual risk

- Replay output exercises admission, wire shaping, usage calibration and §3D analysis only.
  Fold/commit/restore behaviour, daemon RSS, state-dir growth and sync latency are not
  measured and cannot be claimed from this harness.
- The stub's `prompt_tokens` is a character model (`chars / usage_ratio`), so the
  measured/estimate distribution demonstrates the analyser, not a real tokeniser.
- The live emitter (§6) does not exist yet; until it does, the paid half cannot be run.
