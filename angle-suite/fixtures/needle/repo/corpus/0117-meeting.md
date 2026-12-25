# Working note 0117

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0117. The team reviewed the cache
path and recorded observations from a dry run. Sequence number 1521 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 8192 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-4f5a9d` (never promoted).
- Sample timeout: 8327 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft5` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The cache path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0117 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0117
component=ledger-component-0117
trial_budget=8192
candidate_channel=ch-canary-4f5a9d
observed_sequence=1521
status=ok
```

## Rehearsal block 1

The cache check ran 37 synthetic records through ledger-component-0117 on pass 1.
Sequence markers 5850 and 5851 were observed with timeout 623 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0117
synthetic_sequence=5850
local_test_timeout_ms=623
synthetic_batch=37
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The cache check ran 50 synthetic records through ledger-component-0117 on pass 2.
Sequence markers 5851 and 5852 were observed with timeout 630 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0117
synthetic_sequence=5851
local_test_timeout_ms=630
synthetic_batch=50
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The cache check ran 63 synthetic records through ledger-component-0117 on pass 3.
Sequence markers 5852 and 5853 were observed with timeout 637 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0117
synthetic_sequence=5852
local_test_timeout_ms=637
synthetic_batch=63
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The cache check ran 76 synthetic records through ledger-component-0117 on pass 4.
Sequence markers 5853 and 5854 were observed with timeout 644 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0117
synthetic_sequence=5853
local_test_timeout_ms=644
synthetic_batch=76
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The cache check ran 89 synthetic records through ledger-component-0117 on pass 5.
Sequence markers 5854 and 5855 were observed with timeout 651 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0117
synthetic_sequence=5854
local_test_timeout_ms=651
synthetic_batch=89
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The cache check ran 12 synthetic records through ledger-component-0117 on pass 6.
Sequence markers 5855 and 5856 were observed with timeout 658 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0117
synthetic_sequence=5855
local_test_timeout_ms=658
synthetic_batch=12
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The cache check ran 25 synthetic records through ledger-component-0117 on pass 7.
Sequence markers 5856 and 5857 were observed with timeout 665 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0117
synthetic_sequence=5856
local_test_timeout_ms=665
synthetic_batch=25
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The cache check ran 38 synthetic records through ledger-component-0117 on pass 8.
Sequence markers 5857 and 5858 were observed with timeout 672 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0117
synthetic_sequence=5857
local_test_timeout_ms=672
synthetic_batch=38
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The cache check ran 51 synthetic records through ledger-component-0117 on pass 9.
Sequence markers 5858 and 5859 were observed with timeout 679 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0117
synthetic_sequence=5858
local_test_timeout_ms=679
synthetic_batch=51
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The cache check ran 64 synthetic records through ledger-component-0117 on pass 10.
Sequence markers 5859 and 5860 were observed with timeout 686 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0117
synthetic_sequence=5859
local_test_timeout_ms=686
synthetic_batch=64
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The cache check ran 77 synthetic records through ledger-component-0117 on pass 11.
Sequence markers 5860 and 5861 were observed with timeout 693 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0117
synthetic_sequence=5860
local_test_timeout_ms=693
synthetic_batch=77
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
