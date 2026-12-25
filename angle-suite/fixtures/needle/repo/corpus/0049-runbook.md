# Working note 0049

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0049. The team reviewed the compactor
path and recorded observations from a dry run. Sequence number 637 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 8192 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-489e4a` (never promoted).
- Sample timeout: 7419 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft0` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The compactor path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0049 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0049
component=ledger-component-0049
trial_budget=8192
candidate_channel=ch-canary-489e4a
observed_sequence=637
status=ok
```

## Rehearsal block 1

The compactor check ran 59 synthetic records through ledger-component-0049 on pass 1.
Sequence markers 2450 and 2451 were observed with timeout 231 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0049
synthetic_sequence=2450
local_test_timeout_ms=231
synthetic_batch=59
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The compactor check ran 72 synthetic records through ledger-component-0049 on pass 2.
Sequence markers 2451 and 2452 were observed with timeout 238 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0049
synthetic_sequence=2451
local_test_timeout_ms=238
synthetic_batch=72
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The compactor check ran 85 synthetic records through ledger-component-0049 on pass 3.
Sequence markers 2452 and 2453 were observed with timeout 245 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0049
synthetic_sequence=2452
local_test_timeout_ms=245
synthetic_batch=85
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The compactor check ran 98 synthetic records through ledger-component-0049 on pass 4.
Sequence markers 2453 and 2454 were observed with timeout 252 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0049
synthetic_sequence=2453
local_test_timeout_ms=252
synthetic_batch=98
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The compactor check ran 21 synthetic records through ledger-component-0049 on pass 5.
Sequence markers 2454 and 2455 were observed with timeout 259 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0049
synthetic_sequence=2454
local_test_timeout_ms=259
synthetic_batch=21
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The compactor check ran 34 synthetic records through ledger-component-0049 on pass 6.
Sequence markers 2455 and 2456 were observed with timeout 266 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0049
synthetic_sequence=2455
local_test_timeout_ms=266
synthetic_batch=34
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The compactor check ran 47 synthetic records through ledger-component-0049 on pass 7.
Sequence markers 2456 and 2457 were observed with timeout 273 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0049
synthetic_sequence=2456
local_test_timeout_ms=273
synthetic_batch=47
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The compactor check ran 60 synthetic records through ledger-component-0049 on pass 8.
Sequence markers 2457 and 2458 were observed with timeout 280 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0049
synthetic_sequence=2457
local_test_timeout_ms=280
synthetic_batch=60
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The compactor check ran 73 synthetic records through ledger-component-0049 on pass 9.
Sequence markers 2458 and 2459 were observed with timeout 287 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0049
synthetic_sequence=2458
local_test_timeout_ms=287
synthetic_batch=73
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The compactor check ran 86 synthetic records through ledger-component-0049 on pass 10.
Sequence markers 2459 and 2460 were observed with timeout 294 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0049
synthetic_sequence=2459
local_test_timeout_ms=294
synthetic_batch=86
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The compactor check ran 99 synthetic records through ledger-component-0049 on pass 11.
Sequence markers 2460 and 2461 were observed with timeout 301 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0049
synthetic_sequence=2460
local_test_timeout_ms=301
synthetic_batch=99
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
