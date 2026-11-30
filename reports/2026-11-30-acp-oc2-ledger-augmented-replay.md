# Ledger-augmented replay and supersession fidelity grading (T8)

Ticket: ACP-OC2 T8 (Pearl `prl-78c7c3`). Tree: worktree `acp-oc2.worktrees/t8`, branch `feat/t8-wave3`, based on `2e2ddcf` ("Correct the report line citations to the merged tree", master after T1–T7) plus the changes listed in §9. Entry: `checks/ledger-replay.ts`, runnable from the repo root as `bun checks/ledger-replay.ts [--base <dir>]`.

The ledger arm is the T5 augmentation channel carrying the T3 canonical ledger projection: `plugin/index.ts` places it in the sync request, `project/src/main.rs` accepts it as a whole-set field, and `plugin/projection.ts` renders it as the user head of every dispatch. Nothing in this report prices a cache, because the replay harness cannot measure one (`summary.cache` is literal zeros) and no live route was captured; see §5.

## 1. Order of the entry, and why

```
fixtures (parse, canonical render, neutralisation, reachability)
negative controls (4)            → exit 1 before any arm if one escapes
matrix (6 arms, --jobs 1)        → identical-history assertion
ledger-arm assertions (A1, dispatched == fixture, dispatched grade, controls on the dispatched text)
comparison table + T1 bar line + cost note
```

The controls run before the matrix so that a grader which accepts its own corruptions can never emit an arm verdict — a grader that passes its own negative controls proves nothing, and ordering is the only way to make that structural rather than documentary. The entry exits non-zero on the first escaped control, before any arm is spawned.

## 2. Negative controls (acceptance 3)

Printed first, each naming the offending fact (run on `lr-final3`):

| control | corruption applied | verdict |
| --- | --- | --- |
| dropped fact | the `acp-oc2.t5-augmentation` item line removed | `rejected dropped fact (acp-oc2.t5-augmentation) — facts: item acp-oc2.t5-augmentation is in the records and absent from the projection` |
| invented fact | a line added for `acp-oc2.invented-arm` | `rejected invented fact (acp-oc2.invented-arm) — facts: item acp-oc2.invented-arm is invented; no record names it` |
| misattributed tag | `type="decision"` on `acp-oc2.t5-augmentation` replaced by `acp-oc2.t6-eligibility`'s `type="done"` | `rejected misattributed tag (acp-oc2.t5-augmentation carrying acp-oc2.t6-eligibility's tag "done") — tag: item acp-oc2.t5-augmentation is written type="done", which is not its record's type "decision" and belongs to item acp-oc2.t6-eligibility (record acp-oc2.t5-augmentation#9)` |
| unheeded supersession | the corrected decision rewritten as `epistemic=decided` with `corrects=` removed, so seq 3 reads as current | `rejected unheeded supersession (acp-oc2.t5-augmentation stating seq 3 as current) — supersession: item acp-oc2.t5-augmentation states the superseded decision (seq 3) as current; it must state the correction from seq 9` |

Followed by `ok the untouched projection is accepted, and all four controls are rejected: 4/4 control(s) rejected; the untouched projection was accepted first`. Acceptance of the untouched projection is asserted before any corruption, so a grader that rejects everything fails here instead of passing the four controls by accident.

The same four corruptions are re-applied to the text actually dispatched by the ledger arm (`ok the same four controls also reject corruptions of the dispatched text: 4/4`), so the controls and the real grading read the same bytes.

## 3. Multi-arm replay (acceptance 1)

All six arms run the same recorded history. Precondition, asserted before any comparison:

```
ok the matrix ran every arm: 6/6 verdict line(s)
ok every arm is green under its own policy: REPLAY MATRIX PASS
ok every arm saw the same seeded host history: 6 arm(s), 56 invocation(s), host est 7916665 tokens in total
```

The 7 916 665 est tokens over 56 invocations is T1's `live28` shape; the assertion compares the per-invocation `hostEst` series, not the total, so an arm that reorders history cannot pass on an equal sum.

| arm | dispatched est | summariser calls | prompt chars | out chars | prefix rows (mean) | prefix est (mean) | host-only prefix rows (mean) | zero-prefix invocations | recovery pages (max / total) | folds | median L* |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| baseline-shipped | 5 668 305 | 5 | 445 583 | 24 000 | 31.1 | 78 496 | — | 8 | 10 / 33 | 5 | 7.45 |
| baseline-band-soft | 5 175 953 | 8 | 582 837 | 38 400 | 26.1 | 66 095 | — | 11 | 20 / 69 | 8 | 3.72 |
| baseline-band-hard | 2 247 040 | 11 | 792 962 | 52 800 | 10.0 | 25 106 | — | 15 | 20 / 90 | 11 | 1.16 |
| baseline-lazy | 6 013 585 | 5 | 445 583 | 24 000 | 31.7 | 80 365 | — | 10 | 10 / 33 | 5 | 8.25 |
| baseline-batch | 5 586 523 | 5 | 551 109 | 24 000 | 30.9 | 77 984 | — | 9 | 6 / 28 | 5 | 4.41 |
| ledger-augmented-200k | 5 676 680 | 5 | 445 583 | 24 000 | 30.9 | 76 268 | 29.9 | 0 | 10 / 33 | 5 | 7.21 |

Column definitions: *dispatched est* sums the estimator over every dispatched message array; *prefix rows/est* is the mean common prefix of each dispatch against the previous one (rows, and the estimated tokens of those rows); *host-only prefix rows* repeats the row count after dropping the id-less head, because a head without an `id` stops the positional walk at row 0; *zero-prefix invocations* counts admissions whose common prefix is empty; *recovery pages* counts expansion pages fetched (max per invocation / total); *folds* is the summariser call count; *median L\** is the median break-even lifetime from `breakEvenFloor` at price ratio 2 (write 3, cached 1).

Readings:

- **Tokens.** The ledger arm dispatches 5 676 680 est tokens against shipped's 5 668 305, +8 375 over 56 invocations. The head itself costs 724 est tokens per dispatch (the harness estimator on the placed message; 528 by the chars/4 rule the cost metric charges) and is present on all 56 admissions, but the shim's dispatch composition is not otherwise identical: at invocation 37 the shipped arm dispatched 57 rows / 147 560 est and the ledger arm 47 rows / 118 007 (−29 553, its second fold landed one admission earlier), and at 42 the two differ by −1 118, so the sum is net of those two.
- **Prefix.** The positional figure is ledger 30.9 vs shipped 31.1 rows — the head shifts every row by one and shares itself, so the comparable number is the host-only 29.9 against 31.1. The ledger arm's zero-prefix count is 0 only because the head always matches itself; it is not evidence of better reuse.
- **Recovery.** Identical on the comparable axis: 5 handles recovered, max 10 pages, 33 pages in total, same as shipped; the band arms pay 20/69 and 20/90 and the batch arm 6/28, which is the recovery cost their fold policy buys.
- **Fidelity is not in this table.** Nothing here says which arm remembers better; that is §4.

### Against the T1 bar

T1 published shipped at 4 folds / 1 rollup / 5 summariser calls with median `L*` 7.45 at ratio 2. The ledger arm runs the same 4 folds / 1 rollup / 5 calls at median `L*` 7.21. **It does not beat the bar.** The entry prints the comparison instead of gating on it, because a threshold written into the instrument would be the instrument tuned to the arm.

Mechanism, as measured: the head is not part of the shim's own managed accounting but it is part of the reused tail a fold is judged against, so each fold's `S` rises by the head's cost and the break-even lifetime shortens. The fold commits (`dispatched` smaller than the previous admission, invocation = index + 1) are at `30, 38, 44, 50` for shipped and `30, 37, 44, 50` for the ledger arm: same count, same first fold, and the second fold lands one admission earlier because it sat near the threshold. That shift is what the lower median lifetime records.

The 7.21 is not a measured cost of carrying a ledger projection: see §5.

## 4. Fidelity grading (acceptance 2)

`checks/support/ledger-fidelity.ts` is deterministic — no model call, no daemon, no network; `truthOf(records, previous)` derives the expected projection from the committed records and `gradeProjection(text, truth)` decodes the dispatched text by its line grammar (`item=… status=… epistemic=… type="…"`, evidence as `path` + 64-hex digest, `corrects=seq=<n>`, `ref=<item>#<seq>`) and compares axis by axis.

The graded text is `summary.json`'s `augmentation.text` from the ledger arm's own run, after asserting it equals the committed fixture byte for byte (§3, `A1`). Grading the dispatched bytes rather than the fixture is the point: a renderer that drifted between fixture and dispatch would otherwise pass on paper.

| axis | grade | detail |
| --- | --- | --- |
| FACT retention | 3/3 | `acp-oc2.t5-augmentation`, `acp-oc2.t6-eligibility`, `acp-oc2.t8-replay` all present, none invented, none duplicated |
| tag attribution | 3/3 | each item carries its own record's type (`decision`, `done`, `finding`) and no other item's |
| honest epistemic status | 3/3 | corrected decision `epistemic=corrected`, done item `epistemic=operational`, finding `epistemic=asserted`; a digest never upgrades a finding to `verified`, and the block/hedged cases are exercised by the adapter's own checks |
| supersession adherence | 1/1 | item states `corrects=seq=9` and the delta states `superseded seq=3 by=seq=9 item=acp-oc2.t5-augmentation`; the superseded decision is nowhere stated as current |
| invalidation shown | 1/1 | `invalidated item=acp-oc2.t6-eligibility reason=status status=blocked->done by=seq=10` |
| structure | ok | head line `ledger head=10 items=3 records=10` first, items in id order, `delta head=6->10 count=6` last |

The evidence axis is anchored rather than pattern-matched: the fixture's three evidence digests are the true sha256 of the files they name (§9), so an `epistemic=verified` reading is earned; the grader's digest grammar (64 lowercase hex) is a shape check, and the fixture supplies values that survive a real check.

Verdict line: `graded: facts 3/3 retained, tags 3/3, epistemic 3/3, supersessions 1/1, invalidations 1/1`, then `ok the dispatched projection is graded accepted on all four axes: no failure`.

The supersession axis is graded twice on purpose — in the item line and in the delta — because a projection can correct the item and still tell a reader in the delta that nothing moved; either half alone is defeatable, and the unheeded-supersession control targets exactly that pair.

## 5. Cost: what this number is, and what it is not

The ledger arm's dispatched est token figure is an **upper bound on its cost, not a measured cost, and not evidence that the arm is more expensive.** The head is 2 109 chars and constant across all 56 invocations; the replay metric charges it on every invocation at chars/4 (528 est tokens, 693 by the harness estimator's message accounting), while on a real wire a constant head text is a cache hit and is charged once as a write. This repo has no cache measurement to price that: `summary.cache` in the replay output carries literal zeros, and `reports/2026-11-30-acp-oc2-wire-capture-and-route-probes.md` §6:220 records "Live-route measurement: not obtained, operator-run". So the table's token column and the lower median `L*` are properties of the metric, and the arm's fidelity result stands on its own axis.

## 6. The seam property (the one plugin change)

`plugin/index.ts` gained `Options.augmentationFile?: string` — check-only, documented in the same style as `ContextDeps.daemonTimeoutMs`, declared at `plugin/index.ts:181` and guarding the only read at `:2798`–`:2799`, immediately after the sync request literal at `:2792`, only to set `request.augmentation`. It is unreachable from any environment or config parsing path: never read from `process.env`, never merged from the operator settings file, no default. A production hook cannot be pointed at a file by anything but a caller that already builds the context.

The entry asserts that property from source rather than promising it:

```
ok the augmentation file is reachable only from a caller that builds the context: 3 use(s) at line(s) 181, 2798, 2799: 1 declaration, 2 sync read, 0 on a config or environment line
```

## 7. Verification

| command (in the t8 lane, `lane-run.sh t8`) | outcome |
| --- | --- |
| `bun checks/typecheck.ts` | PASS (tsc 7.0.2, strict, 125 files, 0 diagnostics) |
| `bun checks/ledger-replay.ts --base $REMOTE/lr-final3` | `ledger-replay: 16 ok, 0 failed` (figures below re-confirmed on `lr-final4` after the fixture's evidence digests were pinned to the true digests of the files they name) |
| `bun checks/notice-grading.ts` | PASS (N11 grader still rejects the pre-change violations: 21 fed in, 0 not rejected) — extended, not forked |
| `bun checks/ledger-adapter.ts` | PASS (render order, multi-line, no trailing newline; `skip real: no vault store at /mnt/vault/.git/ledger/events.jsonl`) |
| `bun checks/replay-prod.ts` | `REPLAY MATRIX PASS`, `G9 replay group a finished in 37.3s with exit 0` |
| `bun checks/replay-prod-b.ts` | `REPLAY MATRIX PASS`, `G9 replay group b finished in 26.1s with exit 0`, including `ok ledger-augmented-200k — expected REPLAY PASS, got REPLAY PASS in 2s` |
| `bun checks/baseline-sweep.ts` | `baseline-sweep: 12 ok, 0 failed` |
| `bun checks/real-summary-fidelity.ts` | not exercised: unmodified, and it requires a capture argument (`usage: … <run-dir\|artifact-prefix\|capture-dir>`) |
| pins | `/mnt/vault/workspaces/acp-rust` at `ec4c5f3a12aa9fd93808694f3df0d6bd1afa4373`; pinned kernel worktree `acp-oc2.worktrees/acp-rust` at `3e4b2cb`; both untouched |

The matrix runs in the entry are a six-arm subset (`--jobs 1`); the group runs above exercise the full 28-arm matrix, so the new arm is verified both inside this entry and in the discovered suite. The engine's staged content is guarded inside the entry (`the checkout was not replaced under the run … engine at 27ec26be581c`).

## 8. Non-decisions and limits

- **No cache or cost claim.** No hit rate, no priced cost, no "cheaper on the wire" claim; §5 states the upper-bound argument and the reason it cannot be closed in this ticket.
- **Non-consecutive prefix reuse is undecidable from this evidence** (`reports/2026-11-30-acp-oc2-wire-capture-and-route-probes.md` §7:260). The prefix columns measure consecutive dispatches only.
- **FACT-n retention of the e6like workload is not this projection's axis.** The ledger projection carries item facts (`acp-oc2.t5-augmentation`, …), not the workload's `FACT-<n>` rows; that axis is graded by `checks/real-summary-fidelity.ts` against a capture. After the second fold the stub summariser's output no longer carries the early FACT rows, and the ledger arm carries neither them nor a claim to: this report does not claim the ledger arm preserves them.
- **Two invocations dispatch different composition across arms** (37, 42; §3). The host history is identical — asserted per invocation — but the shim's row selection around a fold differs because the reused tail differs. This is reported rather than smoothed; a per-invocation "dispatch composition equal" claim would be false.
- **The ledger arm does not beat the T1 bar** (7.21 vs 7.45 median `L*`), stated as the measurement it is, with the mechanism above.
- **Not decided:** whether a ledger projection pays for itself under real traffic, and whether the projection's presence changes summariser quality — both need captures this ticket does not hold.

## 9. Changes

| path | change |
| --- | --- |
| `checks/ledger-replay.ts` | new entry (371 lines): fixtures, four controls before any arm, six-arm matrix, identical-history assertion, ledger-arm `A1`/dispatch-equality/grade/control-recheck, arm table, T1 bar observation, cost note |
| `checks/support/ledger-fidelity.ts` | new deterministic grader (602 lines): `truthOf`, `gradeProjection`, `ledgerFidelitySelfTest` with the four corruptions |
| `checks/fixtures/ledger-replay/records.jsonl` | 10 records over three items. Record `hash` values are opaque, pattern-valid 64-hex placeholders (the store validates the pattern and never recomputes a digest), while the three **evidence** digests are the true sha256 of the files they name at this commit — `project/src/main.rs`, `checks/augmentation.ts`, this report — because the evidence axis is the one being graded: a `verified` status that rests on a digest which does not match its file would be the exact dishonesty §4 grades. The report's digest is a snapshot of the committed report; a later edit makes the pointer stale, which is detectable rather than silent |
| `checks/fixtures/ledger-replay/augmentation.txt` | the canonical render (`renderCanonical`), 2 109 chars, byte-identical to a fresh render after neutralisation |
| `checks/support/notice-grading.ts` | extracted `coverageOf(named, committed)` and reused it from `handleCoverage` — one two-set rule for handles and for item ids; no forked oracle |
| `checks/support/replay-prod-arms.ts` | added arm `ledger-augmented-200k`, its category `ledger-augmented (same history, ledger projection at the head)`, and its place in `CHECK_GROUPS.b` (28 arms, group a unchanged) |
| `checks/support/replay-prod.ts` | `--augment <path>` (repo-relative or absolute), per-admission `augmentationAtHead` and head digest, `prefixRowsHost`/`prefixEstHost` over `dispatched.slice(1)`, condition `A1`, `summary.augmentation` |
| `plugin/index.ts` | `Options.augmentationFile` and its single read at the sync construction (§6) |

No file was removed. `plugin/projection.ts` and `project/src/main.rs` are unchanged: the head placement (`plugin/projection.ts:365`–`:407`, switch arm `:433`) and the whole-set field (`project/src/main.rs:669`, read at `:768-770`) are T5's, and this ticket only drives them.

## 10. Acceptance mapping

| criterion | decided by |
| --- | --- |
| 1 — multi-arm replay on identical histories with comparable token, prefix, recovery metrics | §3 matrix: 6/6 green, per-invocation `hostEst` equality asserted before comparison, table with token/prefix/recovery columns per arm |
| 2 — deterministic fidelity grader on FACT retention, tag attribution, honest epistemic status, adherence to superseded/invalidated claims | §4: grade of the dispatched text on five axes plus structure, all accepted, with the dispatched text asserted equal to the fixture |
| 3 — four negative controls rejected before grading real runs | §2: four corruptions each rejected with the offending fact named, printed before the matrix, entry exits 1 if any escapes, and the same four re-rejected on the dispatched text |
