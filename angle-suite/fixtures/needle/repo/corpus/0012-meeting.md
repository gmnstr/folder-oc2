# Working note 0012

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0012. The team reviewed the cache
path and recorded observations from a dry run. Sequence number 156 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 4096 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-6a99b4` (never promoted).
- Sample timeout: 2572 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft5` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The cache path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0012 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0012
component=ledger-component-0012
trial_budget=4096
candidate_channel=ch-canary-6a99b4
observed_sequence=156
status=ok
```

## Rehearsal block 1

The cache check ran 22 synthetic records through ledger-component-0012 on pass 1.
Sequence markers 600 and 601 were observed with timeout 428 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0012
synthetic_sequence=600
local_test_timeout_ms=428
synthetic_batch=22
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The cache check ran 35 synthetic records through ledger-component-0012 on pass 2.
Sequence markers 601 and 602 were observed with timeout 435 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0012
synthetic_sequence=601
local_test_timeout_ms=435
synthetic_batch=35
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The cache check ran 48 synthetic records through ledger-component-0012 on pass 3.
Sequence markers 602 and 603 were observed with timeout 442 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0012
synthetic_sequence=602
local_test_timeout_ms=442
synthetic_batch=48
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The cache check ran 61 synthetic records through ledger-component-0012 on pass 4.
Sequence markers 603 and 604 were observed with timeout 449 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0012
synthetic_sequence=603
local_test_timeout_ms=449
synthetic_batch=61
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The cache check ran 74 synthetic records through ledger-component-0012 on pass 5.
Sequence markers 604 and 605 were observed with timeout 456 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0012
synthetic_sequence=604
local_test_timeout_ms=456
synthetic_batch=74
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The cache check ran 87 synthetic records through ledger-component-0012 on pass 6.
Sequence markers 605 and 606 were observed with timeout 463 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0012
synthetic_sequence=605
local_test_timeout_ms=463
synthetic_batch=87
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The cache check ran 10 synthetic records through ledger-component-0012 on pass 7.
Sequence markers 606 and 607 were observed with timeout 470 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0012
synthetic_sequence=606
local_test_timeout_ms=470
synthetic_batch=10
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The cache check ran 23 synthetic records through ledger-component-0012 on pass 8.
Sequence markers 607 and 608 were observed with timeout 477 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0012
synthetic_sequence=607
local_test_timeout_ms=477
synthetic_batch=23
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The cache check ran 36 synthetic records through ledger-component-0012 on pass 9.
Sequence markers 608 and 609 were observed with timeout 484 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0012
synthetic_sequence=608
local_test_timeout_ms=484
synthetic_batch=36
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The cache check ran 49 synthetic records through ledger-component-0012 on pass 10.
Sequence markers 609 and 610 were observed with timeout 491 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0012
synthetic_sequence=609
local_test_timeout_ms=491
synthetic_batch=49
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The cache check ran 62 synthetic records through ledger-component-0012 on pass 11.
Sequence markers 610 and 611 were observed with timeout 498 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0012
synthetic_sequence=610
local_test_timeout_ms=498
synthetic_batch=62
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
