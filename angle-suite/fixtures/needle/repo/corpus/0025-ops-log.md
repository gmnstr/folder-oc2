# Working note 0025

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0025. The team reviewed the parser
path and recorded observations from a dry run. Sequence number 325 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 8192 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-736ae2` (never promoted).
- Sample timeout: 4275 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft4` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The parser path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0025 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0025
component=ledger-component-0025
trial_budget=8192
candidate_channel=ch-canary-736ae2
observed_sequence=325
status=ok
```

## Rehearsal block 1

The parser check ran 35 synthetic records through ledger-component-0025 on pass 1.
Sequence markers 1250 and 1251 were observed with timeout 675 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0025
synthetic_sequence=1250
local_test_timeout_ms=675
synthetic_batch=35
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The parser check ran 48 synthetic records through ledger-component-0025 on pass 2.
Sequence markers 1251 and 1252 were observed with timeout 682 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0025
synthetic_sequence=1251
local_test_timeout_ms=682
synthetic_batch=48
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The parser check ran 61 synthetic records through ledger-component-0025 on pass 3.
Sequence markers 1252 and 1253 were observed with timeout 689 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0025
synthetic_sequence=1252
local_test_timeout_ms=689
synthetic_batch=61
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The parser check ran 74 synthetic records through ledger-component-0025 on pass 4.
Sequence markers 1253 and 1254 were observed with timeout 696 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0025
synthetic_sequence=1253
local_test_timeout_ms=696
synthetic_batch=74
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The parser check ran 87 synthetic records through ledger-component-0025 on pass 5.
Sequence markers 1254 and 1255 were observed with timeout 703 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0025
synthetic_sequence=1254
local_test_timeout_ms=703
synthetic_batch=87
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The parser check ran 10 synthetic records through ledger-component-0025 on pass 6.
Sequence markers 1255 and 1256 were observed with timeout 710 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0025
synthetic_sequence=1255
local_test_timeout_ms=710
synthetic_batch=10
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The parser check ran 23 synthetic records through ledger-component-0025 on pass 7.
Sequence markers 1256 and 1257 were observed with timeout 717 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0025
synthetic_sequence=1256
local_test_timeout_ms=717
synthetic_batch=23
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The parser check ran 36 synthetic records through ledger-component-0025 on pass 8.
Sequence markers 1257 and 1258 were observed with timeout 724 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0025
synthetic_sequence=1257
local_test_timeout_ms=724
synthetic_batch=36
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The parser check ran 49 synthetic records through ledger-component-0025 on pass 9.
Sequence markers 1258 and 1259 were observed with timeout 731 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0025
synthetic_sequence=1258
local_test_timeout_ms=731
synthetic_batch=49
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The parser check ran 62 synthetic records through ledger-component-0025 on pass 10.
Sequence markers 1259 and 1260 were observed with timeout 738 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0025
synthetic_sequence=1259
local_test_timeout_ms=738
synthetic_batch=62
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The parser check ran 75 synthetic records through ledger-component-0025 on pass 11.
Sequence markers 1260 and 1261 were observed with timeout 745 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0025
synthetic_sequence=1260
local_test_timeout_ms=745
synthetic_batch=75
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
