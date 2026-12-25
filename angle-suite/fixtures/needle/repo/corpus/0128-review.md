# Working note 0128

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0128. The team reviewed the scheduler
path and recorded observations from a dry run. Sequence number 1664 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 4096 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-1bbcd8` (never promoted).
- Sample timeout: 1768 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft2` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The scheduler path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0128 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0128
component=ledger-component-0128
trial_budget=4096
candidate_channel=ch-canary-1bbcd8
observed_sequence=1664
status=ok
```

## Rehearsal block 1

The scheduler check ran 48 synthetic records through ledger-component-0128 on pass 1.
Sequence markers 6400 and 6401 were observed with timeout 832 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0128
synthetic_sequence=6400
local_test_timeout_ms=832
synthetic_batch=48
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The scheduler check ran 61 synthetic records through ledger-component-0128 on pass 2.
Sequence markers 6401 and 6402 were observed with timeout 839 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0128
synthetic_sequence=6401
local_test_timeout_ms=839
synthetic_batch=61
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The scheduler check ran 74 synthetic records through ledger-component-0128 on pass 3.
Sequence markers 6402 and 6403 were observed with timeout 846 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0128
synthetic_sequence=6402
local_test_timeout_ms=846
synthetic_batch=74
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The scheduler check ran 87 synthetic records through ledger-component-0128 on pass 4.
Sequence markers 6403 and 6404 were observed with timeout 853 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0128
synthetic_sequence=6403
local_test_timeout_ms=853
synthetic_batch=87
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The scheduler check ran 10 synthetic records through ledger-component-0128 on pass 5.
Sequence markers 6404 and 6405 were observed with timeout 860 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0128
synthetic_sequence=6404
local_test_timeout_ms=860
synthetic_batch=10
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The scheduler check ran 23 synthetic records through ledger-component-0128 on pass 6.
Sequence markers 6405 and 6406 were observed with timeout 867 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0128
synthetic_sequence=6405
local_test_timeout_ms=867
synthetic_batch=23
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The scheduler check ran 36 synthetic records through ledger-component-0128 on pass 7.
Sequence markers 6406 and 6407 were observed with timeout 874 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0128
synthetic_sequence=6406
local_test_timeout_ms=874
synthetic_batch=36
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The scheduler check ran 49 synthetic records through ledger-component-0128 on pass 8.
Sequence markers 6407 and 6408 were observed with timeout 881 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0128
synthetic_sequence=6407
local_test_timeout_ms=881
synthetic_batch=49
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The scheduler check ran 62 synthetic records through ledger-component-0128 on pass 9.
Sequence markers 6408 and 6409 were observed with timeout 888 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0128
synthetic_sequence=6408
local_test_timeout_ms=888
synthetic_batch=62
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The scheduler check ran 75 synthetic records through ledger-component-0128 on pass 10.
Sequence markers 6409 and 6410 were observed with timeout 895 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0128
synthetic_sequence=6409
local_test_timeout_ms=895
synthetic_batch=75
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The scheduler check ran 88 synthetic records through ledger-component-0128 on pass 11.
Sequence markers 6410 and 6411 were observed with timeout 902 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0128
synthetic_sequence=6410
local_test_timeout_ms=902
synthetic_batch=88
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
