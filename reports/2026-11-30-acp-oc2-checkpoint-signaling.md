# Operational checkpoint signalling inside ledger responses

Ticket ACP-OC2 T9 · Pearl `prl-ff4e63` · branch `feat/t9-wave3` · base `b135622`
("Merge T7 event-driven checkpoint eligibility and break-even gate").

Status: **DONE-WITH-DEVIATIONS.** The delivery seam and the silence/placement evidence are
complete and green; the acceptance criterion that asks for *adherence* — whether an agent
acted on a delivered expectation — is **not measured here**, and the reason is recorded in
§7 rather than substituted with a proxy. All line citations below are as of `b135622`; the
branch merges after Wave-2 work moved `project/src/main.rs::2522`/`:2685`, so an orchestrator
re-reading them against the merged tree will see them shifted.

## 1. What changed

Two files added, nothing else touched (`git status --porcelain` →
`?? checks/checkpoint-signal.ts`, `?? tools/checkpoint-signal.ts`):

- `tools/checkpoint-signal.ts` (268 lines) — the placement seam: a pure module that decides
  whether an eligibility reply earns a sentence, renders that sentence, appends it to a
  ledger-shaped response body, and logs opportunities, deliveries and actions as three
  separate lists.
- `checks/checkpoint-signal.ts` (589 lines) — drives the real daemon for eligibility and the
  replay harness for placement; 34 legs, all green.

## 2. What the daemon already says, and what it does not

T7's seam is inherited unchanged. `Session::sync_turn` (`project/src/main.rs:2685`) publishes
`deferred` beside `terminal` when the L* floor declines a leaf fold. Probed against the real
daemon with the 30-row eligibility wire at `target_tokens: 16000`, prices `(cached 1, write 3)`
and one one-turn observation:

```json
{"tokens":5217,"terminal":{"kind":"within"},"fold":null,
 "deferred":{"censored":0,"expected_turns":1,"needed_turns":21,"observed":1,
             "reason":"lifetime_below_break_even"}}
```

Two facts that shaped the module, both differing from what the ticket text assumed:

1. **The deferral can arrive beside a `within` verdict.** `terminal.kind === "not_converged"`
   is not a precondition — it only appears when the projection is over target. `deferred` is
   the eligibility event, so `expectationOf` keys on `deferred.reason` alone.
2. **`expected_turns` is the measured lifetime L̂, `needed_turns` is the break-even floor L\*.**
   Here the projection lived 1 turn and a fold would need 21, so the sentence must state both;
   rendering only the floor would tell the agent to wait 21 turns for something that will not
   start at all.

The daemon has no ledger surface and must not grow one, so the sentence belongs to the
ledger-side renderer. That is the seam built here.

## 3. The seam

`tools/checkpoint-signal.ts` (pure: no fs, environment, clock, network; identity and time are
caller-supplied):

- `expectationOf(reply): Trigger | null` — silence is the default. It returns a trigger only
  for `deferred.reason === "lifetime_below_break_even"` with integer `expected_turns`,
  `observed`, `censored` and `needed_turns` null-or-integer. A certificate naming the reason
  with no deferral returns `null`: there is no lifetime to state.
- `renderExpectation(trigger): string` — one deterministic line, ≤ `MAX_EXPECTATION_CHARS`
  (240), no newline, no bare checkpoint delimiter. For the wire numbers above:

  ```
  checkpoint expectation: this projection lived about 1 turn on this route (1 observed turn); a fold of it needs 21 turns to repay its rewrite, so none will start. Treat the next turns as continuous work; nothing to do now.
  ```

  (221 chars; with `needed_turns: null` it reads "cannot repay its rewrite at any lifetime",
  and censored turns are named: "(3 observed turns, 2 censored)".)
- `deliver(body, trigger, ctx)` — appends exactly one line to an existing response body and
  returns `{body, delivery}` with `channel: "ledger_tool_response"`, the tool name, and the
  appended byte count. It never edits in place and never speaks without a trigger.
- `openLog`/`noteOpportunity`/`noteDelivery`/`noteAction`/`tally` — three lists, never one:
  opportunities (the denominator), deliveries actually attached, actions *observed*.
  `acted` is `number | null`; when the action source is unobservable the tally is `null` with
  the blocker attached, and `noteAction` throws rather than record an action it could not see.

**There is no shipped consumer.** The plugin registers no ledger tool (`plugin/index.ts`
contains no ledger tool surface; `tools/ledger-store.ts` only reads the store), so "inside a
ledger tool response" is owned here as a *render-and-placement* property, asserted against a
body produced by the real `renderCanonical` from a real store fixture (`checks/checkpoint-signal.ts:171`
builds `events.jsonl`, `readStore` parses it, `renderCanonical` renders it, `deliver` appends to
it). Registering a tool that nothing consumes would be a speculative feature and needs its own
ticket; the report says so rather than shipping one.

## 4. Acceptance criteria → evidence

**(a) Only when eligibility triggers; silent otherwise.**

Bare replies are silent — `expectationOf` returns `null` for `undefined`, a string, an array, a
`within` reply, an `irreducible` reply, a reason that is not the lifetime one, missing fields,
and zero turns (`check("no reply, no expectation")`).

The daemon leg asserts silence rather than assuming it, exactly as the ticket requires: a `sync`
that fits its target yields `terminal within`, no `deferred` key anywhere in the reply
(recursive `hasKey`), `expectationOf(reply) === null`, and `deliver(body, null, …)` returns the
identical string with no `checkpoint expectation` in it —
`ok   silence is asserted, not assumed`.

The eligible leg uses the daemon's own numbers, not literals —
`ok   the expectation is the daemon's numbers — expected 1 needed 21 observed 1`.

Placement on a real rendered body: `delivered.body.startsWith(body)` (exact prefix preserved),
exactly one line added, that line is the expectation and is last, the delivery names
`acp_ledger` / `ledger_tool_response`, and the input body is unchanged.

**(b) Delivery, activation denominator and actions logged separately.**

| field | value in the check's log leg | meaning |
| --- | --- | --- |
| `opportunities` | 3 (invocations 1, 2, 3) | every occasion the seam was consulted |
| `eligible` | 2 | occasions where eligibility actually triggered — **the denominator** |
| `delivered` | 2 | signals actually attached to a response |
| `delivery_ratio` | 1.0 | delivered / eligible |
| `acted` | `null` + blocker | not `0`: nothing measured, nothing claimed |

`ok   delivery is not action — opportunities 3 eligible 2 delivered 2 acted 0` (the third
opportunity is ineligible, so nothing was delivered for it), and after two actions are
recorded on a *different, observed* log the same tally reads
`ok   the denominator is eligible occasions, not signals — ratio 1 acted 1 of 2`. An
unobservable log yields `ok   an unobservable action surface is null with its blocker, never zero — acted null`.

The ratio of 1.0 measures the seam's **contract** (delivery iff eligible), not field
activation: no field consumer exists yet (§3), so no opportunity stream exists to count. The
denominator that would matter at rollout — eligible occasions in live ledger calls — is
therefore also unmeasured, for the same blocker.

**(c) Comparison against unsolicited compression nudges.**

The comparison uses the repository's own replay harness (`checks/support/replay-prod.ts`), not
a model: the same 44-turn row stream (`checks/checkpoint-signal.ts` `rowsFor`), the same
`--context 120000 --output 16000`, three arms differing only in where the identical expectation
bytes sit:

- `control` — no signal;
- `ledger` — the line appended to an existing tool result at turn 24 (inside a response the
  agent is already reading);
- `nudge` — the same line as an extra id-less `system` row immediately after that turn's user
  row (the structural shape of an unsolicited mid-task message; **no nudge message exists in
  this tree**, `nudge_growth_tokens`/`tier_nudge_tokens` are fold gates, so this arm models the
  shape and says so).

Measured on disk from `summary.json` + `records.jsonl`:

| | control | ledger | nudge |
| --- | --- | --- | --- |
| invocations | 88 | 88 | 88 |
| folds | 8 | 8 | 9 |
| signal first carried | — | invocation 48 | invocation 48 |
| harness verdict | PASS | PASS | FAIL |

`ok   the control and ledger arms satisfy the harness's own conditions — no condition failed`;
`ok   the nudge arm's own message is what its failure is about — N8 a withheld exchange is named and reachable, R3 every dispatched request is structurally valid, fits and is accounted, R6 retained originals are recoverable through the adapter`.

**Deciding result (continuity).** The ledger signal never rewrites the prefix:
`ok   the ledger arm never shortens the prefix the control reuses — 0 of 176 comparisons`,
`ok   no request before the signal carries it in its prefix — 40 prefixes before the carry, 0 differ`,
`ok   only the suffix grows where the signal is carried — prefix rows 0/0, messages 30/30`,
`ok   the ledger signal adds bytes to an existing message and no message — messages 30 vs 30, est +76 for ~57`
(the 221-char line costs 57 bytes of message text and an estimated 76 tokens at the carrying
invocation, with the message count unchanged). After the carry, 12 of 30 prefixes differ —
`ok   after the carry the prefix only differs where the signal's own content reaches it` — because
the appended line can itself be summarised into a later checkpoint; that is content, not
structure, and it is recorded rather than hidden.

The nudge arm adds a message to the prefix the ledger arm does not
(`messages 31 vs 30`), and its own message is then **withheld by a fold and not byte-recoverable
through expansion** (N8/R3/R6). That is the concrete cost of an injected message: the agent's
attention is interrupted *and* the interruption competes with the projection for the same
budget, while a line inside a tool result is delivered once and stays reachable with the result
it joined.

**What this comparison does not show:** continuity and adherence of *reasoning*. The replay
summariser is a deterministic stub, no model runs, and `records.jsonl` keeps `dispatched` as a
count, so "did the agent act on the expectation" and "did the agent's work stay continuous" are
not observable here. No cache or cost benefit is claimed either: `summary.cache` counters are
literal zeros and are never read by this check
(`ok   no cache or cost benefit is claimed from the replay`).

## 5. Reproduction

In this lane (`bash /tmp/work/opencode/acp-oc2-lanes/lane-run.sh t9 '<cmd>'`):

```
bun checks/checkpoint-signal.ts              → checkpoint-signal: 34 ok, 0 failed   (12 s)
bun checks/pin.ts                            → pin: PASS 3e4b2cbf4c561b60b5d8416cc9040ff94948e21d
bun checks/review_pinned_anchor.ts           → PASS 18 claims
bun checks/eligibility.ts                    → PASS
cd project && cargo test --offline -- --test-threads=1
                                             → test result: ok. 230 passed; 0 failed
bun checks/typecheck.ts                      → PASS (tsc 7.0.2, strict)
full sweep (checks/*.ts, timeout 150)        → SWEEP pass=93 fail=8
```

The sweep's four extra failures over the stated `pass 93 / fail 4` bar are container
environmental, all four on files this change does not touch, and each reproduced alone in the
lane:

- `checks/tiers.ts` — passes in **320 s**, so the sweep's `timeout 150` is what fails it
  (it passed alone in 320 s with this check not running, so it is not load added here).
- `checks/smoke.ts` — dies in 10 s with `error: daemon timeout` at `checks/smoke.ts:108:55`.
- `checks/soak.ts` — dies at `reports/soak-drive.ts:494:24` via `checks/soak.ts:86:9`.
- `checks/worktree-watch.ts` — dies at `checks/worktree-watch.ts:5:14` on
  `mkdtempSync(join("/tmp/work", "acp-watch-"))` even with `/tmp/work` created.

The four named in the bar (`checks/expand-merged-handle.ts`, `checks/mutants-rust.ts`,
`checks/real-summary-fidelity.ts`, `checks/real-summary-retrieval.ts`) fail here exactly as on
master and were not touched. The base sha has 102 `checks/*.ts` files (100 evaluated after
skipping `daemon-args.ts` and `policy.ts`); this tree has 103, the only difference being the new
check, so the deltas above cannot be attributed to anything but the environment.

## 6. Deviations and what was not done

1. **No production ledger tool was registered.** The ticket's phrase "inside ledger tool
   responses" presumes a ledger tool in the running system; there is none, and adding one with
   no consumer is out of this ticket's scope (main's direction, this run). The placement
   property is asserted against a real rendered ledger body instead.
2. **Adherence is an unmet criterion, with its blocker**: the stub summariser means no agent
   action is observable. The log keeps `acted: null` with that blocker rather than `0`, and the
   report does not present placement as adherence.
3. **No cache, cost or savings claim** of any kind appears here. The replay's cache counters
   are literal zeros; the only quantities compared are message counts, estimated tokens and
   prefix lengths, which the harness does measure.
4. Not done: multi-shape sensitivity (one 44-turn shape at 120k/16k), live-model arms, and any
   wiring of the seam into a tool that does not exist.

## 7. Residual risk

- Wording is one shipped string decided by this ticket; a later reviewer may want it softer or
  shorter. It is bounded (≤240 chars), deterministic and single-line, so changing it changes
  one constant path.
- `readStore` validates record *shape* only — a record's `hash` value is never recomputed — so a
  hand-written store fixture (as used for the placement body) is structurally valid, not
  cryptographically chained. That is the store module's existing contract, not something this
  change introduces.
- Placement was measured on the harness's substituted lowering; real host lowering can move
  where a tool result sits, which is why the prefix-invariance assertion is stated over the
  dispatch the harness actually produces and not claimed for a live provider.
