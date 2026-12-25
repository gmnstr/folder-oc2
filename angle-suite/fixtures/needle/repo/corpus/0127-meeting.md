# Working note 0127

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0127. The team reviewed the cache
path and recorded observations from a dry run. Sequence number 1651 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 12288 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-7d855e` (never promoted).
- Sample timeout: 1637 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft1` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The cache path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0127 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0127
component=ledger-component-0127
trial_budget=12288
candidate_channel=ch-canary-7d855e
observed_sequence=1651
status=ok
```

## Rehearsal block 1

The cache check ran 47 synthetic records through ledger-component-0127 on pass 1.
Sequence markers 6350 and 6351 were observed with timeout 813 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0127
synthetic_sequence=6350
local_test_timeout_ms=813
synthetic_batch=47
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The cache check ran 60 synthetic records through ledger-component-0127 on pass 2.
Sequence markers 6351 and 6352 were observed with timeout 820 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0127
synthetic_sequence=6351
local_test_timeout_ms=820
synthetic_batch=60
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The cache check ran 73 synthetic records through ledger-component-0127 on pass 3.
Sequence markers 6352 and 6353 were observed with timeout 827 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0127
synthetic_sequence=6352
local_test_timeout_ms=827
synthetic_batch=73
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The cache check ran 86 synthetic records through ledger-component-0127 on pass 4.
Sequence markers 6353 and 6354 were observed with timeout 834 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0127
synthetic_sequence=6353
local_test_timeout_ms=834
synthetic_batch=86
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The cache check ran 99 synthetic records through ledger-component-0127 on pass 5.
Sequence markers 6354 and 6355 were observed with timeout 841 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0127
synthetic_sequence=6354
local_test_timeout_ms=841
synthetic_batch=99
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The cache check ran 22 synthetic records through ledger-component-0127 on pass 6.
Sequence markers 6355 and 6356 were observed with timeout 848 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0127
synthetic_sequence=6355
local_test_timeout_ms=848
synthetic_batch=22
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The cache check ran 35 synthetic records through ledger-component-0127 on pass 7.
Sequence markers 6356 and 6357 were observed with timeout 855 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0127
synthetic_sequence=6356
local_test_timeout_ms=855
synthetic_batch=35
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The cache check ran 48 synthetic records through ledger-component-0127 on pass 8.
Sequence markers 6357 and 6358 were observed with timeout 862 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0127
synthetic_sequence=6357
local_test_timeout_ms=862
synthetic_batch=48
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The cache check ran 61 synthetic records through ledger-component-0127 on pass 9.
Sequence markers 6358 and 6359 were observed with timeout 869 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0127
synthetic_sequence=6358
local_test_timeout_ms=869
synthetic_batch=61
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The cache check ran 74 synthetic records through ledger-component-0127 on pass 10.
Sequence markers 6359 and 6360 were observed with timeout 876 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0127
synthetic_sequence=6359
local_test_timeout_ms=876
synthetic_batch=74
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The cache check ran 87 synthetic records through ledger-component-0127 on pass 11.
Sequence markers 6360 and 6361 were observed with timeout 883 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0127
synthetic_sequence=6360
local_test_timeout_ms=883
synthetic_batch=87
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
