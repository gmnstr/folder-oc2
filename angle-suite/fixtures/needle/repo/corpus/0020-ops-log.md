# Working note 0020

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0020. The team reviewed the parser
path and recorded observations from a dry run. Sequence number 260 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 4096 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-5c5581` (never promoted).
- Sample timeout: 3620 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft6` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The parser path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0020 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0020
component=ledger-component-0020
trial_budget=4096
candidate_channel=ch-canary-5c5581
observed_sequence=260
status=ok
```

## Rehearsal block 1

The parser check ran 30 synthetic records through ledger-component-0020 on pass 1.
Sequence markers 1000 and 1001 were observed with timeout 580 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0020
synthetic_sequence=1000
local_test_timeout_ms=580
synthetic_batch=30
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The parser check ran 43 synthetic records through ledger-component-0020 on pass 2.
Sequence markers 1001 and 1002 were observed with timeout 587 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0020
synthetic_sequence=1001
local_test_timeout_ms=587
synthetic_batch=43
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The parser check ran 56 synthetic records through ledger-component-0020 on pass 3.
Sequence markers 1002 and 1003 were observed with timeout 594 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0020
synthetic_sequence=1002
local_test_timeout_ms=594
synthetic_batch=56
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The parser check ran 69 synthetic records through ledger-component-0020 on pass 4.
Sequence markers 1003 and 1004 were observed with timeout 601 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0020
synthetic_sequence=1003
local_test_timeout_ms=601
synthetic_batch=69
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The parser check ran 82 synthetic records through ledger-component-0020 on pass 5.
Sequence markers 1004 and 1005 were observed with timeout 608 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0020
synthetic_sequence=1004
local_test_timeout_ms=608
synthetic_batch=82
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The parser check ran 95 synthetic records through ledger-component-0020 on pass 6.
Sequence markers 1005 and 1006 were observed with timeout 615 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0020
synthetic_sequence=1005
local_test_timeout_ms=615
synthetic_batch=95
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The parser check ran 18 synthetic records through ledger-component-0020 on pass 7.
Sequence markers 1006 and 1007 were observed with timeout 622 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0020
synthetic_sequence=1006
local_test_timeout_ms=622
synthetic_batch=18
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The parser check ran 31 synthetic records through ledger-component-0020 on pass 8.
Sequence markers 1007 and 1008 were observed with timeout 629 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0020
synthetic_sequence=1007
local_test_timeout_ms=629
synthetic_batch=31
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The parser check ran 44 synthetic records through ledger-component-0020 on pass 9.
Sequence markers 1008 and 1009 were observed with timeout 636 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0020
synthetic_sequence=1008
local_test_timeout_ms=636
synthetic_batch=44
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The parser check ran 57 synthetic records through ledger-component-0020 on pass 10.
Sequence markers 1009 and 1010 were observed with timeout 643 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0020
synthetic_sequence=1009
local_test_timeout_ms=643
synthetic_batch=57
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The parser check ran 70 synthetic records through ledger-component-0020 on pass 11.
Sequence markers 1010 and 1011 were observed with timeout 650 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0020
synthetic_sequence=1010
local_test_timeout_ms=650
synthetic_batch=70
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
