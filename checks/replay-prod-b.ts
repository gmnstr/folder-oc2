#!/usr/bin/env bun
// G9 — production-wired replay acceptance gate, group B of the committed matrix.
//
// Bare run executes this group and exits non-zero unless every arm in it meets
// its expectation. verify.sh discovers this file through `checks/*.ts`, bounds
// it with CHECK_BUDGET_S (900 s) and probes for leftover `folder-oc2d` processes
// afterwards, so it must never need arguments to be a gate.
//
// Group B carries the remaining arms: the 60k omit arm, prose/rollup arms, both
// recovery arms, the default-wiring arm, both envelope arms, the three
// configuration arms, control-small and the three planted negative controls.
// Group A is `checks/replay-prod.ts`. The two groups are a partition of
// `checks/support/replay-prod-arms.ts`, asserted before any replay starts.
//
// Usage:
//   bun checks/replay-prod-b.ts               # group B (the gate)
//   bun checks/replay-prod-b.ts --only a,b    # subset, for diagnosis
//   bun checks/replay-prod-b.ts --list        # matrix, categories and groups

import { runCheck } from "./support/replay-prod-check"

await runCheck("b")
