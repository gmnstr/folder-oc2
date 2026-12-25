# Working note 0043

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0043. The team reviewed the scheduler
path and recorded observations from a dry run. Sequence number 559 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 12288 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-935170` (never promoted).
- Sample timeout: 6633 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft1` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The scheduler path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0043 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0043
component=ledger-component-0043
trial_budget=12288
candidate_channel=ch-canary-935170
observed_sequence=559
status=ok
```

## Rehearsal block 1

The scheduler check ran 53 synthetic records through ledger-component-0043 on pass 1.
Sequence markers 2150 and 2151 were observed with timeout 1017 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0043
synthetic_sequence=2150
local_test_timeout_ms=1017
synthetic_batch=53
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The scheduler check ran 66 synthetic records through ledger-component-0043 on pass 2.
Sequence markers 2151 and 2152 were observed with timeout 1024 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0043
synthetic_sequence=2151
local_test_timeout_ms=1024
synthetic_batch=66
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The scheduler check ran 79 synthetic records through ledger-component-0043 on pass 3.
Sequence markers 2152 and 2153 were observed with timeout 1031 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0043
synthetic_sequence=2152
local_test_timeout_ms=1031
synthetic_batch=79
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The scheduler check ran 92 synthetic records through ledger-component-0043 on pass 4.
Sequence markers 2153 and 2154 were observed with timeout 1038 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0043
synthetic_sequence=2153
local_test_timeout_ms=1038
synthetic_batch=92
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The scheduler check ran 15 synthetic records through ledger-component-0043 on pass 5.
Sequence markers 2154 and 2155 were observed with timeout 1045 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0043
synthetic_sequence=2154
local_test_timeout_ms=1045
synthetic_batch=15
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The scheduler check ran 28 synthetic records through ledger-component-0043 on pass 6.
Sequence markers 2155 and 2156 were observed with timeout 1052 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0043
synthetic_sequence=2155
local_test_timeout_ms=1052
synthetic_batch=28
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The scheduler check ran 41 synthetic records through ledger-component-0043 on pass 7.
Sequence markers 2156 and 2157 were observed with timeout 1059 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0043
synthetic_sequence=2156
local_test_timeout_ms=1059
synthetic_batch=41
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The scheduler check ran 54 synthetic records through ledger-component-0043 on pass 8.
Sequence markers 2157 and 2158 were observed with timeout 1066 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0043
synthetic_sequence=2157
local_test_timeout_ms=1066
synthetic_batch=54
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The scheduler check ran 67 synthetic records through ledger-component-0043 on pass 9.
Sequence markers 2158 and 2159 were observed with timeout 1073 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0043
synthetic_sequence=2158
local_test_timeout_ms=1073
synthetic_batch=67
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The scheduler check ran 80 synthetic records through ledger-component-0043 on pass 10.
Sequence markers 2159 and 2160 were observed with timeout 1080 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0043
synthetic_sequence=2159
local_test_timeout_ms=1080
synthetic_batch=80
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The scheduler check ran 93 synthetic records through ledger-component-0043 on pass 11.
Sequence markers 2160 and 2161 were observed with timeout 1087 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0043
synthetic_sequence=2160
local_test_timeout_ms=1087
synthetic_batch=93
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
