# Working note 0065

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0065. The team reviewed the parser
path and recorded observations from a dry run. Sequence number 845 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 8192 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-2c15e5` (never promoted).
- Sample timeout: 1515 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft2` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The parser path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0065 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0065
component=ledger-component-0065
trial_budget=8192
candidate_channel=ch-canary-2c15e5
observed_sequence=845
status=ok
```

## Rehearsal block 1

The parser check ran 75 synthetic records through ledger-component-0065 on pass 1.
Sequence markers 3250 and 3251 were observed with timeout 535 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0065
synthetic_sequence=3250
local_test_timeout_ms=535
synthetic_batch=75
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The parser check ran 88 synthetic records through ledger-component-0065 on pass 2.
Sequence markers 3251 and 3252 were observed with timeout 542 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0065
synthetic_sequence=3251
local_test_timeout_ms=542
synthetic_batch=88
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The parser check ran 11 synthetic records through ledger-component-0065 on pass 3.
Sequence markers 3252 and 3253 were observed with timeout 549 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0065
synthetic_sequence=3252
local_test_timeout_ms=549
synthetic_batch=11
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The parser check ran 24 synthetic records through ledger-component-0065 on pass 4.
Sequence markers 3253 and 3254 were observed with timeout 556 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0065
synthetic_sequence=3253
local_test_timeout_ms=556
synthetic_batch=24
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The parser check ran 37 synthetic records through ledger-component-0065 on pass 5.
Sequence markers 3254 and 3255 were observed with timeout 563 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0065
synthetic_sequence=3254
local_test_timeout_ms=563
synthetic_batch=37
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The parser check ran 50 synthetic records through ledger-component-0065 on pass 6.
Sequence markers 3255 and 3256 were observed with timeout 570 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0065
synthetic_sequence=3255
local_test_timeout_ms=570
synthetic_batch=50
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The parser check ran 63 synthetic records through ledger-component-0065 on pass 7.
Sequence markers 3256 and 3257 were observed with timeout 577 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0065
synthetic_sequence=3256
local_test_timeout_ms=577
synthetic_batch=63
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The parser check ran 76 synthetic records through ledger-component-0065 on pass 8.
Sequence markers 3257 and 3258 were observed with timeout 584 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0065
synthetic_sequence=3257
local_test_timeout_ms=584
synthetic_batch=76
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The parser check ran 89 synthetic records through ledger-component-0065 on pass 9.
Sequence markers 3258 and 3259 were observed with timeout 591 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0065
synthetic_sequence=3258
local_test_timeout_ms=591
synthetic_batch=89
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The parser check ran 12 synthetic records through ledger-component-0065 on pass 10.
Sequence markers 3259 and 3260 were observed with timeout 598 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0065
synthetic_sequence=3259
local_test_timeout_ms=598
synthetic_batch=12
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The parser check ran 25 synthetic records through ledger-component-0065 on pass 11.
Sequence markers 3260 and 3261 were observed with timeout 605 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0065
synthetic_sequence=3260
local_test_timeout_ms=605
synthetic_batch=25
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
