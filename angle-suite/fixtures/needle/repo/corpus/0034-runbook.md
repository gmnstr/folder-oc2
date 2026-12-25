# Working note 0034

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0034. The team reviewed the compactor
path and recorded observations from a dry run. Sequence number 442 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 2048 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-35e298` (never promoted).
- Sample timeout: 5454 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft6` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The compactor path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0034 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0034
component=ledger-component-0034
trial_budget=2048
candidate_channel=ch-canary-35e298
observed_sequence=442
status=ok
```

## Rehearsal block 1

The compactor check ran 44 synthetic records through ledger-component-0034 on pass 1.
Sequence markers 1700 and 1701 were observed with timeout 846 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0034
synthetic_sequence=1700
local_test_timeout_ms=846
synthetic_batch=44
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The compactor check ran 57 synthetic records through ledger-component-0034 on pass 2.
Sequence markers 1701 and 1702 were observed with timeout 853 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0034
synthetic_sequence=1701
local_test_timeout_ms=853
synthetic_batch=57
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The compactor check ran 70 synthetic records through ledger-component-0034 on pass 3.
Sequence markers 1702 and 1703 were observed with timeout 860 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0034
synthetic_sequence=1702
local_test_timeout_ms=860
synthetic_batch=70
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The compactor check ran 83 synthetic records through ledger-component-0034 on pass 4.
Sequence markers 1703 and 1704 were observed with timeout 867 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0034
synthetic_sequence=1703
local_test_timeout_ms=867
synthetic_batch=83
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The compactor check ran 96 synthetic records through ledger-component-0034 on pass 5.
Sequence markers 1704 and 1705 were observed with timeout 874 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0034
synthetic_sequence=1704
local_test_timeout_ms=874
synthetic_batch=96
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The compactor check ran 19 synthetic records through ledger-component-0034 on pass 6.
Sequence markers 1705 and 1706 were observed with timeout 881 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0034
synthetic_sequence=1705
local_test_timeout_ms=881
synthetic_batch=19
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The compactor check ran 32 synthetic records through ledger-component-0034 on pass 7.
Sequence markers 1706 and 1707 were observed with timeout 888 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0034
synthetic_sequence=1706
local_test_timeout_ms=888
synthetic_batch=32
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The compactor check ran 45 synthetic records through ledger-component-0034 on pass 8.
Sequence markers 1707 and 1708 were observed with timeout 895 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0034
synthetic_sequence=1707
local_test_timeout_ms=895
synthetic_batch=45
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The compactor check ran 58 synthetic records through ledger-component-0034 on pass 9.
Sequence markers 1708 and 1709 were observed with timeout 902 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0034
synthetic_sequence=1708
local_test_timeout_ms=902
synthetic_batch=58
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The compactor check ran 71 synthetic records through ledger-component-0034 on pass 10.
Sequence markers 1709 and 1710 were observed with timeout 909 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0034
synthetic_sequence=1709
local_test_timeout_ms=909
synthetic_batch=71
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The compactor check ran 84 synthetic records through ledger-component-0034 on pass 11.
Sequence markers 1710 and 1711 were observed with timeout 916 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0034
synthetic_sequence=1710
local_test_timeout_ms=916
synthetic_batch=84
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
