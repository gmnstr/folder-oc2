# ACP-OC2 workstream closeout — deterministic ledger-backed auto-compression

Parent Pearl: `prl-f37492`. Spec:
`system/Meta/reports/2026-12-01-acp-oc2-ledger-auto-compression/spec.md`.
Base: `master` @ `8517756`. Closed at `c99026c`.

## What was asked

The previous workstream showed that a ledger-head projection improves fact and
supersession fidelity but still runs the same LLM folds: the ledger was
additive, costing `+0.15%` tokens. The spec asked for the opposite move —
withhold or replace an eligible span with the ledger's own words, so a fold
commits with `C_step = 0` summariser calls, and prove or disprove the saving with
a four-arm replay and negative-controlled fidelity grading.

## What shipped

| Ticket | Deliverable | Commit |
| --- | --- | --- |
| A1 `prl-5b871f` | `tools/auto-compress.ts` — mechanical span-to-ledger eligibility resolver, thirteen fail-closed reasons | `a5d3f01` |
| A2 `prl-23ce7c` | `tools/ledger-replacement.ts` — deterministic, delimiter-neutralised, provenance-linked replacement | `f47814d` |
| A3 `prl-ae8f03` | opt-in `auto_compression` switch, `plan_for` split into dispatcher plus `summariser_plan` | `c9a3859` |
| A4 `prl-d93970` | daemon states `span_facts`; host resolves, renders and commits under the daemon's token | `621723c` |
| A5 `prl-bdb2c9` | 2×2 replay on two histories, deterministic grader, seam controls | `e2da2b4` |

Reviews: `reports/2026-12-01-acp-oc2-frontier-closure-review.md`,
`…-a4-closure-review.md`, `…-a5-closure-review.md` — all PASS, no Critical or
High finding.

The seam works end to end. With the switch on, the daemon attaches
`{span, turns, uncovered, links, tail, floor}` to the fold proposal; the plugin
resolves it against the ledger, renders the replacement at
`4 × bound_tokens` characters, and commits it through the same `commitFold` path
the model uses, so it is billed by the same counter and admitted by the same
gate. `checks/auto-compress-daemon.ts` drives real `handleContext` to
`generateCalls = 0`, one commit, `saved = 1`. With the switch off every reply is
byte-identical.

## What the replay measured

Two histories, four arms each, one variable at a time: `live28` (no row cites a
ledger record) and `live28-cited` (the same workload plus eight `ref=<item>#<seq>`
citations and one `last=` citation, every cited text a string the ledger already
holds).

**Activation is zero on both histories, in every switched arm.** Five proposals
per arm, zero resolved, zero saved, five summariser calls — identical to the
switch-off twin. The pre-registered prediction that `live28-cited` would activate
two folds is falsified.

The reason is structural, not a threshold. A summariser fold spans 9–13 rows and
the resolver requires the ledger to cover *every* row of a span; eight citation
tokens over 56 rows cannot do that. Four of five proposals refuse as
`uncovered-span` (e.g. `no ledger record covers row:11, row:15, row:3, row:7 in
the span`); the fifth is a two-row rollup the daemon states no span facts for by
design. The single-section share is 100%, so the batched-fold bound named in the
A4 review is not the binding constraint — per-row coverage is.

Fidelity is unchanged and graded rather than assumed: facts 3/3, tags 3/3,
epistemic status 3/3, supersessions 1/1, invalidations 1/1 on both histories, with
the projection byte-identical to the committed fixture at the head of 56 of 56
dispatches. The ledger arm still does not beat the T1 break-even bar (median
`L*` 7.21 vs 7.45), and the head is charged at chars/4 on every invocation, which
is an upper bound because a constant head is cacheable on a real wire.

No cost, cache or saving claim is made anywhere: `summary.cache` counters are
literal zeros in this harness.

## Deviations, and why they do not weaken the result

The pre-registration (`e4725a18…`) was staged before any arm spawned. Two of
twelve frozen hashes moved, both before the first run: the controls module
(`01825c93…`→`8bb1bc66…`) because a seam positive cited an item with no `done`
record and the resolver will not retire open work, so the positive was retargeted
to the settled item in both citation spellings and a third `active-work-in-span`
control was added; and the entry's label text (`723fbd94…`→`b11c4689…`). Every
instrument the falsification rests on — the engine, the arms, the summary module,
the resolver, the seam, both fixtures and `project/settings-v3.json` — is
byte-identical to the freeze. The reviewer recomputed all twelve.

## Verification

Lane (`bash /tmp/work/opencode/acp-oc2-lanes/lane-run.sh a5 '<cmd>'`, LXC CT104):
`checks/ledger-replay.ts` 35 ok / 0 failed with all eight arms green and the
engine sha unchanged; `checks/typecheck.ts` 0 diagnostics over 136 files;
`checks/pin.ts`, `checks/settings.ts`, `checks/ledger-replacement.ts` pass;
`checks/auto-compress-eligibility.ts` 52; `checks/auto-compress-daemon.ts` 130;
`cargo test --offline --bin acp-oc2d` 235 passed.

The replay entry needs a built daemon, so it runs in the lane; a bare host run
reports `22 ok, 13 failed` with `0 fold(s), 0 call(s)` per arm, which is an
absent-backend artifact and not a measurement. The evidence manifest
(`system/Meta/tasks/evidence/prl-bdb2c9.json`) recreates the lane worktree if it
is absent, so the matrix command stays reproducible.

`project/acp-rust.rev` is unchanged at
`3e4b2cbf4c561b60b5d8416cc9040ff94948e21d`; `tools/ledger-adapter.ts`,
`plugin/` and `project/` are untouched by A5.

## What this means, and what is left

The seam is correct and wired, and the daemon check proves it fires. What the
replay shows is that the shipped eligibility rule cannot fire on a realistic
history: per-row coverage of a 9–13 row span is unreachable when citations are
sparse, and citation density near 1.0 per folded row is not a property real
histories have.

So the spec's savings premise does not hold under the shipped rule. That is a
finding about the rule, not a defect in the seam, and changing it — for example
allowing a partially covered span to fold with the uncovered rows withheld or kept
in the tail, or letting the resolver accept a span whose uncovered rows carry no
distilled finding — is a design decision for the operator, not a repair an agent
should make unasked.

Carried residual risks: generated histories with n=1 per shape and a constructor
visible to the arms (no held-out set); `summary.cache` zeros making the T1
comparison an upper-bound proxy; the replay entry's seam self-test exercises
`ledgerFold` directly, so the plugin's switch → store-read → commit plumbing is
proven by `checks/auto-compress-daemon.ts` rather than inside the replay entry.
