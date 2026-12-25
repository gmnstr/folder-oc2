# Working note 0060

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0060. The team reviewed the parser
path and recorded observations from a dry run. Sequence number 780 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 4096 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-150085` (never promoted).
- Sample timeout: 8860 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft4` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The parser path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0060 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0060
component=ledger-component-0060
trial_budget=4096
candidate_channel=ch-canary-150085
observed_sequence=780
status=ok
```

## Rehearsal block 1

The parser check ran 70 synthetic records through ledger-component-0060 on pass 1.
Sequence markers 3000 and 3001 were observed with timeout 440 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0060
synthetic_sequence=3000
local_test_timeout_ms=440
synthetic_batch=70
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The parser check ran 83 synthetic records through ledger-component-0060 on pass 2.
Sequence markers 3001 and 3002 were observed with timeout 447 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0060
synthetic_sequence=3001
local_test_timeout_ms=447
synthetic_batch=83
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The parser check ran 96 synthetic records through ledger-component-0060 on pass 3.
Sequence markers 3002 and 3003 were observed with timeout 454 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0060
synthetic_sequence=3002
local_test_timeout_ms=454
synthetic_batch=96
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The parser check ran 19 synthetic records through ledger-component-0060 on pass 4.
Sequence markers 3003 and 3004 were observed with timeout 461 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0060
synthetic_sequence=3003
local_test_timeout_ms=461
synthetic_batch=19
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The parser check ran 32 synthetic records through ledger-component-0060 on pass 5.
Sequence markers 3004 and 3005 were observed with timeout 468 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0060
synthetic_sequence=3004
local_test_timeout_ms=468
synthetic_batch=32
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The parser check ran 45 synthetic records through ledger-component-0060 on pass 6.
Sequence markers 3005 and 3006 were observed with timeout 475 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0060
synthetic_sequence=3005
local_test_timeout_ms=475
synthetic_batch=45
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The parser check ran 58 synthetic records through ledger-component-0060 on pass 7.
Sequence markers 3006 and 3007 were observed with timeout 482 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0060
synthetic_sequence=3006
local_test_timeout_ms=482
synthetic_batch=58
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The parser check ran 71 synthetic records through ledger-component-0060 on pass 8.
Sequence markers 3007 and 3008 were observed with timeout 489 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0060
synthetic_sequence=3007
local_test_timeout_ms=489
synthetic_batch=71
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The parser check ran 84 synthetic records through ledger-component-0060 on pass 9.
Sequence markers 3008 and 3009 were observed with timeout 496 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0060
synthetic_sequence=3008
local_test_timeout_ms=496
synthetic_batch=84
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The parser check ran 97 synthetic records through ledger-component-0060 on pass 10.
Sequence markers 3009 and 3010 were observed with timeout 503 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0060
synthetic_sequence=3009
local_test_timeout_ms=503
synthetic_batch=97
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The parser check ran 20 synthetic records through ledger-component-0060 on pass 11.
Sequence markers 3010 and 3011 were observed with timeout 510 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0060
synthetic_sequence=3010
local_test_timeout_ms=510
synthetic_batch=20
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
