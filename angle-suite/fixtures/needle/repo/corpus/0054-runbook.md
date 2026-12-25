# Working note 0054

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0054. The team reviewed the compactor
path and recorded observations from a dry run. Sequence number 702 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 2048 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-5fb3ab` (never promoted).
- Sample timeout: 8074 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft5` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The compactor path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0054 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0054
component=ledger-component-0054
trial_budget=2048
candidate_channel=ch-canary-5fb3ab
observed_sequence=702
status=ok
```

## Rehearsal block 1

The compactor check ran 64 synthetic records through ledger-component-0054 on pass 1.
Sequence markers 2700 and 2701 were observed with timeout 326 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0054
synthetic_sequence=2700
local_test_timeout_ms=326
synthetic_batch=64
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The compactor check ran 77 synthetic records through ledger-component-0054 on pass 2.
Sequence markers 2701 and 2702 were observed with timeout 333 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0054
synthetic_sequence=2701
local_test_timeout_ms=333
synthetic_batch=77
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The compactor check ran 90 synthetic records through ledger-component-0054 on pass 3.
Sequence markers 2702 and 2703 were observed with timeout 340 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0054
synthetic_sequence=2702
local_test_timeout_ms=340
synthetic_batch=90
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The compactor check ran 13 synthetic records through ledger-component-0054 on pass 4.
Sequence markers 2703 and 2704 were observed with timeout 347 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0054
synthetic_sequence=2703
local_test_timeout_ms=347
synthetic_batch=13
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The compactor check ran 26 synthetic records through ledger-component-0054 on pass 5.
Sequence markers 2704 and 2705 were observed with timeout 354 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0054
synthetic_sequence=2704
local_test_timeout_ms=354
synthetic_batch=26
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The compactor check ran 39 synthetic records through ledger-component-0054 on pass 6.
Sequence markers 2705 and 2706 were observed with timeout 361 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0054
synthetic_sequence=2705
local_test_timeout_ms=361
synthetic_batch=39
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The compactor check ran 52 synthetic records through ledger-component-0054 on pass 7.
Sequence markers 2706 and 2707 were observed with timeout 368 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0054
synthetic_sequence=2706
local_test_timeout_ms=368
synthetic_batch=52
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The compactor check ran 65 synthetic records through ledger-component-0054 on pass 8.
Sequence markers 2707 and 2708 were observed with timeout 375 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0054
synthetic_sequence=2707
local_test_timeout_ms=375
synthetic_batch=65
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The compactor check ran 78 synthetic records through ledger-component-0054 on pass 9.
Sequence markers 2708 and 2709 were observed with timeout 382 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0054
synthetic_sequence=2708
local_test_timeout_ms=382
synthetic_batch=78
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The compactor check ran 91 synthetic records through ledger-component-0054 on pass 10.
Sequence markers 2709 and 2710 were observed with timeout 389 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0054
synthetic_sequence=2709
local_test_timeout_ms=389
synthetic_batch=91
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The compactor check ran 14 synthetic records through ledger-component-0054 on pass 11.
Sequence markers 2710 and 2711 were observed with timeout 396 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0054
synthetic_sequence=2710
local_test_timeout_ms=396
synthetic_batch=14
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
