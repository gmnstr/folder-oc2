# ACP-OC2 A5 pre-registration — the four-arm replay of `ledger-auto-compress`

Status: **frozen before the first matrix run.** This file was written and staged
before `bun checks/ledger-replay.ts` was executed once in this worktree. The
hashes below are the instrument as it stood at that moment; a later edit to any
of them makes this record stale, and the report must say which hash moved and why.

Pearl `prl-bdb2c9` (ACP-OC2 A5). Worktree `/mnt/vault/workspaces/acp-oc2.worktrees/a5`,
branch `feat/a5-replay-auto-compress`, base `master` @ `0130222`.

## 1. Objective

**Where a fold's span is covered by ledger records that the span's own rows cite,
the ledger writes the fold's replacement without asking the summariser, and the
text it writes retains at least the facts, tags, epistemic status and supersession
adherence the projection carries.**

One sentence, falsifiable: it predicts a summariser call that a covered fold does
not make, and a replacement whose graded fidelity is no worse.

## 2. Frozen instrument

SHA-256 over the committed bytes of each file, as they stood when this record was
written:

| file | sha256 |
| --- | --- |
| `checks/support/replay-prod.ts` (engine) | `13064d76ef6b0778847021c6e5da4f1b8bc29d1a764736f49f18ca6a240f26b5` |
| `checks/ledger-replay.ts` (entry) | `723fbd9415df9d92bd45e4cc3571119cd98ab61acf1e8c275ba021df723c845c` |
| `checks/support/replay-prod-arms.ts` (arm table) | `a3fa18a2ba340ff3aa820f0d7682627e3d015002f0e3871ffd1061e6796aba0d` |
| `checks/support/auto-compress-summary.ts` | `633d2e4b124291c66a91b69c3370fc3ebaf16bb7f7faeb86e00cae329dbbd708` |
| `checks/support/auto-compress-controls.ts` | `01825c937598cc5f134ec5f3902780935b39568587c1cdc94cecf9dc88919bb7` |
| `checks/support/ledger-fidelity.ts` (grader) | `49e87d886845ee4be0a522014953ba41e1a908bbc5d469a94455917ec91956fa` |
| `checks/support/cache-floor.ts` (L\* price) | `60675a18f48e5c1605506de4e25b074336889cdc733acb767fb4513fbef77f78` |
| `checks/fixtures/ledger-replay/records.jsonl` (subject store) | `36704627907228e1fc1e7506ad34f72d0d9e8d0c0e376742aa112d73ddfefa65` |
| `checks/fixtures/ledger-replay/augmentation.txt` (subject projection) | `c35cb00fef8e67648ef888a79d2234cb772b974c8636fc11e6f48e32d241ab79` |
| `tools/auto-compress.ts` (resolver) | `83bf48f04a175e5b401a6c4bbdec671a3504c8cad1954355303ad2f31bdb2664` |
| `plugin/ledger-fold.ts` (host seam) | `a8377c6907ceb81af29123482673587c80e3c75f7be27abeb92f19b409a2339c` |
| `project/settings-v3.json` (shipped policy) | `2b9e7798b9fdbc1dae10dbdc958463b4117ba1f01981fabb916a451f8823edb5` |

Subject: the two histories the engine generates from `workload(name, turns, scale,
seed)` with `--seed 1 --turns 28 --context 200000 --output 32000` — `live28`, and
`live28-cited`, which is `live28` with a ledger finding appended to some of its
user rows in the form `plugin/ledger-fold.ts` reads (`ref=<item>#<seq>`, and one
`last=`). The switch is `settings.auto_compression`, rendered by the engine into a
run-directory variant of the shipped policy (`--auto-compress`), never a second
committed copy.

## 3. Design: one variable per phase

Four arms per history, a 2x2 of projection against switch:

| | switch off | switch on |
| --- | --- | --- |
| shipped policy | `baseline-shipped` | `shipped-auto-compress` |
| ledger head at dispatch | `ledger-augmented-200k` | `ledger-auto-compress` |

and the same four on `live28-cited` (`*-cited`). Every arm names the same ledger
store (`--ledger checks/fixtures/ledger-replay/records.jsonl`); the flag is inert
while the switch is off, so each pair differs by the switch alone and each column
by the projection alone. The entry asserts both: the effective policies are equal
after deleting `auto_compression`, and the two settings files differ by nothing
else.

The two histories are **reported separately and never pooled**: their rows are
different sequences, so a sum or mean across them would describe neither.

## 4. Controls: which count, which are excluded, and why

Counted (all must be rejected before any arm is spawned; an escape stops the run):

1. dropped fact — a covered item removed from the projection (fidelity grader);
2. invented fact — an item the records do not hold (fidelity grader);
3. misattributed tag — an item's type or text moved to another item (fidelity grader);
4. unheeded supersession — the superseded claim shown as current (fidelity grader);
5. uncovered-span — a cited span with a non-empty `uncovered` list must fall back
   with reason exactly `uncovered-span` (seam resolver, live facts shape);
6. superseded-record — a citation to a record a later decision supersedes must
   fall back with reason exactly `superseded-record` (seam resolver, live store).

Controls 5 and 6 each carry a positive twin that must resolve — a clean span
citing the superseding head, and a clean span citing another non-`block` head —
so neither passes vacuously. The controls run the same `ledgerFold` path the live
fold runs, on the facts the daemon states; nothing is stubbed between the store
and the guard.

Excluded, with reasons:

- **cache hit rate and priced cost** — `summary.cache` is literal zeros in this
  harness; there is no cache channel to price, so no control can decide it.
- **FACT-n retention of the e6like workload** — the projection carries item facts,
  not `FACT-<n>` ids; that path is graded by `checks/real-summary-fidelity.ts` and
  is not this seam's claim.
- **a "no saving" threshold on the break-even lifetime L\*** — a threshold on the
  metric the arm is supposed to move is the instrument tuned to the arm; L\* is
  printed per arm and compared, not gated.
- **an unswitched control that also reads a store** — with the switch off the seam
  is never called, so such an arm would be a second copy of a shipped arm; the
  gate asserts instead that only the switched arms publish a seam section.

## 5. Predictions, per history

| history | activation (resolved proposals) | call delta, switch twin vs ledger arm | dominant refusal if nothing activates |
| --- | --- | --- | --- |
| `live28` | **0** | **0** | `uncovered-span` (no row cites a record) |
| `live28-cited` | **2** (interval 1–4) | **≤ −1**; point **−2** | `uncovered-span` for spans whose turns carry no citation |

Further predictions: the single-section share is **≥ 1/3** on `live28-cited` (at
least one proposal is the one-checkpoint unit the seam can replace); no fidelity
axis degrades on either ledger arm; every arm still folds and still calls the
summariser at least once.

## 6. Decision rule

The seam's claim is **supported** only if, on `live28-cited`: activation ≥ 1, the
switch twin makes strictly fewer summariser calls than its ledger twin, and every
graded axis (facts, tags, epistemic status, supersession, invalidation) is no worse
than the projection's own grade.

The claim is **falsified** if activation ≥ 1 and the summariser tally does not fall
(the seam resolved a fold it then asked the model to answer anyway), or if any
fidelity axis degrades relative to the ledger arm without the switch (the seam
writes text the projection would not have written).

If `live28-cited` still activates **zero**, the claim is **not demonstrated**: that
is reported as inconclusive, with the dominant refusal named mechanically from the
histogram, and never as a win for either side. If activation is positive but
fidelity degrades, the report states both numbers and recommends the switch stay
off — a cheaper fold that loses a fact is not a saving.

## 7. Detection and false-rejection thresholds

- **Detection**: one resolved proposal. The run is deterministic (fixed seed, fixed
  fixtures, stub summariser), so a single activation is a real activation; there is
  no sampling noise to clear.
- **False rejection**: a zero-activation result is only reportable as *structural*
  when the refusal histogram shows that more than half of the proposals were
  refused by a guard no cited history could satisfy (`uncovered-span` on a span
  with no citation, or `batched-fold` because `sections >= 2`). A zero whose
  dominant reason is anything else (`store-unreadable`, `renderer`,
  `evidence-malformed`, `below-break-even-floor`) is reported as an instrument
  failure, not as a property of the seam.
- **Fidelity**: a grade is a pass or a failure, not a score; a single missing fact
  or a single upgraded epistemic status fails the axis.

## 8. Statistical limit, stated up front

n = 1 deterministic run per cell (four arms × two histories = eight runs), no
repetition, so this instrument estimates no variance and supports no significance
claim. It shows what this seam did on these two histories at this seed, and
nothing about other histories, other stores or other model routes. The token
column is an upper bound by construction (the head text is charged every
invocation at chars/4 while a real wire would cache it), so no cost or cache claim
follows from it in either direction.

## 9. Artifacts

- Report: `reports/2026-12-01-acp-oc2-four-arm-replay.md`.
- Raw runs: `<--base>/<arm>/summary.json`, `summaries.jsonl`, `records.jsonl`,
  plus each switched arm's `state/plugin-events.jsonl` source for the seam events.
- Checksums of the artifacts are recorded in the report next to the numbers they
  describe; a rerun is expected to reproduce them byte for byte.

## 10. Who built the held-out set, and what they were given

There is **no held-out set**, and the record says so rather than implying one. The
citation-bearing history was built by the same implementer who built the seam, from
the committed records — the party with an interest in activation. What limits that
bias:

- the citations are generated by the committed generator (same seed, same turns,
  same `FACT-` content as `live28`), so the history is reviewable and reproducible;
- only facts the ledger already holds are cited, word for word from the record's
  own `summary`/`decision`, so a citation cannot invent coverage;
- the shipped and ledger arms of `live28-cited` see the same rows, so the only
  difference inside the history is the projection and the switch;
- the fidelity grader and its controls were written against the records, not
  against the history, and they reject a corrupted projection regardless of which
  arm produced it.

The decisive guard against an author-shaped history is the negative result this
record pre-commits to: a zero on `live28-cited` is published as inconclusive, not
as a design that needs a different history.
