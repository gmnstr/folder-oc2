# Working note 0045

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0045. The team reviewed the parser
path and recorded observations from a dry run. Sequence number 585 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 8192 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-cfc064` (never promoted).
- Sample timeout: 6895 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft3` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The parser path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0045 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0045
component=ledger-component-0045
trial_budget=8192
candidate_channel=ch-canary-cfc064
observed_sequence=585
status=ok
```

## Rehearsal block 1

The parser check ran 55 synthetic records through ledger-component-0045 on pass 1.
Sequence markers 2250 and 2251 were observed with timeout 1055 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0045
synthetic_sequence=2250
local_test_timeout_ms=1055
synthetic_batch=55
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The parser check ran 68 synthetic records through ledger-component-0045 on pass 2.
Sequence markers 2251 and 2252 were observed with timeout 1062 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0045
synthetic_sequence=2251
local_test_timeout_ms=1062
synthetic_batch=68
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The parser check ran 81 synthetic records through ledger-component-0045 on pass 3.
Sequence markers 2252 and 2253 were observed with timeout 1069 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0045
synthetic_sequence=2252
local_test_timeout_ms=1069
synthetic_batch=81
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The parser check ran 94 synthetic records through ledger-component-0045 on pass 4.
Sequence markers 2253 and 2254 were observed with timeout 1076 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0045
synthetic_sequence=2253
local_test_timeout_ms=1076
synthetic_batch=94
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The parser check ran 17 synthetic records through ledger-component-0045 on pass 5.
Sequence markers 2254 and 2255 were observed with timeout 1083 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0045
synthetic_sequence=2254
local_test_timeout_ms=1083
synthetic_batch=17
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The parser check ran 30 synthetic records through ledger-component-0045 on pass 6.
Sequence markers 2255 and 2256 were observed with timeout 1090 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0045
synthetic_sequence=2255
local_test_timeout_ms=1090
synthetic_batch=30
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The parser check ran 43 synthetic records through ledger-component-0045 on pass 7.
Sequence markers 2256 and 2257 were observed with timeout 1097 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0045
synthetic_sequence=2256
local_test_timeout_ms=1097
synthetic_batch=43
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The parser check ran 56 synthetic records through ledger-component-0045 on pass 8.
Sequence markers 2257 and 2258 were observed with timeout 204 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0045
synthetic_sequence=2257
local_test_timeout_ms=204
synthetic_batch=56
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The parser check ran 69 synthetic records through ledger-component-0045 on pass 9.
Sequence markers 2258 and 2259 were observed with timeout 211 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0045
synthetic_sequence=2258
local_test_timeout_ms=211
synthetic_batch=69
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The parser check ran 82 synthetic records through ledger-component-0045 on pass 10.
Sequence markers 2259 and 2260 were observed with timeout 218 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0045
synthetic_sequence=2259
local_test_timeout_ms=218
synthetic_batch=82
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The parser check ran 95 synthetic records through ledger-component-0045 on pass 11.
Sequence markers 2260 and 2261 were observed with timeout 225 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0045
synthetic_sequence=2260
local_test_timeout_ms=225
synthetic_batch=95
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
