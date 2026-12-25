# Working note 0130

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0130. The team reviewed the parser
path and recorded observations from a dry run. Sequence number 1690 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 2048 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-582bcb` (never promoted).
- Sample timeout: 2030 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft4` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The parser path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0130 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0130
component=ledger-component-0130
trial_budget=2048
candidate_channel=ch-canary-582bcb
observed_sequence=1690
status=ok
```

## Rehearsal block 1

The parser check ran 50 synthetic records through ledger-component-0130 on pass 1.
Sequence markers 6500 and 6501 were observed with timeout 870 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0130
synthetic_sequence=6500
local_test_timeout_ms=870
synthetic_batch=50
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The parser check ran 63 synthetic records through ledger-component-0130 on pass 2.
Sequence markers 6501 and 6502 were observed with timeout 877 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0130
synthetic_sequence=6501
local_test_timeout_ms=877
synthetic_batch=63
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The parser check ran 76 synthetic records through ledger-component-0130 on pass 3.
Sequence markers 6502 and 6503 were observed with timeout 884 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0130
synthetic_sequence=6502
local_test_timeout_ms=884
synthetic_batch=76
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The parser check ran 89 synthetic records through ledger-component-0130 on pass 4.
Sequence markers 6503 and 6504 were observed with timeout 891 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0130
synthetic_sequence=6503
local_test_timeout_ms=891
synthetic_batch=89
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The parser check ran 12 synthetic records through ledger-component-0130 on pass 5.
Sequence markers 6504 and 6505 were observed with timeout 898 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0130
synthetic_sequence=6504
local_test_timeout_ms=898
synthetic_batch=12
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The parser check ran 25 synthetic records through ledger-component-0130 on pass 6.
Sequence markers 6505 and 6506 were observed with timeout 905 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0130
synthetic_sequence=6505
local_test_timeout_ms=905
synthetic_batch=25
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The parser check ran 38 synthetic records through ledger-component-0130 on pass 7.
Sequence markers 6506 and 6507 were observed with timeout 912 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0130
synthetic_sequence=6506
local_test_timeout_ms=912
synthetic_batch=38
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The parser check ran 51 synthetic records through ledger-component-0130 on pass 8.
Sequence markers 6507 and 6508 were observed with timeout 919 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0130
synthetic_sequence=6507
local_test_timeout_ms=919
synthetic_batch=51
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The parser check ran 64 synthetic records through ledger-component-0130 on pass 9.
Sequence markers 6508 and 6509 were observed with timeout 926 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0130
synthetic_sequence=6508
local_test_timeout_ms=926
synthetic_batch=64
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The parser check ran 77 synthetic records through ledger-component-0130 on pass 10.
Sequence markers 6509 and 6510 were observed with timeout 933 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0130
synthetic_sequence=6509
local_test_timeout_ms=933
synthetic_batch=77
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The parser check ran 90 synthetic records through ledger-component-0130 on pass 11.
Sequence markers 6510 and 6511 were observed with timeout 940 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0130
synthetic_sequence=6510
local_test_timeout_ms=940
synthetic_batch=90
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
