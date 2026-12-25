# Working note 0075

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0075. The team reviewed the parser
path and recorded observations from a dry run. Sequence number 975 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 12288 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-5a40a6` (never promoted).
- Sample timeout: 2825 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft5` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The parser path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0075 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0075
component=ledger-component-0075
trial_budget=12288
candidate_channel=ch-canary-5a40a6
observed_sequence=975
status=ok
```

## Rehearsal block 1

The parser check ran 85 synthetic records through ledger-component-0075 on pass 1.
Sequence markers 3750 and 3751 were observed with timeout 725 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0075
synthetic_sequence=3750
local_test_timeout_ms=725
synthetic_batch=85
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The parser check ran 98 synthetic records through ledger-component-0075 on pass 2.
Sequence markers 3751 and 3752 were observed with timeout 732 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0075
synthetic_sequence=3751
local_test_timeout_ms=732
synthetic_batch=98
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The parser check ran 21 synthetic records through ledger-component-0075 on pass 3.
Sequence markers 3752 and 3753 were observed with timeout 739 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0075
synthetic_sequence=3752
local_test_timeout_ms=739
synthetic_batch=21
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The parser check ran 34 synthetic records through ledger-component-0075 on pass 4.
Sequence markers 3753 and 3754 were observed with timeout 746 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0075
synthetic_sequence=3753
local_test_timeout_ms=746
synthetic_batch=34
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The parser check ran 47 synthetic records through ledger-component-0075 on pass 5.
Sequence markers 3754 and 3755 were observed with timeout 753 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0075
synthetic_sequence=3754
local_test_timeout_ms=753
synthetic_batch=47
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The parser check ran 60 synthetic records through ledger-component-0075 on pass 6.
Sequence markers 3755 and 3756 were observed with timeout 760 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0075
synthetic_sequence=3755
local_test_timeout_ms=760
synthetic_batch=60
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The parser check ran 73 synthetic records through ledger-component-0075 on pass 7.
Sequence markers 3756 and 3757 were observed with timeout 767 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0075
synthetic_sequence=3756
local_test_timeout_ms=767
synthetic_batch=73
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The parser check ran 86 synthetic records through ledger-component-0075 on pass 8.
Sequence markers 3757 and 3758 were observed with timeout 774 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0075
synthetic_sequence=3757
local_test_timeout_ms=774
synthetic_batch=86
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The parser check ran 99 synthetic records through ledger-component-0075 on pass 9.
Sequence markers 3758 and 3759 were observed with timeout 781 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0075
synthetic_sequence=3758
local_test_timeout_ms=781
synthetic_batch=99
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The parser check ran 22 synthetic records through ledger-component-0075 on pass 10.
Sequence markers 3759 and 3760 were observed with timeout 788 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0075
synthetic_sequence=3759
local_test_timeout_ms=788
synthetic_batch=22
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The parser check ran 35 synthetic records through ledger-component-0075 on pass 11.
Sequence markers 3760 and 3761 were observed with timeout 795 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0075
synthetic_sequence=3760
local_test_timeout_ms=795
synthetic_batch=35
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
