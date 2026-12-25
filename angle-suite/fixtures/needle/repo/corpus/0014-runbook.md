# Working note 0014

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0014. The team reviewed the compactor
path and recorded observations from a dry run. Sequence number 182 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 2048 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-a708a7` (never promoted).
- Sample timeout: 2834 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft0` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The compactor path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0014 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0014
component=ledger-component-0014
trial_budget=2048
candidate_channel=ch-canary-a708a7
observed_sequence=182
status=ok
```

## Rehearsal block 1

The compactor check ran 24 synthetic records through ledger-component-0014 on pass 1.
Sequence markers 700 and 701 were observed with timeout 466 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0014
synthetic_sequence=700
local_test_timeout_ms=466
synthetic_batch=24
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The compactor check ran 37 synthetic records through ledger-component-0014 on pass 2.
Sequence markers 701 and 702 were observed with timeout 473 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0014
synthetic_sequence=701
local_test_timeout_ms=473
synthetic_batch=37
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The compactor check ran 50 synthetic records through ledger-component-0014 on pass 3.
Sequence markers 702 and 703 were observed with timeout 480 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0014
synthetic_sequence=702
local_test_timeout_ms=480
synthetic_batch=50
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The compactor check ran 63 synthetic records through ledger-component-0014 on pass 4.
Sequence markers 703 and 704 were observed with timeout 487 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0014
synthetic_sequence=703
local_test_timeout_ms=487
synthetic_batch=63
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The compactor check ran 76 synthetic records through ledger-component-0014 on pass 5.
Sequence markers 704 and 705 were observed with timeout 494 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0014
synthetic_sequence=704
local_test_timeout_ms=494
synthetic_batch=76
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The compactor check ran 89 synthetic records through ledger-component-0014 on pass 6.
Sequence markers 705 and 706 were observed with timeout 501 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0014
synthetic_sequence=705
local_test_timeout_ms=501
synthetic_batch=89
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The compactor check ran 12 synthetic records through ledger-component-0014 on pass 7.
Sequence markers 706 and 707 were observed with timeout 508 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0014
synthetic_sequence=706
local_test_timeout_ms=508
synthetic_batch=12
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The compactor check ran 25 synthetic records through ledger-component-0014 on pass 8.
Sequence markers 707 and 708 were observed with timeout 515 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0014
synthetic_sequence=707
local_test_timeout_ms=515
synthetic_batch=25
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The compactor check ran 38 synthetic records through ledger-component-0014 on pass 9.
Sequence markers 708 and 709 were observed with timeout 522 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0014
synthetic_sequence=708
local_test_timeout_ms=522
synthetic_batch=38
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The compactor check ran 51 synthetic records through ledger-component-0014 on pass 10.
Sequence markers 709 and 710 were observed with timeout 529 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0014
synthetic_sequence=709
local_test_timeout_ms=529
synthetic_batch=51
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The compactor check ran 64 synthetic records through ledger-component-0014 on pass 11.
Sequence markers 710 and 711 were observed with timeout 536 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0014
synthetic_sequence=710
local_test_timeout_ms=536
synthetic_batch=64
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
