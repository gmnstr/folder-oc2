# Working note 0124

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0124. The team reviewed the compactor
path and recorded observations from a dry run. Sequence number 1612 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 4096 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-a2def1` (never promoted).
- Sample timeout: 1244 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft5` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The compactor path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0124 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0124
component=ledger-component-0124
trial_budget=4096
candidate_channel=ch-canary-a2def1
observed_sequence=1612
status=ok
```

## Rehearsal block 1

The compactor check ran 44 synthetic records through ledger-component-0124 on pass 1.
Sequence markers 6200 and 6201 were observed with timeout 756 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0124
synthetic_sequence=6200
local_test_timeout_ms=756
synthetic_batch=44
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The compactor check ran 57 synthetic records through ledger-component-0124 on pass 2.
Sequence markers 6201 and 6202 were observed with timeout 763 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0124
synthetic_sequence=6201
local_test_timeout_ms=763
synthetic_batch=57
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The compactor check ran 70 synthetic records through ledger-component-0124 on pass 3.
Sequence markers 6202 and 6203 were observed with timeout 770 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0124
synthetic_sequence=6202
local_test_timeout_ms=770
synthetic_batch=70
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The compactor check ran 83 synthetic records through ledger-component-0124 on pass 4.
Sequence markers 6203 and 6204 were observed with timeout 777 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0124
synthetic_sequence=6203
local_test_timeout_ms=777
synthetic_batch=83
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The compactor check ran 96 synthetic records through ledger-component-0124 on pass 5.
Sequence markers 6204 and 6205 were observed with timeout 784 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0124
synthetic_sequence=6204
local_test_timeout_ms=784
synthetic_batch=96
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The compactor check ran 19 synthetic records through ledger-component-0124 on pass 6.
Sequence markers 6205 and 6206 were observed with timeout 791 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0124
synthetic_sequence=6205
local_test_timeout_ms=791
synthetic_batch=19
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The compactor check ran 32 synthetic records through ledger-component-0124 on pass 7.
Sequence markers 6206 and 6207 were observed with timeout 798 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0124
synthetic_sequence=6206
local_test_timeout_ms=798
synthetic_batch=32
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The compactor check ran 45 synthetic records through ledger-component-0124 on pass 8.
Sequence markers 6207 and 6208 were observed with timeout 805 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0124
synthetic_sequence=6207
local_test_timeout_ms=805
synthetic_batch=45
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The compactor check ran 58 synthetic records through ledger-component-0124 on pass 9.
Sequence markers 6208 and 6209 were observed with timeout 812 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0124
synthetic_sequence=6208
local_test_timeout_ms=812
synthetic_batch=58
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The compactor check ran 71 synthetic records through ledger-component-0124 on pass 10.
Sequence markers 6209 and 6210 were observed with timeout 819 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0124
synthetic_sequence=6209
local_test_timeout_ms=819
synthetic_batch=71
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The compactor check ran 84 synthetic records through ledger-component-0124 on pass 11.
Sequence markers 6210 and 6211 were observed with timeout 826 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0124
synthetic_sequence=6210
local_test_timeout_ms=826
synthetic_batch=84
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
