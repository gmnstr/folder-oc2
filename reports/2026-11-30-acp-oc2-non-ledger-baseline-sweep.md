# acp-oc2 non-ledger baseline sweep

**Status:** Offline evidence only; this is not acceptance, a replacement-readiness decision, or a claim about any real provider's cache economics. Every number below comes from the stub summariser and the estimated-token model, and the cost figure is a lower bound by construction (see § Gaps).

Parent: `2026-11-30-acp-oc2-ledger-context-projections` spec, § Parallel work (user story 25) and seam 2. A ledger projection's gain can only be attributed after the non-ledger policies it competes with are measured on the same history; this report is that measurement.

## Code under test

- `checks/support/replay-prod-arms.ts` — the five arm specs, in the matrix so the gate grades them (`--matrix --only <name>` reproduces one).
- `checks/support/replay-prod.ts` — the replay engine. This work adds one additive record field, `tailBehindEst` (the estimated size of the messages carried *after* the newest checkpoint envelope, i.e. the spec's `T_tail`), and factors the envelope test into `envelopeHandle(message, text)` so `shapeOf` and the new tail measurement use one rule. No condition's assertion is weakened.
- `checks/support/cache-floor.ts` — `breakEvenFloor({ R, S, tail, pWrite, pCached })`, the spec's `L*`.
- `checks/baseline-sweep.ts` — the discovered check: it runs the five arms through the matrix and grades the invariants below.
- `checks/fixtures/sweep/lazy.json`, `checks/fixtures/sweep/batch.json` — policy variants, each a copy of `project/settings-v3.json` with only the named keys changed.

## The five arms

All five run `--workload live28 --turns 28 --context 200000 --output 32000 --seed 1`. Identical history, window, turn count and seed, so a difference between two arms is a policy difference and nothing else — asserted, not assumed: the check compares the per-invocation `hostEst` series of all five arms and they are byte-identical (56 invocations, 7 916 665 estimated host tokens in total).

| arm | policy difference | why it is a baseline |
|---|---|---|
| `baseline-shipped` | none (shipped `settings-v3.json`) | the reference every other arm is measured against |
| `baseline-band-soft` | `max_context_pressure` 0.75 → 0.67 (`--pressure`) | a softer occupancy band: the projection is held smaller without touching anything else |
| `baseline-band-hard` | `max_context_pressure` 0.75 → 0.30 (`--pressure`) | a hard occupancy band: the same lever pushed to where the cost is clearly visible |
| `baseline-lazy` | `min_pressure_benefit_tokens` 100 000, `selection.min_release` 24 000, `protected_recent_tokens` 100 000 (`--settings checks/fixtures/sweep/lazy.json`) | lazy folding: fold later and keep more tail |
| `baseline-batch` | `span_target_tokens` 40 000 (`--settings checks/fixtures/sweep/batch.json`) | batched spans: one checkpoint for the whole selected span instead of one unit |

The band arms use `--pressure`, which writes the variant file the daemon is started with *and* the one the oracles grade against (so C1/C2 still compare the file that ran). The other two use `--settings`, resolved from the repository root because that is the matrix child's working directory.

## Reproducing

One command produces the whole table:

```
bun checks/baseline-sweep.ts
# or, keeping the run directories:
bun checks/baseline-sweep.ts --base /tmp/work/oc2-baseline-sweep
```

The sweep the numbers below come from:

```
bun checks/support/replay-prod.ts --matrix \
  --only baseline-shipped,baseline-band-soft,baseline-band-hard,baseline-lazy,baseline-batch \
  --base /mnt/vgate-scratch/lanes/t1/sweep-run2
```

which prints, and the check reprints, the provenance:

```
engine          checks/support/replay-prod.ts
engine sha256   ce3159b56b19ad807451649bba5c3b1910e7b72b7d81dfcf2006164ed0fe1f45
history         live28, 28 turns, --seed 1, --context 200000 --output 32000 (shipped settings-v3.json)
prices          p_w 0.3 / M tokens, p_c 0.1 / M tokens, (p_w−p_c)/p_c = 2
seeds           --seed 1 for all five arms (set in the arm args, so the history is the same for every
                policy) and no other entropy source: the stub summariser is deterministic
```

Policy files, so a reader can tell exactly what ran:

```
065a74f42fdb87fc2cdc9ac062ad433055e4463599543fad0bd96140fe6fb82f  project/settings-v3.json
142686682785858aa4f32295cb8e499cd16073136d601f11a20d6279b3fdb7f0  checks/fixtures/sweep/lazy.json
a62b52987ad7c2734b525be859e8bc680767bd4a848be05f47b3620105085345  checks/fixtures/sweep/batch.json
```

The check exits `baseline-sweep: 12 ok, 0 failed (<base>)`; all 12 gradings and the table are printed together, so a number in this report cannot silently drift from the evidence run. The twelfth grading is the checkout-survival condition described under Verification.

## Prices

No price constant exists anywhere in this repository (`grep` finds none), so both prices are this report's stated assumption, not a measurement:

- `p_c` = 0.1 USD / M input tokens — a cached read.
- `p_w` = 0.3 USD / M input tokens — an uncached write.
- `(p_w − p_c) / p_c` = 2.

The floor is a ratio, so the absolute scale cancels and only the ratio matters. Because a different tariff is likely, the sensitivity table prints the same floors at ratios 1 and 4; a reader on another ratio rescales by `ratio / 2`.

## Per-arm results

`L*` is the median over the arm's folds of `breakEvenFloor` on each fold's measured `(R, S, T_tail)`; "pays at" is `floor(L*) + 1`, the shortest useful lifetime that actually repays the fold. `R` is `hostEst` (the unfolded host array), `S` is `dispatchedEst` (the projection that went out), `T_tail` is `tailBehindEst` (the carried messages after the newest envelope).

| arm | dispatched est (ΣS) | summariser calls | prompt chars | out chars | prefix rows (mean) | prefix est (mean) | zero-prefix invocations | recovery pages (max / total) | folds | L* (calls, median) | pays at (call) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `baseline-shipped` | 5 668 305 | 5 | 445 583 | 24 000 | 31.1 | 78 496 | 8 | 10 / 33 | 5 | 7.45 | 8 |
| `baseline-band-soft` | 5 175 953 | 8 | 582 837 | 38 400 | 26.1 | 66 095 | 11 | 20 / 69 | 8 | 3.85 | 4 |
| `baseline-band-hard` | 2 247 040 | 11 | 792 962 | 52 800 | 10.0 | 25 106 | 15 | 20 / 90 | 11 | 1.16 | 2 |
| `baseline-lazy` | 6 013 585 | 5 | 445 583 | 24 000 | 31.7 | 80 365 | 10 | 10 / 33 | 5 | 8.25 | 9 |
| `baseline-batch` | 5 586 523 | 5 | 551 109 | 24 000 | 30.9 | 77 984 | 9 | 6 / 28 | 5 | 4.41 | 5 |

Column meanings:

- **dispatched est** — `ΣS` over the 56 invocations, the token cost of what the daemon actually projected. Lower is cheaper per turn.
- **summariser calls / prompt chars / out chars** — `summaries.jsonl` rows. Each call's output is billed like a write and the prompt is the large uncached input, so this is where the counterweight lives: the arm with the smallest `ΣS` (`baseline-band-hard`) also makes the most calls and sends the most prompt chars.
- **prefix rows / prefix est** — the common prefix with the *previous* dispatch (`sameMessage` walk in the engine), averaged over the 55 invocations that have a predecessor. It is evidence of how much of the request could be cache-read rather than a measurement of what was.
- **zero-prefix invocations** — dispatches sharing nothing with their predecessor. These are the cache-miss events, and they grow with folding: a fold rewrites the head of the request.
- **recovery pages** — `summary.final_expand[].pages` from the run's `summary.json`; each page is `expand_max_tokens` 8000 tokens of a retained original served on demand.
- **folds** — invocations that committed a new checkpoint.

### Sensitivity of `L*` to the write/cached ratio

`L*` is linear in `(p_w − p_c)/p_c`, so these rows are the same measurement rescaled:

| `(p_w − p_c)/p_c` | shipped | band-soft | band-hard | lazy | batch |
|---|---|---|---|---|---|
| 1 | 3.7 | 1.9 | 0.6 | 4.1 | 2.2 |
| 2 (stated) | 7.4 | 3.8 | 1.2 | 8.3 | 4.4 |
| 4 | 14.9 | 7.7 | 2.3 | 16.5 | 8.8 |

### The worst fold in each arm

Aggregates hide the tail case the spec's floor is about — a fold ahead of a large protected tail:

| arm | invocation | R | S | T_tail | `L*` | pays at |
|---|---|---|---|---|---|---|
| `baseline-shipped` | 30 | 150 292 | 115 655 | 113 762 | 13.25 | 14 |
| `baseline-band-soft` | 28 | 143 091 | 108 455 | 106 562 | 12.42 | 13 |
| `baseline-band-hard` | 14 | 67 584 | 32 960 | 31 068 | 3.70 | 4 |
| `baseline-lazy` | 32 | 162 234 | 127 594 | 125 701 | 14.62 | 15 |
| `baseline-batch` | 30 | 150 292 | 115 655 | 113 762 | 13.25 | 14 |

Note the mechanism, not just the ordering: in four of five arms the single worst fold is worth `L*` ≈ 12–15 reuses because `T_tail` (≈ 106–126 k tokens) is nearly as large as `S` itself, so `S + T_tail` ≈ 2 × `S` while `R − S` is only ≈ 35 k. Batching lands on exactly the shipped worst case — `span_target_tokens` 40 000 does not split this fold, so it inherits the same `R`/`S`/`T_tail` — which is why batch's median `L*` halves (7.45 → 4.41) while its worst fold is unchanged. That is the spec's sentence made numeric: *small folds ahead of large protected tails are deferred or batched on cheap-cache routes*.

## Findings

**1. The occupancy band is a step function of the share, not a curve.** Surveyed on this shape (`live28`, 28 turns, 200 k) at twelve shares: 0.30 green (7 folds / 4 rollups / 11 calls, final est 41 989), 0.35 and 0.45 red `N10`, 0.55 green (5/3/8, 106 016), 0.62 red `N10` *on a size tie* (5/3/8, 106 016 — identical shape, red), 0.67 green (5/3/8, 106 041), 0.68 red `N10` (4/3/7, 142 574), 0.72 and 0.74 green (4/2/6, 144 440), 0.76 red `N10` (4/1/5, 146 282 — again a tie), 0.77 and 0.78 green (4/1/5, 146 282), 0.80/0.82/0.83 red `N11`. So 0.78 is the highest green share, 0.80 the first `N11`, and greens and reds interleave at the fold-count boundaries. The two band arms are therefore *probed* values (0.67 and 0.30), not points on a curve, and the report does not claim a boundary. `N10` reds at a tie mean the daemon's dispatch and the band target land within rounding of each other; chasing that boundary would tune the arm to the instrument rather than the policy.

**2. Laziness is not expressible on this settings surface — deferral is not a knob here.** Every growth-side setting is inert once the request is inside the band: `min_pressure_benefit_tokens` 5 000 → 100 000, `max_folds_per_turn` 8 → 1, `protected_recent_tokens` 20 000 → 100 000 (unbatched), `nudge_growth_tokens`/`min_growth_floor` 32 000, `selection.keep_recent` 12/16, `selection.min_covered` 6 and `protected_min_rows` 12 all produce a bit-identical run to shipped. The daemon states the mechanism itself in `baseline-lazy`'s N1 detail: *"the fold is demanded by the 0.75 band (host estimated 162 234 + one 100 000-token benefit step reaches the 150 000-token target)"* — the 100 k benefit threshold entered the band comparison instead of deferring anything. `selection.min_release` is a *refusal* lever, not a deferral lever: 26 000 on this shape gives 1 fold and fails `F3,N2,R3,R5,R8`; 30 000 gives 0 folds. (The unit mismatch is the cause: the floor is compared in daemon `chars/4` tokens while the release is estimated at 0.328 125 tokens/char, so any value above the narrowest legal fold refuses folds the oracles require.) Consequence for the parent spec: "deferred" in the cost-model sentence has no setting behind it today; only "batched" does. `baseline-lazy` therefore earns its place as the arm that *documents the absence*, not as a cheaper policy — it is 6 % more expensive than shipped (6 013 585 vs 5 668 305 dispatched est) with the same call count.

**3. Batching is the only lever on this surface that removes summariser calls.** `span_target_tokens` 4 000 / 8 000 / 20 000 / 40 000 each give 5 folds, **0 rollups** and 5 calls on this shape, with final est 127 163 / 124 941 / 115 493 / 111 641 against shipped's 4/1/5 and 146 282 — and 60 000 saturates at 111 641 because the whole span is already one unit. Rollups disappear entirely, which is the cheapest kind of saving given the spec's 30–50× output multiplier: `baseline-batch` matches shipped's 5 calls but drops the rollup and cuts prompt chars per call. Two caveats the numbers show: batching's `ΣS` is only 1.4 % below shipped (5 586 523 vs 5 668 305) because batched units release less per fold, and its zero-prefix count is *higher* (9 vs 8), so on a route that is not cheap to re-write the win is smaller than the fold count suggests.

**4. The hard band buys the smallest projection at the highest call cost.** `baseline-band-hard` projects 2 247 040 estimated tokens — 60 % below shipped — but pays 11 folds and 11 summariser calls against 5, 792 962 prompt chars against 445 583, and, because each of its folds is small relative to its own tail, a median `L*` of 1.16 — the lowest floor of the five, paid for one fold earlier than the reference (worst fold 3.70 at invocation 14 against shipped's 13.25 at invocation 30). Its zero-prefix count is 15 of 55, the highest of the five: under a hard band nearly a third of dispatches share nothing with their predecessor. This is the clearest trade in the sweep — it is the arm a ledger projection must beat on cost *and* on calls, not just on `ΣS`.

## Gaps

Recorded as gaps rather than filled with machinery, per the ticket's convergence rule:

- **No cache-hit measurement.** `summary.cache` is literal zeros (`sent`, `reusable`, `fresh`, `append_only_sent`, `append_only_fresh`, `rewrites`); the stub summariser cannot tell a hit from a miss. Common-prefix length is reported instead as *evidence* of what could be read from cache, and no cost claim in this report rests on reuse. A verified cache-reuse claim needs wire captures and is out of scope for this sweep.
- **`L*` stops before `C_step` and `C_recon`**, per the spec's own wording, so every floor here is a lower bound: the real break-even lifetime is longer, never shorter.
- **Two prices, no tariff.** `p_w`/`p_c` are assumptions named in § Prices, with the ratio sensitivity printed. They are not read from any configuration.
- **No live-model arm.** The ticket forbids paid summariser calls, so all five arms use the stub path. An arm that needed a real model was left out rather than spending. The stub answers section headers deterministically, which is why the histories and the summariser outputs are exactly reproducible — but its answers have no semantic content, so nothing here says anything about answer quality.
- **Debug daemon.** These are debug-build timings on `live28`; the wall-clock figures in the gate's arm comments are ~9× slower than release and are not a production latency claim.
- **One shape only.** All five arms are 28 turns at 200 k. The band survey showed the 56-turn shape has *no* green band above 0.65, so a band arm on the 56-turn shape would have been red; the sweep runs where the bands are satisfiable and says so rather than reporting a red arm as a cost result.

## Verification

| command | result |
|---|---|
| `cd project && cargo build --offline` | exit 0 (`database or disk is full` in cargo's own stderr is its registry last-use cache in the container HOME, not the build) |
| `bun checks/typecheck.ts` | `PASS` — tsc 7.0.2, `strict` true, 116 files scanned, 0 diagnostics |
| `bun checks/pin.ts` | `pin: PASS 3e4b2cbf4c561b60b5d8416cc9040ff94948e21d` |
| `bun checks/baseline-sweep.ts` | `baseline-sweep: 12 ok, 0 failed` |
| `bun checks/replay-prod-b.ts` (24 arms, incl. the five new) | `REPLAY MATRIX PASS`, 24/24 `ok` |
| `bun checks/replay-prod.ts` (group a, 4 heavy arms) | `REPLAY MATRIX PASS`, 4/4 `ok` — the four unchanged arms still pass with the engine edit in place |

Repeated sweep runs (`--base …/sweep-run2`, `…/sweep-run3`, `…/w1-1549336`, `…/w2-1549336`, `…/w3-1549336`) produced byte-identical tables, and one was launched from `/tmp` rather than the repository root (`--base …/wt-1549336`) and printed the same 12 gradings, so the numbers above are reproducible rather than a single sample.

Two run-to-run failures were investigated rather than annotated, and both had a real cause:

- A relative `--settings` was resolved against the process's cwd, while the matrix spawns its children with an inherited cwd. Because the arm args are repo-relative (`checks/fixtures/sweep/lazy.json`), `baseline-lazy` and `baseline-batch` only resolved when the engine was launched from the repository root; anywhere else the child died with `no verdict line from the child (exit 1)` at its `readFileSync` of the settings file. This was deterministic, not intermittent: four consecutive runs from a directory outside the repository failed on exactly those two arms while the same command from the repository root passed. The engine now resolves a relative `--settings` against the repository root, so an arm's args are its full reproduction from any directory.
- The lane runner re-extracts its checkout on every invocation, so two overlapping invocations delete each other's tree. The check now asserts it was not disturbed: it fingerprints the engine and its two fixture files before spawning the matrix, re-checks them afterwards, and fails with `the checkout was not replaced under the run` — printing `the run was destroyed by a concurrent re-staging of this checkout; nothing was measured` and exiting non-zero without dereferencing a summary that was never written.

  The condition was exercised rather than assumed. Appending one comment line to `checks/support/replay-prod.ts` inside the staged checkout while `bun checks/baseline-sweep.ts` was running printed, with the engine going `ce3159b56b19` → `ca6194f1cc78`:

  ```
  FAIL the checkout was not replaced under the run the checkout changed while the sweep ran (the engine's content changed) — a concurrent re-staging of this lane deletes the tree under the children, so a missing verdict line is a harness failure and not an arm result; let this lane run alone
  baseline-sweep: 7 ok, 1 failed (/mnt/vgate-scratch/lanes/t1/mut-g1) — the run was destroyed by a concurrent re-staging of this checkout; nothing was measured
  ```

  reproduced on a second, independent run (`/mnt/vgate-scratch/lanes/t1/guard-1554393`, same two lines), with `engine before: ce3159b56b19` and `engine after: ca6194f1cc78` on the earlier of the two and exit status 1 in both. The mutation was applied to the lane's staged copy only; the committed file was never touched. It also fired once on its own earlier, during a period when another lane re-staged the checkout. In each case the run was discarded and no number reached this report — which is the point: a missing verdict line is now attributed to the harness instead of being counted as a red arm. Lane work must still be serialised.

The engine also reads its policy file exactly once and takes the provenance hash over those same bytes, so the printed `engine sha256` and policy hashes describe the bytes the oracles actually parsed.

The five new arms are in `CHECK_GROUPS.b`, and `assertMatrixCoverage()`/`assertCheckGroups()` pass, so `--list` shows them under the category `non-ledger baselines (shipped, soft band, hard band, lazy, batched)`.

## What this does not decide

It does not choose a policy. It fixes the comparison set: any ledger projection is measured against `baseline-shipped`, and a projection whose `L*` does not beat 7.45 reuses (ratio 2) or whose call count does not beat 5 is not evidence of a gain — that is the precondition user story 25 asks for. It also does not close finding 2: a real deferral lever would have to be added to the daemon's planning surface, which is outside this ticket's paths.
