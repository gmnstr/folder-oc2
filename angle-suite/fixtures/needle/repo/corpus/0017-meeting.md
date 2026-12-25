# Working note 0017

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0017. The team reviewed the cache
path and recorded observations from a dry run. Sequence number 221 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 8192 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-81af14` (never promoted).
- Sample timeout: 3227 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft3` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The cache path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0017 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0017
component=ledger-component-0017
trial_budget=8192
candidate_channel=ch-canary-81af14
observed_sequence=221
status=ok
```

## Rehearsal block 1

The cache check ran 27 synthetic records through ledger-component-0017 on pass 1.
Sequence markers 850 and 851 were observed with timeout 523 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0017
synthetic_sequence=850
local_test_timeout_ms=523
synthetic_batch=27
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The cache check ran 40 synthetic records through ledger-component-0017 on pass 2.
Sequence markers 851 and 852 were observed with timeout 530 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0017
synthetic_sequence=851
local_test_timeout_ms=530
synthetic_batch=40
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The cache check ran 53 synthetic records through ledger-component-0017 on pass 3.
Sequence markers 852 and 853 were observed with timeout 537 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0017
synthetic_sequence=852
local_test_timeout_ms=537
synthetic_batch=53
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The cache check ran 66 synthetic records through ledger-component-0017 on pass 4.
Sequence markers 853 and 854 were observed with timeout 544 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0017
synthetic_sequence=853
local_test_timeout_ms=544
synthetic_batch=66
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The cache check ran 79 synthetic records through ledger-component-0017 on pass 5.
Sequence markers 854 and 855 were observed with timeout 551 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0017
synthetic_sequence=854
local_test_timeout_ms=551
synthetic_batch=79
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The cache check ran 92 synthetic records through ledger-component-0017 on pass 6.
Sequence markers 855 and 856 were observed with timeout 558 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0017
synthetic_sequence=855
local_test_timeout_ms=558
synthetic_batch=92
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The cache check ran 15 synthetic records through ledger-component-0017 on pass 7.
Sequence markers 856 and 857 were observed with timeout 565 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0017
synthetic_sequence=856
local_test_timeout_ms=565
synthetic_batch=15
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The cache check ran 28 synthetic records through ledger-component-0017 on pass 8.
Sequence markers 857 and 858 were observed with timeout 572 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0017
synthetic_sequence=857
local_test_timeout_ms=572
synthetic_batch=28
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The cache check ran 41 synthetic records through ledger-component-0017 on pass 9.
Sequence markers 858 and 859 were observed with timeout 579 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0017
synthetic_sequence=858
local_test_timeout_ms=579
synthetic_batch=41
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The cache check ran 54 synthetic records through ledger-component-0017 on pass 10.
Sequence markers 859 and 860 were observed with timeout 586 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0017
synthetic_sequence=859
local_test_timeout_ms=586
synthetic_batch=54
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The cache check ran 67 synthetic records through ledger-component-0017 on pass 11.
Sequence markers 860 and 861 were observed with timeout 593 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0017
synthetic_sequence=860
local_test_timeout_ms=593
synthetic_batch=67
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
