# Working note 0131

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0131. The team reviewed the journal
path and recorded observations from a dry run. Sequence number 1703 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 12288 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-f66345` (never promoted).
- Sample timeout: 2161 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft5` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The journal path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0131 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0131
component=ledger-component-0131
trial_budget=12288
candidate_channel=ch-canary-f66345
observed_sequence=1703
status=ok
```

## Rehearsal block 1

The journal check ran 51 synthetic records through ledger-component-0131 on pass 1.
Sequence markers 6550 and 6551 were observed with timeout 889 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0131
synthetic_sequence=6550
local_test_timeout_ms=889
synthetic_batch=51
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The journal check ran 64 synthetic records through ledger-component-0131 on pass 2.
Sequence markers 6551 and 6552 were observed with timeout 896 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0131
synthetic_sequence=6551
local_test_timeout_ms=896
synthetic_batch=64
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The journal check ran 77 synthetic records through ledger-component-0131 on pass 3.
Sequence markers 6552 and 6553 were observed with timeout 903 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0131
synthetic_sequence=6552
local_test_timeout_ms=903
synthetic_batch=77
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The journal check ran 90 synthetic records through ledger-component-0131 on pass 4.
Sequence markers 6553 and 6554 were observed with timeout 910 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0131
synthetic_sequence=6553
local_test_timeout_ms=910
synthetic_batch=90
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The journal check ran 13 synthetic records through ledger-component-0131 on pass 5.
Sequence markers 6554 and 6555 were observed with timeout 917 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0131
synthetic_sequence=6554
local_test_timeout_ms=917
synthetic_batch=13
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The journal check ran 26 synthetic records through ledger-component-0131 on pass 6.
Sequence markers 6555 and 6556 were observed with timeout 924 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0131
synthetic_sequence=6555
local_test_timeout_ms=924
synthetic_batch=26
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The journal check ran 39 synthetic records through ledger-component-0131 on pass 7.
Sequence markers 6556 and 6557 were observed with timeout 931 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0131
synthetic_sequence=6556
local_test_timeout_ms=931
synthetic_batch=39
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The journal check ran 52 synthetic records through ledger-component-0131 on pass 8.
Sequence markers 6557 and 6558 were observed with timeout 938 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0131
synthetic_sequence=6557
local_test_timeout_ms=938
synthetic_batch=52
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The journal check ran 65 synthetic records through ledger-component-0131 on pass 9.
Sequence markers 6558 and 6559 were observed with timeout 945 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0131
synthetic_sequence=6558
local_test_timeout_ms=945
synthetic_batch=65
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The journal check ran 78 synthetic records through ledger-component-0131 on pass 10.
Sequence markers 6559 and 6560 were observed with timeout 952 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0131
synthetic_sequence=6559
local_test_timeout_ms=952
synthetic_batch=78
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The journal check ran 91 synthetic records through ledger-component-0131 on pass 11.
Sequence markers 6560 and 6561 were observed with timeout 959 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0131
synthetic_sequence=6560
local_test_timeout_ms=959
synthetic_batch=91
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
