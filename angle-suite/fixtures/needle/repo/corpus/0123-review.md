# Working note 0123

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0123. The team reviewed the scheduler
path and recorded observations from a dry run. Sequence number 1599 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 12288 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-4a7780` (never promoted).
- Sample timeout: 1113 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft4` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The scheduler path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0123 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0123
component=ledger-component-0123
trial_budget=12288
candidate_channel=ch-canary-4a7780
observed_sequence=1599
status=ok
```

## Rehearsal block 1

The scheduler check ran 43 synthetic records through ledger-component-0123 on pass 1.
Sequence markers 6150 and 6151 were observed with timeout 737 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0123
synthetic_sequence=6150
local_test_timeout_ms=737
synthetic_batch=43
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The scheduler check ran 56 synthetic records through ledger-component-0123 on pass 2.
Sequence markers 6151 and 6152 were observed with timeout 744 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0123
synthetic_sequence=6151
local_test_timeout_ms=744
synthetic_batch=56
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The scheduler check ran 69 synthetic records through ledger-component-0123 on pass 3.
Sequence markers 6152 and 6153 were observed with timeout 751 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0123
synthetic_sequence=6152
local_test_timeout_ms=751
synthetic_batch=69
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The scheduler check ran 82 synthetic records through ledger-component-0123 on pass 4.
Sequence markers 6153 and 6154 were observed with timeout 758 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0123
synthetic_sequence=6153
local_test_timeout_ms=758
synthetic_batch=82
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The scheduler check ran 95 synthetic records through ledger-component-0123 on pass 5.
Sequence markers 6154 and 6155 were observed with timeout 765 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0123
synthetic_sequence=6154
local_test_timeout_ms=765
synthetic_batch=95
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The scheduler check ran 18 synthetic records through ledger-component-0123 on pass 6.
Sequence markers 6155 and 6156 were observed with timeout 772 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0123
synthetic_sequence=6155
local_test_timeout_ms=772
synthetic_batch=18
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The scheduler check ran 31 synthetic records through ledger-component-0123 on pass 7.
Sequence markers 6156 and 6157 were observed with timeout 779 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0123
synthetic_sequence=6156
local_test_timeout_ms=779
synthetic_batch=31
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The scheduler check ran 44 synthetic records through ledger-component-0123 on pass 8.
Sequence markers 6157 and 6158 were observed with timeout 786 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0123
synthetic_sequence=6157
local_test_timeout_ms=786
synthetic_batch=44
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The scheduler check ran 57 synthetic records through ledger-component-0123 on pass 9.
Sequence markers 6158 and 6159 were observed with timeout 793 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0123
synthetic_sequence=6158
local_test_timeout_ms=793
synthetic_batch=57
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The scheduler check ran 70 synthetic records through ledger-component-0123 on pass 10.
Sequence markers 6159 and 6160 were observed with timeout 800 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0123
synthetic_sequence=6159
local_test_timeout_ms=800
synthetic_batch=70
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The scheduler check ran 83 synthetic records through ledger-component-0123 on pass 11.
Sequence markers 6160 and 6161 were observed with timeout 807 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0123
synthetic_sequence=6160
local_test_timeout_ms=807
synthetic_batch=83
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
