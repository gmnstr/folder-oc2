# Working note 0024

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0024. The team reviewed the compactor
path and recorded observations from a dry run. Sequence number 312 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 4096 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-d53368` (never promoted).
- Sample timeout: 4144 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft3` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The compactor path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0024 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0024
component=ledger-component-0024
trial_budget=4096
candidate_channel=ch-canary-d53368
observed_sequence=312
status=ok
```

## Rehearsal block 1

The compactor check ran 34 synthetic records through ledger-component-0024 on pass 1.
Sequence markers 1200 and 1201 were observed with timeout 656 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0024
synthetic_sequence=1200
local_test_timeout_ms=656
synthetic_batch=34
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The compactor check ran 47 synthetic records through ledger-component-0024 on pass 2.
Sequence markers 1201 and 1202 were observed with timeout 663 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0024
synthetic_sequence=1201
local_test_timeout_ms=663
synthetic_batch=47
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The compactor check ran 60 synthetic records through ledger-component-0024 on pass 3.
Sequence markers 1202 and 1203 were observed with timeout 670 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0024
synthetic_sequence=1202
local_test_timeout_ms=670
synthetic_batch=60
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The compactor check ran 73 synthetic records through ledger-component-0024 on pass 4.
Sequence markers 1203 and 1204 were observed with timeout 677 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0024
synthetic_sequence=1203
local_test_timeout_ms=677
synthetic_batch=73
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The compactor check ran 86 synthetic records through ledger-component-0024 on pass 5.
Sequence markers 1204 and 1205 were observed with timeout 684 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0024
synthetic_sequence=1204
local_test_timeout_ms=684
synthetic_batch=86
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The compactor check ran 99 synthetic records through ledger-component-0024 on pass 6.
Sequence markers 1205 and 1206 were observed with timeout 691 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0024
synthetic_sequence=1205
local_test_timeout_ms=691
synthetic_batch=99
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The compactor check ran 22 synthetic records through ledger-component-0024 on pass 7.
Sequence markers 1206 and 1207 were observed with timeout 698 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0024
synthetic_sequence=1206
local_test_timeout_ms=698
synthetic_batch=22
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The compactor check ran 35 synthetic records through ledger-component-0024 on pass 8.
Sequence markers 1207 and 1208 were observed with timeout 705 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0024
synthetic_sequence=1207
local_test_timeout_ms=705
synthetic_batch=35
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The compactor check ran 48 synthetic records through ledger-component-0024 on pass 9.
Sequence markers 1208 and 1209 were observed with timeout 712 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0024
synthetic_sequence=1208
local_test_timeout_ms=712
synthetic_batch=48
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The compactor check ran 61 synthetic records through ledger-component-0024 on pass 10.
Sequence markers 1209 and 1210 were observed with timeout 719 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0024
synthetic_sequence=1209
local_test_timeout_ms=719
synthetic_batch=61
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The compactor check ran 74 synthetic records through ledger-component-0024 on pass 11.
Sequence markers 1210 and 1211 were observed with timeout 726 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0024
synthetic_sequence=1210
local_test_timeout_ms=726
synthetic_batch=74
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
