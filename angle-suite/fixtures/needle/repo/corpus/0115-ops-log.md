# Working note 0115

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0115. The team reviewed the parser
path and recorded observations from a dry run. Sequence number 1495 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 12288 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-12ebaa` (never promoted).
- Sample timeout: 8065 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft3` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The parser path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0115 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0115
component=ledger-component-0115
trial_budget=12288
candidate_channel=ch-canary-12ebaa
observed_sequence=1495
status=ok
```

## Rehearsal block 1

The parser check ran 35 synthetic records through ledger-component-0115 on pass 1.
Sequence markers 5750 and 5751 were observed with timeout 585 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0115
synthetic_sequence=5750
local_test_timeout_ms=585
synthetic_batch=35
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The parser check ran 48 synthetic records through ledger-component-0115 on pass 2.
Sequence markers 5751 and 5752 were observed with timeout 592 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0115
synthetic_sequence=5751
local_test_timeout_ms=592
synthetic_batch=48
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The parser check ran 61 synthetic records through ledger-component-0115 on pass 3.
Sequence markers 5752 and 5753 were observed with timeout 599 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0115
synthetic_sequence=5752
local_test_timeout_ms=599
synthetic_batch=61
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The parser check ran 74 synthetic records through ledger-component-0115 on pass 4.
Sequence markers 5753 and 5754 were observed with timeout 606 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0115
synthetic_sequence=5753
local_test_timeout_ms=606
synthetic_batch=74
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The parser check ran 87 synthetic records through ledger-component-0115 on pass 5.
Sequence markers 5754 and 5755 were observed with timeout 613 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0115
synthetic_sequence=5754
local_test_timeout_ms=613
synthetic_batch=87
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The parser check ran 10 synthetic records through ledger-component-0115 on pass 6.
Sequence markers 5755 and 5756 were observed with timeout 620 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0115
synthetic_sequence=5755
local_test_timeout_ms=620
synthetic_batch=10
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The parser check ran 23 synthetic records through ledger-component-0115 on pass 7.
Sequence markers 5756 and 5757 were observed with timeout 627 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0115
synthetic_sequence=5756
local_test_timeout_ms=627
synthetic_batch=23
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The parser check ran 36 synthetic records through ledger-component-0115 on pass 8.
Sequence markers 5757 and 5758 were observed with timeout 634 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0115
synthetic_sequence=5757
local_test_timeout_ms=634
synthetic_batch=36
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The parser check ran 49 synthetic records through ledger-component-0115 on pass 9.
Sequence markers 5758 and 5759 were observed with timeout 641 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0115
synthetic_sequence=5758
local_test_timeout_ms=641
synthetic_batch=49
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The parser check ran 62 synthetic records through ledger-component-0115 on pass 10.
Sequence markers 5759 and 5760 were observed with timeout 648 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0115
synthetic_sequence=5759
local_test_timeout_ms=648
synthetic_batch=62
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The parser check ran 75 synthetic records through ledger-component-0115 on pass 11.
Sequence markers 5760 and 5761 were observed with timeout 655 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0115
synthetic_sequence=5760
local_test_timeout_ms=655
synthetic_batch=75
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
