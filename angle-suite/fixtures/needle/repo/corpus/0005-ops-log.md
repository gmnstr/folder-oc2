# Working note 0005

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0005. The team reviewed the parser
path and recorded observations from a dry run. Sequence number 65 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 8192 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-171560` (never promoted).
- Sample timeout: 1655 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft5` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The parser path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0005 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0005
component=ledger-component-0005
trial_budget=8192
candidate_channel=ch-canary-171560
observed_sequence=65
status=ok
```

## Rehearsal block 1

The parser check ran 15 synthetic records through ledger-component-0005 on pass 1.
Sequence markers 250 and 251 were observed with timeout 295 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0005
synthetic_sequence=250
local_test_timeout_ms=295
synthetic_batch=15
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The parser check ran 28 synthetic records through ledger-component-0005 on pass 2.
Sequence markers 251 and 252 were observed with timeout 302 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0005
synthetic_sequence=251
local_test_timeout_ms=302
synthetic_batch=28
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The parser check ran 41 synthetic records through ledger-component-0005 on pass 3.
Sequence markers 252 and 253 were observed with timeout 309 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0005
synthetic_sequence=252
local_test_timeout_ms=309
synthetic_batch=41
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The parser check ran 54 synthetic records through ledger-component-0005 on pass 4.
Sequence markers 253 and 254 were observed with timeout 316 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0005
synthetic_sequence=253
local_test_timeout_ms=316
synthetic_batch=54
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The parser check ran 67 synthetic records through ledger-component-0005 on pass 5.
Sequence markers 254 and 255 were observed with timeout 323 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0005
synthetic_sequence=254
local_test_timeout_ms=323
synthetic_batch=67
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The parser check ran 80 synthetic records through ledger-component-0005 on pass 6.
Sequence markers 255 and 256 were observed with timeout 330 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0005
synthetic_sequence=255
local_test_timeout_ms=330
synthetic_batch=80
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The parser check ran 93 synthetic records through ledger-component-0005 on pass 7.
Sequence markers 256 and 257 were observed with timeout 337 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0005
synthetic_sequence=256
local_test_timeout_ms=337
synthetic_batch=93
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The parser check ran 16 synthetic records through ledger-component-0005 on pass 8.
Sequence markers 257 and 258 were observed with timeout 344 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0005
synthetic_sequence=257
local_test_timeout_ms=344
synthetic_batch=16
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The parser check ran 29 synthetic records through ledger-component-0005 on pass 9.
Sequence markers 258 and 259 were observed with timeout 351 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0005
synthetic_sequence=258
local_test_timeout_ms=351
synthetic_batch=29
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The parser check ran 42 synthetic records through ledger-component-0005 on pass 10.
Sequence markers 259 and 260 were observed with timeout 358 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0005
synthetic_sequence=259
local_test_timeout_ms=358
synthetic_batch=42
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The parser check ran 55 synthetic records through ledger-component-0005 on pass 11.
Sequence markers 260 and 261 were observed with timeout 365 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0005
synthetic_sequence=260
local_test_timeout_ms=365
synthetic_batch=55
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
