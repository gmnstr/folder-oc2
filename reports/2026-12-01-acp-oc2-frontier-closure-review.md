# ACP-OC2 frontier closure review — A1, A2, A3

Bounded closure review of the auto-compression frontier, one shot, Critical/High blocking.
Reviewer: `judge` (`opencode-go/glm-5.3-flash#low`), session `ses_dcef1069affe7aeLiSjxdFHNsH`, read-only.
Range: `8517756..c9a3859` on `master` (16 files, 2344 insertions, 11 deletions).
Spec: `system/Meta/reports/2026-12-01-acp-oc2-ledger-auto-compression/spec.md`.

## Verdict

No blocking findings. A1, A2, A3 all **PASS**.

## Evidence the reviewer ran

Every new or modified check was executed, not inspected:

| command | result |
| --- | --- |
| `bun checks/typecheck.ts` | PASS — tsc 7.0.2, strict, 0 diagnostics, 132 files |
| `bun checks/auto-compress-eligibility.ts` | PASS — 52 checks (linkage control, every `FallbackReason` leg, precedence, determinism under reversed/permuted input and no caller mutation, closed-enum reachability, single import of `./ledger-adapter.ts`, no fs/clock/env/random) |
| `bun checks/ledger-replacement.ts` | PASS — ~78 checks (both shapes, epistemic table, supersession, neutralisation incl. hostile handle, byte-equal determinism incl. an independently rebuilt view, distinctness guard, budget floor, degenerate/ghost ids, ordering) |
| `cargo test --offline --manifest-path project/Cargo.toml --bin acp-oc2d` | `234 passed; 0 failed` — includes the four A3 tests |
| `bun checks/settings.ts` | PASS — switch read and off, loader refuses `2`/`true`/`"1"`/missing, daemon parity of the printed policy with `"auto_compression": 0` |
| `bun checks/ledger-checkpoint.ts` | PASS — 35/35, the defensive null guard at `checks/ledger-checkpoint.ts:322-332` exercised |

Main's own sweep on the same tree (lane `a3`, all 79 top-level `checks/*.ts`): `pass=75 fail=4`, reds exactly the four quarantined base reds (`checks/expand-merged-handle.ts`, `checks/mutants-rust.ts`, `checks/real-summary-fidelity.ts`, `checks/real-summary-retrieval.ts`).

## Findings (non-blocking)

- **Low** — `project/src/main.rs` `resolved_fold` returns `None` even with `auto_compression=1`. Correct fail-closed behaviour, explicitly tested by `the_resolved_branch_is_empty_until_a_producer_arrives`; the switch is a no-op until A4 supplies the producer.
- **Low** — `the_seam_plans_what_the_summariser_plans` asserts plan shape (arm plus covered rows), not full struct equality. Adequate because with the switch off `resolved_fold` returns `None` unconditionally, so `plan_for` runs the unchanged `summariser_plan` body; byte-identity is structural, and the shape test covers the switched-on case.

## Scope

No edits to `project/acp-rust.rev`, `workspaces/acp-rust`, or `tools/ledger-adapter.ts`. The resolver imports only the adapter and the adapter did not learn about the resolver, so the module boundary holds. No scope widening found.

## Per-ticket verdicts

- **A1 `prl-5b871f` — PASS.** Resolver is pure, mechanically ordered, fails closed on every named condition; all four mandated span classes (linked, uncovered, superseded/invalidated, unknown epistemic status) tested.
- **A2 `prl-23ce7c` — PASS.** Deterministic, non-blank, delimiter-neutralised, provenance-linked, epistemic-honest (no upgrade), never freezes superseded claim text.
- **A3 `prl-ae8f03` — PASS.** Seam split with an opt-in switch defaulting off and shipped off; byte-identical-when-off proved structurally plus by the seam/summariser shape-equality test in both switch states; pinned tree untouched.

## Residual carried into A4

- The renderer still renders when `missing` is non-empty (it names the unrecorded ids); refusal is the resolver's job and must run before the renderer.
- `resolved_fold` is the single place the producer lands; `enum Plan` stays at two variants so no `Plan::Fold` consumer changes.
