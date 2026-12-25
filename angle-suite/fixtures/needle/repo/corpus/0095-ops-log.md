# Working note 0095

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0095. The team reviewed the parser
path and recorded observations from a dry run. Sequence number 1235 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 12288 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-b69628` (never promoted).
- Sample timeout: 5445 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft4` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The parser path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0095 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0095
component=ledger-component-0095
trial_budget=12288
candidate_channel=ch-canary-b69628
observed_sequence=1235
status=ok
```

## Rehearsal block 1

The parser check ran 15 synthetic records through ledger-component-0095 on pass 1.
Sequence markers 4750 and 4751 were observed with timeout 205 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0095
synthetic_sequence=4750
local_test_timeout_ms=205
synthetic_batch=15
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The parser check ran 28 synthetic records through ledger-component-0095 on pass 2.
Sequence markers 4751 and 4752 were observed with timeout 212 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0095
synthetic_sequence=4751
local_test_timeout_ms=212
synthetic_batch=28
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The parser check ran 41 synthetic records through ledger-component-0095 on pass 3.
Sequence markers 4752 and 4753 were observed with timeout 219 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0095
synthetic_sequence=4752
local_test_timeout_ms=219
synthetic_batch=41
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The parser check ran 54 synthetic records through ledger-component-0095 on pass 4.
Sequence markers 4753 and 4754 were observed with timeout 226 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0095
synthetic_sequence=4753
local_test_timeout_ms=226
synthetic_batch=54
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The parser check ran 67 synthetic records through ledger-component-0095 on pass 5.
Sequence markers 4754 and 4755 were observed with timeout 233 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0095
synthetic_sequence=4754
local_test_timeout_ms=233
synthetic_batch=67
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The parser check ran 80 synthetic records through ledger-component-0095 on pass 6.
Sequence markers 4755 and 4756 were observed with timeout 240 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0095
synthetic_sequence=4755
local_test_timeout_ms=240
synthetic_batch=80
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The parser check ran 93 synthetic records through ledger-component-0095 on pass 7.
Sequence markers 4756 and 4757 were observed with timeout 247 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0095
synthetic_sequence=4756
local_test_timeout_ms=247
synthetic_batch=93
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The parser check ran 16 synthetic records through ledger-component-0095 on pass 8.
Sequence markers 4757 and 4758 were observed with timeout 254 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0095
synthetic_sequence=4757
local_test_timeout_ms=254
synthetic_batch=16
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The parser check ran 29 synthetic records through ledger-component-0095 on pass 9.
Sequence markers 4758 and 4759 were observed with timeout 261 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0095
synthetic_sequence=4758
local_test_timeout_ms=261
synthetic_batch=29
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The parser check ran 42 synthetic records through ledger-component-0095 on pass 10.
Sequence markers 4759 and 4760 were observed with timeout 268 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0095
synthetic_sequence=4759
local_test_timeout_ms=268
synthetic_batch=42
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The parser check ran 55 synthetic records through ledger-component-0095 on pass 11.
Sequence markers 4760 and 4761 were observed with timeout 275 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0095
synthetic_sequence=4760
local_test_timeout_ms=275
synthetic_batch=55
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
