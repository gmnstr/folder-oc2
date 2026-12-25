# Working note 0120

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0120. The team reviewed the parser
path and recorded observations from a dry run. Sequence number 1560 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 4096 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-2a010a` (never promoted).
- Sample timeout: 8720 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft1` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The parser path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0120 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0120
component=ledger-component-0120
trial_budget=4096
candidate_channel=ch-canary-2a010a
observed_sequence=1560
status=ok
```

## Rehearsal block 1

The parser check ran 40 synthetic records through ledger-component-0120 on pass 1.
Sequence markers 6000 and 6001 were observed with timeout 680 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0120
synthetic_sequence=6000
local_test_timeout_ms=680
synthetic_batch=40
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The parser check ran 53 synthetic records through ledger-component-0120 on pass 2.
Sequence markers 6001 and 6002 were observed with timeout 687 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0120
synthetic_sequence=6001
local_test_timeout_ms=687
synthetic_batch=53
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The parser check ran 66 synthetic records through ledger-component-0120 on pass 3.
Sequence markers 6002 and 6003 were observed with timeout 694 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0120
synthetic_sequence=6002
local_test_timeout_ms=694
synthetic_batch=66
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The parser check ran 79 synthetic records through ledger-component-0120 on pass 4.
Sequence markers 6003 and 6004 were observed with timeout 701 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0120
synthetic_sequence=6003
local_test_timeout_ms=701
synthetic_batch=79
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The parser check ran 92 synthetic records through ledger-component-0120 on pass 5.
Sequence markers 6004 and 6005 were observed with timeout 708 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0120
synthetic_sequence=6004
local_test_timeout_ms=708
synthetic_batch=92
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The parser check ran 15 synthetic records through ledger-component-0120 on pass 6.
Sequence markers 6005 and 6006 were observed with timeout 715 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0120
synthetic_sequence=6005
local_test_timeout_ms=715
synthetic_batch=15
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The parser check ran 28 synthetic records through ledger-component-0120 on pass 7.
Sequence markers 6006 and 6007 were observed with timeout 722 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0120
synthetic_sequence=6006
local_test_timeout_ms=722
synthetic_batch=28
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The parser check ran 41 synthetic records through ledger-component-0120 on pass 8.
Sequence markers 6007 and 6008 were observed with timeout 729 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0120
synthetic_sequence=6007
local_test_timeout_ms=729
synthetic_batch=41
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The parser check ran 54 synthetic records through ledger-component-0120 on pass 9.
Sequence markers 6008 and 6009 were observed with timeout 736 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0120
synthetic_sequence=6008
local_test_timeout_ms=736
synthetic_batch=54
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The parser check ran 67 synthetic records through ledger-component-0120 on pass 10.
Sequence markers 6009 and 6010 were observed with timeout 743 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0120
synthetic_sequence=6009
local_test_timeout_ms=743
synthetic_batch=67
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The parser check ran 80 synthetic records through ledger-component-0120 on pass 11.
Sequence markers 6010 and 6011 were observed with timeout 750 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0120
synthetic_sequence=6010
local_test_timeout_ms=750
synthetic_batch=80
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
