# Working note 0007

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0007. The team reviewed the cache
path and recorded observations from a dry run. Sequence number 91 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 12288 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-538453` (never promoted).
- Sample timeout: 1917 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft0` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The cache path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0007 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0007
component=ledger-component-0007
trial_budget=12288
candidate_channel=ch-canary-538453
observed_sequence=91
status=ok
```

## Rehearsal block 1

The cache check ran 17 synthetic records through ledger-component-0007 on pass 1.
Sequence markers 350 and 351 were observed with timeout 333 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0007
synthetic_sequence=350
local_test_timeout_ms=333
synthetic_batch=17
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The cache check ran 30 synthetic records through ledger-component-0007 on pass 2.
Sequence markers 351 and 352 were observed with timeout 340 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0007
synthetic_sequence=351
local_test_timeout_ms=340
synthetic_batch=30
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The cache check ran 43 synthetic records through ledger-component-0007 on pass 3.
Sequence markers 352 and 353 were observed with timeout 347 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0007
synthetic_sequence=352
local_test_timeout_ms=347
synthetic_batch=43
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The cache check ran 56 synthetic records through ledger-component-0007 on pass 4.
Sequence markers 353 and 354 were observed with timeout 354 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0007
synthetic_sequence=353
local_test_timeout_ms=354
synthetic_batch=56
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The cache check ran 69 synthetic records through ledger-component-0007 on pass 5.
Sequence markers 354 and 355 were observed with timeout 361 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0007
synthetic_sequence=354
local_test_timeout_ms=361
synthetic_batch=69
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The cache check ran 82 synthetic records through ledger-component-0007 on pass 6.
Sequence markers 355 and 356 were observed with timeout 368 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0007
synthetic_sequence=355
local_test_timeout_ms=368
synthetic_batch=82
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The cache check ran 95 synthetic records through ledger-component-0007 on pass 7.
Sequence markers 356 and 357 were observed with timeout 375 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0007
synthetic_sequence=356
local_test_timeout_ms=375
synthetic_batch=95
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The cache check ran 18 synthetic records through ledger-component-0007 on pass 8.
Sequence markers 357 and 358 were observed with timeout 382 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0007
synthetic_sequence=357
local_test_timeout_ms=382
synthetic_batch=18
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The cache check ran 31 synthetic records through ledger-component-0007 on pass 9.
Sequence markers 358 and 359 were observed with timeout 389 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0007
synthetic_sequence=358
local_test_timeout_ms=389
synthetic_batch=31
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The cache check ran 44 synthetic records through ledger-component-0007 on pass 10.
Sequence markers 359 and 360 were observed with timeout 396 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0007
synthetic_sequence=359
local_test_timeout_ms=396
synthetic_batch=44
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The cache check ran 57 synthetic records through ledger-component-0007 on pass 11.
Sequence markers 360 and 361 were observed with timeout 403 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0007
synthetic_sequence=360
local_test_timeout_ms=403
synthetic_batch=57
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
