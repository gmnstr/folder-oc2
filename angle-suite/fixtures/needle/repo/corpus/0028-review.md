# Working note 0028

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0028. The team reviewed the scheduler
path and recorded observations from a dry run. Sequence number 364 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 4096 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-4e114f` (never promoted).
- Sample timeout: 4668 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft0` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The scheduler path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0028 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0028
component=ledger-component-0028
trial_budget=4096
candidate_channel=ch-canary-4e114f
observed_sequence=364
status=ok
```

## Rehearsal block 1

The scheduler check ran 38 synthetic records through ledger-component-0028 on pass 1.
Sequence markers 1400 and 1401 were observed with timeout 732 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0028
synthetic_sequence=1400
local_test_timeout_ms=732
synthetic_batch=38
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The scheduler check ran 51 synthetic records through ledger-component-0028 on pass 2.
Sequence markers 1401 and 1402 were observed with timeout 739 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0028
synthetic_sequence=1401
local_test_timeout_ms=739
synthetic_batch=51
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The scheduler check ran 64 synthetic records through ledger-component-0028 on pass 3.
Sequence markers 1402 and 1403 were observed with timeout 746 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0028
synthetic_sequence=1402
local_test_timeout_ms=746
synthetic_batch=64
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The scheduler check ran 77 synthetic records through ledger-component-0028 on pass 4.
Sequence markers 1403 and 1404 were observed with timeout 753 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0028
synthetic_sequence=1403
local_test_timeout_ms=753
synthetic_batch=77
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The scheduler check ran 90 synthetic records through ledger-component-0028 on pass 5.
Sequence markers 1404 and 1405 were observed with timeout 760 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0028
synthetic_sequence=1404
local_test_timeout_ms=760
synthetic_batch=90
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The scheduler check ran 13 synthetic records through ledger-component-0028 on pass 6.
Sequence markers 1405 and 1406 were observed with timeout 767 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0028
synthetic_sequence=1405
local_test_timeout_ms=767
synthetic_batch=13
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The scheduler check ran 26 synthetic records through ledger-component-0028 on pass 7.
Sequence markers 1406 and 1407 were observed with timeout 774 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0028
synthetic_sequence=1406
local_test_timeout_ms=774
synthetic_batch=26
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The scheduler check ran 39 synthetic records through ledger-component-0028 on pass 8.
Sequence markers 1407 and 1408 were observed with timeout 781 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0028
synthetic_sequence=1407
local_test_timeout_ms=781
synthetic_batch=39
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The scheduler check ran 52 synthetic records through ledger-component-0028 on pass 9.
Sequence markers 1408 and 1409 were observed with timeout 788 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0028
synthetic_sequence=1408
local_test_timeout_ms=788
synthetic_batch=52
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The scheduler check ran 65 synthetic records through ledger-component-0028 on pass 10.
Sequence markers 1409 and 1410 were observed with timeout 795 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0028
synthetic_sequence=1409
local_test_timeout_ms=795
synthetic_batch=65
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The scheduler check ran 78 synthetic records through ledger-component-0028 on pass 11.
Sequence markers 1410 and 1411 were observed with timeout 802 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0028
synthetic_sequence=1410
local_test_timeout_ms=802
synthetic_batch=78
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
