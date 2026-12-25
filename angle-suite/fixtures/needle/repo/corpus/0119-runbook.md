# Working note 0119

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0119. The team reviewed the compactor
path and recorded observations from a dry run. Sequence number 1547 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 12288 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-8bc991` (never promoted).
- Sample timeout: 8589 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft0` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The compactor path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0119 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0119
component=ledger-component-0119
trial_budget=12288
candidate_channel=ch-canary-8bc991
observed_sequence=1547
status=ok
```

## Rehearsal block 1

The compactor check ran 39 synthetic records through ledger-component-0119 on pass 1.
Sequence markers 5950 and 5951 were observed with timeout 661 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0119
synthetic_sequence=5950
local_test_timeout_ms=661
synthetic_batch=39
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The compactor check ran 52 synthetic records through ledger-component-0119 on pass 2.
Sequence markers 5951 and 5952 were observed with timeout 668 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0119
synthetic_sequence=5951
local_test_timeout_ms=668
synthetic_batch=52
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The compactor check ran 65 synthetic records through ledger-component-0119 on pass 3.
Sequence markers 5952 and 5953 were observed with timeout 675 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0119
synthetic_sequence=5952
local_test_timeout_ms=675
synthetic_batch=65
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The compactor check ran 78 synthetic records through ledger-component-0119 on pass 4.
Sequence markers 5953 and 5954 were observed with timeout 682 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0119
synthetic_sequence=5953
local_test_timeout_ms=682
synthetic_batch=78
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The compactor check ran 91 synthetic records through ledger-component-0119 on pass 5.
Sequence markers 5954 and 5955 were observed with timeout 689 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0119
synthetic_sequence=5954
local_test_timeout_ms=689
synthetic_batch=91
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The compactor check ran 14 synthetic records through ledger-component-0119 on pass 6.
Sequence markers 5955 and 5956 were observed with timeout 696 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0119
synthetic_sequence=5955
local_test_timeout_ms=696
synthetic_batch=14
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The compactor check ran 27 synthetic records through ledger-component-0119 on pass 7.
Sequence markers 5956 and 5957 were observed with timeout 703 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0119
synthetic_sequence=5956
local_test_timeout_ms=703
synthetic_batch=27
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The compactor check ran 40 synthetic records through ledger-component-0119 on pass 8.
Sequence markers 5957 and 5958 were observed with timeout 710 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0119
synthetic_sequence=5957
local_test_timeout_ms=710
synthetic_batch=40
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The compactor check ran 53 synthetic records through ledger-component-0119 on pass 9.
Sequence markers 5958 and 5959 were observed with timeout 717 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0119
synthetic_sequence=5958
local_test_timeout_ms=717
synthetic_batch=53
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The compactor check ran 66 synthetic records through ledger-component-0119 on pass 10.
Sequence markers 5959 and 5960 were observed with timeout 724 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0119
synthetic_sequence=5959
local_test_timeout_ms=724
synthetic_batch=66
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The compactor check ran 79 synthetic records through ledger-component-0119 on pass 11.
Sequence markers 5960 and 5961 were observed with timeout 731 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0119
synthetic_sequence=5960
local_test_timeout_ms=731
synthetic_batch=79
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
