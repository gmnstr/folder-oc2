# Working note 0026

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0026. The team reviewed the journal
path and recorded observations from a dry run. Sequence number 338 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 2048 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-11a25b` (never promoted).
- Sample timeout: 4406 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft5` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The journal path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0026 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0026
component=ledger-component-0026
trial_budget=2048
candidate_channel=ch-canary-11a25b
observed_sequence=338
status=ok
```

## Rehearsal block 1

The journal check ran 36 synthetic records through ledger-component-0026 on pass 1.
Sequence markers 1300 and 1301 were observed with timeout 694 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0026
synthetic_sequence=1300
local_test_timeout_ms=694
synthetic_batch=36
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The journal check ran 49 synthetic records through ledger-component-0026 on pass 2.
Sequence markers 1301 and 1302 were observed with timeout 701 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0026
synthetic_sequence=1301
local_test_timeout_ms=701
synthetic_batch=49
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The journal check ran 62 synthetic records through ledger-component-0026 on pass 3.
Sequence markers 1302 and 1303 were observed with timeout 708 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0026
synthetic_sequence=1302
local_test_timeout_ms=708
synthetic_batch=62
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The journal check ran 75 synthetic records through ledger-component-0026 on pass 4.
Sequence markers 1303 and 1304 were observed with timeout 715 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0026
synthetic_sequence=1303
local_test_timeout_ms=715
synthetic_batch=75
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The journal check ran 88 synthetic records through ledger-component-0026 on pass 5.
Sequence markers 1304 and 1305 were observed with timeout 722 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0026
synthetic_sequence=1304
local_test_timeout_ms=722
synthetic_batch=88
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The journal check ran 11 synthetic records through ledger-component-0026 on pass 6.
Sequence markers 1305 and 1306 were observed with timeout 729 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0026
synthetic_sequence=1305
local_test_timeout_ms=729
synthetic_batch=11
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The journal check ran 24 synthetic records through ledger-component-0026 on pass 7.
Sequence markers 1306 and 1307 were observed with timeout 736 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0026
synthetic_sequence=1306
local_test_timeout_ms=736
synthetic_batch=24
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The journal check ran 37 synthetic records through ledger-component-0026 on pass 8.
Sequence markers 1307 and 1308 were observed with timeout 743 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0026
synthetic_sequence=1307
local_test_timeout_ms=743
synthetic_batch=37
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The journal check ran 50 synthetic records through ledger-component-0026 on pass 9.
Sequence markers 1308 and 1309 were observed with timeout 750 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0026
synthetic_sequence=1308
local_test_timeout_ms=750
synthetic_batch=50
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The journal check ran 63 synthetic records through ledger-component-0026 on pass 10.
Sequence markers 1309 and 1310 were observed with timeout 757 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0026
synthetic_sequence=1309
local_test_timeout_ms=757
synthetic_batch=63
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The journal check ran 76 synthetic records through ledger-component-0026 on pass 11.
Sequence markers 1310 and 1311 were observed with timeout 764 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0026
synthetic_sequence=1310
local_test_timeout_ms=764
synthetic_batch=76
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
