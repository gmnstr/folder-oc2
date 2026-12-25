# Working note 0105

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0105. The team reviewed the parser
path and recorded observations from a dry run. Sequence number 1365 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 8192 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-e4c0e9` (never promoted).
- Sample timeout: 6755 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft0` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The parser path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0105 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0105
component=ledger-component-0105
trial_budget=8192
candidate_channel=ch-canary-e4c0e9
observed_sequence=1365
status=ok
```

## Rehearsal block 1

The parser check ran 25 synthetic records through ledger-component-0105 on pass 1.
Sequence markers 5250 and 5251 were observed with timeout 395 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0105
synthetic_sequence=5250
local_test_timeout_ms=395
synthetic_batch=25
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The parser check ran 38 synthetic records through ledger-component-0105 on pass 2.
Sequence markers 5251 and 5252 were observed with timeout 402 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0105
synthetic_sequence=5251
local_test_timeout_ms=402
synthetic_batch=38
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The parser check ran 51 synthetic records through ledger-component-0105 on pass 3.
Sequence markers 5252 and 5253 were observed with timeout 409 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0105
synthetic_sequence=5252
local_test_timeout_ms=409
synthetic_batch=51
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The parser check ran 64 synthetic records through ledger-component-0105 on pass 4.
Sequence markers 5253 and 5254 were observed with timeout 416 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0105
synthetic_sequence=5253
local_test_timeout_ms=416
synthetic_batch=64
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The parser check ran 77 synthetic records through ledger-component-0105 on pass 5.
Sequence markers 5254 and 5255 were observed with timeout 423 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0105
synthetic_sequence=5254
local_test_timeout_ms=423
synthetic_batch=77
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The parser check ran 90 synthetic records through ledger-component-0105 on pass 6.
Sequence markers 5255 and 5256 were observed with timeout 430 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0105
synthetic_sequence=5255
local_test_timeout_ms=430
synthetic_batch=90
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The parser check ran 13 synthetic records through ledger-component-0105 on pass 7.
Sequence markers 5256 and 5257 were observed with timeout 437 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0105
synthetic_sequence=5256
local_test_timeout_ms=437
synthetic_batch=13
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The parser check ran 26 synthetic records through ledger-component-0105 on pass 8.
Sequence markers 5257 and 5258 were observed with timeout 444 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0105
synthetic_sequence=5257
local_test_timeout_ms=444
synthetic_batch=26
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The parser check ran 39 synthetic records through ledger-component-0105 on pass 9.
Sequence markers 5258 and 5259 were observed with timeout 451 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0105
synthetic_sequence=5258
local_test_timeout_ms=451
synthetic_batch=39
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The parser check ran 52 synthetic records through ledger-component-0105 on pass 10.
Sequence markers 5259 and 5260 were observed with timeout 458 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0105
synthetic_sequence=5259
local_test_timeout_ms=458
synthetic_batch=52
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The parser check ran 65 synthetic records through ledger-component-0105 on pass 11.
Sequence markers 5260 and 5261 were observed with timeout 465 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0105
synthetic_sequence=5260
local_test_timeout_ms=465
synthetic_batch=65
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
