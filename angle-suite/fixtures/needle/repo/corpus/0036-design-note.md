# Working note 0036

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0036. The team reviewed the journal
path and recorded observations from a dry run. Sequence number 468 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 4096 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-3fcd1c` (never promoted).
- Sample timeout: 5716 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft1` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The journal path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0036 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0036
component=ledger-component-0036
trial_budget=4096
candidate_channel=ch-canary-3fcd1c
observed_sequence=468
status=ok
```

## Rehearsal block 1

The journal check ran 46 synthetic records through ledger-component-0036 on pass 1.
Sequence markers 1800 and 1801 were observed with timeout 884 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0036
synthetic_sequence=1800
local_test_timeout_ms=884
synthetic_batch=46
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The journal check ran 59 synthetic records through ledger-component-0036 on pass 2.
Sequence markers 1801 and 1802 were observed with timeout 891 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0036
synthetic_sequence=1801
local_test_timeout_ms=891
synthetic_batch=59
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The journal check ran 72 synthetic records through ledger-component-0036 on pass 3.
Sequence markers 1802 and 1803 were observed with timeout 898 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0036
synthetic_sequence=1802
local_test_timeout_ms=898
synthetic_batch=72
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The journal check ran 85 synthetic records through ledger-component-0036 on pass 4.
Sequence markers 1803 and 1804 were observed with timeout 905 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0036
synthetic_sequence=1803
local_test_timeout_ms=905
synthetic_batch=85
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The journal check ran 98 synthetic records through ledger-component-0036 on pass 5.
Sequence markers 1804 and 1805 were observed with timeout 912 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0036
synthetic_sequence=1804
local_test_timeout_ms=912
synthetic_batch=98
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The journal check ran 21 synthetic records through ledger-component-0036 on pass 6.
Sequence markers 1805 and 1806 were observed with timeout 919 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0036
synthetic_sequence=1805
local_test_timeout_ms=919
synthetic_batch=21
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The journal check ran 34 synthetic records through ledger-component-0036 on pass 7.
Sequence markers 1806 and 1807 were observed with timeout 926 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0036
synthetic_sequence=1806
local_test_timeout_ms=926
synthetic_batch=34
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The journal check ran 47 synthetic records through ledger-component-0036 on pass 8.
Sequence markers 1807 and 1808 were observed with timeout 933 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0036
synthetic_sequence=1807
local_test_timeout_ms=933
synthetic_batch=47
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The journal check ran 60 synthetic records through ledger-component-0036 on pass 9.
Sequence markers 1808 and 1809 were observed with timeout 940 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0036
synthetic_sequence=1808
local_test_timeout_ms=940
synthetic_batch=60
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The journal check ran 73 synthetic records through ledger-component-0036 on pass 10.
Sequence markers 1809 and 1810 were observed with timeout 947 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0036
synthetic_sequence=1809
local_test_timeout_ms=947
synthetic_batch=73
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The journal check ran 86 synthetic records through ledger-component-0036 on pass 11.
Sequence markers 1810 and 1811 were observed with timeout 954 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0036
synthetic_sequence=1810
local_test_timeout_ms=954
synthetic_batch=86
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
