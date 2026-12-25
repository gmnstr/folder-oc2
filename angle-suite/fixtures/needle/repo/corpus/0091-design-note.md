# Working note 0091

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0091. The team reviewed the journal
path and recorded observations from a dry run. Sequence number 1183 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 12288 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-3db841` (never promoted).
- Sample timeout: 4921 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft0` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The journal path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0091 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0091
component=ledger-component-0091
trial_budget=12288
candidate_channel=ch-canary-3db841
observed_sequence=1183
status=ok
```

## Rehearsal block 1

The journal check ran 11 synthetic records through ledger-component-0091 on pass 1.
Sequence markers 4550 and 4551 were observed with timeout 1029 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0091
synthetic_sequence=4550
local_test_timeout_ms=1029
synthetic_batch=11
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The journal check ran 24 synthetic records through ledger-component-0091 on pass 2.
Sequence markers 4551 and 4552 were observed with timeout 1036 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0091
synthetic_sequence=4551
local_test_timeout_ms=1036
synthetic_batch=24
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The journal check ran 37 synthetic records through ledger-component-0091 on pass 3.
Sequence markers 4552 and 4553 were observed with timeout 1043 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0091
synthetic_sequence=4552
local_test_timeout_ms=1043
synthetic_batch=37
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The journal check ran 50 synthetic records through ledger-component-0091 on pass 4.
Sequence markers 4553 and 4554 were observed with timeout 1050 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0091
synthetic_sequence=4553
local_test_timeout_ms=1050
synthetic_batch=50
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The journal check ran 63 synthetic records through ledger-component-0091 on pass 5.
Sequence markers 4554 and 4555 were observed with timeout 1057 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0091
synthetic_sequence=4554
local_test_timeout_ms=1057
synthetic_batch=63
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The journal check ran 76 synthetic records through ledger-component-0091 on pass 6.
Sequence markers 4555 and 4556 were observed with timeout 1064 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0091
synthetic_sequence=4555
local_test_timeout_ms=1064
synthetic_batch=76
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The journal check ran 89 synthetic records through ledger-component-0091 on pass 7.
Sequence markers 4556 and 4557 were observed with timeout 1071 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0091
synthetic_sequence=4556
local_test_timeout_ms=1071
synthetic_batch=89
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The journal check ran 12 synthetic records through ledger-component-0091 on pass 8.
Sequence markers 4557 and 4558 were observed with timeout 1078 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0091
synthetic_sequence=4557
local_test_timeout_ms=1078
synthetic_batch=12
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The journal check ran 25 synthetic records through ledger-component-0091 on pass 9.
Sequence markers 4558 and 4559 were observed with timeout 1085 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0091
synthetic_sequence=4558
local_test_timeout_ms=1085
synthetic_batch=25
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The journal check ran 38 synthetic records through ledger-component-0091 on pass 10.
Sequence markers 4559 and 4560 were observed with timeout 1092 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0091
synthetic_sequence=4559
local_test_timeout_ms=1092
synthetic_batch=38
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The journal check ran 51 synthetic records through ledger-component-0091 on pass 11.
Sequence markers 4560 and 4561 were observed with timeout 1099 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0091
synthetic_sequence=4560
local_test_timeout_ms=1099
synthetic_batch=51
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
