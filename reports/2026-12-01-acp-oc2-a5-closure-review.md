# A5 closure review — four-arm replay and negative-controlled fidelity grading

Ticket: `prl-bdb2c9` (ACPOC2-A5). Reviewed range: `0130222..e2da2b4`
(`feat/a5-replay-auto-compress`, seven files, +1110/−118).
Reviewer: `judge`, one shot, read-only, independent of the author's report.

## Verdict

**PASS.** The deliverable — four-arm replay measurements, a deterministic
fidelity grader, and negative controls with positive twins — is present and was
reproduced by the reviewer in the lane, not read from the report. The
falsification of the pre-registered prediction is sound and honestly disclosed.

## What the reviewer reproduced

`bash /tmp/work/opencode/acp-oc2-lanes/lane-run.sh a5 'bun checks/ledger-replay.ts'`
→ `35 ok, 0 failed`, exit 0, ~11.6 s, matching the report exactly: five proposals
per switched arm, zero resolved, zero committed, zero saved, on both histories;
refusal histogram `uncovered-span 4 / no-span-facts 1`; grading 3/3 facts, 3/3
tags, 3/3 epistemic, 1/1 supersession, 1/1 invalidation; the projection
byte-identical to the fixture at the head of 56/56 dispatches.

Main reproduced the same run independently (`IAuvyd` vs the author's `aMfgIx`,
identical arm tables). Both confirmed the parent's environment fact: a bare host
run reports `22 ok, 13 failed` with `0 fold(s), 0 call(s)` per arm because the
worktree has no built daemon, so the lane invocation is the supported one and the
host failure is an absent-backend artifact, not a measurement.

## Judge questions

1. **Zero activation is measured, not an instrument artifact.** `autoFold`
   (`plugin/index.ts:1792`) is reached from `foldOnce` (`plugin/index.ts:1916`)
   before the model prompt, gated only at `:1799` by `settings.auto_compression`,
   and emits an `auto_fold` event per attempt. Refusal reasons come from the
   plugin's own event log; `uncovered-span` is the daemon's stated per-row
   `uncovered.observed` list (`tools/auto-compress.ts:252–255`, `287–289`), not a
   harness shortcut. The switch-to-policy reach-through is asserted in the entry
   (`checks/ledger-replay.ts:358–376`). Positive-path proof that the seam can
   fire: the two seam positives resolve inside the run
   (`wrote 490 chars from 1 record(s) at head=10`), and the end-to-end daemon
   check drives real `handleContext` to `saved === 1` on master.
2. **Controls are non-vacuous.** Each seam negative is paired with a positive
   that must resolve, and the entry exits 1 before grading if any control
   escapes (`checks/ledger-replay.ts:194–197`): an always-accept resolver fails
   the negatives, an always-refuse resolver fails the positives. Scope caveat
   recorded as a Low finding below.
3. **The deviations do not weaken the falsification.** All twelve pre-registered
   hashes were recomputed: exactly two moved — the controls module
   (`01825c93…`→`8bb1bc66…`, positive retargeted from open
   `acp-oc2.t5-augmentation#9` to settled `acp-oc2.t6-eligibility#10`, third
   `active-work-in-span` control added) and the entry's label text
   (`723fbd94…`→`b11c4689…`). Every instrument the falsification rests on —
   `replay-prod.ts`, `replay-prod-arms.ts`, `auto-compress-summary.ts`,
   `tools/auto-compress.ts`, `plugin/ledger-fold.ts`, both fixtures,
   `project/settings-v3.json` — is byte-identical to the freeze, and both moves
   predate the first arm.
4. **No unsupportable cost or cache claim.** `summary.cache` counters are literal
   zeros and the report says so; the token column is stated as an upper bound; the
   T1 bar is disclosed as not beaten; the ledger-arm token equality is explained
   as a measurement absence, not as freeness.
5. **One variable at a time holds.** Each switched arm differs from its twin by
   `--auto-compress` alone; `--ledger` is inert with the switch off; the entry
   asserts the settings files are byte-identical after deleting that key
   (`checks/ledger-replay.ts:358–370`).
6. **No shipped-behaviour change, no forbidden file touched.** The diff is seven
   files under `checks/` and `reports/`; nothing touches `project/`,
   `project/acp-rust.rev`, `tools/ledger-adapter.ts` or `plugin/`. Switch-off
   behaviour is unchanged, and the cited rows are verbatim committed ledger
   records in the ledger's own `ref=`/`last=` spelling.
7. **Deliverable complete regardless of the sign of the effect.** Measurements,
   grader, controls, positives, pre-registration and falsification disclosure are
   all present and green in a reproduced run.

## Findings

- **Low — `checks/ledger-replay.ts:182–197`.** The seam self-test calls
  `ledgerFold` directly, so this entry does not itself prove the plugin's
  switch → store-read → commit plumbing; that is proven by the pre-existing
  `checks/auto-compress-daemon.ts`. Follow-up: have the replay entry assert the
  daemon check's outcome, or fold its assertion set in.
- **Low — `checks/support/auto-compress-controls.ts`.** The pre-repair text of the
  controls module exists only as a recorded hash, so "no assertion change" rests
  on the report's word plus the reproduced run asserting the same 35 checks. No
  evidence contradicts it.
- **Low — `reports/2026-12-01-acp-oc2-four-arm-replay.md:107`.** The claim that
  the seam needs citation density near 1.0 per folded row is a mechanism inference
  from n=1 per shape; the report scopes it that way itself.

## Residual risks

Generated histories with n=1 per shape and a constructor visible to the arms (no
held-out set), and `summary.cache` zeros making the T1 comparison an upper-bound
proxy — so "not beaten" could in principle flip on real wire telemetry. The
report claims nothing beyond what was measured; neither risk blocks closure.

## What this means for the workstream

The seam is correct and wired — it commits a ledger-backed replacement under the
daemon's own token when the resolver admits a span, and the daemon check proves
that end to end. What the replay shows is that the resolver's per-row coverage
rule is not reachable on a history whose rows are mostly uncited: a summariser
fold spans 9–13 rows and eight citation tokens cannot cover one. The spec's
savings premise therefore does not hold under the shipped eligibility rule, and
that is a finding about the rule, not about the seam. Reopening it — for example
allowing a partially covered span to fold with the uncovered rows withheld or
kept — is an operator decision, not a defect repair.
