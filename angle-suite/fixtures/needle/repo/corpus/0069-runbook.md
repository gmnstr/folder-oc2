# Working note 0069

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0069. The team reviewed the compactor
path and recorded observations from a dry run. Sequence number 897 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 8192 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-a4f3cc` (never promoted).
- Sample timeout: 2039 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft6` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The compactor path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0069 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0069
component=ledger-component-0069
trial_budget=8192
candidate_channel=ch-canary-a4f3cc
observed_sequence=897
status=ok
```

## Rehearsal block 1

The compactor check ran 79 synthetic records through ledger-component-0069 on pass 1.
Sequence markers 3450 and 3451 were observed with timeout 611 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0069
synthetic_sequence=3450
local_test_timeout_ms=611
synthetic_batch=79
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The compactor check ran 92 synthetic records through ledger-component-0069 on pass 2.
Sequence markers 3451 and 3452 were observed with timeout 618 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0069
synthetic_sequence=3451
local_test_timeout_ms=618
synthetic_batch=92
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The compactor check ran 15 synthetic records through ledger-component-0069 on pass 3.
Sequence markers 3452 and 3453 were observed with timeout 625 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0069
synthetic_sequence=3452
local_test_timeout_ms=625
synthetic_batch=15
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The compactor check ran 28 synthetic records through ledger-component-0069 on pass 4.
Sequence markers 3453 and 3454 were observed with timeout 632 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0069
synthetic_sequence=3453
local_test_timeout_ms=632
synthetic_batch=28
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The compactor check ran 41 synthetic records through ledger-component-0069 on pass 5.
Sequence markers 3454 and 3455 were observed with timeout 639 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0069
synthetic_sequence=3454
local_test_timeout_ms=639
synthetic_batch=41
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The compactor check ran 54 synthetic records through ledger-component-0069 on pass 6.
Sequence markers 3455 and 3456 were observed with timeout 646 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0069
synthetic_sequence=3455
local_test_timeout_ms=646
synthetic_batch=54
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The compactor check ran 67 synthetic records through ledger-component-0069 on pass 7.
Sequence markers 3456 and 3457 were observed with timeout 653 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0069
synthetic_sequence=3456
local_test_timeout_ms=653
synthetic_batch=67
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The compactor check ran 80 synthetic records through ledger-component-0069 on pass 8.
Sequence markers 3457 and 3458 were observed with timeout 660 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0069
synthetic_sequence=3457
local_test_timeout_ms=660
synthetic_batch=80
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The compactor check ran 93 synthetic records through ledger-component-0069 on pass 9.
Sequence markers 3458 and 3459 were observed with timeout 667 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0069
synthetic_sequence=3458
local_test_timeout_ms=667
synthetic_batch=93
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The compactor check ran 16 synthetic records through ledger-component-0069 on pass 10.
Sequence markers 3459 and 3460 were observed with timeout 674 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0069
synthetic_sequence=3459
local_test_timeout_ms=674
synthetic_batch=16
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The compactor check ran 29 synthetic records through ledger-component-0069 on pass 11.
Sequence markers 3460 and 3461 were observed with timeout 681 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0069
synthetic_sequence=3460
local_test_timeout_ms=681
synthetic_batch=29
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
