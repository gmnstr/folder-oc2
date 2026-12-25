# Working note 0079

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0079. The team reviewed the compactor
path and recorded observations from a dry run. Sequence number 1027 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 12288 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-d31e8d` (never promoted).
- Sample timeout: 3349 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft2` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The compactor path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0079 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0079
component=ledger-component-0079
trial_budget=12288
candidate_channel=ch-canary-d31e8d
observed_sequence=1027
status=ok
```

## Rehearsal block 1

The compactor check ran 89 synthetic records through ledger-component-0079 on pass 1.
Sequence markers 3950 and 3951 were observed with timeout 801 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0079
synthetic_sequence=3950
local_test_timeout_ms=801
synthetic_batch=89
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The compactor check ran 12 synthetic records through ledger-component-0079 on pass 2.
Sequence markers 3951 and 3952 were observed with timeout 808 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0079
synthetic_sequence=3951
local_test_timeout_ms=808
synthetic_batch=12
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The compactor check ran 25 synthetic records through ledger-component-0079 on pass 3.
Sequence markers 3952 and 3953 were observed with timeout 815 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0079
synthetic_sequence=3952
local_test_timeout_ms=815
synthetic_batch=25
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The compactor check ran 38 synthetic records through ledger-component-0079 on pass 4.
Sequence markers 3953 and 3954 were observed with timeout 822 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0079
synthetic_sequence=3953
local_test_timeout_ms=822
synthetic_batch=38
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The compactor check ran 51 synthetic records through ledger-component-0079 on pass 5.
Sequence markers 3954 and 3955 were observed with timeout 829 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0079
synthetic_sequence=3954
local_test_timeout_ms=829
synthetic_batch=51
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The compactor check ran 64 synthetic records through ledger-component-0079 on pass 6.
Sequence markers 3955 and 3956 were observed with timeout 836 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0079
synthetic_sequence=3955
local_test_timeout_ms=836
synthetic_batch=64
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The compactor check ran 77 synthetic records through ledger-component-0079 on pass 7.
Sequence markers 3956 and 3957 were observed with timeout 843 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0079
synthetic_sequence=3956
local_test_timeout_ms=843
synthetic_batch=77
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The compactor check ran 90 synthetic records through ledger-component-0079 on pass 8.
Sequence markers 3957 and 3958 were observed with timeout 850 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0079
synthetic_sequence=3957
local_test_timeout_ms=850
synthetic_batch=90
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The compactor check ran 13 synthetic records through ledger-component-0079 on pass 9.
Sequence markers 3958 and 3959 were observed with timeout 857 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0079
synthetic_sequence=3958
local_test_timeout_ms=857
synthetic_batch=13
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The compactor check ran 26 synthetic records through ledger-component-0079 on pass 10.
Sequence markers 3959 and 3960 were observed with timeout 864 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0079
synthetic_sequence=3959
local_test_timeout_ms=864
synthetic_batch=26
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The compactor check ran 39 synthetic records through ledger-component-0079 on pass 11.
Sequence markers 3960 and 3961 were observed with timeout 871 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0079
synthetic_sequence=3960
local_test_timeout_ms=871
synthetic_batch=39
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
