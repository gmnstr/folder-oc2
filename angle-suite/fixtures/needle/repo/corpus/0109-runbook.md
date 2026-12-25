# Working note 0109

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0109. The team reviewed the compactor
path and recorded observations from a dry run. Sequence number 1417 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 8192 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-5d9ed0` (never promoted).
- Sample timeout: 7279 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft4` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The compactor path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0109 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0109
component=ledger-component-0109
trial_budget=8192
candidate_channel=ch-canary-5d9ed0
observed_sequence=1417
status=ok
```

## Rehearsal block 1

The compactor check ran 29 synthetic records through ledger-component-0109 on pass 1.
Sequence markers 5450 and 5451 were observed with timeout 471 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0109
synthetic_sequence=5450
local_test_timeout_ms=471
synthetic_batch=29
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The compactor check ran 42 synthetic records through ledger-component-0109 on pass 2.
Sequence markers 5451 and 5452 were observed with timeout 478 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0109
synthetic_sequence=5451
local_test_timeout_ms=478
synthetic_batch=42
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The compactor check ran 55 synthetic records through ledger-component-0109 on pass 3.
Sequence markers 5452 and 5453 were observed with timeout 485 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0109
synthetic_sequence=5452
local_test_timeout_ms=485
synthetic_batch=55
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The compactor check ran 68 synthetic records through ledger-component-0109 on pass 4.
Sequence markers 5453 and 5454 were observed with timeout 492 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0109
synthetic_sequence=5453
local_test_timeout_ms=492
synthetic_batch=68
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The compactor check ran 81 synthetic records through ledger-component-0109 on pass 5.
Sequence markers 5454 and 5455 were observed with timeout 499 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0109
synthetic_sequence=5454
local_test_timeout_ms=499
synthetic_batch=81
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The compactor check ran 94 synthetic records through ledger-component-0109 on pass 6.
Sequence markers 5455 and 5456 were observed with timeout 506 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0109
synthetic_sequence=5455
local_test_timeout_ms=506
synthetic_batch=94
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The compactor check ran 17 synthetic records through ledger-component-0109 on pass 7.
Sequence markers 5456 and 5457 were observed with timeout 513 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0109
synthetic_sequence=5456
local_test_timeout_ms=513
synthetic_batch=17
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The compactor check ran 30 synthetic records through ledger-component-0109 on pass 8.
Sequence markers 5457 and 5458 were observed with timeout 520 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0109
synthetic_sequence=5457
local_test_timeout_ms=520
synthetic_batch=30
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The compactor check ran 43 synthetic records through ledger-component-0109 on pass 9.
Sequence markers 5458 and 5459 were observed with timeout 527 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0109
synthetic_sequence=5458
local_test_timeout_ms=527
synthetic_batch=43
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The compactor check ran 56 synthetic records through ledger-component-0109 on pass 10.
Sequence markers 5459 and 5460 were observed with timeout 534 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0109
synthetic_sequence=5459
local_test_timeout_ms=534
synthetic_batch=56
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The compactor check ran 69 synthetic records through ledger-component-0109 on pass 11.
Sequence markers 5460 and 5461 were observed with timeout 541 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0109
synthetic_sequence=5460
local_test_timeout_ms=541
synthetic_batch=69
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
