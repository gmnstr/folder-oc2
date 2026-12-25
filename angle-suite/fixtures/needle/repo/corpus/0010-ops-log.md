# Working note 0010

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0010. The team reviewed the parser
path and recorded observations from a dry run. Sequence number 130 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 2048 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-2e2ac0` (never promoted).
- Sample timeout: 2310 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft3` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The parser path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0010 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0010
component=ledger-component-0010
trial_budget=2048
candidate_channel=ch-canary-2e2ac0
observed_sequence=130
status=ok
```

## Rehearsal block 1

The parser check ran 20 synthetic records through ledger-component-0010 on pass 1.
Sequence markers 500 and 501 were observed with timeout 390 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0010
synthetic_sequence=500
local_test_timeout_ms=390
synthetic_batch=20
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The parser check ran 33 synthetic records through ledger-component-0010 on pass 2.
Sequence markers 501 and 502 were observed with timeout 397 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0010
synthetic_sequence=501
local_test_timeout_ms=397
synthetic_batch=33
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The parser check ran 46 synthetic records through ledger-component-0010 on pass 3.
Sequence markers 502 and 503 were observed with timeout 404 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0010
synthetic_sequence=502
local_test_timeout_ms=404
synthetic_batch=46
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The parser check ran 59 synthetic records through ledger-component-0010 on pass 4.
Sequence markers 503 and 504 were observed with timeout 411 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0010
synthetic_sequence=503
local_test_timeout_ms=411
synthetic_batch=59
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The parser check ran 72 synthetic records through ledger-component-0010 on pass 5.
Sequence markers 504 and 505 were observed with timeout 418 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0010
synthetic_sequence=504
local_test_timeout_ms=418
synthetic_batch=72
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The parser check ran 85 synthetic records through ledger-component-0010 on pass 6.
Sequence markers 505 and 506 were observed with timeout 425 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0010
synthetic_sequence=505
local_test_timeout_ms=425
synthetic_batch=85
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The parser check ran 98 synthetic records through ledger-component-0010 on pass 7.
Sequence markers 506 and 507 were observed with timeout 432 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0010
synthetic_sequence=506
local_test_timeout_ms=432
synthetic_batch=98
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The parser check ran 21 synthetic records through ledger-component-0010 on pass 8.
Sequence markers 507 and 508 were observed with timeout 439 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0010
synthetic_sequence=507
local_test_timeout_ms=439
synthetic_batch=21
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The parser check ran 34 synthetic records through ledger-component-0010 on pass 9.
Sequence markers 508 and 509 were observed with timeout 446 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0010
synthetic_sequence=508
local_test_timeout_ms=446
synthetic_batch=34
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The parser check ran 47 synthetic records through ledger-component-0010 on pass 10.
Sequence markers 509 and 510 were observed with timeout 453 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0010
synthetic_sequence=509
local_test_timeout_ms=453
synthetic_batch=47
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The parser check ran 60 synthetic records through ledger-component-0010 on pass 11.
Sequence markers 510 and 511 were observed with timeout 460 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0010
synthetic_sequence=510
local_test_timeout_ms=460
synthetic_batch=60
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
