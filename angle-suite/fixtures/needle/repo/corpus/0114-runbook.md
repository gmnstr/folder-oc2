# Working note 0114

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0114. The team reviewed the compactor
path and recorded observations from a dry run. Sequence number 1482 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 2048 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-74b430` (never promoted).
- Sample timeout: 7934 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft2` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The compactor path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0114 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0114
component=ledger-component-0114
trial_budget=2048
candidate_channel=ch-canary-74b430
observed_sequence=1482
status=ok
```

## Rehearsal block 1

The compactor check ran 34 synthetic records through ledger-component-0114 on pass 1.
Sequence markers 5700 and 5701 were observed with timeout 566 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0114
synthetic_sequence=5700
local_test_timeout_ms=566
synthetic_batch=34
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The compactor check ran 47 synthetic records through ledger-component-0114 on pass 2.
Sequence markers 5701 and 5702 were observed with timeout 573 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0114
synthetic_sequence=5701
local_test_timeout_ms=573
synthetic_batch=47
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The compactor check ran 60 synthetic records through ledger-component-0114 on pass 3.
Sequence markers 5702 and 5703 were observed with timeout 580 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0114
synthetic_sequence=5702
local_test_timeout_ms=580
synthetic_batch=60
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The compactor check ran 73 synthetic records through ledger-component-0114 on pass 4.
Sequence markers 5703 and 5704 were observed with timeout 587 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0114
synthetic_sequence=5703
local_test_timeout_ms=587
synthetic_batch=73
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The compactor check ran 86 synthetic records through ledger-component-0114 on pass 5.
Sequence markers 5704 and 5705 were observed with timeout 594 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0114
synthetic_sequence=5704
local_test_timeout_ms=594
synthetic_batch=86
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The compactor check ran 99 synthetic records through ledger-component-0114 on pass 6.
Sequence markers 5705 and 5706 were observed with timeout 601 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0114
synthetic_sequence=5705
local_test_timeout_ms=601
synthetic_batch=99
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The compactor check ran 22 synthetic records through ledger-component-0114 on pass 7.
Sequence markers 5706 and 5707 were observed with timeout 608 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0114
synthetic_sequence=5706
local_test_timeout_ms=608
synthetic_batch=22
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The compactor check ran 35 synthetic records through ledger-component-0114 on pass 8.
Sequence markers 5707 and 5708 were observed with timeout 615 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0114
synthetic_sequence=5707
local_test_timeout_ms=615
synthetic_batch=35
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The compactor check ran 48 synthetic records through ledger-component-0114 on pass 9.
Sequence markers 5708 and 5709 were observed with timeout 622 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0114
synthetic_sequence=5708
local_test_timeout_ms=622
synthetic_batch=48
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The compactor check ran 61 synthetic records through ledger-component-0114 on pass 10.
Sequence markers 5709 and 5710 were observed with timeout 629 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0114
synthetic_sequence=5709
local_test_timeout_ms=629
synthetic_batch=61
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The compactor check ran 74 synthetic records through ledger-component-0114 on pass 11.
Sequence markers 5710 and 5711 were observed with timeout 636 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0114
synthetic_sequence=5710
local_test_timeout_ms=636
synthetic_batch=74
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
