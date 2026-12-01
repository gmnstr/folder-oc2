# The daemon fold branch: a seam for a resolved fold, and a switch that is off

Ticket `prl-ae8f03`, lane A3. Branch `feat/a3-daemon-fold-branch`, cut from `master` @ `8517756`.
A prefactor: it isolates the seam a deterministic fold lands in and adds the opt-in switch, and it
implements no auto-compression. With the switch off — the shipped value — the daemon plans and
replies exactly what it planned and replied before.

## 1. The region

Three named functions replace one, in `project/src/main.rs`:

| line | function |
| --- | --- |
| `project/src/main.rs:9868` | `fn plan_for(...)` — the seam |
| `project/src/main.rs:9900` | `fn resolved_fold(policy: &Policy) -> Option<Plan>` — the deterministic producer's body |
| `project/src/main.rs:9923` | `fn summariser_plan(...)` — the branch every proposal takes today |

`plan_for` keeps its exact signature and its exact call site:

```rust
fn plan_for(
    host: &DurableHost,
    view: &RenderView,
    limit: u64,
    keep: usize,
    suppressed: &Suppression,
    refused: &LeafRefusals,
    names: &[String],
    withheld: &BTreeSet<MsgId>,
    policy: &Policy,
    merging: bool,
    floor: u64,
) -> Option<Plan> {
    if let Some(plan) = resolved_fold(policy) {
        return Some(plan);
    }
    summariser_plan(
        host, view, limit, keep, suppressed, refused, names, withheld, policy, merging, floor,
    )
}
```

`resolved_fold` is the whole of lane A4's surface:

```rust
fn resolved_fold(policy: &Policy) -> Option<Plan> {
    if !policy.auto_compression {
        return None;
    }
    // The resolver, its renderer and the rows it reads arrive with the
    // auto-compression lane, as parameters of this function and of the one call
    // above. Until then an opted-in policy is answered by the summariser.
    None
}
```

`summariser_plan` is today's `plan_for` body, moved without an edit: same parameters, same
`adjacent_same_tier` → `next_span` ordering, same `Plan::Rollup` / `Plan::Fold` returns.

### Why the boundary sits here

- **It is the one place that decides which arm is proposed.** `maybe_propose` (`project/src/main.rs:5581`)
  already builds every planner input and already treats a plan's arm as data; it never asks who wrote
  the replacement. The producer choice is therefore a decision inside the planner, not a second pass
  in the caller.
- **`commit` takes the text as a parameter.** `Session::commit` (`project/src/main.rs:6263`) receives
  `summary: &str` and applies it; it never learns who wrote it. A resolved fold returns the same
  `Plan::Fold { span }` a summarised fold returns, so `enum Plan` stays at two variants and none of
  its consumers change.
- **The switch is read in exactly one place.** `policy.auto_compression` is read at
  `project/src/main.rs:9901` and nowhere else in the planner (its only other appearances are the
  `Policy` field at `:1448`, the builder at `:2266`, and the tests). A resolver cannot re-split the
  seam by consulting the switch where it plans.
- **Ordering is untouched by construction.** `plan_for` consults `resolved_fold` first; with the
  switch off that call returns `None` before touching anything, so the answer is `summariser_plan`'s
  answer, in `summariser_plan`'s order, for every input.

## 2. The switch

Key path **`settings.auto_compression`**, values **`0`** or **`1`**, default **`0`** (shipped file and
both loaders). `0` keeps every fold proposal on the summariser path; `1` lets the planner prefer a
fold whose replacement the daemon resolves from the canonical ledger. It is a switch, not a
measurement — it selects who writes the replacement text, never how much of it is allowed — which is
why it is `0|1` like `settings.shared_guidance` and not a word.

| surface | where | what it does |
| --- | --- | --- |
| embedded policy | `project/settings-v3.json:43` | `"auto_compression": 0,` |
| allowlist | `project/src/config.rs:41` | `"auto_compression"` in `ROOT_KEYS` |
| daemon field | `project/src/config.rs:172` | `pub auto_compression: bool` |
| daemon read | `project/src/config.rs:412`, `:565` | `0` → `false`, `1` → `true`, anything else → `` Err("`settings.auto_compression` must be 0 or 1") `` |
| daemon print | `project/src/config.rs:291` | emitted last in `limits`, so the printed policy states the value it read |
| planner field | `project/src/main.rs:1448`, `:2266` | `Policy::auto_compression` from `settings.limits.auto_compression` |
| host view | `plugin/settings.ts:92`, `:98`, `:268` | field, `TOP_KEYS` entry, `0|1` guard: `` must be 0 or 1: it selects who writes a fold replacement, not a quantity `` |
| host checks | `checks/settings.ts:160`, `:363`, `:381`, `:411-412` | key list, fixture, positive check, two refusals (`2`, missing) |

A malformed value is refused, not coerced: `2`, `true` and `"1"` all fail with the daemon's error
above, and the plugin fails the same document with its own message, so a file one loader accepts and
the other refuses cannot exist.

## 3. Acceptance → evidence

| criterion | evidence |
| --- | --- |
| the fold-proposal path separates LLM-required proposals from host-resolved folds | `project/src/main.rs:9868` (seam) / `:9900` (resolved_fold) / `:9923` (summariser_plan); the switch's only read is `:9901` |
| a later lane can wire the resolver into one named place | `resolved_fold` is a whole function with one call site; `git diff` shows no other planner edit |
| the switch defaults off | `project/src/main.rs:15295` `the_shipped_switch_is_off`; `project/src/config.rs:1072` `the_auto_compression_switch_defaults_off_and_names_two_values` (shipped `false`, `1` → `true`, `2`/`true`/`"1"` → the exact error) |
| plans are unchanged with the switch off, proved not asserted | `project/src/main.rs:15306` `the_seam_plans_what_the_summariser_plans`: 12 rows through `sync`, then `plan_for` and `summariser_plan` compared on the same host, view, `keep`, `withheld`, `floor` and narrowed policy, for `merging in [true, false]`; also asserts the first plan is still a fold |
| an opted-in policy has no producer yet, so it fails closed | `project/src/main.rs:15366` `the_resolved_branch_is_empty_until_a_producer_arrives` |
| existing daemon tests pass, none new red | `234 passed; 0 failed` vs `230 passed` at base — the four new tests are the three above and the config test |
| acp-rust pin untouched | `pin: PASS 3e4b2cbf4c561b60b5d8416cc9040ff94948e21d` |
| no new checks reds | sweep of 106 `checks/*.ts` → `red=6`, every one a base red (§5) |

Commands, each one lane-run invocation:

```
bash /tmp/work/opencode/acp-oc2-lanes/lane-run.sh a3 'cd project && cargo build --offline 2>&1 | tail -40'
  → Finished `dev` profile [optimized + debuginfo] target(s) in 10.66s

bash /tmp/work/opencode/acp-oc2-lanes/lane-run.sh a3 'cd project && cargo test --offline --bin acp-oc2d 2>&1 | tail -45'
  → test result: ok. 234 passed; 0 failed; 0 ignored; 0 measured; 0 filtered out; finished in 29.01s
  (baseline at 8517756: test result: ok. 230 passed; 0 failed)

bash /tmp/work/opencode/acp-oc2-lanes/lane-run.sh a3 'cd project/.. && bun checks/typecheck.ts 2>&1 | tail -20'
  → ok   no @ts-ignore or @ts-expect-error in the covered files 128 file(s) scanned
    FAIL the shim typechecks with no diagnostics tsc exit 1, 4 diagnostic(s)   (base reds, §5)

bash /tmp/work/opencode/acp-oc2-lanes/lane-run.sh a3 'cd project/.. && bun checks/pin.ts 2>&1 | tail -10'
  → pin: PASS 3e4b2cbf4c561b60b5d8416cc9040ff94948e21d

bash /tmp/work/opencode/acp-oc2-lanes/lane-run.sh a3 'cd project/.. && for f in checks/*.ts; do … bun "$f" …; done'
  → SWEEP total=106 red=6
```

### The lane runner's cwd

Verbatim, because it costs a run to learn: the lane runs the command with cwd = the mirrored repo
root (`$REMOTE/acp-oc2`), so every command must be prefixed `cd project &&` for cargo; a bare
`cargo build --offline` fails with
``error: could not find `Cargo.toml` in `/mnt/vgate-scratch/lanes/a3/acp-oc2` or any parent directory``.
The runner's shell is `sh` (dash), so bash-isms such as `${PIPESTATUS[0]}` print
`/bin/sh: 1: Bad substitution` and are harmless. Every run also prints
`hostfile_replace_entries: mkstemp: Read-only file system` twice, from ssh, and it is noise.

## 4. Files changed

8 files, 441 insertions, 6 deletions:

```
checks/fixtures/sweep/batch.json                 1 +      (the new key, so parse still accepts the fixture)
checks/fixtures/sweep/lazy.json                  1 +
checks/settings.ts                               5 +
plugin/settings.ts                              14 +
project/settings-v3.json                         1 +
project/src/config.rs                           47 +,  1 -
project/src/main.rs                            192 +,  5 -
reports/2026-12-01-acp-oc2-daemon-fold-branch.md 180 +
```

## 5. Reds, and why none is new

| check | state | mechanism |
| --- | --- | --- |
| `checks/expand-merged-handle.ts` | red, `26 ok, 4 failed` | base red named by the dispatch; the four failures are merged-block walk/expand answers (`served=undefined rows=46`), untouched by this lane |
| `checks/mutants-rust.ts` | red | `there is no daemon binary to score against` — the lane mirror has no staged binary for the mutator |
| `checks/real-summary-fidelity.ts` | red | `usage: bun checks/real-summary-fidelity.ts <run-dir\|artifact-prefix\|capture-dir> [...]` — needs a captured run |
| `checks/real-summary-retrieval.ts` | red | `usage: bun checks/real-summary-retrieval.ts <run-dir-or-capture> [...]` — needs a captured run |
| `checks/typecheck.ts` | red, 4 diagnostics | `checks/ledger-checkpoint.ts(325,5)`, `(325,59)`, `(326,8)`, `(326,38)`: `error TS18047: 'first.delivery' is possibly 'null'.` — base red owned by lane A1; no diagnostic came from `plugin/settings.ts` or `checks/settings.ts` |
| `checks/retrieval-shim.ts` | red, 1 check | `FAIL a second setup registers nothing twice 3 tools`: `checks/retrieval-shim.ts:207` still expects `added.length === 2`, but the plugin registers three tools since `acp_ledger` landed — `plugin/checkpoint.ts:206` registers it unconditionally. `git diff --quiet 8517756 -- plugin/index.ts plugin/retrieval.ts plugin/checkpoint.ts checks/retrieval-shim.ts` is clean, so the expectation was already stale at base |

## 6. Residual risks

- **Out of authority:** the daemon cannot yet answer an opted-in policy with a resolved fold —
  `resolved_fold` returns `None` by design, and the fail-closed answer is the summariser's plan. The
  producer, its renderer and the ledger-linkage eligibility belong to lane A4 and the spec's stories.
- **Out of authority:** `checks/retrieval-shim.ts:207` is stale at base. It is not this lane's file
  and not in this ticket's scope; it is reported above with the mechanism rather than fixed.
- **External:** the `mutants-rust` and `real-summary-*` reds need a staged daemon binary and captured
  runs, which the lane mirror does not supply.
- Nothing locally reducible is left open: the build is warning-free, the suite is green, the pin
  holds, and every remaining red is a base red with a named mechanism.
