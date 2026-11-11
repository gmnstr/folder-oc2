# acp-oc2 settings pilot

**Status:** Offline evidence only; this is not acceptance, a replacement-readiness decision, or a 24-hour soak.

## Code under test

The acp-oc2 settings integration in the worktree is implemented in:

- `project/src/config.rs` — strict version-1 JSON loader for all nine explicit `acp-rust::Settings` fields and adapter-specific bounds.
- `project/src/main.rs` — optional daemon `--settings` loading, configured policy gates, and a per-session growth baseline persisted in Lineage.
- `plugin/index.ts` — optional `settingsFile` option passed to the daemon.
- `checks/settings.ts` — checks empty/missing settings paths and preserves legacy argv when the option is absent.

The pilot used a temporary test-only JSON file in CT104 scratch, not a checked-in or live OC2 config:

```json
{
  "version": 1,
  "leaf_bound_divisor": 4,
  "rollup_bound_divisor": 3,
  "frontier_cap": 2,
  "settings": {
    "nudge_growth_tokens": 8000,
    "min_growth_floor": 8000,
    "min_growth_ratio": { "numerator": 9, "denominator": 20 },
    "tier_nudge_tokens": { "t1": 8000, "t2": 8000, "t3": 20000 },
    "tier_mass_share": {
      "t2": { "numerator": 7, "denominator": 20 },
      "t3": null
    },
    "max_context_pressure": { "numerator": 3, "denominator": 4 },
    "min_pressure_benefit_tokens": 5000,
    "min_pressure_benefit_ratio": { "numerator": 1, "denominator": 100 },
    "selection": { "keep_recent": 3, "min_covered": 2, "min_release": 0 }
  }
}
```

`keep_recent=3` is an approximate render-slot proxy, not exact message/token recency parity. The schema does not represent the 95% emergency rule, 25% output headroom, recent-token/minimum-range protections, or prompt pack.

## Setup and method

- Read the live OpenCode SQLite database read-only: `/var/opencode-db/opencode.db`.
- Session: `ses_f27602b46ffekKlNHUnVQr82ej`.
- Excluded the unanswered user row at seq 55. Selected the latest 50 complete exchanges: four before seq 55 plus all 46 after, chronological seq range 35–362 (last selected user row seq 342).
- Input: 326 message rows (50 user, 276 assistant), 423 tool parts, 799,874 rendered characters. No transcript text was printed and no recorded command was executed.
- Ran a temporary CT104 replay driver against the staged acp-oc2 daemon, with one isolated state directory per run and the settings file supplied as `--settings`. The invocation pattern was `bun /tmp/work/pilot/pilot.ts trace-b.json settings.json state-<label> <limit> <label>`.
- Summary output was a deterministic local placeholder: `min(bound - 8, max(40, 20% of replaced))` tokens. It was not an LLM or provider call. The temporary harness, JSON, trace copies, metrics, and state were removed after the run; the harness source is not retained in this repository.
- Trace SHA-256: `450d4057ce63a109e1db52f8754db128eff561d93dbc689889d5c41716a1efb0`.
- Settings JSON SHA-256: `857d6c2435f5fd16070844d5609acf924ccb3a5dc2b190b99c629601c36fee7f`.

## Results

All token figures below are acp-oc2 estimates, not provider token counts.

| Window limit | Requests | Proposals / accepted | Unsafe syncs | Peak estimated tokens | Elapsed; p50 / p95 |
|---:|---:|---:|---:|---:|---:|
| Dry run (0) | 50 | 0 / 0 | 0 | 194,769 | 2.99 s; 58.1 / 112.6 ms |
| 200,000 | 50 | 0 / 0 | 0 | 194,769 (97.4% of limit) | 3.06 s; 58.6 / 115 ms |
| 60,000 | 53 | 3 / 3 | 8 | 116,514 | 4.02 s; 67.4 / 168.3 ms |
| 40,000 | 54 | 4 / 4 | 30 | 121,174 | 3.95 s; 63.4 / 169.8 ms |

At 60,000, three folds replaced 97,819 estimated tokens with 19,564 summary tokens. At 40,000, four folds replaced 91,994 with 18,399. There were no splits or omitted rows, and the frontier cap was never exceeded. The 200,000 run had two no-span refusals; the 60,000 and 40,000 runs had five and eight excerpt refusals respectively. The 40,000 run had one growth-gate decline: “the projection has not grown past the configured gate since the last fold.”

**Finding:** per-turn mass is the constraint. Late turns reached about 108k and 116k estimated tokens; individual rows exceeded the 160,000-character excerpt budget, producing no-span refusals. At the smaller windows the daemon flagged 8 and 30 syncs as unsafe. These are local policy/dispatch assessments; no provider request was made.

## Verification and cleanup

The integration gate `ACP_OC2_ALLOW_DIRTY=1 ./verify.sh --oc2` passed in CT104 in 225 seconds: Lean build, 439 axiom checks, kernel tests, acp-oc2 build, and 36/36 OC2 checks. The direct acp-oc2 crate suite passed 50/50. The pilot itself made no source or live-config changes. The pre-existing worktree changes remain uncommitted.

CT104 pilot scratch, host tarballs, local trace copies, the temporary JSON/driver, and local metrics were removed. No provider/network access, deployment, restart, commit, or release occurred.

## Separate diagnostic fix

In `/mnt/vault/workspaces/acp-rust/verify.sh:341`, the failure branch now tails `"$stage/check-$f.log"` rather than `"$1/check-$f.log"`; after `shift 2`, `$1` is the check name. `bash -n verify.sh` passed. A disposable shell probe confirmed the corrected path resolves to the stage log; the full verifier was not run for this one-line change.
