# Working note 0070

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0070. The team reviewed the parser
path and recorded observations from a dry run. Sequence number 910 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 2048 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-432b46` (never promoted).
- Sample timeout: 2170 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft0` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The parser path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0070 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0070
component=ledger-component-0070
trial_budget=2048
candidate_channel=ch-canary-432b46
observed_sequence=910
status=ok
```

## Rehearsal block 1

The parser check ran 80 synthetic records through ledger-component-0070 on pass 1.
Sequence markers 3500 and 3501 were observed with timeout 630 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0070
synthetic_sequence=3500
local_test_timeout_ms=630
synthetic_batch=80
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The parser check ran 93 synthetic records through ledger-component-0070 on pass 2.
Sequence markers 3501 and 3502 were observed with timeout 637 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0070
synthetic_sequence=3501
local_test_timeout_ms=637
synthetic_batch=93
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The parser check ran 16 synthetic records through ledger-component-0070 on pass 3.
Sequence markers 3502 and 3503 were observed with timeout 644 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0070
synthetic_sequence=3502
local_test_timeout_ms=644
synthetic_batch=16
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The parser check ran 29 synthetic records through ledger-component-0070 on pass 4.
Sequence markers 3503 and 3504 were observed with timeout 651 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0070
synthetic_sequence=3503
local_test_timeout_ms=651
synthetic_batch=29
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The parser check ran 42 synthetic records through ledger-component-0070 on pass 5.
Sequence markers 3504 and 3505 were observed with timeout 658 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0070
synthetic_sequence=3504
local_test_timeout_ms=658
synthetic_batch=42
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The parser check ran 55 synthetic records through ledger-component-0070 on pass 6.
Sequence markers 3505 and 3506 were observed with timeout 665 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0070
synthetic_sequence=3505
local_test_timeout_ms=665
synthetic_batch=55
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The parser check ran 68 synthetic records through ledger-component-0070 on pass 7.
Sequence markers 3506 and 3507 were observed with timeout 672 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0070
synthetic_sequence=3506
local_test_timeout_ms=672
synthetic_batch=68
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The parser check ran 81 synthetic records through ledger-component-0070 on pass 8.
Sequence markers 3507 and 3508 were observed with timeout 679 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0070
synthetic_sequence=3507
local_test_timeout_ms=679
synthetic_batch=81
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The parser check ran 94 synthetic records through ledger-component-0070 on pass 9.
Sequence markers 3508 and 3509 were observed with timeout 686 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0070
synthetic_sequence=3508
local_test_timeout_ms=686
synthetic_batch=94
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The parser check ran 17 synthetic records through ledger-component-0070 on pass 10.
Sequence markers 3509 and 3510 were observed with timeout 693 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0070
synthetic_sequence=3509
local_test_timeout_ms=693
synthetic_batch=17
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The parser check ran 30 synthetic records through ledger-component-0070 on pass 11.
Sequence markers 3510 and 3511 were observed with timeout 700 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0070
synthetic_sequence=3510
local_test_timeout_ms=700
synthetic_batch=30
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
