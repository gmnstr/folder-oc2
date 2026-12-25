# Working note 0044

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0044. The team reviewed the compactor
path and recorded observations from a dry run. Sequence number 572 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 4096 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-3188ea` (never promoted).
- Sample timeout: 6764 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft2` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The compactor path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0044 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0044
component=ledger-component-0044
trial_budget=4096
candidate_channel=ch-canary-3188ea
observed_sequence=572
status=ok
```

## Rehearsal block 1

The compactor check ran 54 synthetic records through ledger-component-0044 on pass 1.
Sequence markers 2200 and 2201 were observed with timeout 1036 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0044
synthetic_sequence=2200
local_test_timeout_ms=1036
synthetic_batch=54
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The compactor check ran 67 synthetic records through ledger-component-0044 on pass 2.
Sequence markers 2201 and 2202 were observed with timeout 1043 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0044
synthetic_sequence=2201
local_test_timeout_ms=1043
synthetic_batch=67
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The compactor check ran 80 synthetic records through ledger-component-0044 on pass 3.
Sequence markers 2202 and 2203 were observed with timeout 1050 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0044
synthetic_sequence=2202
local_test_timeout_ms=1050
synthetic_batch=80
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The compactor check ran 93 synthetic records through ledger-component-0044 on pass 4.
Sequence markers 2203 and 2204 were observed with timeout 1057 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0044
synthetic_sequence=2203
local_test_timeout_ms=1057
synthetic_batch=93
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The compactor check ran 16 synthetic records through ledger-component-0044 on pass 5.
Sequence markers 2204 and 2205 were observed with timeout 1064 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0044
synthetic_sequence=2204
local_test_timeout_ms=1064
synthetic_batch=16
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The compactor check ran 29 synthetic records through ledger-component-0044 on pass 6.
Sequence markers 2205 and 2206 were observed with timeout 1071 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0044
synthetic_sequence=2205
local_test_timeout_ms=1071
synthetic_batch=29
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The compactor check ran 42 synthetic records through ledger-component-0044 on pass 7.
Sequence markers 2206 and 2207 were observed with timeout 1078 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0044
synthetic_sequence=2206
local_test_timeout_ms=1078
synthetic_batch=42
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The compactor check ran 55 synthetic records through ledger-component-0044 on pass 8.
Sequence markers 2207 and 2208 were observed with timeout 1085 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0044
synthetic_sequence=2207
local_test_timeout_ms=1085
synthetic_batch=55
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The compactor check ran 68 synthetic records through ledger-component-0044 on pass 9.
Sequence markers 2208 and 2209 were observed with timeout 1092 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0044
synthetic_sequence=2208
local_test_timeout_ms=1092
synthetic_batch=68
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The compactor check ran 81 synthetic records through ledger-component-0044 on pass 10.
Sequence markers 2209 and 2210 were observed with timeout 1099 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0044
synthetic_sequence=2209
local_test_timeout_ms=1099
synthetic_batch=81
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The compactor check ran 94 synthetic records through ledger-component-0044 on pass 11.
Sequence markers 2210 and 2211 were observed with timeout 206 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0044
synthetic_sequence=2210
local_test_timeout_ms=206
synthetic_batch=94
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
