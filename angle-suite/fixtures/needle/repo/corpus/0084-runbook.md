# Working note 0084

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0084. The team reviewed the compactor
path and recorded observations from a dry run. Sequence number 1092 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 4096 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-ea33ee` (never promoted).
- Sample timeout: 4004 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft0` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The compactor path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0084 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0084
component=ledger-component-0084
trial_budget=4096
candidate_channel=ch-canary-ea33ee
observed_sequence=1092
status=ok
```

## Rehearsal block 1

The compactor check ran 94 synthetic records through ledger-component-0084 on pass 1.
Sequence markers 4200 and 4201 were observed with timeout 896 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0084
synthetic_sequence=4200
local_test_timeout_ms=896
synthetic_batch=94
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The compactor check ran 17 synthetic records through ledger-component-0084 on pass 2.
Sequence markers 4201 and 4202 were observed with timeout 903 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0084
synthetic_sequence=4201
local_test_timeout_ms=903
synthetic_batch=17
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The compactor check ran 30 synthetic records through ledger-component-0084 on pass 3.
Sequence markers 4202 and 4203 were observed with timeout 910 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0084
synthetic_sequence=4202
local_test_timeout_ms=910
synthetic_batch=30
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The compactor check ran 43 synthetic records through ledger-component-0084 on pass 4.
Sequence markers 4203 and 4204 were observed with timeout 917 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0084
synthetic_sequence=4203
local_test_timeout_ms=917
synthetic_batch=43
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The compactor check ran 56 synthetic records through ledger-component-0084 on pass 5.
Sequence markers 4204 and 4205 were observed with timeout 924 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0084
synthetic_sequence=4204
local_test_timeout_ms=924
synthetic_batch=56
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The compactor check ran 69 synthetic records through ledger-component-0084 on pass 6.
Sequence markers 4205 and 4206 were observed with timeout 931 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0084
synthetic_sequence=4205
local_test_timeout_ms=931
synthetic_batch=69
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The compactor check ran 82 synthetic records through ledger-component-0084 on pass 7.
Sequence markers 4206 and 4207 were observed with timeout 938 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0084
synthetic_sequence=4206
local_test_timeout_ms=938
synthetic_batch=82
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The compactor check ran 95 synthetic records through ledger-component-0084 on pass 8.
Sequence markers 4207 and 4208 were observed with timeout 945 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0084
synthetic_sequence=4207
local_test_timeout_ms=945
synthetic_batch=95
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The compactor check ran 18 synthetic records through ledger-component-0084 on pass 9.
Sequence markers 4208 and 4209 were observed with timeout 952 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0084
synthetic_sequence=4208
local_test_timeout_ms=952
synthetic_batch=18
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The compactor check ran 31 synthetic records through ledger-component-0084 on pass 10.
Sequence markers 4209 and 4210 were observed with timeout 959 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0084
synthetic_sequence=4209
local_test_timeout_ms=959
synthetic_batch=31
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The compactor check ran 44 synthetic records through ledger-component-0084 on pass 11.
Sequence markers 4210 and 4211 were observed with timeout 966 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0084
synthetic_sequence=4210
local_test_timeout_ms=966
synthetic_batch=44
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
