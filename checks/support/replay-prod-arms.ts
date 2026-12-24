// G9 arm matrix — the single list the replay engine and the gate check read.
//
// REPLAY-ACCEPTANCE.md §4 defines the matrix. `checks/replay-prod.ts` is the one
// discovered gate check and runs every arm here; `--matrix --only <name>` in the
// engine reproduces one arm. Keeping the list in one module means the gate, the
// evidence run and the printed mapping cannot drift apart.
//
// Windows: 200k is the shipped model's window, 128k a production-sized window,
// 60k the smallest window the operator decision O2 asks to evaluate.

export interface ArmSpec {
  /** Child tag, output directory name and the name recorded in evidence. */
  name: string
  /** Arguments for one arm run (the engine reads the same flags in single-arm mode). */
  args: string[]
  /**
   * What the arm must do: "pass" means every acceptance condition holds; any
   * other string names the condition id that must be RED (the negative controls).
   */
  expect: string
  /** Why this arm exists, in one line, for the printed mapping. */
  note: string
}

const W200 = ["--context", "200000", "--output", "32000"]
const W128 = ["--context", "128000", "--output", "16000"]
const W60 = ["--context", "60000", "--output", "8192"]

export const MATRIX: ArmSpec[] = [
  {
    name: "control-small",
    args: ["--workload", "small", "--turns", "12", ...W200],
    expect: "pass",
    note: "F1: 12 turns, never pressured — every prepared request must be managed and admitted",
  },
  {
    name: "tools-60k",
    args: ["--workload", "e6like", "--turns", "56", ...W60],
    expect: "pass",
    note: "O2 smallest window under real pressure: folds, no avoidable refusal, admitted end",
  },
  {
    name: "omit-60k",
    args: ["--workload", "omit", "--turns", "40", ...W60],
    expect: "pass",
    note: "N8: >40k-char tool results under 60k pressure force omit_payload — the withheld exchange must be marked and expand to its bytes",
  },
  {
    name: "tools-200k",
    args: ["--workload", "e6like", "--turns", "56", ...W200],
    expect: "pass",
    note: "the E6-REPLAY shape: 56 turns, ~350 rows, tool-heavy wide outputs (N1, N6)",
  },
  {
    name: "tools-200k-seed2",
    args: ["--workload", "e6like", "--turns", "56", "--seed", "2", ...W200],
    expect: "pass",
    note: "same shape, different seed: the verdict must not depend on one draw",
  },
  {
    name: "toolheavy-200k",
    args: ["--workload", "toolheavy", "--turns", "24", ...W200],
    expect: "pass",
    note: "6–12 tool steps per turn: folded-target accounting under the widest tool rows",
  },
  {
    name: "prose-128k",
    args: ["--workload", "prose", "--turns", "160", ...W128, "--expect-rollups", "1"],
    expect: "pass",
    note: "F3: no tools, 160 turns — a declining merge must fall back to a leaf fold, then roll blocks up",
  },
  {
    name: "faults-200k",
    args: [
      "--workload", "e6like", "--turns", "56", ...W200,
      "--kill-daemon-at", "9,120,200",
      "--restart-plugin-at", "60,150,240",
      "--summary-fail-at", "95-110,180-184",
      "--summary-oversize-at", "130-140",
    ],
    expect: "pass",
    note: "daemon SIGKILL x3, plugin restart x3, summariser failure and over-bound windows",
  },
  {
    name: "faults-commit-200k",
    args: ["--workload", "e6like", "--turns", "40", ...W200, "--daemon-fault", "compact"],
    expect: "pass",
    note: "interrupted commit: the daemon commits durably then exits before its reply; the next request must resynchronise without duplicating or losing a row",
  },
  {
    name: "default-wiring-200k",
    args: ["--wiring", "default", "--workload", "e6like", "--turns", "56", ...W200],
    expect: "pass",
    note: "no settingsFile: the plugin's own default must resolve the shipped policy (N5/O1)",
  },
  {
    name: "envelope-breakout-128k",
    args: ["--workload", "prose", "--turns", "160", ...W128, "--summary-inject-at", "1-400", "--expect-rollups", "1"],
    expect: "pass",
    note: "N9 with >=1 fold: summaries emit close/open elements; the envelope must stay well formed",
  },
  {
    name: "control-envelope-literal-128k",
    args: ["--workload", "small", "--turns", "24", ...W200, "--tool-literal-delims"],
    expect: "pass",
    note: "O7 zero-fold control: envelope literals in host tool text are not envelope violations (tool-bearing workload, so literals exist; under budget, so no fold)",
  },
  {
    name: "config-audit",
    args: ["--audit", "config"],
    expect: "pass",
    note: "shipped file accepted; explicit and default wiring agree; missing and invalid files fail visibly",
  },
  {
    name: "config-invalid-settings",
    args: ["--audit", "invalid"],
    expect: "pass",
    note: "negative control: unsupported settings versions are refused visibly",
  },
  {
    name: "config-daemon-no-settings",
    args: ["--audit", "daemon-no-settings"],
    expect: "pass",
    note: "negative control: the daemon started without --settings must fail with a named error",
  },
  {
    name: "control-duplicate-row",
    args: ["--workload", "small", "--turns", "12", "--plant", "duplicate-row"],
    expect: "R3",
    note: "oracle control: a duplicated host row must be caught as a structural violation",
  },
  {
    name: "control-drop-row",
    args: ["--workload", "small", "--turns", "12", "--plant", "drop-row"],
    expect: "R3",
    note: "oracle control: a dropped host row must be caught as a structural violation",
  },
  {
    name: "control-oversize",
    args: ["--workload", "small", "--turns", "12", "--plant", "oversize"],
    expect: "R3",
    note: "oracle control: a request over the hard budget must be caught as a structural violation",
  },
  {
    name: "pressure-1m",
    args: ["--workload", "live28", "--turns", "28", "--context", "1048576", "--output", "32000", "--pressure", "0.1"],
    expect: "pass",
    note: "live shape: 28 admissions of ~17 KB each against a 1 M window at max_context_pressure 0.1; docs/settings.md makes the target the share of the window, 0.1 x 1048576 = 104858 estimated tokens (ceiling 109858 with one 5000-token benefit step); a pressured fold must bring the dispatched request back under it, no dispatch may fall below the 16799-daemon-token structural floor, and the fold must leave one notice for a human and one admission line per request",
  },
  {
    name: "control-pressure-nofold",
    args: ["--workload", "live28", "--turns", "28", "--context", "1048576", "--output", "32000", "--pressure", "0.1", "--plant", "pressure-regress"],
    expect: "N10",
    note: "oracle control: restoring the unfolded host array after a pressure-triggered fold must be caught as a convergence failure (N10; R3 also flags the restored rows as double-charged). It must not be red on N11, which grades the announcement, not the size",
  },
  {
    name: "pressure-1m-real",
    args: ["--workload", "live28", "--turns", "28", "--context", "1048576", "--output", "32000", "--pressure", "0.1", "--summary-fill", "0.97", "--summary-overshoot-every", "3"],
    expect: "pass",
    note: "REVIEW-2026-11-13 F7: the same live 28-admission shape with a summariser that behaves like a model instead of an oracle — it writes 97% of the ask, and every third call lands 8% over it. The old 1,200-token stub made the pressure arm prove nothing about the refusal path: on the live pilot two answers came back 1.7% and 13.5% over the number the prompt told the model to fill. This arm must stay inside the 104858-token target and must not refuse a single answer (F2 grades both halves)",
  },
  {
    name: "control-pressure-real",
    args: ["--workload", "live28", "--turns", "28", "--context", "1048576", "--output", "32000", "--pressure", "0.1", "--summary-fill", "0.97", "--summary-overshoot-every", "3", "--plant", "pressure-regress"],
    expect: "N10",
    note: "planted control for pressure-1m-real: the realistic summariser changes nothing about the oracle, so restoring the unfolded array after a pressure-triggered fold must still be caught by N10. If this arm passes with the overshooting summariser, the convergence oracle has gone blind to the case the realistic answers create",
  },
  {
    name: "pressure-impossible",
    args: ["--workload", "live28", "--turns", "28", "--context", "1048576", "--output", "32000", "--pressure", "0.005", "--summary-fill", "0.97"],
    expect: "N10a",
    note: "the explicit impossible-load outcome, isolated from a broken window: the live 1 M shape with a 0.5% pressure share puts the ceiling (5 243 + one 5 000-token benefit step = 10 243) under the 16 799-daemon-token structural floor, so no dispatch can be both at or under the ceiling and at or above the floor. N10 must then say it is not graded instead of blaming the daemon for an impossible request or passing vacuously; this arm is the discriminating half of that distinction and must never be green on N10a. (A window smaller than the daemon's own overhead is a different failure — over_budget before any fold — and is not what this arm isolates.)",
  },
  // ------------------------------------------------------------ non-ledger baselines
  //
  // `2026-11-30-acp-oc2-non-ledger-baseline-sweep.md` needs the policies a ledger
  // projection would be compared *against*: the shipped policy, a softer and a
  // harder occupancy band, lazy folding, and batched spans. All five run the same
  // seeded `live28` history at the same window, so a difference between them is a
  // policy difference and nothing else. The band arms use `--pressure`, which
  // writes the variant file the daemon is started with *and* the one the oracles
  // grade against; the other two use `--settings`, resolved from the repository
  // root because that is the matrix child's working directory.
  //
  // Measured while choosing the shares (28 turns, 200k, seed 1): 0.67 and 0.30 are
  // green, 0.62/0.68/0.76 red N10 on a size tie, 0.80 red N11. The band outcome is
  // a step function of the share, not a monotone one, which is why the two band
  // arms are values that were probed rather than points on a curve.
  {
    name: "baseline-shipped",
    args: ["--workload", "live28", "--turns", "28", ...W200, "--seed", "1"],
    expect: "pass",
    note: "the reference policy the other four are measured against: shipped settings-v3.json, the same 28-admission history and seed",
  },
  {
    name: "baseline-band-soft",
    args: ["--workload", "live28", "--turns", "28", ...W200, "--seed", "1", "--pressure", "0.67"],
    expect: "pass",
    note: "soft occupancy band: 67% of the window instead of the shipped 75%, so the projection is held smaller without moving anything else",
  },
  {
    name: "baseline-band-hard",
    args: ["--workload", "live28", "--turns", "28", ...W200, "--seed", "1", "--pressure", "0.3"],
    expect: "pass",
    note: "hard occupancy band: 30% of the window. The cost of the smaller projection is paid in folds (11 against the reference's 5) and therefore in summariser calls",
  },
  {
    name: "baseline-lazy",
    args: ["--workload", "live28", "--turns", "28", ...W200, "--seed", "1", "--settings", "checks/fixtures/sweep/lazy.json"],
    expect: "pass",
    note: "lazy folding: a 100k-token protected tail, `min_pressure_benefit_tokens` 100000 and `selection.min_release` 24000. Documents what the policy surface can and cannot buy — see the sweep report's finding on deferral",
  },
  {
    name: "baseline-batch",
    args: ["--workload", "live28", "--turns", "28", ...W200, "--seed", "1", "--settings", "checks/fixtures/sweep/batch.json"],
    expect: "pass",
    note: "large-batch variant: `span_target_tokens` 40000, so one checkpoint stands for the whole selected span instead of a single unit. Removes every rollup on this history",
  },
  // ------------------------------------------------------------ ledger-augmented arm
  //
  // The same seeded `live28` history and window as the five baselines, with one
  // difference: a canonical ledger projection rides the head of every dispatch as
  // the T5 augmentation entry, through the plugin's own sync request (T8's
  // `Options.augmentationFile`). The text is a committed fixture, not a file the
  // arm renders at run time, so the matrix gate can run this arm standalone; the
  // single entry (`checks/ledger-replay.ts`) re-renders it from the committed
  // records and asserts the fixture has not drifted.
  {
    name: "ledger-augmented-200k",
    args: ["--workload", "live28", "--turns", "28", ...W200, "--seed", "1", "--augment", "checks/fixtures/ledger-replay/augmentation.txt"],
    expect: "pass",
    note: "the ledger arm: the same history as baseline-shipped plus the canonical ledger projection at the head of every dispatch (T5 augmentation through the plugin sync, T3 renderer). A1 proves the text reached the dispatched head byte for byte; its token figure is an upper bound on cost because a constant head text is cached on the wire, and the replay metric has no cache channel to price it",
  },
  // folder-oc2 A5. The four arms of a history are a 2x2: the projection (shipped vs
  // ledger head) against the switch (`settings.auto_compression`), so each pair
  // differs by exactly one variable. Every arm names the same ledger store:
  // `--ledger` is inert while the switch is off (`autoFold` returns before it
  // reads the store), and with the switch on it is the only store the seam can
  // read, so a run cannot activate against whatever the checkout happens to hold.
  //
  // The switch's settings file is written into the run directory by the engine —
  // the same mechanism as `--pressure` — rather than committed as a second copy of
  // the shipped policy, which would drift from `project/settings-v3.json`.
  {
    name: "shipped-auto-compress",
    args: ["--workload", "live28", "--turns", "28", ...W200, "--seed", "1", "--auto-compress", "--ledger", "checks/fixtures/ledger-replay/records.jsonl"],
    expect: "pass",
    note: "the shipped arm plus the switch: the control for the switch itself. It can activate only where the history cites a record, and live28 cites none, so it measures the switch's structural bound (`uncovered-span`) rather than a saving",
  },
  {
    name: "ledger-auto-compress",
    args: ["--workload", "live28", "--turns", "28", ...W200, "--seed", "1", "--augment", "checks/fixtures/ledger-replay/augmentation.txt", "--auto-compress", "--ledger", "checks/fixtures/ledger-replay/records.jsonl"],
    expect: "pass",
    note: "the ledger arm plus automatic compression: the daemon states the span facts on the fold proposal, the plugin resolves them against the ledger and commits the replacement under the same token. Differs from ledger-augmented-200k by the switch alone; activation is counted from the plugin's own `auto_fold` events (`decision: \"resolved\"`), and a run that activates nothing reports the fallback reason that kept it from writing",
  },
  {
    name: "baseline-shipped-cited",
    args: ["--workload", "live28-cited", "--turns", "28", ...W200, "--seed", "1", "--ledger", "checks/fixtures/ledger-replay/records.jsonl"],
    expect: "pass",
    note: "the shipped arm on the citation-bearing history: live28 with the ledger's own findings appended to some user rows in the citation form the seam reads, so the four arms of this history differ by the projection and the switch only",
  },
  {
    name: "shipped-auto-compress-cited",
    args: ["--workload", "live28-cited", "--turns", "28", ...W200, "--seed", "1", "--auto-compress", "--ledger", "checks/fixtures/ledger-replay/records.jsonl"],
    expect: "pass",
    note: "the switch with no projection: with the switch on, a cited span that no record covers still falls back, and a covered one resolves without a head text. This arm isolates the switch from the projection",
  },
  {
    name: "ledger-augmented-200k-cited",
    args: ["--workload", "live28-cited", "--turns", "28", ...W200, "--seed", "1", "--augment", "checks/fixtures/ledger-replay/augmentation.txt", "--ledger", "checks/fixtures/ledger-replay/records.jsonl"],
    expect: "pass",
    note: "the ledger projection on the citation-bearing history: the comparison arm for `ledger-auto-compress-cited`, so the switch's effect is read against a head text the ledger already supplies",
  },
  {
    name: "ledger-auto-compress-cited",
    args: ["--workload", "live28-cited", "--turns", "28", ...W200, "--seed", "1", "--augment", "checks/fixtures/ledger-replay/augmentation.txt", "--auto-compress", "--ledger", "checks/fixtures/ledger-replay/records.jsonl"],
    expect: "pass",
    note: "both variables: the ledger projection at the head and the switch on, over a history whose rows cite the records the projection shows. This is the arm the seam's claim is about",
  },
]

/** The required categories (main's gate brief) and the arms that cover each one.
 *  `assertMatrixCoverage` proves every category is present and every arm is in
 *  the matrix, so the gate cannot silently lose a category. */
export const CATEGORIES: Record<string, string[]> = {
  "incremental sync / F1": ["control-small"],
  "60k window": ["tools-60k"],
  "omit / N8 payload withholding": ["omit-60k"],
  "tool-heavy + lowering + N1 + folds + retrieval paging": ["tools-200k", "tools-200k-seed2", "toolheavy-200k"],
  "F3 leaf fallback + multiple generations": ["prose-128k"],
  "recovery: daemon kill, plugin restart, summariser failure": ["faults-200k"],
  "recovery: interrupted commit (durable write, reply lost)": ["faults-commit-200k"],
  "envelope safety with >=1 fold": ["envelope-breakout-128k"],
  "envelope literal text outside an envelope (zero folds)": ["control-envelope-literal-128k"],
  "configuration consistency": ["config-audit", "config-invalid-settings", "config-daemon-no-settings", "default-wiring-200k"],
  "pressure convergence and fold announcement (live 28-admission shape)": ["pressure-1m", "pressure-1m-real", "pressure-impossible"],
  "planted negative controls": ["control-duplicate-row", "control-drop-row", "control-oversize", "control-pressure-nofold", "control-pressure-real"],
  "non-ledger baselines (shipped, soft band, hard band, lazy, batched)": [
    "baseline-shipped",
    "baseline-band-soft",
    "baseline-band-hard",
    "baseline-lazy",
    "baseline-batch",
  ],
  "ledger-augmented (same history, ledger projection at the head)": ["ledger-augmented-200k"],
  "auto-compression switch (same history, one variable)": ["shipped-auto-compress", "ledger-auto-compress"],
  "citation-bearing history (four arms, never pooled with live28)": [
    "baseline-shipped-cited",
    "shipped-auto-compress-cited",
    "ledger-augmented-200k-cited",
    "ledger-auto-compress-cited",
  ],
}

/**
 * The two discovered gate checks, over disjoint arm groups.
 *
 * A single check cannot carry the whole matrix on the DEBUG daemon the gate
 * builds (measured 1040 s at jobs 4, over verify.sh's 900 s budget), and the
 * budget may not be raised nor arms dropped. The split is scheduling only:
 * `checks/replay-prod.ts` runs group "a", `checks/replay-prod-b.ts` runs group
 * "b", both through the same engine with the same assertions.
 *
 * Measured debug wall time per arm (<test-host>, jobs 4) that set the partition:
 * tools-60k 698 s, toolheavy-200k 808 s, tools-200k-seed2 381 s, tools-200k
 * 333 s, faults-200k 336 s, default-wiring-200k 325 s, omit-60k 232 s,
 * faults-commit-200k 125 s, prose-128k 59 s, envelope-breakout-128k 58 s,
 * everything else under 6 s.
 */
export const CHECK_GROUPS: Record<"a" | "b", string[]> = {
  a: ["tools-60k", "tools-200k", "tools-200k-seed2", "toolheavy-200k"],
  b: [
    "control-small",
    "omit-60k",
    "prose-128k",
    "faults-200k",
    "faults-commit-200k",
    "default-wiring-200k",
    "envelope-breakout-128k",
    "control-envelope-literal-128k",
    "config-audit",
    "config-invalid-settings",
    "config-daemon-no-settings",
    "control-duplicate-row",
    "control-drop-row",
    "control-oversize",
    "pressure-1m",
    "pressure-1m-real",
    "pressure-impossible",
    "control-pressure-nofold",
    "control-pressure-real",
    "baseline-shipped",
    "baseline-band-soft",
    "baseline-band-hard",
    "baseline-lazy",
    "baseline-batch",
    "ledger-augmented-200k",
    "shipped-auto-compress",
    "ledger-auto-compress",
    "baseline-shipped-cited",
    "shipped-auto-compress-cited",
    "ledger-augmented-200k-cited",
    "ledger-auto-compress-cited",
  ],
}

/** Throws unless the groups are a partition of the matrix: no unknown arm, no
 *  duplicate across or inside groups, and no arm left outside every group. */
export function assertCheckGroups(): void {
  const names = MATRIX.map((arm) => arm.name)
  const assigned: string[] = []
  for (const [group, arms] of Object.entries(CHECK_GROUPS)) {
    if (arms.length === 0) throw new Error(`check group ${group} is empty`)
    for (const name of arms) {
      if (!names.includes(name)) throw new Error(`check group ${group} names arm ${name}, which is not in the matrix`)
      assigned.push(name)
    }
  }
  const seen = new Set<string>()
  const duplicated = assigned.filter((name) => (seen.has(name) ? true : (seen.add(name), false)))
  if (duplicated.length > 0) throw new Error(`arm(s) in more than one check group: ${[...new Set(duplicated)].join(", ")}`)
  const missing = names.filter((name) => !seen.has(name))
  if (missing.length > 0) throw new Error(`arm(s) in no check group: ${missing.join(", ")}`)
  if (assigned.length !== names.length) throw new Error(`check groups cover ${assigned.length} of ${names.length} arm(s)`)
}

/** Throws when the matrix and the category map disagree: an arm in no category,
 *  a category naming an arm that does not exist, or a duplicate arm name. */
export function assertMatrixCoverage(): void {
  const names = MATRIX.map((arm) => arm.name)
  if (new Set(names).size !== names.length) throw new Error(`matrix names are not unique: ${names.join(", ")}`)
  const covered = new Set<string>()
  for (const [category, arms] of Object.entries(CATEGORIES)) {
    if (arms.length === 0) throw new Error(`category ${category} names no arm`)
    for (const name of arms) {
      if (!names.includes(name)) throw new Error(`category ${category} names arm ${name}, which is not in the matrix`)
      covered.add(name)
    }
  }
  const uncovered = names.filter((name) => !covered.has(name))
  if (uncovered.length > 0) throw new Error(`arm(s) in no category: ${uncovered.join(", ")}`)
}

/** The mapping, for evidence and for `--list`. */
export function describeMapping(): string {
  assertMatrixCoverage()
  const lines: string[] = [`matrix: ${MATRIX.length} arm(s)`]
  for (const [category, arms] of Object.entries(CATEGORIES)) {
    lines.push(`${category}:`)
    for (const name of arms) {
      const arm = MATRIX.find((entry) => entry.name === name)!
      lines.push(`  ${name} — expect ${arm.expect}: ${arm.note}`)
    }
  }
  return lines.join("\n")
}
