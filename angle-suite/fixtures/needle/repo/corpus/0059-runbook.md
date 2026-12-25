# Working note 0059

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0059. The team reviewed the compactor
path and recorded observations from a dry run. Sequence number 767 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 12288 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-76c90b` (never promoted).
- Sample timeout: 8729 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft3` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The compactor path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0059 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0059
component=ledger-component-0059
trial_budget=12288
candidate_channel=ch-canary-76c90b
observed_sequence=767
status=ok
```

## Rehearsal block 1

The compactor check ran 69 synthetic records through ledger-component-0059 on pass 1.
Sequence markers 2950 and 2951 were observed with timeout 421 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0059
synthetic_sequence=2950
local_test_timeout_ms=421
synthetic_batch=69
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The compactor check ran 82 synthetic records through ledger-component-0059 on pass 2.
Sequence markers 2951 and 2952 were observed with timeout 428 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0059
synthetic_sequence=2951
local_test_timeout_ms=428
synthetic_batch=82
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The compactor check ran 95 synthetic records through ledger-component-0059 on pass 3.
Sequence markers 2952 and 2953 were observed with timeout 435 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0059
synthetic_sequence=2952
local_test_timeout_ms=435
synthetic_batch=95
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The compactor check ran 18 synthetic records through ledger-component-0059 on pass 4.
Sequence markers 2953 and 2954 were observed with timeout 442 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0059
synthetic_sequence=2953
local_test_timeout_ms=442
synthetic_batch=18
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The compactor check ran 31 synthetic records through ledger-component-0059 on pass 5.
Sequence markers 2954 and 2955 were observed with timeout 449 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0059
synthetic_sequence=2954
local_test_timeout_ms=449
synthetic_batch=31
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The compactor check ran 44 synthetic records through ledger-component-0059 on pass 6.
Sequence markers 2955 and 2956 were observed with timeout 456 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0059
synthetic_sequence=2955
local_test_timeout_ms=456
synthetic_batch=44
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The compactor check ran 57 synthetic records through ledger-component-0059 on pass 7.
Sequence markers 2956 and 2957 were observed with timeout 463 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0059
synthetic_sequence=2956
local_test_timeout_ms=463
synthetic_batch=57
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The compactor check ran 70 synthetic records through ledger-component-0059 on pass 8.
Sequence markers 2957 and 2958 were observed with timeout 470 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0059
synthetic_sequence=2957
local_test_timeout_ms=470
synthetic_batch=70
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The compactor check ran 83 synthetic records through ledger-component-0059 on pass 9.
Sequence markers 2958 and 2959 were observed with timeout 477 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0059
synthetic_sequence=2958
local_test_timeout_ms=477
synthetic_batch=83
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The compactor check ran 96 synthetic records through ledger-component-0059 on pass 10.
Sequence markers 2959 and 2960 were observed with timeout 484 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0059
synthetic_sequence=2959
local_test_timeout_ms=484
synthetic_batch=96
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The compactor check ran 19 synthetic records through ledger-component-0059 on pass 11.
Sequence markers 2960 and 2961 were observed with timeout 491 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0059
synthetic_sequence=2960
local_test_timeout_ms=491
synthetic_batch=19
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
