# Working note 0102

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0102. The team reviewed the cache
path and recorded observations from a dry run. Sequence number 1326 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 2048 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-a1a7c8` (never promoted).
- Sample timeout: 6362 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft4` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The cache path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0102 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0102
component=ledger-component-0102
trial_budget=2048
candidate_channel=ch-canary-a1a7c8
observed_sequence=1326
status=ok
```

## Rehearsal block 1

The cache check ran 22 synthetic records through ledger-component-0102 on pass 1.
Sequence markers 5100 and 5101 were observed with timeout 338 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0102
synthetic_sequence=5100
local_test_timeout_ms=338
synthetic_batch=22
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The cache check ran 35 synthetic records through ledger-component-0102 on pass 2.
Sequence markers 5101 and 5102 were observed with timeout 345 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0102
synthetic_sequence=5101
local_test_timeout_ms=345
synthetic_batch=35
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The cache check ran 48 synthetic records through ledger-component-0102 on pass 3.
Sequence markers 5102 and 5103 were observed with timeout 352 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0102
synthetic_sequence=5102
local_test_timeout_ms=352
synthetic_batch=48
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The cache check ran 61 synthetic records through ledger-component-0102 on pass 4.
Sequence markers 5103 and 5104 were observed with timeout 359 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0102
synthetic_sequence=5103
local_test_timeout_ms=359
synthetic_batch=61
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The cache check ran 74 synthetic records through ledger-component-0102 on pass 5.
Sequence markers 5104 and 5105 were observed with timeout 366 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0102
synthetic_sequence=5104
local_test_timeout_ms=366
synthetic_batch=74
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The cache check ran 87 synthetic records through ledger-component-0102 on pass 6.
Sequence markers 5105 and 5106 were observed with timeout 373 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0102
synthetic_sequence=5105
local_test_timeout_ms=373
synthetic_batch=87
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The cache check ran 10 synthetic records through ledger-component-0102 on pass 7.
Sequence markers 5106 and 5107 were observed with timeout 380 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0102
synthetic_sequence=5106
local_test_timeout_ms=380
synthetic_batch=10
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The cache check ran 23 synthetic records through ledger-component-0102 on pass 8.
Sequence markers 5107 and 5108 were observed with timeout 387 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0102
synthetic_sequence=5107
local_test_timeout_ms=387
synthetic_batch=23
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The cache check ran 36 synthetic records through ledger-component-0102 on pass 9.
Sequence markers 5108 and 5109 were observed with timeout 394 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0102
synthetic_sequence=5108
local_test_timeout_ms=394
synthetic_batch=36
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The cache check ran 49 synthetic records through ledger-component-0102 on pass 10.
Sequence markers 5109 and 5110 were observed with timeout 401 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0102
synthetic_sequence=5109
local_test_timeout_ms=401
synthetic_batch=49
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The cache check ran 62 synthetic records through ledger-component-0102 on pass 11.
Sequence markers 5110 and 5111 were observed with timeout 408 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0102
synthetic_sequence=5110
local_test_timeout_ms=408
synthetic_batch=62
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
