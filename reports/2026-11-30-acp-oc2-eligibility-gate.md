# acp-oc2: the checkpoint-eligibility gate

Ticket `prl-827db6`, item `acp-oc2-t7-eligibility`, branch `feat/t7-wave2`, base `master` @
`21e6755`, head is the commit that carries this report. `project/acp-rust.rev` unchanged at
`3e4b2cbf4c561b60b5d8416cc9040ff94948e21d`; no `acp-rust` edit, no new settings key.

Commits on the branch:

| sha | content |
| --- | --- |
| `446afc6` | WIP checkpoint: eligibility gate (plumbing, survival, gate, check, fixture) |
| `792306b` | remove `checks/probe-eligibility.ts` — a zero-assertion printer the sweep counted as a check |

## What was built

**Evidence on the wire.** `sync` accepts an optional `evidence` object on the request:
`route: {cached, write}`, `events: [{kind: "checkpoint" | "ledger_revision"}]` and
`lifetime: {observed: [{turns, censored}]}`. Absent, every new path is skipped and the reply
is byte-identical to `21e6755`; malformed, the daemon answers `bad_request`.

`Session::observe_evidence` (`project/src/main.rs:2522`) is **created by this ticket** — it did
not exist at `21e6755`. It records the caller's deficit, measured tokens and overhead, then
clears `prices`, `seams`, `survival` and `deferred` **before** the no-evidence early return, so
a turn that states no evidence cannot inherit the previous turn's gate state. It then parses
the envelope strictly: `route` must carry both prices as positive integers (a single price is
an error, not a default), each `events` entry must have a string `kind`, and an unknown kind is
refused by name — ``unknown evidence.events kind `nope`; expected `checkpoint` or
`ledger_revision` `` — and each `lifetime.observed` entry must state both `turns` and an
explicit boolean `censored` (no default; silence about censoring would silently turn an
exposure into a death).

**Survival.** `fn survival` (`project/src/main.rs:1190`) is a Kaplan–Meier restricted mean on
a `u128` micro scale (`SURVIVAL_MICRO` = 1 000 000, `project/src/main.rs:1111`), with every
step floored, so it never overstates the expected lifetime. Empty observations yield `None`,
which stands the gate down rather than deferring on no evidence.

**The gate.** `fn lifetime_decline(&self, tokens: u64, bound: u64, protected: u64) ->
Option<Deferral>` (`project/src/main.rs:5271`) compares the observed expected lifetime `L̂`
against the break-even floor

```
L* = ((S + T_tail) / (R − S)) · ((p_w − p_c) / p_c)
```

by `u128` cross-multiplication with no division, and returns `None` on capacity pressure,
missing prices, missing survival or a zero surcharge. It is consulted only for leaf folds —
the call site is inside `if matches!(plan, Plan::Fold { .. })` (`project/src/main.rs:5748`) —
and a deferral is recorded in `self.deferred`, published at `project/src/main.rs:2832` as the
`deferred` key beside a `terminal` naming the same reason
(`DECLINED_LIFETIME = "lifetime_below_break_even"`, `project/src/main.rs:1102`), and drops the
fold.

## The economics, with the fixture's numbers

The gate asks whether acting now pays for itself. A fold releases `R − S` tokens for the rest
of the session and writes `S + T_tail` tokens through the expensive route once. Paying now
costs `(S + T_tail) · (p_w − p_c)`; releasing `R − S` tokens saves `(R − S) · p_c` per
remaining turn. Admitting is worthwhile exactly when

```
L̂ · (R − S) · p_c  ≥  (S + T_tail) · (p_w − p_c)
```

so the floor is that break-even lifetime, and the daemon defers while `L̂` is below it. With
the fixture's premises — `R = 5217`, `S = 3522` (so `R − S = 1695` released), `T_tail = 14048`
(`protected_recent_tokens` 12 000 + `output_floor_tokens` 1 024 × `min_covered` 2), tail
`17570`, `p_w = 3`, `p_c = 1` (surcharge 2) —

```
L* = (17570 / 1695) · 2 = 20.73
```

The daemon ceils the required exposure in micro units: `ceil(35 140 000 / 1695) = 20 732`
micro-turns, i.e. **21 turns**. At `L̂ = 20` turns the saving is `20 · 1695 = 33 900` against a
cost of `35 140`; at `L̂ = 21` it is `35 595 ≥ 35 140`. So 20 turns defers and 21 admits at
otherwise identical settings — the boundary pair the check straddles.

**The floor is pinned twice.** `checks/eligibility.ts` derives it independently from the
fixture's own constants —

```ts
const ARITHMETIC_FLOOR = Math.ceil((TAIL_TOKENS * SURCHARGE) / RELEASED_TOKENS) // 21
```

— and asserts the daemon's own `deferred.needed_turns` **equals** that value. Two copies of the
same number would not discriminate; the check's arithmetic and the daemon's reply are two
separate computations, and their agreement is the assertion. The premises are wire-asserted
too: the seam leg asserts the fold's released width is exactly `1695` (`tokens −
bound_tokens`), so the boundary legs fail if the fold geometry drifts, not merely if an
inequality inverts.

## R, S and T_tail are facts at that call site, not estimates

All three are read at `project/src/main.rs:5748`:

- `R = tokens` — the projection the turn is answering with, already counted.
- `S = bound` — the ceiling the planning pass already fixed for that same fold via
  `fold_bound`.
- `T_tail = protected` — `protected_recent_tokens + output_floor_tokens * min_covered`,
  computed just above the call site (`project/src/main.rs:5555`), itself a policy fact.

Nothing is forecast: the gate compares a measured lifetime (`L̂`, from the caller's observations)
against a cost that the already-planned fold will definitely incur. The comment at the call site
says as much — the inputs are "read, never estimated".

## Capacity stays unconditional; rollups stay exempt

`capacity_reached` (`project/src/main.rs:2215`) is the mandatory fallback the spec keeps "active
at all times": its body is exactly the pre-seam `pressure_reached` expression
(`caller_evidence_reached() || over_capacity(tokens)`), and `pressure_reached`
(`project/src/main.rs:2202`) is now `capacity_reached(tokens) || seam_reached()`. A seam is a
permission, not a mandate. `lifetime_decline` returns `None` on its first line when capacity is
reached, so a turn the fallback owns is never deferred by the gate and the reply is unchanged.

A rollup is exempt at the call site because bounding the frontier is its own justification
(`plan_decline` says the same and returns before any floor question): a cost gate that could
suppress a rollup would let a cheap route leave the frontier unbounded forever.

## `R <= S` is answered in Rust, not on the wire

`lifetime_decline` would have to defer on `R <= S` (a fold that releases nothing cannot repay
anything). That state is not wire-reachable: `fold_bound` (`project/src/main.rs:10403`) caps the
bound at `replaced − max(replaced / leaf_divisor, 1)` and takes the minimum with `replaced`, so
`S < R` strictly for every leaf fold. The degenerate branch is therefore covered by Rust unit
tests rather than by a wire leg:
`a_fold_that_releases_nothing_is_deferred_without_dividing` (`project/src/main.rs:11841`),
`extreme_evidence_defers_rather_than_overflowing` (`project/src/main.rs:11882`) and
`the_expected_lifetime_is_compared_with_the_break_even_floor`
(`project/src/main.rs:11803`), with the censored-expectation case in
`the_expected_lifetime_is_a_censored_survival_expectation` (`project/src/main.rs:11734`).

## The ticket's direction sentence is inverted by the arithmetic

The ticket says a small fold should be "deferred at a long expected lifetime and admitted when
the lifetime collapses". The arithmetic inverts that: the write surcharge is a fixed cost paid
once, and only a long remaining lifetime can amortise it, so a collapse in the expected lifetime
cannot make paying it worthwhile. The gate therefore defers **below** the floor — a session
whose expected life is too short to repay the surcharge — and admits **above** it. Deferring a
small fold in a long-lived session would be the opposite of what the break-even line says.

## What the baseline fixture proves, and what it does not

`checks/fixtures/eligibility/baseline.json` was captured from `21e6755` (its `base_commit`), and
its reply carries `projection_digest` and no `deferred` key anywhere. The check replays that
request and asserts the reply is equal byte for byte. That proves the gate is **inert without
evidence** — the caller-visible behaviour of a session that states nothing is unchanged. It does
**not** prove the gate is correct with evidence; that is carried by the boundary legs (20
defers / 21 admits at otherwise identical settings), the seam-due leg, the flat-price leg, the
capacity leg, the censoring legs and the unknown-kind refusal.

## The check

`checks/eligibility.ts` runs the daemon build under a temporary policy and asserts, in order:

1. the fixture's provenance (`base_commit`, a `projection_digest`, no `deferred` anywhere) and
   that its request is the check's own plain request;
2. the no-evidence reply equals the fixture reply — the inertness proof;
3. a seam alone (`ledger_revision`) at 5217 projected tokens folds with a released width of
   exactly 1695 and no `deferred` (a seam is a permission; with no prices the gate stands down);
4. the floor is measured from the daemon's own deferral and pinned to `ARITHMETIC_FLOOR`;
5. the boundary pair straddles it: `floor − 1` defers with `expected_turns = floor − 1` and
   `needed_turns = floor`, `floor` admits and folds the same span and bound;
6. censoring: one censored early observation gives expectation 20 with `censored = 1`,
   `observed = 2`; counting it as a death gives 12 with `censored = 0`, `observed = 2`, and both
   face the same floor and both defer;
7. `p_w == p_c` leaves no surcharge, so the fold is free and never deferred;
8. capacity wins: the same deferring evidence with `deficit: 512` admits and emits no
   `deferred`, while the unpressed turn defers — same tokens, same state;
9. a deferral is not sticky: the evidence-free turn after a deferring turn in the same session
   emits no `deferred`, and a following checkpoint-only turn does not resurrect it;
10. an unknown `events` kind is a `bad_request` naming both `checkpoint` and `ledger_revision`.

`checks/probe-eligibility.ts` was removed in `792306b`: it printed projections and asserted
nothing, and a sweep that counts files would have scored it as a passing check.

## Verification

All commands ran against the branch worktree through
`bash /tmp/work/opencode/acp-oc2-lanes/lane-run.sh t7 '<cmd>'` (LXC CT104; the lane mirrors
the worktree, symlinks `project/target` to the lane `CARGO_TARGET_DIR`, points `TMPDIR` inside
the lane scratch, and guarantees the sibling `acp-rust` checkout at the pinned revision). One
invocation, so no two runs shared the lane.

| command | result |
| --- | --- |
| `cargo build --offline` | exit 0 (`Finished dev profile`; cached). Cargo's global-cache save warned `hostfile_replace_entries: mkstemp: Read-only file system` and `database or disk is full`; the build finished and exited 0 — container cache noise, not a build failure |
| `cargo test --offline --bin acp-oc2d` | exit 0 — `ok. 230 passed; 0 failed; 0 ignored` in 22.05s |
| `bun checks/typecheck.ts` | PASS — `the shim typechecks with no diagnostics tsc exit 0, 0 diagnostic(s)`, tsc 7.0.2 |
| `bun checks/pin.ts` | PASS — `pin: PASS 3e4b2cbf4c561b60b5d8416cc9040ff94948e21d` |
| `bun checks/eligibility.ts` | PASS — 24 legs, each `ok` |
| `cargo test --offline -- --test-threads=1` | exit 0 — `ok. 230 passed; 0 failed; 0 ignored` in 26.90s |

The eligibility run's own numbers, quoted from its output: the seam fold releases `1695` at
bound `3522` over span `msg_000..msg_026` and is admitted with the gate standing down for want
of prices; a one-turn observation defers with `needed=21`, and the check's independently
derived `arithmetic=21` agrees; 20 turns defer (`deferred=lifetime_below_break_even`,
`expected=20`, `needed=21`) and 21 turns admit (`fold=yes`, `deferred=absent`); the censored
observation gives expectation 20 with `censored=1 observed=2` and the same entry counted as a
death gives 12 with `censored=0 observed=2`, both facing `needed=21`; equal prices fold with no
deferral; `deficit: 512` admits while the identical unpressed turn defers (`tokens=5217/5217`,
`state=within/within`); the evidence-free turn after a deferral carries no `deferred` key and
the following checkpoint-only turn does not resurrect one; an unknown kind is
`bad_request` with the message quoting both accepted kinds.

No test was skipped, filtered or allowed to fail; there were no pre-existing reds in this
worktree's suites to report.
