# Working note 0037

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0037. The team reviewed the cache
path and recorded observations from a dry run. Sequence number 481 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 8192 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-de0496` (never promoted).
- Sample timeout: 5847 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft2` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The cache path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0037 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0037
component=ledger-component-0037
trial_budget=8192
candidate_channel=ch-canary-de0496
observed_sequence=481
status=ok
```

## Rehearsal block 1

The cache check ran 47 synthetic records through ledger-component-0037 on pass 1.
Sequence markers 1850 and 1851 were observed with timeout 903 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0037
synthetic_sequence=1850
local_test_timeout_ms=903
synthetic_batch=47
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The cache check ran 60 synthetic records through ledger-component-0037 on pass 2.
Sequence markers 1851 and 1852 were observed with timeout 910 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0037
synthetic_sequence=1851
local_test_timeout_ms=910
synthetic_batch=60
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The cache check ran 73 synthetic records through ledger-component-0037 on pass 3.
Sequence markers 1852 and 1853 were observed with timeout 917 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0037
synthetic_sequence=1852
local_test_timeout_ms=917
synthetic_batch=73
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The cache check ran 86 synthetic records through ledger-component-0037 on pass 4.
Sequence markers 1853 and 1854 were observed with timeout 924 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0037
synthetic_sequence=1853
local_test_timeout_ms=924
synthetic_batch=86
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The cache check ran 99 synthetic records through ledger-component-0037 on pass 5.
Sequence markers 1854 and 1855 were observed with timeout 931 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0037
synthetic_sequence=1854
local_test_timeout_ms=931
synthetic_batch=99
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The cache check ran 22 synthetic records through ledger-component-0037 on pass 6.
Sequence markers 1855 and 1856 were observed with timeout 938 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0037
synthetic_sequence=1855
local_test_timeout_ms=938
synthetic_batch=22
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The cache check ran 35 synthetic records through ledger-component-0037 on pass 7.
Sequence markers 1856 and 1857 were observed with timeout 945 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0037
synthetic_sequence=1856
local_test_timeout_ms=945
synthetic_batch=35
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The cache check ran 48 synthetic records through ledger-component-0037 on pass 8.
Sequence markers 1857 and 1858 were observed with timeout 952 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0037
synthetic_sequence=1857
local_test_timeout_ms=952
synthetic_batch=48
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The cache check ran 61 synthetic records through ledger-component-0037 on pass 9.
Sequence markers 1858 and 1859 were observed with timeout 959 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0037
synthetic_sequence=1858
local_test_timeout_ms=959
synthetic_batch=61
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The cache check ran 74 synthetic records through ledger-component-0037 on pass 10.
Sequence markers 1859 and 1860 were observed with timeout 966 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0037
synthetic_sequence=1859
local_test_timeout_ms=966
synthetic_batch=74
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The cache check ran 87 synthetic records through ledger-component-0037 on pass 11.
Sequence markers 1860 and 1861 were observed with timeout 973 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0037
synthetic_sequence=1860
local_test_timeout_ms=973
synthetic_batch=87
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
