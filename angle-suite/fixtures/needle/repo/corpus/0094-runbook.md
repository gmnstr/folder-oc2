# Working note 0094

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0094. The team reviewed the compactor
path and recorded observations from a dry run. Sequence number 1222 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 2048 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-185eae` (never promoted).
- Sample timeout: 5314 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft3` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The compactor path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0094 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0094
component=ledger-component-0094
trial_budget=2048
candidate_channel=ch-canary-185eae
observed_sequence=1222
status=ok
```

## Rehearsal block 1

The compactor check ran 14 synthetic records through ledger-component-0094 on pass 1.
Sequence markers 4700 and 4701 were observed with timeout 1086 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0094
synthetic_sequence=4700
local_test_timeout_ms=1086
synthetic_batch=14
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The compactor check ran 27 synthetic records through ledger-component-0094 on pass 2.
Sequence markers 4701 and 4702 were observed with timeout 1093 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0094
synthetic_sequence=4701
local_test_timeout_ms=1093
synthetic_batch=27
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The compactor check ran 40 synthetic records through ledger-component-0094 on pass 3.
Sequence markers 4702 and 4703 were observed with timeout 200 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0094
synthetic_sequence=4702
local_test_timeout_ms=200
synthetic_batch=40
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The compactor check ran 53 synthetic records through ledger-component-0094 on pass 4.
Sequence markers 4703 and 4704 were observed with timeout 207 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0094
synthetic_sequence=4703
local_test_timeout_ms=207
synthetic_batch=53
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The compactor check ran 66 synthetic records through ledger-component-0094 on pass 5.
Sequence markers 4704 and 4705 were observed with timeout 214 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0094
synthetic_sequence=4704
local_test_timeout_ms=214
synthetic_batch=66
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The compactor check ran 79 synthetic records through ledger-component-0094 on pass 6.
Sequence markers 4705 and 4706 were observed with timeout 221 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0094
synthetic_sequence=4705
local_test_timeout_ms=221
synthetic_batch=79
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The compactor check ran 92 synthetic records through ledger-component-0094 on pass 7.
Sequence markers 4706 and 4707 were observed with timeout 228 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0094
synthetic_sequence=4706
local_test_timeout_ms=228
synthetic_batch=92
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The compactor check ran 15 synthetic records through ledger-component-0094 on pass 8.
Sequence markers 4707 and 4708 were observed with timeout 235 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0094
synthetic_sequence=4707
local_test_timeout_ms=235
synthetic_batch=15
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The compactor check ran 28 synthetic records through ledger-component-0094 on pass 9.
Sequence markers 4708 and 4709 were observed with timeout 242 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0094
synthetic_sequence=4708
local_test_timeout_ms=242
synthetic_batch=28
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The compactor check ran 41 synthetic records through ledger-component-0094 on pass 10.
Sequence markers 4709 and 4710 were observed with timeout 249 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0094
synthetic_sequence=4709
local_test_timeout_ms=249
synthetic_batch=41
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The compactor check ran 54 synthetic records through ledger-component-0094 on pass 11.
Sequence markers 4710 and 4711 were observed with timeout 256 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0094
synthetic_sequence=4710
local_test_timeout_ms=256
synthetic_batch=54
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
