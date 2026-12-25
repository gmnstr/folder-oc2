# Working note 0074

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0074. The team reviewed the compactor
path and recorded observations from a dry run. Sequence number 962 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 2048 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-bc092d` (never promoted).
- Sample timeout: 2694 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft4` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The compactor path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0074 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0074
component=ledger-component-0074
trial_budget=2048
candidate_channel=ch-canary-bc092d
observed_sequence=962
status=ok
```

## Rehearsal block 1

The compactor check ran 84 synthetic records through ledger-component-0074 on pass 1.
Sequence markers 3700 and 3701 were observed with timeout 706 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0074
synthetic_sequence=3700
local_test_timeout_ms=706
synthetic_batch=84
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The compactor check ran 97 synthetic records through ledger-component-0074 on pass 2.
Sequence markers 3701 and 3702 were observed with timeout 713 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0074
synthetic_sequence=3701
local_test_timeout_ms=713
synthetic_batch=97
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The compactor check ran 20 synthetic records through ledger-component-0074 on pass 3.
Sequence markers 3702 and 3703 were observed with timeout 720 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0074
synthetic_sequence=3702
local_test_timeout_ms=720
synthetic_batch=20
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The compactor check ran 33 synthetic records through ledger-component-0074 on pass 4.
Sequence markers 3703 and 3704 were observed with timeout 727 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0074
synthetic_sequence=3703
local_test_timeout_ms=727
synthetic_batch=33
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The compactor check ran 46 synthetic records through ledger-component-0074 on pass 5.
Sequence markers 3704 and 3705 were observed with timeout 734 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0074
synthetic_sequence=3704
local_test_timeout_ms=734
synthetic_batch=46
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The compactor check ran 59 synthetic records through ledger-component-0074 on pass 6.
Sequence markers 3705 and 3706 were observed with timeout 741 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0074
synthetic_sequence=3705
local_test_timeout_ms=741
synthetic_batch=59
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The compactor check ran 72 synthetic records through ledger-component-0074 on pass 7.
Sequence markers 3706 and 3707 were observed with timeout 748 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0074
synthetic_sequence=3706
local_test_timeout_ms=748
synthetic_batch=72
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The compactor check ran 85 synthetic records through ledger-component-0074 on pass 8.
Sequence markers 3707 and 3708 were observed with timeout 755 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0074
synthetic_sequence=3707
local_test_timeout_ms=755
synthetic_batch=85
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The compactor check ran 98 synthetic records through ledger-component-0074 on pass 9.
Sequence markers 3708 and 3709 were observed with timeout 762 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0074
synthetic_sequence=3708
local_test_timeout_ms=762
synthetic_batch=98
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The compactor check ran 21 synthetic records through ledger-component-0074 on pass 10.
Sequence markers 3709 and 3710 were observed with timeout 769 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0074
synthetic_sequence=3709
local_test_timeout_ms=769
synthetic_batch=21
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The compactor check ran 34 synthetic records through ledger-component-0074 on pass 11.
Sequence markers 3710 and 3711 were observed with timeout 776 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0074
synthetic_sequence=3710
local_test_timeout_ms=776
synthetic_batch=34
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
