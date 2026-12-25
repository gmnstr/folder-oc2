# Working note 0085

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0085. The team reviewed the parser
path and recorded observations from a dry run. Sequence number 1105 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 8192 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-886b67` (never promoted).
- Sample timeout: 4135 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft1` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The parser path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0085 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0085
component=ledger-component-0085
trial_budget=8192
candidate_channel=ch-canary-886b67
observed_sequence=1105
status=ok
```

## Rehearsal block 1

The parser check ran 95 synthetic records through ledger-component-0085 on pass 1.
Sequence markers 4250 and 4251 were observed with timeout 915 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0085
synthetic_sequence=4250
local_test_timeout_ms=915
synthetic_batch=95
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The parser check ran 18 synthetic records through ledger-component-0085 on pass 2.
Sequence markers 4251 and 4252 were observed with timeout 922 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0085
synthetic_sequence=4251
local_test_timeout_ms=922
synthetic_batch=18
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The parser check ran 31 synthetic records through ledger-component-0085 on pass 3.
Sequence markers 4252 and 4253 were observed with timeout 929 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0085
synthetic_sequence=4252
local_test_timeout_ms=929
synthetic_batch=31
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The parser check ran 44 synthetic records through ledger-component-0085 on pass 4.
Sequence markers 4253 and 4254 were observed with timeout 936 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0085
synthetic_sequence=4253
local_test_timeout_ms=936
synthetic_batch=44
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The parser check ran 57 synthetic records through ledger-component-0085 on pass 5.
Sequence markers 4254 and 4255 were observed with timeout 943 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0085
synthetic_sequence=4254
local_test_timeout_ms=943
synthetic_batch=57
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The parser check ran 70 synthetic records through ledger-component-0085 on pass 6.
Sequence markers 4255 and 4256 were observed with timeout 950 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0085
synthetic_sequence=4255
local_test_timeout_ms=950
synthetic_batch=70
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The parser check ran 83 synthetic records through ledger-component-0085 on pass 7.
Sequence markers 4256 and 4257 were observed with timeout 957 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0085
synthetic_sequence=4256
local_test_timeout_ms=957
synthetic_batch=83
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The parser check ran 96 synthetic records through ledger-component-0085 on pass 8.
Sequence markers 4257 and 4258 were observed with timeout 964 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0085
synthetic_sequence=4257
local_test_timeout_ms=964
synthetic_batch=96
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The parser check ran 19 synthetic records through ledger-component-0085 on pass 9.
Sequence markers 4258 and 4259 were observed with timeout 971 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0085
synthetic_sequence=4258
local_test_timeout_ms=971
synthetic_batch=19
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The parser check ran 32 synthetic records through ledger-component-0085 on pass 10.
Sequence markers 4259 and 4260 were observed with timeout 978 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0085
synthetic_sequence=4259
local_test_timeout_ms=978
synthetic_batch=32
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The parser check ran 45 synthetic records through ledger-component-0085 on pass 11.
Sequence markers 4260 and 4261 were observed with timeout 985 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0085
synthetic_sequence=4260
local_test_timeout_ms=985
synthetic_batch=45
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
