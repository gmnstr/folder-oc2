# Working note 0035

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0035. The team reviewed the parser
path and recorded observations from a dry run. Sequence number 455 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 12288 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-a195a3` (never promoted).
- Sample timeout: 5585 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft0` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The parser path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0035 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0035
component=ledger-component-0035
trial_budget=12288
candidate_channel=ch-canary-a195a3
observed_sequence=455
status=ok
```

## Rehearsal block 1

The parser check ran 45 synthetic records through ledger-component-0035 on pass 1.
Sequence markers 1750 and 1751 were observed with timeout 865 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0035
synthetic_sequence=1750
local_test_timeout_ms=865
synthetic_batch=45
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The parser check ran 58 synthetic records through ledger-component-0035 on pass 2.
Sequence markers 1751 and 1752 were observed with timeout 872 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0035
synthetic_sequence=1751
local_test_timeout_ms=872
synthetic_batch=58
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The parser check ran 71 synthetic records through ledger-component-0035 on pass 3.
Sequence markers 1752 and 1753 were observed with timeout 879 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0035
synthetic_sequence=1752
local_test_timeout_ms=879
synthetic_batch=71
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The parser check ran 84 synthetic records through ledger-component-0035 on pass 4.
Sequence markers 1753 and 1754 were observed with timeout 886 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0035
synthetic_sequence=1753
local_test_timeout_ms=886
synthetic_batch=84
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The parser check ran 97 synthetic records through ledger-component-0035 on pass 5.
Sequence markers 1754 and 1755 were observed with timeout 893 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0035
synthetic_sequence=1754
local_test_timeout_ms=893
synthetic_batch=97
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The parser check ran 20 synthetic records through ledger-component-0035 on pass 6.
Sequence markers 1755 and 1756 were observed with timeout 900 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0035
synthetic_sequence=1755
local_test_timeout_ms=900
synthetic_batch=20
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The parser check ran 33 synthetic records through ledger-component-0035 on pass 7.
Sequence markers 1756 and 1757 were observed with timeout 907 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0035
synthetic_sequence=1756
local_test_timeout_ms=907
synthetic_batch=33
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The parser check ran 46 synthetic records through ledger-component-0035 on pass 8.
Sequence markers 1757 and 1758 were observed with timeout 914 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0035
synthetic_sequence=1757
local_test_timeout_ms=914
synthetic_batch=46
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The parser check ran 59 synthetic records through ledger-component-0035 on pass 9.
Sequence markers 1758 and 1759 were observed with timeout 921 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0035
synthetic_sequence=1758
local_test_timeout_ms=921
synthetic_batch=59
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The parser check ran 72 synthetic records through ledger-component-0035 on pass 10.
Sequence markers 1759 and 1760 were observed with timeout 928 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0035
synthetic_sequence=1759
local_test_timeout_ms=928
synthetic_batch=72
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The parser check ran 85 synthetic records through ledger-component-0035 on pass 11.
Sequence markers 1760 and 1761 were observed with timeout 935 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0035
synthetic_sequence=1760
local_test_timeout_ms=935
synthetic_batch=85
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
