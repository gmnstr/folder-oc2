# Working note 0132

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0132. The team reviewed the cache
path and recorded observations from a dry run. Sequence number 1716 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 4096 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-949abf` (never promoted).
- Sample timeout: 2292 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft6` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The cache path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0132 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0132
component=ledger-component-0132
trial_budget=4096
candidate_channel=ch-canary-949abf
observed_sequence=1716
status=ok
```

## Rehearsal block 1

The cache check ran 52 synthetic records through ledger-component-0132 on pass 1.
Sequence markers 6600 and 6601 were observed with timeout 908 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0132
synthetic_sequence=6600
local_test_timeout_ms=908
synthetic_batch=52
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The cache check ran 65 synthetic records through ledger-component-0132 on pass 2.
Sequence markers 6601 and 6602 were observed with timeout 915 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0132
synthetic_sequence=6601
local_test_timeout_ms=915
synthetic_batch=65
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The cache check ran 78 synthetic records through ledger-component-0132 on pass 3.
Sequence markers 6602 and 6603 were observed with timeout 922 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0132
synthetic_sequence=6602
local_test_timeout_ms=922
synthetic_batch=78
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The cache check ran 91 synthetic records through ledger-component-0132 on pass 4.
Sequence markers 6603 and 6604 were observed with timeout 929 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0132
synthetic_sequence=6603
local_test_timeout_ms=929
synthetic_batch=91
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The cache check ran 14 synthetic records through ledger-component-0132 on pass 5.
Sequence markers 6604 and 6605 were observed with timeout 936 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0132
synthetic_sequence=6604
local_test_timeout_ms=936
synthetic_batch=14
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The cache check ran 27 synthetic records through ledger-component-0132 on pass 6.
Sequence markers 6605 and 6606 were observed with timeout 943 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0132
synthetic_sequence=6605
local_test_timeout_ms=943
synthetic_batch=27
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The cache check ran 40 synthetic records through ledger-component-0132 on pass 7.
Sequence markers 6606 and 6607 were observed with timeout 950 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0132
synthetic_sequence=6606
local_test_timeout_ms=950
synthetic_batch=40
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The cache check ran 53 synthetic records through ledger-component-0132 on pass 8.
Sequence markers 6607 and 6608 were observed with timeout 957 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0132
synthetic_sequence=6607
local_test_timeout_ms=957
synthetic_batch=53
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The cache check ran 66 synthetic records through ledger-component-0132 on pass 9.
Sequence markers 6608 and 6609 were observed with timeout 964 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0132
synthetic_sequence=6608
local_test_timeout_ms=964
synthetic_batch=66
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The cache check ran 79 synthetic records through ledger-component-0132 on pass 10.
Sequence markers 6609 and 6610 were observed with timeout 971 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0132
synthetic_sequence=6609
local_test_timeout_ms=971
synthetic_batch=79
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The cache check ran 92 synthetic records through ledger-component-0132 on pass 11.
Sequence markers 6610 and 6611 were observed with timeout 978 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0132
synthetic_sequence=6610
local_test_timeout_ms=978
synthetic_batch=92
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
