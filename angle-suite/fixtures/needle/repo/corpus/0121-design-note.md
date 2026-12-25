# Working note 0121

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0121. The team reviewed the journal
path and recorded observations from a dry run. Sequence number 1573 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 8192 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-c83884` (never promoted).
- Sample timeout: 8851 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft2` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The journal path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0121 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0121
component=ledger-component-0121
trial_budget=8192
candidate_channel=ch-canary-c83884
observed_sequence=1573
status=ok
```

## Rehearsal block 1

The journal check ran 41 synthetic records through ledger-component-0121 on pass 1.
Sequence markers 6050 and 6051 were observed with timeout 699 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0121
synthetic_sequence=6050
local_test_timeout_ms=699
synthetic_batch=41
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The journal check ran 54 synthetic records through ledger-component-0121 on pass 2.
Sequence markers 6051 and 6052 were observed with timeout 706 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0121
synthetic_sequence=6051
local_test_timeout_ms=706
synthetic_batch=54
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The journal check ran 67 synthetic records through ledger-component-0121 on pass 3.
Sequence markers 6052 and 6053 were observed with timeout 713 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0121
synthetic_sequence=6052
local_test_timeout_ms=713
synthetic_batch=67
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The journal check ran 80 synthetic records through ledger-component-0121 on pass 4.
Sequence markers 6053 and 6054 were observed with timeout 720 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0121
synthetic_sequence=6053
local_test_timeout_ms=720
synthetic_batch=80
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The journal check ran 93 synthetic records through ledger-component-0121 on pass 5.
Sequence markers 6054 and 6055 were observed with timeout 727 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0121
synthetic_sequence=6054
local_test_timeout_ms=727
synthetic_batch=93
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The journal check ran 16 synthetic records through ledger-component-0121 on pass 6.
Sequence markers 6055 and 6056 were observed with timeout 734 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0121
synthetic_sequence=6055
local_test_timeout_ms=734
synthetic_batch=16
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The journal check ran 29 synthetic records through ledger-component-0121 on pass 7.
Sequence markers 6056 and 6057 were observed with timeout 741 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0121
synthetic_sequence=6056
local_test_timeout_ms=741
synthetic_batch=29
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The journal check ran 42 synthetic records through ledger-component-0121 on pass 8.
Sequence markers 6057 and 6058 were observed with timeout 748 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0121
synthetic_sequence=6057
local_test_timeout_ms=748
synthetic_batch=42
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The journal check ran 55 synthetic records through ledger-component-0121 on pass 9.
Sequence markers 6058 and 6059 were observed with timeout 755 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0121
synthetic_sequence=6058
local_test_timeout_ms=755
synthetic_batch=55
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The journal check ran 68 synthetic records through ledger-component-0121 on pass 10.
Sequence markers 6059 and 6060 were observed with timeout 762 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0121
synthetic_sequence=6059
local_test_timeout_ms=762
synthetic_batch=68
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The journal check ran 81 synthetic records through ledger-component-0121 on pass 11.
Sequence markers 6060 and 6061 were observed with timeout 769 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0121
synthetic_sequence=6060
local_test_timeout_ms=769
synthetic_batch=81
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
