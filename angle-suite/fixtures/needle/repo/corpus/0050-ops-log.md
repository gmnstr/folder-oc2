# Working note 0050

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0050. The team reviewed the parser
path and recorded observations from a dry run. Sequence number 650 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 2048 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-e6d5c4` (never promoted).
- Sample timeout: 7550 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft1` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The parser path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0050 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0050
component=ledger-component-0050
trial_budget=2048
candidate_channel=ch-canary-e6d5c4
observed_sequence=650
status=ok
```

## Rehearsal block 1

The parser check ran 60 synthetic records through ledger-component-0050 on pass 1.
Sequence markers 2500 and 2501 were observed with timeout 250 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0050
synthetic_sequence=2500
local_test_timeout_ms=250
synthetic_batch=60
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The parser check ran 73 synthetic records through ledger-component-0050 on pass 2.
Sequence markers 2501 and 2502 were observed with timeout 257 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0050
synthetic_sequence=2501
local_test_timeout_ms=257
synthetic_batch=73
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The parser check ran 86 synthetic records through ledger-component-0050 on pass 3.
Sequence markers 2502 and 2503 were observed with timeout 264 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0050
synthetic_sequence=2502
local_test_timeout_ms=264
synthetic_batch=86
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The parser check ran 99 synthetic records through ledger-component-0050 on pass 4.
Sequence markers 2503 and 2504 were observed with timeout 271 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0050
synthetic_sequence=2503
local_test_timeout_ms=271
synthetic_batch=99
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The parser check ran 22 synthetic records through ledger-component-0050 on pass 5.
Sequence markers 2504 and 2505 were observed with timeout 278 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0050
synthetic_sequence=2504
local_test_timeout_ms=278
synthetic_batch=22
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The parser check ran 35 synthetic records through ledger-component-0050 on pass 6.
Sequence markers 2505 and 2506 were observed with timeout 285 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0050
synthetic_sequence=2505
local_test_timeout_ms=285
synthetic_batch=35
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The parser check ran 48 synthetic records through ledger-component-0050 on pass 7.
Sequence markers 2506 and 2507 were observed with timeout 292 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0050
synthetic_sequence=2506
local_test_timeout_ms=292
synthetic_batch=48
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The parser check ran 61 synthetic records through ledger-component-0050 on pass 8.
Sequence markers 2507 and 2508 were observed with timeout 299 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0050
synthetic_sequence=2507
local_test_timeout_ms=299
synthetic_batch=61
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The parser check ran 74 synthetic records through ledger-component-0050 on pass 9.
Sequence markers 2508 and 2509 were observed with timeout 306 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0050
synthetic_sequence=2508
local_test_timeout_ms=306
synthetic_batch=74
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The parser check ran 87 synthetic records through ledger-component-0050 on pass 10.
Sequence markers 2509 and 2510 were observed with timeout 313 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0050
synthetic_sequence=2509
local_test_timeout_ms=313
synthetic_batch=87
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The parser check ran 10 synthetic records through ledger-component-0050 on pass 11.
Sequence markers 2510 and 2511 were observed with timeout 320 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0050
synthetic_sequence=2510
local_test_timeout_ms=320
synthetic_batch=10
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
