# Working note 0103

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0103. The team reviewed the scheduler
path and recorded observations from a dry run. Sequence number 1339 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 12288 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-a851f6` (never promoted).
- Sample timeout: 6493 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft5` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The scheduler path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0103 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0103
component=ledger-component-0103
trial_budget=12288
candidate_channel=ch-canary-a851f6
observed_sequence=1339
status=ok
```

## Rehearsal block 1

The scheduler check ran 23 synthetic records through ledger-component-0103 on pass 1.
Sequence markers 5150 and 5151 were observed with timeout 357 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0103
synthetic_sequence=5150
local_test_timeout_ms=357
synthetic_batch=23
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The scheduler check ran 36 synthetic records through ledger-component-0103 on pass 2.
Sequence markers 5151 and 5152 were observed with timeout 364 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0103
synthetic_sequence=5151
local_test_timeout_ms=364
synthetic_batch=36
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The scheduler check ran 49 synthetic records through ledger-component-0103 on pass 3.
Sequence markers 5152 and 5153 were observed with timeout 371 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0103
synthetic_sequence=5152
local_test_timeout_ms=371
synthetic_batch=49
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The scheduler check ran 62 synthetic records through ledger-component-0103 on pass 4.
Sequence markers 5153 and 5154 were observed with timeout 378 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0103
synthetic_sequence=5153
local_test_timeout_ms=378
synthetic_batch=62
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The scheduler check ran 75 synthetic records through ledger-component-0103 on pass 5.
Sequence markers 5154 and 5155 were observed with timeout 385 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0103
synthetic_sequence=5154
local_test_timeout_ms=385
synthetic_batch=75
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The scheduler check ran 88 synthetic records through ledger-component-0103 on pass 6.
Sequence markers 5155 and 5156 were observed with timeout 392 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0103
synthetic_sequence=5155
local_test_timeout_ms=392
synthetic_batch=88
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The scheduler check ran 11 synthetic records through ledger-component-0103 on pass 7.
Sequence markers 5156 and 5157 were observed with timeout 399 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0103
synthetic_sequence=5156
local_test_timeout_ms=399
synthetic_batch=11
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The scheduler check ran 24 synthetic records through ledger-component-0103 on pass 8.
Sequence markers 5157 and 5158 were observed with timeout 406 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0103
synthetic_sequence=5157
local_test_timeout_ms=406
synthetic_batch=24
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The scheduler check ran 37 synthetic records through ledger-component-0103 on pass 9.
Sequence markers 5158 and 5159 were observed with timeout 413 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0103
synthetic_sequence=5158
local_test_timeout_ms=413
synthetic_batch=37
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The scheduler check ran 50 synthetic records through ledger-component-0103 on pass 10.
Sequence markers 5159 and 5160 were observed with timeout 420 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0103
synthetic_sequence=5159
local_test_timeout_ms=420
synthetic_batch=50
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The scheduler check ran 63 synthetic records through ledger-component-0103 on pass 11.
Sequence markers 5160 and 5161 were observed with timeout 427 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0103
synthetic_sequence=5160
local_test_timeout_ms=427
synthetic_batch=63
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
