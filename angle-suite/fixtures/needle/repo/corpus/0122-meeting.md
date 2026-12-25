# Working note 0122

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0122. The team reviewed the cache
path and recorded observations from a dry run. Sequence number 1586 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 2048 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-666ffe` (never promoted).
- Sample timeout: 8982 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft3` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The cache path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0122 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0122
component=ledger-component-0122
trial_budget=2048
candidate_channel=ch-canary-666ffe
observed_sequence=1586
status=ok
```

## Rehearsal block 1

The cache check ran 42 synthetic records through ledger-component-0122 on pass 1.
Sequence markers 6100 and 6101 were observed with timeout 718 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0122
synthetic_sequence=6100
local_test_timeout_ms=718
synthetic_batch=42
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The cache check ran 55 synthetic records through ledger-component-0122 on pass 2.
Sequence markers 6101 and 6102 were observed with timeout 725 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0122
synthetic_sequence=6101
local_test_timeout_ms=725
synthetic_batch=55
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The cache check ran 68 synthetic records through ledger-component-0122 on pass 3.
Sequence markers 6102 and 6103 were observed with timeout 732 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0122
synthetic_sequence=6102
local_test_timeout_ms=732
synthetic_batch=68
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The cache check ran 81 synthetic records through ledger-component-0122 on pass 4.
Sequence markers 6103 and 6104 were observed with timeout 739 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0122
synthetic_sequence=6103
local_test_timeout_ms=739
synthetic_batch=81
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The cache check ran 94 synthetic records through ledger-component-0122 on pass 5.
Sequence markers 6104 and 6105 were observed with timeout 746 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0122
synthetic_sequence=6104
local_test_timeout_ms=746
synthetic_batch=94
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The cache check ran 17 synthetic records through ledger-component-0122 on pass 6.
Sequence markers 6105 and 6106 were observed with timeout 753 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0122
synthetic_sequence=6105
local_test_timeout_ms=753
synthetic_batch=17
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The cache check ran 30 synthetic records through ledger-component-0122 on pass 7.
Sequence markers 6106 and 6107 were observed with timeout 760 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0122
synthetic_sequence=6106
local_test_timeout_ms=760
synthetic_batch=30
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The cache check ran 43 synthetic records through ledger-component-0122 on pass 8.
Sequence markers 6107 and 6108 were observed with timeout 767 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0122
synthetic_sequence=6107
local_test_timeout_ms=767
synthetic_batch=43
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The cache check ran 56 synthetic records through ledger-component-0122 on pass 9.
Sequence markers 6108 and 6109 were observed with timeout 774 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0122
synthetic_sequence=6108
local_test_timeout_ms=774
synthetic_batch=56
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The cache check ran 69 synthetic records through ledger-component-0122 on pass 10.
Sequence markers 6109 and 6110 were observed with timeout 781 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0122
synthetic_sequence=6109
local_test_timeout_ms=781
synthetic_batch=69
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The cache check ran 82 synthetic records through ledger-component-0122 on pass 11.
Sequence markers 6110 and 6111 were observed with timeout 788 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0122
synthetic_sequence=6110
local_test_timeout_ms=788
synthetic_batch=82
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
