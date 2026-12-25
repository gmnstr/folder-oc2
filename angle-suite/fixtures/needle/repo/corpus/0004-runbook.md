# Working note 0004

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0004. The team reviewed the compactor
path and recorded observations from a dry run. Sequence number 52 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 4096 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-78dde6` (never promoted).
- Sample timeout: 1524 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft4` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The compactor path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0004 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0004
component=ledger-component-0004
trial_budget=4096
candidate_channel=ch-canary-78dde6
observed_sequence=52
status=ok
```

## Rehearsal block 1

The compactor check ran 14 synthetic records through ledger-component-0004 on pass 1.
Sequence markers 200 and 201 were observed with timeout 276 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0004
synthetic_sequence=200
local_test_timeout_ms=276
synthetic_batch=14
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The compactor check ran 27 synthetic records through ledger-component-0004 on pass 2.
Sequence markers 201 and 202 were observed with timeout 283 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0004
synthetic_sequence=201
local_test_timeout_ms=283
synthetic_batch=27
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The compactor check ran 40 synthetic records through ledger-component-0004 on pass 3.
Sequence markers 202 and 203 were observed with timeout 290 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0004
synthetic_sequence=202
local_test_timeout_ms=290
synthetic_batch=40
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The compactor check ran 53 synthetic records through ledger-component-0004 on pass 4.
Sequence markers 203 and 204 were observed with timeout 297 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0004
synthetic_sequence=203
local_test_timeout_ms=297
synthetic_batch=53
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The compactor check ran 66 synthetic records through ledger-component-0004 on pass 5.
Sequence markers 204 and 205 were observed with timeout 304 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0004
synthetic_sequence=204
local_test_timeout_ms=304
synthetic_batch=66
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The compactor check ran 79 synthetic records through ledger-component-0004 on pass 6.
Sequence markers 205 and 206 were observed with timeout 311 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0004
synthetic_sequence=205
local_test_timeout_ms=311
synthetic_batch=79
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The compactor check ran 92 synthetic records through ledger-component-0004 on pass 7.
Sequence markers 206 and 207 were observed with timeout 318 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0004
synthetic_sequence=206
local_test_timeout_ms=318
synthetic_batch=92
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The compactor check ran 15 synthetic records through ledger-component-0004 on pass 8.
Sequence markers 207 and 208 were observed with timeout 325 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0004
synthetic_sequence=207
local_test_timeout_ms=325
synthetic_batch=15
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The compactor check ran 28 synthetic records through ledger-component-0004 on pass 9.
Sequence markers 208 and 209 were observed with timeout 332 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0004
synthetic_sequence=208
local_test_timeout_ms=332
synthetic_batch=28
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The compactor check ran 41 synthetic records through ledger-component-0004 on pass 10.
Sequence markers 209 and 210 were observed with timeout 339 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0004
synthetic_sequence=209
local_test_timeout_ms=339
synthetic_batch=41
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The compactor check ran 54 synthetic records through ledger-component-0004 on pass 11.
Sequence markers 210 and 211 were observed with timeout 346 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0004
synthetic_sequence=210
local_test_timeout_ms=346
synthetic_batch=54
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
