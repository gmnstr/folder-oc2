# Working note 0064

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0064. The team reviewed the compactor
path and recorded observations from a dry run. Sequence number 832 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 4096 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-8dde6c` (never promoted).
- Sample timeout: 1384 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft1` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The compactor path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0064 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0064
component=ledger-component-0064
trial_budget=4096
candidate_channel=ch-canary-8dde6c
observed_sequence=832
status=ok
```

## Rehearsal block 1

The compactor check ran 74 synthetic records through ledger-component-0064 on pass 1.
Sequence markers 3200 and 3201 were observed with timeout 516 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0064
synthetic_sequence=3200
local_test_timeout_ms=516
synthetic_batch=74
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The compactor check ran 87 synthetic records through ledger-component-0064 on pass 2.
Sequence markers 3201 and 3202 were observed with timeout 523 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0064
synthetic_sequence=3201
local_test_timeout_ms=523
synthetic_batch=87
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The compactor check ran 10 synthetic records through ledger-component-0064 on pass 3.
Sequence markers 3202 and 3203 were observed with timeout 530 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0064
synthetic_sequence=3202
local_test_timeout_ms=530
synthetic_batch=10
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The compactor check ran 23 synthetic records through ledger-component-0064 on pass 4.
Sequence markers 3203 and 3204 were observed with timeout 537 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0064
synthetic_sequence=3203
local_test_timeout_ms=537
synthetic_batch=23
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The compactor check ran 36 synthetic records through ledger-component-0064 on pass 5.
Sequence markers 3204 and 3205 were observed with timeout 544 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0064
synthetic_sequence=3204
local_test_timeout_ms=544
synthetic_batch=36
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The compactor check ran 49 synthetic records through ledger-component-0064 on pass 6.
Sequence markers 3205 and 3206 were observed with timeout 551 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0064
synthetic_sequence=3205
local_test_timeout_ms=551
synthetic_batch=49
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The compactor check ran 62 synthetic records through ledger-component-0064 on pass 7.
Sequence markers 3206 and 3207 were observed with timeout 558 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0064
synthetic_sequence=3206
local_test_timeout_ms=558
synthetic_batch=62
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The compactor check ran 75 synthetic records through ledger-component-0064 on pass 8.
Sequence markers 3207 and 3208 were observed with timeout 565 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0064
synthetic_sequence=3207
local_test_timeout_ms=565
synthetic_batch=75
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The compactor check ran 88 synthetic records through ledger-component-0064 on pass 9.
Sequence markers 3208 and 3209 were observed with timeout 572 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0064
synthetic_sequence=3208
local_test_timeout_ms=572
synthetic_batch=88
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The compactor check ran 11 synthetic records through ledger-component-0064 on pass 10.
Sequence markers 3209 and 3210 were observed with timeout 579 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0064
synthetic_sequence=3209
local_test_timeout_ms=579
synthetic_batch=11
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The compactor check ran 24 synthetic records through ledger-component-0064 on pass 11.
Sequence markers 3210 and 3211 were observed with timeout 586 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0064
synthetic_sequence=3210
local_test_timeout_ms=586
synthetic_batch=24
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
