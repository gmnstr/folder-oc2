# Working note 0029

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0029. The team reviewed the compactor
path and recorded observations from a dry run. Sequence number 377 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 8192 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-ec48c9` (never promoted).
- Sample timeout: 4799 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft1` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The compactor path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0029 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0029
component=ledger-component-0029
trial_budget=8192
candidate_channel=ch-canary-ec48c9
observed_sequence=377
status=ok
```

## Rehearsal block 1

The compactor check ran 39 synthetic records through ledger-component-0029 on pass 1.
Sequence markers 1450 and 1451 were observed with timeout 751 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0029
synthetic_sequence=1450
local_test_timeout_ms=751
synthetic_batch=39
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The compactor check ran 52 synthetic records through ledger-component-0029 on pass 2.
Sequence markers 1451 and 1452 were observed with timeout 758 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0029
synthetic_sequence=1451
local_test_timeout_ms=758
synthetic_batch=52
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The compactor check ran 65 synthetic records through ledger-component-0029 on pass 3.
Sequence markers 1452 and 1453 were observed with timeout 765 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0029
synthetic_sequence=1452
local_test_timeout_ms=765
synthetic_batch=65
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The compactor check ran 78 synthetic records through ledger-component-0029 on pass 4.
Sequence markers 1453 and 1454 were observed with timeout 772 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0029
synthetic_sequence=1453
local_test_timeout_ms=772
synthetic_batch=78
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The compactor check ran 91 synthetic records through ledger-component-0029 on pass 5.
Sequence markers 1454 and 1455 were observed with timeout 779 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0029
synthetic_sequence=1454
local_test_timeout_ms=779
synthetic_batch=91
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The compactor check ran 14 synthetic records through ledger-component-0029 on pass 6.
Sequence markers 1455 and 1456 were observed with timeout 786 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0029
synthetic_sequence=1455
local_test_timeout_ms=786
synthetic_batch=14
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The compactor check ran 27 synthetic records through ledger-component-0029 on pass 7.
Sequence markers 1456 and 1457 were observed with timeout 793 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0029
synthetic_sequence=1456
local_test_timeout_ms=793
synthetic_batch=27
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The compactor check ran 40 synthetic records through ledger-component-0029 on pass 8.
Sequence markers 1457 and 1458 were observed with timeout 800 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0029
synthetic_sequence=1457
local_test_timeout_ms=800
synthetic_batch=40
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The compactor check ran 53 synthetic records through ledger-component-0029 on pass 9.
Sequence markers 1458 and 1459 were observed with timeout 807 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0029
synthetic_sequence=1458
local_test_timeout_ms=807
synthetic_batch=53
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The compactor check ran 66 synthetic records through ledger-component-0029 on pass 10.
Sequence markers 1459 and 1460 were observed with timeout 814 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0029
synthetic_sequence=1459
local_test_timeout_ms=814
synthetic_batch=66
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The compactor check ran 79 synthetic records through ledger-component-0029 on pass 11.
Sequence markers 1460 and 1461 were observed with timeout 821 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0029
synthetic_sequence=1460
local_test_timeout_ms=821
synthetic_batch=79
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
