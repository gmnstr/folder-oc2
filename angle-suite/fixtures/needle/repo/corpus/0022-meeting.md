# Working note 0022

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0022. The team reviewed the cache
path and recorded observations from a dry run. Sequence number 286 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 2048 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-98c475` (never promoted).
- Sample timeout: 3882 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft1` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The cache path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0022 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0022
component=ledger-component-0022
trial_budget=2048
candidate_channel=ch-canary-98c475
observed_sequence=286
status=ok
```

## Rehearsal block 1

The cache check ran 32 synthetic records through ledger-component-0022 on pass 1.
Sequence markers 1100 and 1101 were observed with timeout 618 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0022
synthetic_sequence=1100
local_test_timeout_ms=618
synthetic_batch=32
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The cache check ran 45 synthetic records through ledger-component-0022 on pass 2.
Sequence markers 1101 and 1102 were observed with timeout 625 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0022
synthetic_sequence=1101
local_test_timeout_ms=625
synthetic_batch=45
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The cache check ran 58 synthetic records through ledger-component-0022 on pass 3.
Sequence markers 1102 and 1103 were observed with timeout 632 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0022
synthetic_sequence=1102
local_test_timeout_ms=632
synthetic_batch=58
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The cache check ran 71 synthetic records through ledger-component-0022 on pass 4.
Sequence markers 1103 and 1104 were observed with timeout 639 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0022
synthetic_sequence=1103
local_test_timeout_ms=639
synthetic_batch=71
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The cache check ran 84 synthetic records through ledger-component-0022 on pass 5.
Sequence markers 1104 and 1105 were observed with timeout 646 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0022
synthetic_sequence=1104
local_test_timeout_ms=646
synthetic_batch=84
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The cache check ran 97 synthetic records through ledger-component-0022 on pass 6.
Sequence markers 1105 and 1106 were observed with timeout 653 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0022
synthetic_sequence=1105
local_test_timeout_ms=653
synthetic_batch=97
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The cache check ran 20 synthetic records through ledger-component-0022 on pass 7.
Sequence markers 1106 and 1107 were observed with timeout 660 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0022
synthetic_sequence=1106
local_test_timeout_ms=660
synthetic_batch=20
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The cache check ran 33 synthetic records through ledger-component-0022 on pass 8.
Sequence markers 1107 and 1108 were observed with timeout 667 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0022
synthetic_sequence=1107
local_test_timeout_ms=667
synthetic_batch=33
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The cache check ran 46 synthetic records through ledger-component-0022 on pass 9.
Sequence markers 1108 and 1109 were observed with timeout 674 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0022
synthetic_sequence=1108
local_test_timeout_ms=674
synthetic_batch=46
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The cache check ran 59 synthetic records through ledger-component-0022 on pass 10.
Sequence markers 1109 and 1110 were observed with timeout 681 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0022
synthetic_sequence=1109
local_test_timeout_ms=681
synthetic_batch=59
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The cache check ran 72 synthetic records through ledger-component-0022 on pass 11.
Sequence markers 1110 and 1111 were observed with timeout 688 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0022
synthetic_sequence=1110
local_test_timeout_ms=688
synthetic_batch=72
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
