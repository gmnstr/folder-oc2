# Working note 0090

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0090. The team reviewed the parser
path and recorded observations from a dry run. Sequence number 1170 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 2048 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-9f80c8` (never promoted).
- Sample timeout: 4790 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft6` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The parser path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0090 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0090
component=ledger-component-0090
trial_budget=2048
candidate_channel=ch-canary-9f80c8
observed_sequence=1170
status=ok
```

## Rehearsal block 1

The parser check ran 10 synthetic records through ledger-component-0090 on pass 1.
Sequence markers 4500 and 4501 were observed with timeout 1010 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0090
synthetic_sequence=4500
local_test_timeout_ms=1010
synthetic_batch=10
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The parser check ran 23 synthetic records through ledger-component-0090 on pass 2.
Sequence markers 4501 and 4502 were observed with timeout 1017 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0090
synthetic_sequence=4501
local_test_timeout_ms=1017
synthetic_batch=23
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The parser check ran 36 synthetic records through ledger-component-0090 on pass 3.
Sequence markers 4502 and 4503 were observed with timeout 1024 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0090
synthetic_sequence=4502
local_test_timeout_ms=1024
synthetic_batch=36
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The parser check ran 49 synthetic records through ledger-component-0090 on pass 4.
Sequence markers 4503 and 4504 were observed with timeout 1031 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0090
synthetic_sequence=4503
local_test_timeout_ms=1031
synthetic_batch=49
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The parser check ran 62 synthetic records through ledger-component-0090 on pass 5.
Sequence markers 4504 and 4505 were observed with timeout 1038 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0090
synthetic_sequence=4504
local_test_timeout_ms=1038
synthetic_batch=62
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The parser check ran 75 synthetic records through ledger-component-0090 on pass 6.
Sequence markers 4505 and 4506 were observed with timeout 1045 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0090
synthetic_sequence=4505
local_test_timeout_ms=1045
synthetic_batch=75
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The parser check ran 88 synthetic records through ledger-component-0090 on pass 7.
Sequence markers 4506 and 4507 were observed with timeout 1052 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0090
synthetic_sequence=4506
local_test_timeout_ms=1052
synthetic_batch=88
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The parser check ran 11 synthetic records through ledger-component-0090 on pass 8.
Sequence markers 4507 and 4508 were observed with timeout 1059 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0090
synthetic_sequence=4507
local_test_timeout_ms=1059
synthetic_batch=11
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The parser check ran 24 synthetic records through ledger-component-0090 on pass 9.
Sequence markers 4508 and 4509 were observed with timeout 1066 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0090
synthetic_sequence=4508
local_test_timeout_ms=1066
synthetic_batch=24
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The parser check ran 37 synthetic records through ledger-component-0090 on pass 10.
Sequence markers 4509 and 4510 were observed with timeout 1073 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0090
synthetic_sequence=4509
local_test_timeout_ms=1073
synthetic_batch=37
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The parser check ran 50 synthetic records through ledger-component-0090 on pass 11.
Sequence markers 4510 and 4511 were observed with timeout 1080 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0090
synthetic_sequence=4510
local_test_timeout_ms=1080
synthetic_batch=50
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
