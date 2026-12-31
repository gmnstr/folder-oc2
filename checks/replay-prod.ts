#!/usr/bin/env bun
// G9 — production-wired replay acceptance gate, group A of the committed matrix.
//
// Bare run executes this group and exits non-zero unless every arm in it meets
// its expectation. verify.sh discovers this file through `checks/*.ts`, bounds
// it with CHECK_BUDGET_S (900 s) and probes for leftover `folder-oc2d` processes
// afterwards, so it must never need arguments to be a gate.
//
// Group A carries the heaviest tool arms (tools-60k, tools-200k,
// tools-200k-seed2, toolheavy-200k); group B is `checks/replay-prod-b.ts`. The
// two groups are a partition of `checks/support/replay-prod-arms.ts` and the
// partition is asserted before any replay starts.
//
// The instrument itself lives in `checks/support/replay-prod.ts` (not
// discovered: verify.sh only globs `checks/*.ts`). It is one implementation,
// driven here with `--matrix`; assertions and acceptance conditions are
// identical in both groups.
//
// Usage:
//   bun checks/replay-prod.ts                 # group A (the gate)
//   bun checks/replay-prod.ts --only a,b      # subset, for diagnosis
//   bun checks/replay-prod.ts --jobs 2        # parallelism (engine default 4)
//   bun checks/replay-prod.ts --list          # matrix, categories and groups

import { runCheck } from "./support/replay-prod-check"

await runCheck("a")
