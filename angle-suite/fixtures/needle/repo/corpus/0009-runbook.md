# Working note 0009

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0009. The team reviewed the compactor
path and recorded observations from a dry run. Sequence number 117 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 8192 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-8ff347` (never promoted).
- Sample timeout: 2179 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft2` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The compactor path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0009 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0009
component=ledger-component-0009
trial_budget=8192
candidate_channel=ch-canary-8ff347
observed_sequence=117
status=ok
```

## Rehearsal block 1

The compactor check ran 19 synthetic records through ledger-component-0009 on pass 1.
Sequence markers 450 and 451 were observed with timeout 371 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0009
synthetic_sequence=450
local_test_timeout_ms=371
synthetic_batch=19
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The compactor check ran 32 synthetic records through ledger-component-0009 on pass 2.
Sequence markers 451 and 452 were observed with timeout 378 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0009
synthetic_sequence=451
local_test_timeout_ms=378
synthetic_batch=32
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The compactor check ran 45 synthetic records through ledger-component-0009 on pass 3.
Sequence markers 452 and 453 were observed with timeout 385 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0009
synthetic_sequence=452
local_test_timeout_ms=385
synthetic_batch=45
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The compactor check ran 58 synthetic records through ledger-component-0009 on pass 4.
Sequence markers 453 and 454 were observed with timeout 392 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0009
synthetic_sequence=453
local_test_timeout_ms=392
synthetic_batch=58
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The compactor check ran 71 synthetic records through ledger-component-0009 on pass 5.
Sequence markers 454 and 455 were observed with timeout 399 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0009
synthetic_sequence=454
local_test_timeout_ms=399
synthetic_batch=71
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The compactor check ran 84 synthetic records through ledger-component-0009 on pass 6.
Sequence markers 455 and 456 were observed with timeout 406 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0009
synthetic_sequence=455
local_test_timeout_ms=406
synthetic_batch=84
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The compactor check ran 97 synthetic records through ledger-component-0009 on pass 7.
Sequence markers 456 and 457 were observed with timeout 413 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0009
synthetic_sequence=456
local_test_timeout_ms=413
synthetic_batch=97
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The compactor check ran 20 synthetic records through ledger-component-0009 on pass 8.
Sequence markers 457 and 458 were observed with timeout 420 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0009
synthetic_sequence=457
local_test_timeout_ms=420
synthetic_batch=20
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The compactor check ran 33 synthetic records through ledger-component-0009 on pass 9.
Sequence markers 458 and 459 were observed with timeout 427 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0009
synthetic_sequence=458
local_test_timeout_ms=427
synthetic_batch=33
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The compactor check ran 46 synthetic records through ledger-component-0009 on pass 10.
Sequence markers 459 and 460 were observed with timeout 434 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0009
synthetic_sequence=459
local_test_timeout_ms=434
synthetic_batch=46
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The compactor check ran 59 synthetic records through ledger-component-0009 on pass 11.
Sequence markers 460 and 461 were observed with timeout 441 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0009
synthetic_sequence=460
local_test_timeout_ms=441
synthetic_batch=59
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
