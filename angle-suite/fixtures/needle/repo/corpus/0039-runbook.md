# Working note 0039

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0039. The team reviewed the compactor
path and recorded observations from a dry run. Sequence number 507 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 12288 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-1a7389` (never promoted).
- Sample timeout: 6109 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft4` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The compactor path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0039 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0039
component=ledger-component-0039
trial_budget=12288
candidate_channel=ch-canary-1a7389
observed_sequence=507
status=ok
```

## Rehearsal block 1

The compactor check ran 49 synthetic records through ledger-component-0039 on pass 1.
Sequence markers 1950 and 1951 were observed with timeout 941 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0039
synthetic_sequence=1950
local_test_timeout_ms=941
synthetic_batch=49
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The compactor check ran 62 synthetic records through ledger-component-0039 on pass 2.
Sequence markers 1951 and 1952 were observed with timeout 948 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0039
synthetic_sequence=1951
local_test_timeout_ms=948
synthetic_batch=62
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The compactor check ran 75 synthetic records through ledger-component-0039 on pass 3.
Sequence markers 1952 and 1953 were observed with timeout 955 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0039
synthetic_sequence=1952
local_test_timeout_ms=955
synthetic_batch=75
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The compactor check ran 88 synthetic records through ledger-component-0039 on pass 4.
Sequence markers 1953 and 1954 were observed with timeout 962 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0039
synthetic_sequence=1953
local_test_timeout_ms=962
synthetic_batch=88
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The compactor check ran 11 synthetic records through ledger-component-0039 on pass 5.
Sequence markers 1954 and 1955 were observed with timeout 969 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0039
synthetic_sequence=1954
local_test_timeout_ms=969
synthetic_batch=11
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The compactor check ran 24 synthetic records through ledger-component-0039 on pass 6.
Sequence markers 1955 and 1956 were observed with timeout 976 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0039
synthetic_sequence=1955
local_test_timeout_ms=976
synthetic_batch=24
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The compactor check ran 37 synthetic records through ledger-component-0039 on pass 7.
Sequence markers 1956 and 1957 were observed with timeout 983 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0039
synthetic_sequence=1956
local_test_timeout_ms=983
synthetic_batch=37
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The compactor check ran 50 synthetic records through ledger-component-0039 on pass 8.
Sequence markers 1957 and 1958 were observed with timeout 990 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0039
synthetic_sequence=1957
local_test_timeout_ms=990
synthetic_batch=50
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The compactor check ran 63 synthetic records through ledger-component-0039 on pass 9.
Sequence markers 1958 and 1959 were observed with timeout 997 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0039
synthetic_sequence=1958
local_test_timeout_ms=997
synthetic_batch=63
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The compactor check ran 76 synthetic records through ledger-component-0039 on pass 10.
Sequence markers 1959 and 1960 were observed with timeout 1004 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0039
synthetic_sequence=1959
local_test_timeout_ms=1004
synthetic_batch=76
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The compactor check ran 89 synthetic records through ledger-component-0039 on pass 11.
Sequence markers 1960 and 1961 were observed with timeout 1011 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0039
synthetic_sequence=1960
local_test_timeout_ms=1011
synthetic_batch=89
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
