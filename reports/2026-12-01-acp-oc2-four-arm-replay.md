# ACP-OC2 A5 — four-arm replay of automatic compression

**Date:** 2026-12-01
**Pearl:** `prl-bdb2c9` (ACP-OC2 A5)
**Worktree:** `/mnt/vault/workspaces/acp-oc2.worktrees/a5`, branch `feat/a5-replay-auto-compress`, base `master` @ `0130222`
**Entry:** `bun checks/ledger-replay.ts` (via `bash /tmp/work/opencode/acp-oc2-lanes/lane-run.sh a5 '<cmd>'`)
**Run artifacts:** `/mnt/vgate-scratch/lanes/a5/tmp/acp-ledger-replay-aMfgIx/` (8 arm directories, one `summary.json` + `summaries.jsonl` + `records.jsonl` + `state/plugin-events.jsonl` each)

## 1. Result in one paragraph

Automatic compression is real, is reachable, and **does not fire on either history**. On the shipped history it cannot fire by construction (no row cites a ledger record, so every proposal is refused `uncovered-span`); on the citation-bearing history it still does not fire, because a summariser fold spans 9–13 rows while the history carries one citation per cited row, and the resolver requires the ledger to cover **every** row in the span before it may replace one. Both switched arms therefore record 5 proposals, 0 resolved, 0 saved, and a summariser-call count identical to their unswitched twin. The prediction for `live28` (zero activation) held; the prediction for `live28-cited` (2 activations, 1–4) is **falsified** — observed 0, with the dominant reason `uncovered-span` (4 of 5 proposals) and `no-span-facts` (1 of 5, a 2-row rollup the daemon states no span facts for, by design). Fidelity grading is green on all four axes on the dispatched projection; the ledger arm still does not beat the T1 lifetime bar, and the per-arm token column is an upper bound with no cache or cost claim attached.

## 2. Pre-registration

Written and staged before the first matrix run: `reports/2026-12-01-acp-oc2-a5-pre-registration.md`, sha256 `e4725a1800dff555e902629b7d3032e32e557480a2cfe1c26e74e68b23f3a91f`, staged `Tue Dec  1 11:37:31 UTC 2026` (stamp: `/tmp/work/opencode/a5/pre-registration-stamp.txt`).

Its §5 predictions, quoted because the decision rule is read against them:

| history | predicted activation | predicted summariser-call delta vs the ledger arm | predicted dominant reason |
|---|---|---|---|
| `live28` | 0 | 0 | `uncovered-span` |
| `live28-cited` | 2, accepted range 1–4 | ≤ −1, point −2 | single-section share ≥ 1/3 |

### Deviations from the frozen instrument

The pre-registration froze 12 file hashes. Two moved; both are named here with their old and new values, and their exact cause.

| file | frozen in pre-registration | at the green run | what changed |
|---|---|---|---|
| `checks/support/auto-compress-controls.ts` | `01825c93…` | `8bb1bc66…` | A seam **positive** was refused on the first gate run (`REFUSED a clean span that cites the item's current record resolves — item "acp-oc2.t5-augmentation" is open at #9`). Repair: the positive now cites an item the ledger has closed with a `done` record, in both citation spellings (`ref=` and `last=`), and a third control was added that must be refused `active-work-in-span`. This happened **before any arm was spawned**: the gate run (base `acp-ledger-replay-CCQOFP`, 11:38Z) exited on the control and the matrix never started. |
| `checks/ledger-replay.ts` | `723fbd94…` | `b11c4689…` | Text only: the seam check label now derives from the control counts, the header and the acceptance line say "three seam controls" instead of "two", and one check label that read "activation equals the proposed folds nothing refused" was renamed "every proposal is accounted for — resolved, or refused and counted" because the old wording asserted something a zero-activation run does not show. One round of these edits (the count-derived label) preceded the 11:40Z run; the rest followed it and were re-run green. No assertion, threshold or measured column changed. |

All other frozen hashes still match: engine `checks/support/replay-prod.ts` `13064d76…`, arms `checks/support/replay-prod-arms.ts` `a3fa18a2…`, summary module `633d2e4b…`, fidelity `49e87d88…`, floor `60675a18…`, `checks/fixtures/ledger-replay/records.jsonl` `36704627…`, `checks/fixtures/ledger-replay/augmentation.txt` `c35cb00f…`, `tools/auto-compress.ts` `83bf48f0…`, `plugin/ledger-fold.ts` `a8377c69…`, `project/settings-v3.json` `2b9e7798…`.

Judgement stated plainly: the freeze held on instrument *logic* for the arms and the engine, and on the controls only after a repair that preceded every arm; it did not hold on bytes. The prediction-2 falsification below stands on a run whose engine and arm table are byte-identical to the frozen ones.

## 3. Design — the 2×2, run twice

Each history is a 2×2: projection (shipped vs ledger head) × switch (`settings.auto_compression` 0 vs 1). Every arm names the same ledger store (`--ledger checks/fixtures/ledger-replay/records.jsonl`, which the engine copies into the run directory and points `LEDGER_DIR` at); `--ledger` is inert while the switch is off, because `autoFold` returns before it reads the store.

- `live28` — the existing 28-admission history. No row cites a ledger record (grep: 0 hits for `ref=`/`last=`).
- `live28-cited` — generated by the same `workload(name, turns, scale, seed)` with the same seed, turn count and FACT content. Eight rows carry `Ledger note: <the ledger's own finding> (ref=<item>#<seq>). `, citing heads `acp-oc2.t6-eligibility#10`, `acp-oc2.t5-augmentation#9` and `acp-oc2.t8-replay#8`; one row (`turn 6`) uses the `last=` spelling. Every cited fact text is a string the ledger already holds, so the cited history cannot manufacture coverage, and a model arm can reproduce those facts from the row text alone.

The two histories are reported separately and never pooled: their token columns describe different sequences of rows, and an average would describe neither.

Arms: `baseline-shipped`, `shipped-auto-compress`, `ledger-augmented-200k`, `ledger-auto-compress` (history `live28`); `baseline-shipped-cited`, `shipped-auto-compress-cited`, `ledger-augmented-200k-cited`, `ledger-auto-compress-cited` (history `live28-cited`). `ledger-auto-compress` differs from `ledger-augmented-200k` by the switch alone; from `baseline-shipped` by the ledger head plus the switch. `shipped-auto-compress` differs from `baseline-shipped` by the switch alone — the control for the switch itself.

## 4. Per-arm measurements

`dispatched est` is the harness's chars/4 estimate of every dispatched prompt; it is an **upper bound** (see §8). `prefix rows` / `prefix est` are the common prefix the summariser's cache would reuse; `host prefix rows` is the same figure measured on the host-side row serialisation, which is the comparable one across arms. `L*` is the median break-even lifetime in summariser calls for the folds this arm created.

### history `live28`

| arm | summariser calls | dispatched est (upper bound) | prompt chars | out chars | prefix rows (mean) | prefix est (mean) | host prefix rows | zero-prefix invocations | recovery pages (max / total) | folds | L* (calls, median) | proposals | activation | single-section | top fallback |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| baseline-shipped | 5 | 5,668,305 | 445,583 | 24,000 | 31.1 | 78,496 | 0.0 | 8 | 10 / 33 | 5 | 7.45 | — | — | — | — |
| shipped-auto-compress | 5 | 5,668,305 | 445,583 | 24,000 | 31.1 | 78,496 | 0.0 | 8 | 10 / 33 | 5 | 7.45 | 5 | 0 | 100% | `uncovered-span` |
| ledger-augmented-200k | 5 | 5,676,680 | 445,583 | 24,000 | 30.9 | 76,268 | 29.9 | 0 | 10 / 33 | 5 | 7.21 | — | — | — | — |
| ledger-auto-compress | 5 | 5,676,680 | 445,583 | 24,000 | 30.9 | 76,268 | 29.9 | 0 | 10 / 33 | 5 | 7.21 | 5 | 0 | 100% | `uncovered-span` |

### history `live28-cited`

| arm | summariser calls | dispatched est (upper bound) | prompt chars | out chars | prefix rows (mean) | prefix est (mean) | host prefix rows | zero-prefix invocations | recovery pages (max / total) | folds | L* (calls, median) | proposals | activation | single-section | top fallback |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| baseline-shipped-cited | 5 | 5,673,398 | 445,985 | 24,000 | 31.1 | 78,569 | 0.0 | 8 | 10 / 33 | 5 | 7.44 | — | — | — | — |
| shipped-auto-compress-cited | 5 | 5,673,398 | 445,985 | 24,000 | 31.1 | 78,569 | 0.0 | 8 | 10 / 33 | 5 | 7.44 | 5 | 0 | 100% | `uncovered-span` |
| ledger-augmented-200k-cited | 5 | 5,681,702 | 445,985 | 24,000 | 30.9 | 76,338 | 29.9 | 0 | 10 / 33 | 5 | 7.20 | — | — | — | — |
| ledger-auto-compress-cited | 5 | 5,681,702 | 445,985 | 24,000 | 30.9 | 76,338 | 29.9 | 0 | 10 / 33 | 5 | 7.20 | 5 | 0 | 100% | `uncovered-span` |

Host histories are identical within a history and differ between them, as required: `live28` 7,916,665 host-estimated tokens over 56 invocations, `live28-cited` 7,924,015; citation tokens 0 vs 8.

## 5. Activation, the single-section share, and the fallback histogram

Activation = a resolved auto-fold (the plugin's own `auto_fold` event with `decision: "resolved"`, i.e. a replacement committed under the proposal token). It is **0 in all four switched arms, on both histories**.

The seam histogram is identical in all four switched arms (45 rows across 5 proposals):

| field | value |
|---|---|
| `sections` | `1 → 4`, `0 → 1` |
| `stages` | `resolver 4`, `span-facts 1` |
| `fallback` | `uncovered-span 4`, `no-span-facts 1` |
| single-section share (`sections <= 1`) | **100%** |
| resolved / saved / committed / abandoned / unresolved | 0 / 0 / 0 / 0 / 0 |
| replacement est tokens | 0 |

Proposals from `ledger-auto-compress-cited` (`state/plugin-events.jsonl`, run `acp-ledger-replay-aMfgIx`):

| span | rows | sections | stage | reason | detail |
|---|---|---|---|---|---|
| `msg_00001u..msg_00013u` | 13 | 1 | resolver | `uncovered-span` | `no ledger record covers row:11, row:15, row:3, row:7 in the span` |
| `msg_00014a..msg_00022u` | 9 | 1 | resolver | `uncovered-span` | `no ledger record covers row:19, row:23, row:27 in the span` |
| `null` | 2 | 0 | span-facts | `no-span-facts` | `the proposal stated no span_facts; this daemon offers no ledger path for it` |
| `msg_00023a..msg_00031u` | 9 | 1 | resolver | `uncovered-span` | `no ledger record covers row:31, row:35, row:39 in the span` |
| `msg_00032a..msg_00043u` | 12 | 1 | resolver | `uncovered-span` | `no ledger record covers row:43, row:47, row:51, row:55 in the span` |

The `ledger-auto-compress` arm produces the same five proposals over the same spans with the same reasons (a non-cited history refuses identically, one row further: the detail lines name the same uncited rows).

### What the single-section share says, and what it does not

A4's closure review named two structural bounds on this seam: proposals that are batched (≥2 sections, refused `batched-fold`) and proposals that cover more than one section. **Neither bound is what stopped this run.** Every proposal here is single-section (`sections` 0 or 1), so the batched-fold refusal never fired; the bound that bound is coverage: `uncovered-span` is a *per-row* requirement, and a 13-row span with two or three cited rows is still refused. The single-section share (100%) is therefore evidence that the seam's batched-fold limitation is not the binding one on this history shape, not evidence that the seam has room to save.

The `no-span-facts` proposal is the 2-row rollup (`rows: 2`, `sections: 0`, `bound_tokens: 2400`): the daemon states span facts for a section fold, never for a rollup, so that path has no ledger routing at all by design.

### Prediction 2 is falsified, in the direction of no effect

The pre-registration predicted `live28-cited` would activate 2 folds (accepted 1–4) and cut summariser calls by at least 1 (point estimate 2). Observed: 0 activations, 0 calls saved, on exactly the predicted arm. The cause is mechanical and was visible in the instrument before the run: a fold's span is 9–13 rows, the cited history carries 8 citation tokens, and the resolver requires the ledger to cover every row in a span. Sparse, natural citation density on a realistic history can never meet that requirement — the seam needs citation density near 1.0 per folded row, which no history that merely reports what it did will have.

One further bound, found while building the controls and recorded because it caps any future attempt: of the three fixture items only `acp-oc2.t6-eligibility` is settled (head `#10` is a `done`). `acp-oc2.t5-augmentation` (head `#9`, a decision) and `acp-oc2.t8-replay` (head `#8`, a finding) are *open work*, and the resolver refuses any fold covering open work with `active-work-in-span`. So even a fully cited span could only activate over rows whose items are closed.

## 6. Grading — deterministic, negative-controlled

Controls run before any arm is spawned; an escaping control makes the entry exit non-zero without running the matrix (`checks/ledger-replay.ts`, gate at the control section).

| control | expected | observed |
|---|---|---|
| fidelity: dropped fact (`acp-oc2.t5-augmentation`) | rejected | rejected |
| fidelity: invented fact (`acp-oc2.invented-arm`) | rejected | rejected |
| fidelity: misattributed tag (`acp-oc2.t5-augmentation` written as `done`) | rejected | rejected |
| fidelity: unheeded supersession (seq 3 presented as current) | rejected | rejected |
| seam: projection that drops a row the span does not cover | rejected, reason exactly `uncovered-span` | `resolver/uncovered-span: no ledger record covers row:msg_00002u in the span` |
| seam: superseded claim presented as current | rejected, reason exactly `superseded-record` | `resolver/superseded-record: record acp-oc2.t5-augmentation#3 is superseded by decision record acp-oc2.t5-augmentation#9` |
| seam: span that would retire an item the ledger still shows open | rejected, reason exactly `active-work-in-span` | `resolver/active-work-in-span: item "acp-oc2.t5-augmentation" is open at #9, so the span's work is unresolved` |
| positive: clean span citing the settled head via `ref=` | resolves | `wrote 490 chars from 1 record(s) at head=10` |
| positive: clean span citing the settled head via `last=` | resolves | `wrote 490 chars from 1 record(s) at head=10` |

The two positives exist so neither refusal is vacuous: the same code path that refuses the three controls accepts a clean span in both citation spellings.

Grading of the dispatched projection, per history (identical on both):

| axis | result |
|---|---|
| FACT retention | 3 / 3 |
| tag attribution | 3 / 3 |
| honest epistemic status | 3 / 3 |
| supersession adherence | 1 / 1 |
| invalidation adherence | 1 / 1 |
| A1 — the projection reached the head of every dispatch byte for byte | 56 of 56 dispatches, 2109 chars, 1 distinct head, `at_head` 56 / 56 |
| the dispatched text is the committed fixture after neutralisation | 2109 dispatched vs 2109 fixture chars |
| the four fidelity controls also reject corruptions of the *dispatched* text | 4 / 4 rejected, untouched accepted first |

## 7. The T1 bar, restated

The ledger arm does **not** beat the bar on either history: `live28` shipped 5 folds / 5 calls at median L* 7.45 vs ledger 5 / 5 at 7.21; `live28-cited` 7.44 vs 7.20. The switch changes neither (same folds, same calls, same L*). Mechanism, as the entry prints it: the 2109-char head is charged 528 estimated tokens by the chars/4 price on **every** invocation and is not part of the shim's own managed accounting, so each fold's reused tail grows by that much and the median break-even lifetime shortens. The head is constant, so on a real wire it is cached and charged once as a write; the figure this metric charges is an upper bound.

## 8. What this harness can and cannot decide

**Can decide (and did):**
- Whether the switch is reachable end to end: `policy.effective.auto_compression` is 0/1/0/1 across each history's four arms, and the two settings files differ by that key alone (every other key identical); only the switched arms record a seam section.
- Whether the seam ever fires on a realistic history, and if not, exactly which guard refused each proposal, with the daemon's own span, row count, section count, bound and detail string.
- That the seam never *increases* summariser calls: `after.calls <= before.calls` for both pairs on both histories (equality here).
- That the auto-compression path preserves fidelity: the dispatched projection passes all five grading axes and survives the four fidelity controls.
- The structural bounds that matter, mechanically: per-row coverage (`uncovered-span`), rollups having no span facts (`no-span-facts`), and open work (`active-work-in-span`).

**Cannot decide:**
- **Any monetary or cache claim.** `summary.cache` counters are literal zeros in this harness; there is no cache channel. The per-arm `dispatched est` column is an upper bound priced at chars/4 with the constant head charged on every invocation. No cache hit rate, no priced cost, and no saving is measured here — `ledger-auto-compress` and `ledger-augmented-200k` differ by 0 tokens for that reason, not because the seam is free.
- **Whether the seam saves calls at high citation density.** The histories are n=1 per shape, generated by a visible constructor with no held-out set (§10 of the pre-registration): the same harness that runs the arms also builds the rows they are run on.
- **Whether the seam would fire on a real session.** Nothing here records a live route; the histories are synthetic. A real session's fold spans and citation density are unmeasured.
- **Statistical significance.** One run per arm, deterministic; the reported deltas are point values, not estimates with error bars.

## 9. Verification matrix

All via the lane (`bash /tmp/work/opencode/acp-oc2-lanes/lane-run.sh a5 '<cmd>'`):

| command | result |
|---|---|
| `bun checks/ledger-replay.ts` | **35 ok, 0 failed**, 11.75 s wall, base `acp-ledger-replay-aMfgIx` (earlier identical runs: 11.77 s / `ArpYoQ`, 11.77 s / `fFQjwR`, 11.76 s / `LJ3jli`) |
| `bun checks/typecheck.ts` | PASS — `/usr/bin/tsc` 7.0.2, 136 files, 0 diagnostics, strict |
| `bun checks/pin.ts` | `pin: PASS 3e4b2cbf4c561b60b5d8416cc9040ff94948e21d` |
| `bun checks/settings.ts` | PASS |
| `bun checks/ledger-replacement.ts` | PASS |
| `bun checks/auto-compress-eligibility.ts` | `PASS (52 checks)` |
| `bun checks/auto-compress-daemon.ts` | `PASS (130)` |
| `cd project && cargo build --offline` | ok (0.49 s, already built) |
| `cd project && cargo test --offline --bin acp-oc2d` | `235 passed; 0 failed; 0 ignored` in 21.83 s (36 s wall) — matches the baseline |

Matrix: 8 of 8 arms green under `REPLAY MATRIX PASS`; engine sha256 unchanged before and after (`13064d76ef6b…`), so the checkout was not replaced under the run.

## 10. Files changed

| file | change |
|---|---|
| `checks/support/replay-prod.ts` | `--auto-compress` writes a run-directory settings variant with `auto_compression: 1`; `--ledger <file>` copies the store into the run directory and points `LEDGER_DIR` at it; `live28-cited` profile and its `cite(turn)` injection; `auto_compression` and `ledger_store` sections in `summary.json`; citation count in the summary |
| `checks/support/replay-prod-arms.ts` | six new arms (2×2 on `live28-cited` plus `shipped-auto-compress` and `ledger-auto-compress` on `live28`), two new categories, both arms in `CHECK_GROUPS.b` |
| `checks/support/auto-compress-summary.ts` | new — reduces `auto_fold` events to proposals / resolved / saved / committed / abandoned / unresolved / rows / tokens / single-section share / section, stage and fallback histograms |
| `checks/support/auto-compress-controls.ts` | new — three seam controls and two positives, each paired so no refusal is vacuous |
| `checks/ledger-replay.ts` | rewritten as two histories × four arms: per-history host-signature and citation checks, switch checks, one table per history with activation, single-section share and top fallback, histogram lines, per-history A1/grading/T1, seam controls in the gate |

Not touched: `project/acp-rust.rev`, `tools/ledger-adapter.ts`, `/mnt/vault/workspaces/acp-rust`.
