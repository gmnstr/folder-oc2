# ACP-OC2 — Ledger-informed, cache-aware context projections: workstream close

Spec: `system/Meta/reports/2026-11-30-acp-oc2-ledger-context-projections/spec.md`
Plan: `system/plans/2026-11-30-acp-oc2-ledger-context-projections-atomic.md`
Pearl: `prl-c07250` (ten child tickets, T1–T10)
Merged tree: `workspaces/acp-oc2` `master` at `1a8ded1`
Pinned kernel: `workspaces/acp-rust` `ec4c5f3a12aa9fd93808694f3df0d6bd1afa4373`, kernel worktree `3e4b2cbf4c561b60b5d8416cc9040ff94948e21d` (untouched throughout)

This report rolls up the ten atomic tickets. Each ticket has its own report or, where it shipped code and a check without prose, its check and module headers; this one says what the workstream established, what it deliberately did not, and how each of the specification's 29 user stories was served.

## 1. What was built

| Ticket | Pearl | Merge | Deliverable |
|---|---|---|---|
| T1 | `prl-6fc420` | `21e6755` | Non-ledger baseline matrix: five arms on one history, `checks/baseline-sweep.ts`, `checks/support/cache-floor.ts` |
| T2 | `prl-b044a2` | `e540b10` | Wire-level capture proxy and route cache-behaviour probes, `tools/wire-capture/*` |
| T3 | `prl-9bc1b6` | `a7b0f01` | Ledger reader, epistemic-status derivation, deterministic differential adapter: `tools/ledger-adapter.ts`, `tools/ledger-store.ts`, `checks/ledger-adapter.ts` |
| T4 | `prl-40c79d` | `5b4b286` | Prefactor: projection dispatch, daemon billing and eligibility seams opened without behaviour change |
| T5 | `prl-3173a2` | `0ba3007` | External augmentation projection entry, materialisation at the head slot, token billing |
| T6 | `prl-9ca8d5` | `82369e3` | Canonical materialised-projection digest over transcript and augmentation entries |
| T7 | `prl-827db6` | `b135622` | Event-driven checkpoint eligibility and the break-even `L*` policy gate |
| T8 | `prl-78c7c3` | `1a8ded1` | Ledger-augmented multi-arm replay and supersession fidelity grading |
| T9 | `prl-ff4e63` | `145cf62` | Operational checkpoint expectations delivered inside ledger tool responses |
| T10 | `prl-b79473` | — | Conditional historical prefix registry: closed on the negative finding, not built |

Seven of the ten shipped a report under `reports/2026-11-30-acp-oc2-*`; T3 shipped its module contract and `checks/ledger-adapter.ts` header without a separate report, and T10 by definition has nothing to build.

## 2. Measurements, and what they are measurements of

**The baseline, on the harness's own terms.** Five arms, one history (`live28`, 28 turns, 200 000 context, seed 1), 56 invocations per arm, per-invocation host estimate byte-identical across arms (7 916 665 est tokens total), so every difference below is policy rather than noise.

- shipped: 4 folds / 1 rollup / 5 summariser calls, final est 146 282, ΣS 5 668 305, 445 583 prompt chars, median `L*` 7.45 at price ratio 2, 8 of 55 zero-prefix invocations.
- hard band (pressure 0.75 → 0.30): 2 247 040 est total, 60 % below shipped — but 11 folds / 11 calls, 792 962 prompt chars, median `L*` 1.16, and 15 of 55 zero-prefix. The cheap arm is the thrashing arm.
- batched spans (`span_target_tokens` 40 000): median `L*` 7.45 → 4.41 with 5 folds / 0 rollups, while batched ΣS is only 1.4 % below shipped (5 586 523 vs 5 668 305) and zero-prefix rises 8 → 9.

**Reference bar for any ledger projection** (T1's stated precondition): at ratio 2, beat median `L*` 7.45 *and* the 5 summariser calls.

**The ledger arm, graded against that bar.** 56 invocations, one asserted host history, six arms:

- tokens: 5 676 680 est vs shipped 5 668 305 — **+8 375 (+0.15 %)**;
- folds / rollups / calls: 4 / 1 / 5, identical to shipped;
- median `L*`: **7.21 vs 7.45**;
- mechanism: the 2 109-character head is constant and costs 528 est by the chars/4 rule (724 by the harness estimator) outside the shim's accounting, so each fold's reused tail grows and one threshold-near fold lands at invocation 37 instead of 38. Two admissions differ and the sum is net of both.

So **the ledger arm does not beat the bar on cost, and the fall in median `L*` is a property of the metric, not a measured saving.** The figure is an upper bound on the arm's cost: constant head text is a cache hit on a real wire and would be charged once as a write, and this repository has no cache measurement to price that (`summary.cache` in the replay output carries literal zeros; `reports/2026-11-30-acp-oc2-wire-capture-and-route-probes.md:220` records live-route measurement as "not obtained, operator-run"). T8's check prints the comparison instead of gating on it, deliberately: a threshold written into the instrument would be the instrument tuned to the arm.

**Fidelity, on its own axis.** The dispatched projection was graded, not the fixture: facts 3/3, tags 3/3, epistemic status 3/3, supersessions 1/1, invalidations 1/1, with all 56 admitted dispatches carrying one identical head text that equals the canonical render after delimiter neutralisation. Four negative controls — dropped fact, invented fact, misattributed tag, unheeded supersession — reject before any arm spawns, and are re-run against corruptions of the dispatched text.

**Checkpoint signalling.** The deferral signal arrives beside a `within` terminal verdict (`{"tokens":5217,"terminal":{"kind":"within"},"fold":null,"deferred":{...,"expected_turns":1,"needed_turns":21,...}}`), so eligibility is the reason, not the verdict kind. Delivered as a line appended to a tool result it is append-only in effect: +76 est for ~57 appended bytes, 0 of 176 prefix comparisons shortened, 40 pre-carry prefixes identical. Modelled as an unsolicited mid-task message instead, it adds a message to the prefix (31 vs 30) which a fold withholds and which is not byte-recoverable — failing `N8`/`R3`/`R6`. That contrast is the experiment's own result: delivery channel decides whether the signal costs prefix continuity.

**The break-even gate.** `L* = ((S + T_tail)/(R − S)) · ((p_w − p_c)/p_c)` is compared against the Kaplan–Meier restricted mean of right-censored observed turn counts in integer arithmetic, with the floor pinned independently in `checks/eligibility.ts` (`needed=21 arithmetic=21`) and both boundary directions asserted at otherwise identical settings. Capacity fallback is unconditional and is a strict superset of the previous behaviour; with no evidence supplied the replies are byte-identical to the pre-T7 daemon.

## 3. What the workstream established that outlives its tickets

1. **Deferral is not a knob on the current settings surface.** Every growth-side setting is inert inside the occupancy band — `min_pressure_benefit_tokens` 5 000→100 000, `max_folds_per_turn` 8→1, `protected_recent_tokens` 20 000→100 000, `nudge_growth_tokens`/`min_growth_floor`, `selection.keep_recent`, `selection.min_covered`, `protected_min_rows` all produce bit-identical runs. `selection.min_release` is a refusal lever, not a deferral lever. The word "deferred" in the specification's cost model had no setting behind it until T7's evidence-driven gate, and still has none on the capacity side. Making laziness a policy would need a daemon planning-surface change.
2. **The occupancy band is a step function with ties.** Greens 0.30/0.55/0.67/0.72/0.74/0.77/0.78, `N10` reds at 0.35/0.45/0.62/0.68/0.76 of which 0.62 and 0.76 red on size ties, first `N11` at 0.80. Band arms are probed values, not points on a curve; chasing the boundary tunes the arm to the instrument.
3. **Batching is the only lever that removes summariser calls**, and it buys fidelity-of-cost rather than bytes: −1.4 % ΣS for −31 % calls.
4. **A digest over the projection and a digest over the transcript measure different things.** A message entry carries only the host row id, so editing a row's text leaves `projection_digest` unchanged while `held.digest` moves. Prefix equality and content equality cannot be collapsed into one hash.
5. **Absent-versus-empty is a fail-safe distinction, not a style choice.** `augmentation` absent means "this sync says nothing" and keeps the session's set; `[]` means "clear it". Getting that wrong silently drops or silently accumulates billed tokens, so all three directions (replace, preserve, clear) are asserted, including that `Some([])` is provably distinguishable from a missing key.
6. **A projection entry placed beside the transcript must not disturb the keep/drop account.** Counting only guidance entries as "beside" charged an augmentation to the fold account (12 rows / 8 named / 1 entry reported 3 where the fold removed 4). The correction is a single formula, asserted against a real committed fold.
7. **Silence has to be asserted, not assumed.** T9's check drives the real daemon twice — once without evidence, once with — and asserts the no-evidence body is the identical string and carries no `deferred` key, before it grades any positive case.
8. **`null` is not `0`.** An unobservable action surface records `null` with its blocker; a `0` reads as "measured, and none happened". The same rule applies to activation denominators: eligible occasions, not signals sent.

## 4. The specification's 29 user stories

| # | Story (abbreviated) | Served by | Evidence |
|---|---|---|---|
| 1 | Objective and governing instructions preserved at the front | T4, T5 | head-slot placement is a positional invariant; T5 asserts augmentations never precede the governing block |
| 2 | Mutable operational state survives without rewriting constraints | T5, T6 | augmentation replaces by slot, keep/drop byte-identical across a real fold |
| 3 | Findings rendered intelligibly, no lookup round trips | T3, T8 | `renderCanonical` output graded for facts/tags/epistemic status |
| 4 | Record ids and provenance preserved beside findings | T3, T8 | tag attribution graded; misattributed tag is a rejected control |
| 5 | True epistemic status so context never upgrades a claim | T3, T7, T8 | epistemic 3/3 graded; unheeded supersession rejected |
| 6 | Residual understanding preserved across checkpoints | T3, T5 | the augmentation set survives a `fold_token`-only sync unchanged |
| 7 | Folded history recoverable via existing handles | T6, T9 | `held`/`held_prefix` untouched; digest covers entries not handles |
| 8 | Ordinary turns append to a stable prefix | T5, T6, T9 | append-only head text; T9 measures 0 of 176 prefixes shortened |
| 9 | Expectations inside ledger tool responses | T9 | 34 claims; placement is an exact-prefix append on a rendered body |
| 10 | Mechanical steps handled host-side | T3, T8 | differentials and grading are pure functions of bytes, no model call |
| 11 | Recording benefits the recording session | T8 | the same session's projection is what gets graded |
| 12 | Revisit an earlier compatible projection | **T10 — undelivered** | closed on T2's not-yet-decidable wire verdict |
| 13 | Deterministic deltas on revisit | T3 | `diffCheckpoints` is deterministic; revisit itself depends on story 12 |
| 14 | Reviewer evidence boundary preserved | T2, T4 | capture sits outside the hook view; no projection change touches review paths |
| 15 | Instructions before augmentation and active history | T5 | head-slot ordering asserted |
| 16 | Fold policies respecting the break-even floor | T7 | `L*` gate wired into `plan_decline`, floor pinned independently |
| 17 | Augmentation billed in the same budget and admission | T5 | tokens = baseline + Σ ceil(chars/4), one primitive, admission unchanged |
| 18 | Eligibility considering observable events | T7 | `evidence.events` plus seam, capacity as a strict superset |
| 19 | Mandatory checkpoints reusing ledger products first | T3, T5 | the projection is state-driven; no summariser call to produce it |
| 20 | Evaluated on lifetime, latency and quota | T7, T8 | right-censored survival; call counts reported beside tokens |
| 21 | `acp-rust` untouched, content separate | all | pin asserted in every ticket's anti-cheat rows |
| 22 | Materialisation fail-closed | T5 | seven refusal cases, held set untouched on each |
| 23 | Canonical render plus digest over transcript and augmentation | T5, T6 | digest is generic over kinds; augmentation moves it and clearing restores it |
| 24 | Wire capture separated from the hook view | T2 | capture proxy is its own tool; no cache claim is sourced from the hook |
| 25 | Non-ledger baselines evaluated first | T1 | five arms before any ledger arm existed |
| 26 | Four surfaces recorded separately | T1, T2, T8 | host/dispatched/prefix/actions recorded apart; `summary.cache` never used as evidence |
| 27 | Fact-retention and supersession grading with negative controls | T8 | four controls reject first, re-run on dispatched text |
| 28 | Activation measured separately from effect | T9 | eligible occasions, deliveries and actions in three lists |
| 29 | Reproducible artifacts and explicit accounting conventions | all | fixtures with evidence digests naming real bytes; prices declared as assumptions |

Story 12 is the one story the workstream declines to deliver, and it declines on evidence rather than on effort: T2 found that non-consecutive prefix reuse "is not yet decidable from the evidence this ticket holds" (`reports/2026-11-30-acp-oc2-wire-capture-and-route-probes.md:260`) because live-route measurement is operator-run and was not obtained (`:220`). Building a registry on that would have been a speculative design, which the plan's T10 clause explicitly refuses.

## 5. What this does not establish

- **No cache-hit measurement anywhere.** `summary.cache` is literal zeros throughout; the wire proxy can capture bytes but no live route was measured. Every cost figure is either an upper bound (ledger head charged per invocation) or a lower bound (`L*` stops before reconciliation cost).
- **No priced cost, no savings claim.** `p_c` 0.1 and `p_w` 0.3 USD/M are declared assumptions with ratio sensitivity at 1 and 4, not tariff observations.
- **No live-model arm.** The summariser is a stub; the T9 nudge arm is a structural model of an unsolicited message, not a shipped feature.
- **Adherence is unmet, not proxied.** Whether an agent acted on a delivered expectation is unobservable with a stub summariser and a count-only `dispatched`; recorded `null` with its blocker.
- **No consumer for the expectation seam.** T9 built the pure module and its check; no production ledger tool is registered, so wiring one is open.
- **One workload shape.** The 56-turn shape has no green occupancy band above 0.65, so the baseline sweep runs where bands are satisfiable; multi-shape sensitivity is not measured.
- **FACT-n retention of the e6-like workload is not graded here**; that path belongs to `checks/real-summary-fidelity.ts`.

## 6. Verification state at close

`master` `1a8ded1`, working tree clean apart from seven pre-existing untracked `reports/` paths, kernel pins intact. Per-ticket lane results at merge:

- T1: `baseline-sweep: 11 ok, 0 failed`, replay matrix 24/24 and 4/4.
- T5: build, `cargo test` 224 passed, typecheck, pin, `augmentation` 36 claims, `projection-digest`, `review_pinned_anchor` 18 claims — all exit 0.
- T6: `cargo test` 224 passed, `projection-digest` PASS, sweep pass 90 / fail 8 (four known + four container-environmental).
- T7: `cargo test --bin acp-oc2d` 230 passed, `eligibility` PASS 24 legs.
- T8: `ledger-replay: 16 ok, 0 failed`, reproductions byte-identical across two runs.
- T9: `checkpoint-signal: 34 ok, 0 failed`, `cargo test` 230 passed, sweep pass 93 / fail 8 (four known + four container-environmental).

The four known pre-existing reds are `checks/expand-merged-handle.ts`, `checks/mutants-rust.ts`, `checks/real-summary-fidelity.ts`, `checks/real-summary-retrieval.ts` — quarantined at T4's baseline and never "fixed" to make the bar. The four environmental extras are all container conditions (`/dev/loop1` full, `mkdtempSync` in a full `/tmp`, the sweep's own 150 s timeout), each reproduced alone.

## 7. Next steps, if the workstream is resumed

1. Run the live-route probe T2 could not: it is the only input that can make the ledger arm's cost claim real and the only thing that can unblock T10.
2. Price the head on a real route, or capture one, so the augmentation cost stops being a bound.
3. If deferral as a policy is wanted, add a planning-surface setting in the daemon — the current surface cannot express it (finding 1 above).
4. Wire one consumer for `renderExpectation` when a real ledger tool exists, and record adherence only when the action surface is observable.
