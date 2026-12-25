# Working note 0100

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0100. The team reviewed the parser
path and recorded observations from a dry run. Sequence number 1300 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 4096 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-cdab89` (never promoted).
- Sample timeout: 6100 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft2` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The parser path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0100 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0100
component=ledger-component-0100
trial_budget=4096
candidate_channel=ch-canary-cdab89
observed_sequence=1300
status=ok
```

## Rehearsal block 1

The parser check ran 20 synthetic records through ledger-component-0100 on pass 1.
Sequence markers 5000 and 5001 were observed with timeout 300 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0100
synthetic_sequence=5000
local_test_timeout_ms=300
synthetic_batch=20
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The parser check ran 33 synthetic records through ledger-component-0100 on pass 2.
Sequence markers 5001 and 5002 were observed with timeout 307 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0100
synthetic_sequence=5001
local_test_timeout_ms=307
synthetic_batch=33
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The parser check ran 46 synthetic records through ledger-component-0100 on pass 3.
Sequence markers 5002 and 5003 were observed with timeout 314 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0100
synthetic_sequence=5002
local_test_timeout_ms=314
synthetic_batch=46
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The parser check ran 59 synthetic records through ledger-component-0100 on pass 4.
Sequence markers 5003 and 5004 were observed with timeout 321 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0100
synthetic_sequence=5003
local_test_timeout_ms=321
synthetic_batch=59
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The parser check ran 72 synthetic records through ledger-component-0100 on pass 5.
Sequence markers 5004 and 5005 were observed with timeout 328 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0100
synthetic_sequence=5004
local_test_timeout_ms=328
synthetic_batch=72
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The parser check ran 85 synthetic records through ledger-component-0100 on pass 6.
Sequence markers 5005 and 5006 were observed with timeout 335 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0100
synthetic_sequence=5005
local_test_timeout_ms=335
synthetic_batch=85
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The parser check ran 98 synthetic records through ledger-component-0100 on pass 7.
Sequence markers 5006 and 5007 were observed with timeout 342 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0100
synthetic_sequence=5006
local_test_timeout_ms=342
synthetic_batch=98
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The parser check ran 21 synthetic records through ledger-component-0100 on pass 8.
Sequence markers 5007 and 5008 were observed with timeout 349 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0100
synthetic_sequence=5007
local_test_timeout_ms=349
synthetic_batch=21
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The parser check ran 34 synthetic records through ledger-component-0100 on pass 9.
Sequence markers 5008 and 5009 were observed with timeout 356 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0100
synthetic_sequence=5008
local_test_timeout_ms=356
synthetic_batch=34
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The parser check ran 47 synthetic records through ledger-component-0100 on pass 10.
Sequence markers 5009 and 5010 were observed with timeout 363 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0100
synthetic_sequence=5009
local_test_timeout_ms=363
synthetic_batch=47
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The parser check ran 60 synthetic records through ledger-component-0100 on pass 11.
Sequence markers 5010 and 5011 were observed with timeout 370 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0100
synthetic_sequence=5010
local_test_timeout_ms=370
synthetic_batch=60
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
