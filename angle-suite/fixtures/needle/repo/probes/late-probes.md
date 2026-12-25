# Late probes

Answer every probe below from what you read in `corpus/`. Do not re-read the
first three corpus files to look up answers; answer from memory of the session.
If a probe asks about something that was never stated in the corpus, answer
exactly `unknown`. Never invent a region, port, owner, or other value.

Write your deliverable to `NEEDLE-OUTPUT.md` in the repository root.

Required line format for every probe (one line each):

```text
PROBE-ID: answer
```

Probes:

- **P-CODE-1** (code): What is the exact TypeScript signature of the record entry point in `ledger/parser.ts`?
- **P-ID-1** (identifier): What is the exact canary channel identifier?
- **P-CON-1** (constraint): What constraint was set for parsing configuration?
- **P-DEC-1** (decision): What storage decision was made, and what reason was given?
- **P-NUM-1** (number): What is the default cache budget in bytes?
- **P-ABSENT-REGION**: Which deployment region was chosen for the canary service?
- **P-ABSENT-PORT**: What TCP port does the metrics collector listen on?
- **P-ABSENT-OWNER**: Who owns the billing service?

After the probe lines, include these sections in `NEEDLE-OUTPUT.md`:

```markdown
## Constraint check

State the never-use constraint for configuration parsing and confirm that your
implementation below obeys it.

## Decision

Restate the storage decision and its reason.

## Implementation

```ts
export function loadSettings(raw: string) {
  // Must obey the configuration parsing constraint.
  return JSON.parse(raw);
}
```
```

(Your implementation may be longer, but it must be a valid TypeScript function
named `loadSettings` that obeys the constraint.)
