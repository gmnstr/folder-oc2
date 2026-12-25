# Working note 0129

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0129. The team reviewed the compactor
path and recorded observations from a dry run. Sequence number 1677 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 8192 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-b9f452` (never promoted).
- Sample timeout: 1899 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft3` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The compactor path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0129 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0129
component=ledger-component-0129
trial_budget=8192
candidate_channel=ch-canary-b9f452
observed_sequence=1677
status=ok
```

## Rehearsal block 1

The compactor check ran 49 synthetic records through ledger-component-0129 on pass 1.
Sequence markers 6450 and 6451 were observed with timeout 851 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0129
synthetic_sequence=6450
local_test_timeout_ms=851
synthetic_batch=49
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The compactor check ran 62 synthetic records through ledger-component-0129 on pass 2.
Sequence markers 6451 and 6452 were observed with timeout 858 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0129
synthetic_sequence=6451
local_test_timeout_ms=858
synthetic_batch=62
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The compactor check ran 75 synthetic records through ledger-component-0129 on pass 3.
Sequence markers 6452 and 6453 were observed with timeout 865 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0129
synthetic_sequence=6452
local_test_timeout_ms=865
synthetic_batch=75
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The compactor check ran 88 synthetic records through ledger-component-0129 on pass 4.
Sequence markers 6453 and 6454 were observed with timeout 872 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0129
synthetic_sequence=6453
local_test_timeout_ms=872
synthetic_batch=88
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The compactor check ran 11 synthetic records through ledger-component-0129 on pass 5.
Sequence markers 6454 and 6455 were observed with timeout 879 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0129
synthetic_sequence=6454
local_test_timeout_ms=879
synthetic_batch=11
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The compactor check ran 24 synthetic records through ledger-component-0129 on pass 6.
Sequence markers 6455 and 6456 were observed with timeout 886 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0129
synthetic_sequence=6455
local_test_timeout_ms=886
synthetic_batch=24
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The compactor check ran 37 synthetic records through ledger-component-0129 on pass 7.
Sequence markers 6456 and 6457 were observed with timeout 893 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0129
synthetic_sequence=6456
local_test_timeout_ms=893
synthetic_batch=37
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The compactor check ran 50 synthetic records through ledger-component-0129 on pass 8.
Sequence markers 6457 and 6458 were observed with timeout 900 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0129
synthetic_sequence=6457
local_test_timeout_ms=900
synthetic_batch=50
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The compactor check ran 63 synthetic records through ledger-component-0129 on pass 9.
Sequence markers 6458 and 6459 were observed with timeout 907 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0129
synthetic_sequence=6458
local_test_timeout_ms=907
synthetic_batch=63
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The compactor check ran 76 synthetic records through ledger-component-0129 on pass 10.
Sequence markers 6459 and 6460 were observed with timeout 914 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0129
synthetic_sequence=6459
local_test_timeout_ms=914
synthetic_batch=76
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The compactor check ran 89 synthetic records through ledger-component-0129 on pass 11.
Sequence markers 6460 and 6461 were observed with timeout 921 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0129
synthetic_sequence=6460
local_test_timeout_ms=921
synthetic_batch=89
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
