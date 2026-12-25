# Working note 0107

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0107. The team reviewed the cache
path and recorded observations from a dry run. Sequence number 1391 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 12288 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-212fdc` (never promoted).
- Sample timeout: 7017 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft2` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The cache path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0107 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0107
component=ledger-component-0107
trial_budget=12288
candidate_channel=ch-canary-212fdc
observed_sequence=1391
status=ok
```

## Rehearsal block 1

The cache check ran 27 synthetic records through ledger-component-0107 on pass 1.
Sequence markers 5350 and 5351 were observed with timeout 433 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0107
synthetic_sequence=5350
local_test_timeout_ms=433
synthetic_batch=27
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The cache check ran 40 synthetic records through ledger-component-0107 on pass 2.
Sequence markers 5351 and 5352 were observed with timeout 440 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0107
synthetic_sequence=5351
local_test_timeout_ms=440
synthetic_batch=40
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The cache check ran 53 synthetic records through ledger-component-0107 on pass 3.
Sequence markers 5352 and 5353 were observed with timeout 447 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0107
synthetic_sequence=5352
local_test_timeout_ms=447
synthetic_batch=53
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The cache check ran 66 synthetic records through ledger-component-0107 on pass 4.
Sequence markers 5353 and 5354 were observed with timeout 454 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0107
synthetic_sequence=5353
local_test_timeout_ms=454
synthetic_batch=66
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The cache check ran 79 synthetic records through ledger-component-0107 on pass 5.
Sequence markers 5354 and 5355 were observed with timeout 461 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0107
synthetic_sequence=5354
local_test_timeout_ms=461
synthetic_batch=79
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The cache check ran 92 synthetic records through ledger-component-0107 on pass 6.
Sequence markers 5355 and 5356 were observed with timeout 468 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0107
synthetic_sequence=5355
local_test_timeout_ms=468
synthetic_batch=92
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The cache check ran 15 synthetic records through ledger-component-0107 on pass 7.
Sequence markers 5356 and 5357 were observed with timeout 475 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0107
synthetic_sequence=5356
local_test_timeout_ms=475
synthetic_batch=15
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The cache check ran 28 synthetic records through ledger-component-0107 on pass 8.
Sequence markers 5357 and 5358 were observed with timeout 482 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0107
synthetic_sequence=5357
local_test_timeout_ms=482
synthetic_batch=28
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The cache check ran 41 synthetic records through ledger-component-0107 on pass 9.
Sequence markers 5358 and 5359 were observed with timeout 489 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0107
synthetic_sequence=5358
local_test_timeout_ms=489
synthetic_batch=41
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The cache check ran 54 synthetic records through ledger-component-0107 on pass 10.
Sequence markers 5359 and 5360 were observed with timeout 496 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0107
synthetic_sequence=5359
local_test_timeout_ms=496
synthetic_batch=54
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The cache check ran 67 synthetic records through ledger-component-0107 on pass 11.
Sequence markers 5360 and 5361 were observed with timeout 503 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0107
synthetic_sequence=5360
local_test_timeout_ms=503
synthetic_batch=67
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
