# Working note 0108

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0108. The team reviewed the scheduler
path and recorded observations from a dry run. Sequence number 1404 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 4096 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-bf6756` (never promoted).
- Sample timeout: 7148 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft3` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The scheduler path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0108 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0108
component=ledger-component-0108
trial_budget=4096
candidate_channel=ch-canary-bf6756
observed_sequence=1404
status=ok
```

## Rehearsal block 1

The scheduler check ran 28 synthetic records through ledger-component-0108 on pass 1.
Sequence markers 5400 and 5401 were observed with timeout 452 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0108
synthetic_sequence=5400
local_test_timeout_ms=452
synthetic_batch=28
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The scheduler check ran 41 synthetic records through ledger-component-0108 on pass 2.
Sequence markers 5401 and 5402 were observed with timeout 459 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0108
synthetic_sequence=5401
local_test_timeout_ms=459
synthetic_batch=41
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The scheduler check ran 54 synthetic records through ledger-component-0108 on pass 3.
Sequence markers 5402 and 5403 were observed with timeout 466 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0108
synthetic_sequence=5402
local_test_timeout_ms=466
synthetic_batch=54
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The scheduler check ran 67 synthetic records through ledger-component-0108 on pass 4.
Sequence markers 5403 and 5404 were observed with timeout 473 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0108
synthetic_sequence=5403
local_test_timeout_ms=473
synthetic_batch=67
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The scheduler check ran 80 synthetic records through ledger-component-0108 on pass 5.
Sequence markers 5404 and 5405 were observed with timeout 480 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0108
synthetic_sequence=5404
local_test_timeout_ms=480
synthetic_batch=80
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The scheduler check ran 93 synthetic records through ledger-component-0108 on pass 6.
Sequence markers 5405 and 5406 were observed with timeout 487 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0108
synthetic_sequence=5405
local_test_timeout_ms=487
synthetic_batch=93
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The scheduler check ran 16 synthetic records through ledger-component-0108 on pass 7.
Sequence markers 5406 and 5407 were observed with timeout 494 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0108
synthetic_sequence=5406
local_test_timeout_ms=494
synthetic_batch=16
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The scheduler check ran 29 synthetic records through ledger-component-0108 on pass 8.
Sequence markers 5407 and 5408 were observed with timeout 501 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0108
synthetic_sequence=5407
local_test_timeout_ms=501
synthetic_batch=29
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The scheduler check ran 42 synthetic records through ledger-component-0108 on pass 9.
Sequence markers 5408 and 5409 were observed with timeout 508 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0108
synthetic_sequence=5408
local_test_timeout_ms=508
synthetic_batch=42
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The scheduler check ran 55 synthetic records through ledger-component-0108 on pass 10.
Sequence markers 5409 and 5410 were observed with timeout 515 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0108
synthetic_sequence=5409
local_test_timeout_ms=515
synthetic_batch=55
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The scheduler check ran 68 synthetic records through ledger-component-0108 on pass 11.
Sequence markers 5410 and 5411 were observed with timeout 522 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0108
synthetic_sequence=5410
local_test_timeout_ms=522
synthetic_batch=68
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
