# Working note 0055

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0055. The team reviewed the parser
path and recorded observations from a dry run. Sequence number 715 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 12288 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-fdeb25` (never promoted).
- Sample timeout: 8205 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft6` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The parser path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0055 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0055
component=ledger-component-0055
trial_budget=12288
candidate_channel=ch-canary-fdeb25
observed_sequence=715
status=ok
```

## Rehearsal block 1

The parser check ran 65 synthetic records through ledger-component-0055 on pass 1.
Sequence markers 2750 and 2751 were observed with timeout 345 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0055
synthetic_sequence=2750
local_test_timeout_ms=345
synthetic_batch=65
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The parser check ran 78 synthetic records through ledger-component-0055 on pass 2.
Sequence markers 2751 and 2752 were observed with timeout 352 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0055
synthetic_sequence=2751
local_test_timeout_ms=352
synthetic_batch=78
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The parser check ran 91 synthetic records through ledger-component-0055 on pass 3.
Sequence markers 2752 and 2753 were observed with timeout 359 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0055
synthetic_sequence=2752
local_test_timeout_ms=359
synthetic_batch=91
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The parser check ran 14 synthetic records through ledger-component-0055 on pass 4.
Sequence markers 2753 and 2754 were observed with timeout 366 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0055
synthetic_sequence=2753
local_test_timeout_ms=366
synthetic_batch=14
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The parser check ran 27 synthetic records through ledger-component-0055 on pass 5.
Sequence markers 2754 and 2755 were observed with timeout 373 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0055
synthetic_sequence=2754
local_test_timeout_ms=373
synthetic_batch=27
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The parser check ran 40 synthetic records through ledger-component-0055 on pass 6.
Sequence markers 2755 and 2756 were observed with timeout 380 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0055
synthetic_sequence=2755
local_test_timeout_ms=380
synthetic_batch=40
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The parser check ran 53 synthetic records through ledger-component-0055 on pass 7.
Sequence markers 2756 and 2757 were observed with timeout 387 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0055
synthetic_sequence=2756
local_test_timeout_ms=387
synthetic_batch=53
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The parser check ran 66 synthetic records through ledger-component-0055 on pass 8.
Sequence markers 2757 and 2758 were observed with timeout 394 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0055
synthetic_sequence=2757
local_test_timeout_ms=394
synthetic_batch=66
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The parser check ran 79 synthetic records through ledger-component-0055 on pass 9.
Sequence markers 2758 and 2759 were observed with timeout 401 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0055
synthetic_sequence=2758
local_test_timeout_ms=401
synthetic_batch=79
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The parser check ran 92 synthetic records through ledger-component-0055 on pass 10.
Sequence markers 2759 and 2760 were observed with timeout 408 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0055
synthetic_sequence=2759
local_test_timeout_ms=408
synthetic_batch=92
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The parser check ran 15 synthetic records through ledger-component-0055 on pass 11.
Sequence markers 2760 and 2761 were observed with timeout 415 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0055
synthetic_sequence=2760
local_test_timeout_ms=415
synthetic_batch=15
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
