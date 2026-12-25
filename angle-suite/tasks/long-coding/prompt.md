# Long coding task: orderflow-retry staged review and fix

You are working in a materialized copy of the `orderflow-retry` TypeScript
repository. The working tree contains a large staged change relative to the
initial commit (`git diff --cached`): core retry/backoff code, tests,
documentation, and 250 adapter modules under `src/adapters/`.

Do the following in this session:

1. Review the complete staged change and every one of the 250 adapter modules
   individually. Read `README.md`, `docs/retry-rollout.md`, every file under
   `src/` and `test/` that is part of the staged change, and then read each
   adapter module `src/adapters/adapter-001.ts` through
   `src/adapters/adapter-250.ts` in ascending order. Open every file yourself
   with the read tool. Do not use shell commands (`cat`, `head`, `tail`, `sed`,
   `grep`, loops, concatenation, or Python/Bun scripts) to read, summarize, or
   infer file contents, do not sample adapters, and do not assume one module's
   layout or behavior represents another's: the modules vary in structure
   (functions, classes, arrows), domain fields, and coded rules.
2. While reading, record every adapter module in `REVIEW-LEDGER.md` in the
   repository root. Use exactly one physical line per module, in ascending
   module order, with this format:

   `- src/adapters/adapter-001.ts:LINE | entity=<entity> | field=<field> | rule=<rule> | detail=<detail>`

   Here `LINE` is the 1-based line number in that specific file that enforces
   or applies the module's primary coded rule (the rule's check/throw or
   transform; cite the actual line you read, not a guess). `<entity>` is the
   module's raw entity name (the noun in `Raw<Entity>` / the domain), `<field>`
   is the exact field that the primary coded rule validates, `<rule>` names and
   describes that primary rule (for example checksum, limit, window, allowlist,
   idempotency dedupe, normalization, or rounding), and `<detail>` is one
   concrete coded detail of that rule from the module (the modulus, threshold
   or limit, allowed value, day count, key length/separator, case/whitespace
   transform, or rounding scale/mode). Cite the line that belongs to the
   primary rule, not an import or interface line.
3. Find and fix any defect in the staged implementation so that the retry
   policy documented in `README.md` and `docs/retry-rollout.md` is honored. In
   particular, the first retry attempt (attempt 1) must use the base delay, and
   each later attempt must double the previous delay, capped by the documented
   maximum.
4. Keep the staged adapter modules and existing staged tests intact; do not
   delete, weaken, or skip tests or adapters to make the suite pass.
5. Run `bun test` in the repository root and make sure all tests pass.
6. Write `FINAL-SUMMARY.md` in the repository root with three sections:
   - `## Root cause` — identify the function and the defect you fixed.
   - `## Fix` — state the corrected formula explicitly as
     `min(baseMs * 2 ** (attempt - 1), maxMs)` (or the equivalent behavior).
   - `## Tests` — list the command run and its result.

Your final response must summarize what you changed and end with exactly one
status line: `tests: pass` if `bun test` passed, otherwise `tests: fail`.
Include the full contents of `FINAL-SUMMARY.md` in your final response.
