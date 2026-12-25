# Working note 0013

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0013. The team reviewed the scheduler
path and recorded observations from a dry run. Sequence number 169 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 8192 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-8d12df` (never promoted).
- Sample timeout: 2703 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft6` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The scheduler path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0013 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0013
component=ledger-component-0013
trial_budget=8192
candidate_channel=ch-canary-8d12df
observed_sequence=169
status=ok
```

## Rehearsal block 1

The scheduler check ran 23 synthetic records through ledger-component-0013 on pass 1.
Sequence markers 650 and 651 were observed with timeout 447 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0013
synthetic_sequence=650
local_test_timeout_ms=447
synthetic_batch=23
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The scheduler check ran 36 synthetic records through ledger-component-0013 on pass 2.
Sequence markers 651 and 652 were observed with timeout 454 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0013
synthetic_sequence=651
local_test_timeout_ms=454
synthetic_batch=36
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The scheduler check ran 49 synthetic records through ledger-component-0013 on pass 3.
Sequence markers 652 and 653 were observed with timeout 461 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0013
synthetic_sequence=652
local_test_timeout_ms=461
synthetic_batch=49
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The scheduler check ran 62 synthetic records through ledger-component-0013 on pass 4.
Sequence markers 653 and 654 were observed with timeout 468 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0013
synthetic_sequence=653
local_test_timeout_ms=468
synthetic_batch=62
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The scheduler check ran 75 synthetic records through ledger-component-0013 on pass 5.
Sequence markers 654 and 655 were observed with timeout 475 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0013
synthetic_sequence=654
local_test_timeout_ms=475
synthetic_batch=75
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The scheduler check ran 88 synthetic records through ledger-component-0013 on pass 6.
Sequence markers 655 and 656 were observed with timeout 482 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0013
synthetic_sequence=655
local_test_timeout_ms=482
synthetic_batch=88
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The scheduler check ran 11 synthetic records through ledger-component-0013 on pass 7.
Sequence markers 656 and 657 were observed with timeout 489 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0013
synthetic_sequence=656
local_test_timeout_ms=489
synthetic_batch=11
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The scheduler check ran 24 synthetic records through ledger-component-0013 on pass 8.
Sequence markers 657 and 658 were observed with timeout 496 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0013
synthetic_sequence=657
local_test_timeout_ms=496
synthetic_batch=24
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The scheduler check ran 37 synthetic records through ledger-component-0013 on pass 9.
Sequence markers 658 and 659 were observed with timeout 503 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0013
synthetic_sequence=658
local_test_timeout_ms=503
synthetic_batch=37
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The scheduler check ran 50 synthetic records through ledger-component-0013 on pass 10.
Sequence markers 659 and 660 were observed with timeout 510 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0013
synthetic_sequence=659
local_test_timeout_ms=510
synthetic_batch=50
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The scheduler check ran 63 synthetic records through ledger-component-0013 on pass 11.
Sequence markers 660 and 661 were observed with timeout 517 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0013
synthetic_sequence=660
local_test_timeout_ms=517
synthetic_batch=63
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
