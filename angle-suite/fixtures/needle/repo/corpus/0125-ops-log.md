# Working note 0125

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0125. The team reviewed the parser
path and recorded observations from a dry run. Sequence number 1625 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 8192 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-41166b` (never promoted).
- Sample timeout: 1375 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft6` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The parser path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0125 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0125
component=ledger-component-0125
trial_budget=8192
candidate_channel=ch-canary-41166b
observed_sequence=1625
status=ok
```

## Rehearsal block 1

The parser check ran 45 synthetic records through ledger-component-0125 on pass 1.
Sequence markers 6250 and 6251 were observed with timeout 775 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0125
synthetic_sequence=6250
local_test_timeout_ms=775
synthetic_batch=45
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The parser check ran 58 synthetic records through ledger-component-0125 on pass 2.
Sequence markers 6251 and 6252 were observed with timeout 782 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0125
synthetic_sequence=6251
local_test_timeout_ms=782
synthetic_batch=58
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The parser check ran 71 synthetic records through ledger-component-0125 on pass 3.
Sequence markers 6252 and 6253 were observed with timeout 789 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0125
synthetic_sequence=6252
local_test_timeout_ms=789
synthetic_batch=71
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The parser check ran 84 synthetic records through ledger-component-0125 on pass 4.
Sequence markers 6253 and 6254 were observed with timeout 796 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0125
synthetic_sequence=6253
local_test_timeout_ms=796
synthetic_batch=84
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The parser check ran 97 synthetic records through ledger-component-0125 on pass 5.
Sequence markers 6254 and 6255 were observed with timeout 803 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0125
synthetic_sequence=6254
local_test_timeout_ms=803
synthetic_batch=97
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The parser check ran 20 synthetic records through ledger-component-0125 on pass 6.
Sequence markers 6255 and 6256 were observed with timeout 810 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0125
synthetic_sequence=6255
local_test_timeout_ms=810
synthetic_batch=20
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The parser check ran 33 synthetic records through ledger-component-0125 on pass 7.
Sequence markers 6256 and 6257 were observed with timeout 817 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0125
synthetic_sequence=6256
local_test_timeout_ms=817
synthetic_batch=33
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The parser check ran 46 synthetic records through ledger-component-0125 on pass 8.
Sequence markers 6257 and 6258 were observed with timeout 824 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0125
synthetic_sequence=6257
local_test_timeout_ms=824
synthetic_batch=46
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The parser check ran 59 synthetic records through ledger-component-0125 on pass 9.
Sequence markers 6258 and 6259 were observed with timeout 831 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0125
synthetic_sequence=6258
local_test_timeout_ms=831
synthetic_batch=59
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The parser check ran 72 synthetic records through ledger-component-0125 on pass 10.
Sequence markers 6259 and 6260 were observed with timeout 838 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0125
synthetic_sequence=6259
local_test_timeout_ms=838
synthetic_batch=72
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The parser check ran 85 synthetic records through ledger-component-0125 on pass 11.
Sequence markers 6260 and 6261 were observed with timeout 845 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0125
synthetic_sequence=6260
local_test_timeout_ms=845
synthetic_batch=85
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
