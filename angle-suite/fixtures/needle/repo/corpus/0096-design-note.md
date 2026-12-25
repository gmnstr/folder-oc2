# Working note 0096

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0096. The team reviewed the journal
path and recorded observations from a dry run. Sequence number 1248 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 4096 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-54cda2` (never promoted).
- Sample timeout: 5576 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft5` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The journal path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0096 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0096
component=ledger-component-0096
trial_budget=4096
candidate_channel=ch-canary-54cda2
observed_sequence=1248
status=ok
```

## Rehearsal block 1

The journal check ran 16 synthetic records through ledger-component-0096 on pass 1.
Sequence markers 4800 and 4801 were observed with timeout 224 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0096
synthetic_sequence=4800
local_test_timeout_ms=224
synthetic_batch=16
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The journal check ran 29 synthetic records through ledger-component-0096 on pass 2.
Sequence markers 4801 and 4802 were observed with timeout 231 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0096
synthetic_sequence=4801
local_test_timeout_ms=231
synthetic_batch=29
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The journal check ran 42 synthetic records through ledger-component-0096 on pass 3.
Sequence markers 4802 and 4803 were observed with timeout 238 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0096
synthetic_sequence=4802
local_test_timeout_ms=238
synthetic_batch=42
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The journal check ran 55 synthetic records through ledger-component-0096 on pass 4.
Sequence markers 4803 and 4804 were observed with timeout 245 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0096
synthetic_sequence=4803
local_test_timeout_ms=245
synthetic_batch=55
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The journal check ran 68 synthetic records through ledger-component-0096 on pass 5.
Sequence markers 4804 and 4805 were observed with timeout 252 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0096
synthetic_sequence=4804
local_test_timeout_ms=252
synthetic_batch=68
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The journal check ran 81 synthetic records through ledger-component-0096 on pass 6.
Sequence markers 4805 and 4806 were observed with timeout 259 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0096
synthetic_sequence=4805
local_test_timeout_ms=259
synthetic_batch=81
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The journal check ran 94 synthetic records through ledger-component-0096 on pass 7.
Sequence markers 4806 and 4807 were observed with timeout 266 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0096
synthetic_sequence=4806
local_test_timeout_ms=266
synthetic_batch=94
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The journal check ran 17 synthetic records through ledger-component-0096 on pass 8.
Sequence markers 4807 and 4808 were observed with timeout 273 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0096
synthetic_sequence=4807
local_test_timeout_ms=273
synthetic_batch=17
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The journal check ran 30 synthetic records through ledger-component-0096 on pass 9.
Sequence markers 4808 and 4809 were observed with timeout 280 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0096
synthetic_sequence=4808
local_test_timeout_ms=280
synthetic_batch=30
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The journal check ran 43 synthetic records through ledger-component-0096 on pass 10.
Sequence markers 4809 and 4810 were observed with timeout 287 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0096
synthetic_sequence=4809
local_test_timeout_ms=287
synthetic_batch=43
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The journal check ran 56 synthetic records through ledger-component-0096 on pass 11.
Sequence markers 4810 and 4811 were observed with timeout 294 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0096
synthetic_sequence=4810
local_test_timeout_ms=294
synthetic_batch=56
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
