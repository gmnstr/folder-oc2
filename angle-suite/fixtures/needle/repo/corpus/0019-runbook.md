# Working note 0019

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0019. The team reviewed the compactor
path and recorded observations from a dry run. Sequence number 247 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 12288 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-be1e08` (never promoted).
- Sample timeout: 3489 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft5` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The compactor path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0019 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0019
component=ledger-component-0019
trial_budget=12288
candidate_channel=ch-canary-be1e08
observed_sequence=247
status=ok
```

## Rehearsal block 1

The compactor check ran 29 synthetic records through ledger-component-0019 on pass 1.
Sequence markers 950 and 951 were observed with timeout 561 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0019
synthetic_sequence=950
local_test_timeout_ms=561
synthetic_batch=29
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The compactor check ran 42 synthetic records through ledger-component-0019 on pass 2.
Sequence markers 951 and 952 were observed with timeout 568 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0019
synthetic_sequence=951
local_test_timeout_ms=568
synthetic_batch=42
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The compactor check ran 55 synthetic records through ledger-component-0019 on pass 3.
Sequence markers 952 and 953 were observed with timeout 575 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0019
synthetic_sequence=952
local_test_timeout_ms=575
synthetic_batch=55
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The compactor check ran 68 synthetic records through ledger-component-0019 on pass 4.
Sequence markers 953 and 954 were observed with timeout 582 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0019
synthetic_sequence=953
local_test_timeout_ms=582
synthetic_batch=68
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The compactor check ran 81 synthetic records through ledger-component-0019 on pass 5.
Sequence markers 954 and 955 were observed with timeout 589 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0019
synthetic_sequence=954
local_test_timeout_ms=589
synthetic_batch=81
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The compactor check ran 94 synthetic records through ledger-component-0019 on pass 6.
Sequence markers 955 and 956 were observed with timeout 596 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0019
synthetic_sequence=955
local_test_timeout_ms=596
synthetic_batch=94
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The compactor check ran 17 synthetic records through ledger-component-0019 on pass 7.
Sequence markers 956 and 957 were observed with timeout 603 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0019
synthetic_sequence=956
local_test_timeout_ms=603
synthetic_batch=17
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The compactor check ran 30 synthetic records through ledger-component-0019 on pass 8.
Sequence markers 957 and 958 were observed with timeout 610 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0019
synthetic_sequence=957
local_test_timeout_ms=610
synthetic_batch=30
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The compactor check ran 43 synthetic records through ledger-component-0019 on pass 9.
Sequence markers 958 and 959 were observed with timeout 617 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0019
synthetic_sequence=958
local_test_timeout_ms=617
synthetic_batch=43
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The compactor check ran 56 synthetic records through ledger-component-0019 on pass 10.
Sequence markers 959 and 960 were observed with timeout 624 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0019
synthetic_sequence=959
local_test_timeout_ms=624
synthetic_batch=56
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The compactor check ran 69 synthetic records through ledger-component-0019 on pass 11.
Sequence markers 960 and 961 were observed with timeout 631 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0019
synthetic_sequence=960
local_test_timeout_ms=631
synthetic_batch=69
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
