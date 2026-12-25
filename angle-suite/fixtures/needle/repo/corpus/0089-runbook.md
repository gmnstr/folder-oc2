# Working note 0089

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0089. The team reviewed the compactor
path and recorded observations from a dry run. Sequence number 1157 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 8192 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-1494e8` (never promoted).
- Sample timeout: 4659 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft5` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The compactor path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0089 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0089
component=ledger-component-0089
trial_budget=8192
candidate_channel=ch-canary-1494e8
observed_sequence=1157
status=ok
```

## Rehearsal block 1

The compactor check ran 99 synthetic records through ledger-component-0089 on pass 1.
Sequence markers 4450 and 4451 were observed with timeout 991 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0089
synthetic_sequence=4450
local_test_timeout_ms=991
synthetic_batch=99
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The compactor check ran 22 synthetic records through ledger-component-0089 on pass 2.
Sequence markers 4451 and 4452 were observed with timeout 998 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0089
synthetic_sequence=4451
local_test_timeout_ms=998
synthetic_batch=22
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The compactor check ran 35 synthetic records through ledger-component-0089 on pass 3.
Sequence markers 4452 and 4453 were observed with timeout 1005 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0089
synthetic_sequence=4452
local_test_timeout_ms=1005
synthetic_batch=35
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The compactor check ran 48 synthetic records through ledger-component-0089 on pass 4.
Sequence markers 4453 and 4454 were observed with timeout 1012 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0089
synthetic_sequence=4453
local_test_timeout_ms=1012
synthetic_batch=48
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The compactor check ran 61 synthetic records through ledger-component-0089 on pass 5.
Sequence markers 4454 and 4455 were observed with timeout 1019 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0089
synthetic_sequence=4454
local_test_timeout_ms=1019
synthetic_batch=61
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The compactor check ran 74 synthetic records through ledger-component-0089 on pass 6.
Sequence markers 4455 and 4456 were observed with timeout 1026 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0089
synthetic_sequence=4455
local_test_timeout_ms=1026
synthetic_batch=74
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The compactor check ran 87 synthetic records through ledger-component-0089 on pass 7.
Sequence markers 4456 and 4457 were observed with timeout 1033 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0089
synthetic_sequence=4456
local_test_timeout_ms=1033
synthetic_batch=87
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The compactor check ran 10 synthetic records through ledger-component-0089 on pass 8.
Sequence markers 4457 and 4458 were observed with timeout 1040 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0089
synthetic_sequence=4457
local_test_timeout_ms=1040
synthetic_batch=10
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The compactor check ran 23 synthetic records through ledger-component-0089 on pass 9.
Sequence markers 4458 and 4459 were observed with timeout 1047 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0089
synthetic_sequence=4458
local_test_timeout_ms=1047
synthetic_batch=23
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The compactor check ran 36 synthetic records through ledger-component-0089 on pass 10.
Sequence markers 4459 and 4460 were observed with timeout 1054 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0089
synthetic_sequence=4459
local_test_timeout_ms=1054
synthetic_batch=36
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The compactor check ran 49 synthetic records through ledger-component-0089 on pass 11.
Sequence markers 4460 and 4461 were observed with timeout 1061 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0089
synthetic_sequence=4460
local_test_timeout_ms=1061
synthetic_batch=49
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
