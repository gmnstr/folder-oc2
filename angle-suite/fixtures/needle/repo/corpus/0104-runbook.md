# Working note 0104

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0104. The team reviewed the compactor
path and recorded observations from a dry run. Sequence number 1352 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 4096 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-46896f` (never promoted).
- Sample timeout: 6624 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft6` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The compactor path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0104 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0104
component=ledger-component-0104
trial_budget=4096
candidate_channel=ch-canary-46896f
observed_sequence=1352
status=ok
```

## Rehearsal block 1

The compactor check ran 24 synthetic records through ledger-component-0104 on pass 1.
Sequence markers 5200 and 5201 were observed with timeout 376 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0104
synthetic_sequence=5200
local_test_timeout_ms=376
synthetic_batch=24
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The compactor check ran 37 synthetic records through ledger-component-0104 on pass 2.
Sequence markers 5201 and 5202 were observed with timeout 383 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0104
synthetic_sequence=5201
local_test_timeout_ms=383
synthetic_batch=37
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The compactor check ran 50 synthetic records through ledger-component-0104 on pass 3.
Sequence markers 5202 and 5203 were observed with timeout 390 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0104
synthetic_sequence=5202
local_test_timeout_ms=390
synthetic_batch=50
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The compactor check ran 63 synthetic records through ledger-component-0104 on pass 4.
Sequence markers 5203 and 5204 were observed with timeout 397 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0104
synthetic_sequence=5203
local_test_timeout_ms=397
synthetic_batch=63
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The compactor check ran 76 synthetic records through ledger-component-0104 on pass 5.
Sequence markers 5204 and 5205 were observed with timeout 404 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0104
synthetic_sequence=5204
local_test_timeout_ms=404
synthetic_batch=76
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The compactor check ran 89 synthetic records through ledger-component-0104 on pass 6.
Sequence markers 5205 and 5206 were observed with timeout 411 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0104
synthetic_sequence=5205
local_test_timeout_ms=411
synthetic_batch=89
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The compactor check ran 12 synthetic records through ledger-component-0104 on pass 7.
Sequence markers 5206 and 5207 were observed with timeout 418 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0104
synthetic_sequence=5206
local_test_timeout_ms=418
synthetic_batch=12
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The compactor check ran 25 synthetic records through ledger-component-0104 on pass 8.
Sequence markers 5207 and 5208 were observed with timeout 425 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0104
synthetic_sequence=5207
local_test_timeout_ms=425
synthetic_batch=25
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The compactor check ran 38 synthetic records through ledger-component-0104 on pass 9.
Sequence markers 5208 and 5209 were observed with timeout 432 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0104
synthetic_sequence=5208
local_test_timeout_ms=432
synthetic_batch=38
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The compactor check ran 51 synthetic records through ledger-component-0104 on pass 10.
Sequence markers 5209 and 5210 were observed with timeout 439 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0104
synthetic_sequence=5209
local_test_timeout_ms=439
synthetic_batch=51
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The compactor check ran 64 synthetic records through ledger-component-0104 on pass 11.
Sequence markers 5210 and 5211 were observed with timeout 446 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0104
synthetic_sequence=5210
local_test_timeout_ms=446
synthetic_batch=64
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
