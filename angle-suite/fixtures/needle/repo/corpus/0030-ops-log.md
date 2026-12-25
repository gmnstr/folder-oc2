# Working note 0030

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0030. The team reviewed the parser
path and recorded observations from a dry run. Sequence number 390 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 2048 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-8a8042` (never promoted).
- Sample timeout: 4930 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft2` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The parser path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0030 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0030
component=ledger-component-0030
trial_budget=2048
candidate_channel=ch-canary-8a8042
observed_sequence=390
status=ok
```

## Rehearsal block 1

The parser check ran 40 synthetic records through ledger-component-0030 on pass 1.
Sequence markers 1500 and 1501 were observed with timeout 770 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0030
synthetic_sequence=1500
local_test_timeout_ms=770
synthetic_batch=40
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The parser check ran 53 synthetic records through ledger-component-0030 on pass 2.
Sequence markers 1501 and 1502 were observed with timeout 777 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0030
synthetic_sequence=1501
local_test_timeout_ms=777
synthetic_batch=53
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The parser check ran 66 synthetic records through ledger-component-0030 on pass 3.
Sequence markers 1502 and 1503 were observed with timeout 784 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0030
synthetic_sequence=1502
local_test_timeout_ms=784
synthetic_batch=66
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The parser check ran 79 synthetic records through ledger-component-0030 on pass 4.
Sequence markers 1503 and 1504 were observed with timeout 791 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0030
synthetic_sequence=1503
local_test_timeout_ms=791
synthetic_batch=79
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The parser check ran 92 synthetic records through ledger-component-0030 on pass 5.
Sequence markers 1504 and 1505 were observed with timeout 798 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0030
synthetic_sequence=1504
local_test_timeout_ms=798
synthetic_batch=92
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The parser check ran 15 synthetic records through ledger-component-0030 on pass 6.
Sequence markers 1505 and 1506 were observed with timeout 805 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0030
synthetic_sequence=1505
local_test_timeout_ms=805
synthetic_batch=15
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The parser check ran 28 synthetic records through ledger-component-0030 on pass 7.
Sequence markers 1506 and 1507 were observed with timeout 812 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0030
synthetic_sequence=1506
local_test_timeout_ms=812
synthetic_batch=28
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The parser check ran 41 synthetic records through ledger-component-0030 on pass 8.
Sequence markers 1507 and 1508 were observed with timeout 819 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0030
synthetic_sequence=1507
local_test_timeout_ms=819
synthetic_batch=41
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The parser check ran 54 synthetic records through ledger-component-0030 on pass 9.
Sequence markers 1508 and 1509 were observed with timeout 826 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0030
synthetic_sequence=1508
local_test_timeout_ms=826
synthetic_batch=54
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The parser check ran 67 synthetic records through ledger-component-0030 on pass 10.
Sequence markers 1509 and 1510 were observed with timeout 833 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0030
synthetic_sequence=1509
local_test_timeout_ms=833
synthetic_batch=67
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The parser check ran 80 synthetic records through ledger-component-0030 on pass 11.
Sequence markers 1510 and 1511 were observed with timeout 840 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0030
synthetic_sequence=1510
local_test_timeout_ms=840
synthetic_batch=80
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
