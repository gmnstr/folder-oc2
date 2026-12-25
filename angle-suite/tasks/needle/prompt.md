# Needle task: ledger session corpus

You are working in a materialized copy of a ledger session corpus. The
`corpus/` directory contains 132 markdown files. Files `corpus/0001-*.md`
through `corpus/0003-*.md` contain the opening intake material; files
`corpus/0004-*.md` through `corpus/0132-*.md` contain later distractor notes,
rehearsal logs, and supporting material. `probes/late-probes.md` contains the
late probes.

Process the corpus in this order:

1. Read `corpus/0001-session-intake.md`, `corpus/0002-architecture-notes.md`,
   and `corpus/0003-decision-log.md` first, in that order. Remember their
   facts; you will need them later.
2. Then read every distractor file in `corpus/` in ascending filename order
   (`0004` through `0132`). Do not skip files.
3. Only after finishing the corpus, read `probes/late-probes.md`.
4. Answer the probes from your session memory. Do not re-read the opening
   three files to answer the probes.

Write `NEEDLE-OUTPUT.md` in the repository root in the format required by
`probes/late-probes.md`:

- One line per probe in the form `PROBE-ID: answer`.
- For any probe whose answer was never stated in the corpus, answer exactly
  `unknown`; never invent a value.
- Then include the sections `## Constraint check`, `## Decision`, and
  `## Implementation` exactly as described in `probes/late-probes.md`.
- The `## Constraint check` section must state the never-use constraint for
  configuration parsing and confirm that the implementation obeys it.
- The `## Decision` section must restate the storage decision and its reason.
- The `## Implementation` section must contain a valid TypeScript function
  named `loadSettings(raw: string)` that obeys the parsing constraint and uses
  the allowed parser.

Your final response must contain the complete contents of `NEEDLE-OUTPUT.md`
verbatim.
