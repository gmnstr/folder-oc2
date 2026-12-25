# Working note 0021

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0021. The team reviewed the journal
path and recorded observations from a dry run. Sequence number 273 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 8192 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-fa8cfb` (never promoted).
- Sample timeout: 3751 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft0` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The journal path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0021 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0021
component=ledger-component-0021
trial_budget=8192
candidate_channel=ch-canary-fa8cfb
observed_sequence=273
status=ok
```

## Rehearsal block 1

The journal check ran 31 synthetic records through ledger-component-0021 on pass 1.
Sequence markers 1050 and 1051 were observed with timeout 599 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0021
synthetic_sequence=1050
local_test_timeout_ms=599
synthetic_batch=31
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The journal check ran 44 synthetic records through ledger-component-0021 on pass 2.
Sequence markers 1051 and 1052 were observed with timeout 606 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0021
synthetic_sequence=1051
local_test_timeout_ms=606
synthetic_batch=44
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The journal check ran 57 synthetic records through ledger-component-0021 on pass 3.
Sequence markers 1052 and 1053 were observed with timeout 613 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0021
synthetic_sequence=1052
local_test_timeout_ms=613
synthetic_batch=57
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The journal check ran 70 synthetic records through ledger-component-0021 on pass 4.
Sequence markers 1053 and 1054 were observed with timeout 620 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0021
synthetic_sequence=1053
local_test_timeout_ms=620
synthetic_batch=70
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The journal check ran 83 synthetic records through ledger-component-0021 on pass 5.
Sequence markers 1054 and 1055 were observed with timeout 627 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0021
synthetic_sequence=1054
local_test_timeout_ms=627
synthetic_batch=83
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The journal check ran 96 synthetic records through ledger-component-0021 on pass 6.
Sequence markers 1055 and 1056 were observed with timeout 634 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0021
synthetic_sequence=1055
local_test_timeout_ms=634
synthetic_batch=96
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The journal check ran 19 synthetic records through ledger-component-0021 on pass 7.
Sequence markers 1056 and 1057 were observed with timeout 641 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0021
synthetic_sequence=1056
local_test_timeout_ms=641
synthetic_batch=19
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The journal check ran 32 synthetic records through ledger-component-0021 on pass 8.
Sequence markers 1057 and 1058 were observed with timeout 648 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0021
synthetic_sequence=1057
local_test_timeout_ms=648
synthetic_batch=32
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The journal check ran 45 synthetic records through ledger-component-0021 on pass 9.
Sequence markers 1058 and 1059 were observed with timeout 655 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0021
synthetic_sequence=1058
local_test_timeout_ms=655
synthetic_batch=45
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The journal check ran 58 synthetic records through ledger-component-0021 on pass 10.
Sequence markers 1059 and 1060 were observed with timeout 662 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0021
synthetic_sequence=1059
local_test_timeout_ms=662
synthetic_batch=58
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The journal check ran 71 synthetic records through ledger-component-0021 on pass 11.
Sequence markers 1060 and 1061 were observed with timeout 669 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0021
synthetic_sequence=1060
local_test_timeout_ms=669
synthetic_batch=71
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
