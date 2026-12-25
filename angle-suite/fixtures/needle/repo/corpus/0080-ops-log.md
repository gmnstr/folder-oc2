# Working note 0080

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0080. The team reviewed the parser
path and recorded observations from a dry run. Sequence number 1040 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 4096 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-715607` (never promoted).
- Sample timeout: 3480 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft3` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The parser path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0080 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0080
component=ledger-component-0080
trial_budget=4096
candidate_channel=ch-canary-715607
observed_sequence=1040
status=ok
```

## Rehearsal block 1

The parser check ran 90 synthetic records through ledger-component-0080 on pass 1.
Sequence markers 4000 and 4001 were observed with timeout 820 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0080
synthetic_sequence=4000
local_test_timeout_ms=820
synthetic_batch=90
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The parser check ran 13 synthetic records through ledger-component-0080 on pass 2.
Sequence markers 4001 and 4002 were observed with timeout 827 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0080
synthetic_sequence=4001
local_test_timeout_ms=827
synthetic_batch=13
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The parser check ran 26 synthetic records through ledger-component-0080 on pass 3.
Sequence markers 4002 and 4003 were observed with timeout 834 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0080
synthetic_sequence=4002
local_test_timeout_ms=834
synthetic_batch=26
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The parser check ran 39 synthetic records through ledger-component-0080 on pass 4.
Sequence markers 4003 and 4004 were observed with timeout 841 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0080
synthetic_sequence=4003
local_test_timeout_ms=841
synthetic_batch=39
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The parser check ran 52 synthetic records through ledger-component-0080 on pass 5.
Sequence markers 4004 and 4005 were observed with timeout 848 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0080
synthetic_sequence=4004
local_test_timeout_ms=848
synthetic_batch=52
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The parser check ran 65 synthetic records through ledger-component-0080 on pass 6.
Sequence markers 4005 and 4006 were observed with timeout 855 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0080
synthetic_sequence=4005
local_test_timeout_ms=855
synthetic_batch=65
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The parser check ran 78 synthetic records through ledger-component-0080 on pass 7.
Sequence markers 4006 and 4007 were observed with timeout 862 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0080
synthetic_sequence=4006
local_test_timeout_ms=862
synthetic_batch=78
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The parser check ran 91 synthetic records through ledger-component-0080 on pass 8.
Sequence markers 4007 and 4008 were observed with timeout 869 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0080
synthetic_sequence=4007
local_test_timeout_ms=869
synthetic_batch=91
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The parser check ran 14 synthetic records through ledger-component-0080 on pass 9.
Sequence markers 4008 and 4009 were observed with timeout 876 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0080
synthetic_sequence=4008
local_test_timeout_ms=876
synthetic_batch=14
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The parser check ran 27 synthetic records through ledger-component-0080 on pass 10.
Sequence markers 4009 and 4010 were observed with timeout 883 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0080
synthetic_sequence=4009
local_test_timeout_ms=883
synthetic_batch=27
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The parser check ran 40 synthetic records through ledger-component-0080 on pass 11.
Sequence markers 4010 and 4011 were observed with timeout 890 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0080
synthetic_sequence=4010
local_test_timeout_ms=890
synthetic_batch=40
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
