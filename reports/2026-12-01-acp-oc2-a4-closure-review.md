# ACP-OC2 Wave 2 closure review — A4, zero-LLM auto-compression

Scope: commit `621723c` on `master`, range `ad64771..621723c`, Pearl `prl-d93970`.
Reviewer: `judge` (`opencode-go/glm-5.3-flash#low`), session `ses_dceb3592effenkl3qwVoa0UyMn`,
one shot, read-only. Verdict recorded below verbatim in substance; the Medium gap it raises was
closed by main's own run of the same suite (see "The gap the reviewer could not close").

## Verdict: PASS

No Critical or High findings. Two findings, neither blocking.

- **Medium — Rust suite not executed by the reviewer.** Every lane command containing `cargo` is
  denied by the reviewer profile (`cd project && cargo test --offline --bin acp-oc2d` →
  `Permission denied: shell`), while the other lane commands ran. The reviewer accepted indirect
  evidence: the Rust diff is small, additive and switch-gated; the two new tests were read and are
  sound; the pinned daemon binary runs green through `checks/settings.ts` and
  `checks/plugin-events.ts`.
- **Low — `saved` is the plugin's own accounting.** `plugin/index.ts` asserts `saved: 1` on the
  resolved path rather than deriving it from a daemon-side call counter. Closed by the instrument:
  `checks/auto-compress-daemon.ts` arm A observes `generateCalls=0` end to end with `saved=1
  outcome=committed`, and `autoFold` never reaches the line that marks a model call.

## Criteria → evidence

1. **Zero summariser calls.** `checks/auto-compress-daemon.ts` arm A: `generateCalls=0`, one commit
   carrying the ledger rendering (chars 384, tokens 96 = chars/4, inside `bound_tokens`), one
   `auto_fold` line `saved=1 outcome=committed`. Every model read in `foldOnce` sits after
   `autoFold`'s `null` return, so no call escapes the counter.
2. **Precondition missing → today's path.** `autoFold` returns `null` on every fallback; arm B shows
   `generateCalls=1`, the model's text committed, no `auto_fold` line.
3. **Same billing and admission gate.** `commitFold` is the single commit function for both
   producers: one `{verb:"commit"}` call, the same daemon bound check, the same reply handling;
   `via` changes one log line. Arm C confirms identical request keys (`fold, session, summary,
   verb`) and the same proposal token both ways. The renderer's `maxChars = 4 * bound_tokens`
   matches `acp-rust/src/budget.rs:34 CHARS_PER_TOKEN`, so the daemon's own estimate admits it.
4. **Verbatim `expand`.** Rust test `a_ledger_replacement_expands_to_the_rows_it_stood_for` pins
   row-set, order and `depth: full` text equality between a ledger-shaped commit and a model
   summary over identical span sources; `checks/ledger-replacement.ts` PASS.
5. **Telemetry.** `noteAutoFold` enforces the closed reason set at the recorder (an unknown token is
   clamped to `evidence-malformed` with the original kept in `detail`); `saved: 1` only on a real
   commit; arms D/E exercise all thirteen resolver reasons plus both host stages with `saved=0`.
6. **Switch off byte-identical.** `span_facts` is an additive key written only when present; a Rust
   test asserts the shipped proposal carries no `span_facts`; `autoFold` returns before any store
   read, event or log; `checks/settings.ts` daemon parity PASS.
7. **Boundaries untouched.** `git diff ad64771..621723c --stat -- project/acp-rust.rev
   tools/ledger-adapter.ts` empty; the acp-rust sibling is clean at `ec4c5f3`; no new settings key.

Fail-closed order: confirmed — `parseFacts`/`ledgerFold` refuse malformed or absent observations
rather than reading them as "clear", and unestablished state travels as `{unobservable: …}`.

## The gap the reviewer could not close

Main ran the suite itself in lane `a4` on the reviewed commit:

```
bash /tmp/work/opencode/acp-oc2-lanes/lane-run.sh a4 'cd project && cargo test --offline --bin acp-oc2d'
test result: ok. 235 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 22.33s
```

That is the 234-test baseline plus `the_switch_decides_whether_span_facts_are_stated` and
`a_ledger_replacement_expands_to_the_rows_it_stood_for`, so the Medium finding is an access
limitation of the review profile, not a defect in the change.

## Residual risks carried forward

- The batched and rollup fallback is structural, not incidental: a proposal with two or more
  sections, and any rollup, always takes the summariser path. A5 must report the activation count
  per arm and the share of proposals with a single section, because those two numbers bound how
  much of the saving this seam can ever reach.
- The protected-tail and below-floor legs are proven at the resolver boundary only; the daemon
  never proposes a span inside the protected tail or below the release floor, so they cannot be
  exercised end to end at this seam.
- `store-unreadable` is a defensive guard with the shipped `readStore`; it is unreachable in
  practice and is not counted as exercised coverage.
