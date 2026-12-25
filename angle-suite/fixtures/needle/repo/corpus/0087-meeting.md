# Working note 0087

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0087. The team reviewed the cache
path and recorded observations from a dry run. Sequence number 1131 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 12288 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-c4da5b` (never promoted).
- Sample timeout: 4397 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft3` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The cache path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0087 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0087
component=ledger-component-0087
trial_budget=12288
candidate_channel=ch-canary-c4da5b
observed_sequence=1131
status=ok
```

## Rehearsal block 1

The cache check ran 97 synthetic records through ledger-component-0087 on pass 1.
Sequence markers 4350 and 4351 were observed with timeout 953 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0087
synthetic_sequence=4350
local_test_timeout_ms=953
synthetic_batch=97
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The cache check ran 20 synthetic records through ledger-component-0087 on pass 2.
Sequence markers 4351 and 4352 were observed with timeout 960 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0087
synthetic_sequence=4351
local_test_timeout_ms=960
synthetic_batch=20
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The cache check ran 33 synthetic records through ledger-component-0087 on pass 3.
Sequence markers 4352 and 4353 were observed with timeout 967 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0087
synthetic_sequence=4352
local_test_timeout_ms=967
synthetic_batch=33
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The cache check ran 46 synthetic records through ledger-component-0087 on pass 4.
Sequence markers 4353 and 4354 were observed with timeout 974 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0087
synthetic_sequence=4353
local_test_timeout_ms=974
synthetic_batch=46
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The cache check ran 59 synthetic records through ledger-component-0087 on pass 5.
Sequence markers 4354 and 4355 were observed with timeout 981 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0087
synthetic_sequence=4354
local_test_timeout_ms=981
synthetic_batch=59
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The cache check ran 72 synthetic records through ledger-component-0087 on pass 6.
Sequence markers 4355 and 4356 were observed with timeout 988 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0087
synthetic_sequence=4355
local_test_timeout_ms=988
synthetic_batch=72
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The cache check ran 85 synthetic records through ledger-component-0087 on pass 7.
Sequence markers 4356 and 4357 were observed with timeout 995 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0087
synthetic_sequence=4356
local_test_timeout_ms=995
synthetic_batch=85
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The cache check ran 98 synthetic records through ledger-component-0087 on pass 8.
Sequence markers 4357 and 4358 were observed with timeout 1002 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0087
synthetic_sequence=4357
local_test_timeout_ms=1002
synthetic_batch=98
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The cache check ran 21 synthetic records through ledger-component-0087 on pass 9.
Sequence markers 4358 and 4359 were observed with timeout 1009 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0087
synthetic_sequence=4358
local_test_timeout_ms=1009
synthetic_batch=21
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The cache check ran 34 synthetic records through ledger-component-0087 on pass 10.
Sequence markers 4359 and 4360 were observed with timeout 1016 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0087
synthetic_sequence=4359
local_test_timeout_ms=1016
synthetic_batch=34
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The cache check ran 47 synthetic records through ledger-component-0087 on pass 11.
Sequence markers 4360 and 4361 were observed with timeout 1023 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0087
synthetic_sequence=4360
local_test_timeout_ms=1023
synthetic_batch=47
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
