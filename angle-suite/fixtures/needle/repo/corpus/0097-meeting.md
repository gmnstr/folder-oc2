# Working note 0097

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0097. The team reviewed the cache
path and recorded observations from a dry run. Sequence number 1261 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 8192 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-f3051c` (never promoted).
- Sample timeout: 5707 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft6` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The cache path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0097 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0097
component=ledger-component-0097
trial_budget=8192
candidate_channel=ch-canary-f3051c
observed_sequence=1261
status=ok
```

## Rehearsal block 1

The cache check ran 17 synthetic records through ledger-component-0097 on pass 1.
Sequence markers 4850 and 4851 were observed with timeout 243 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0097
synthetic_sequence=4850
local_test_timeout_ms=243
synthetic_batch=17
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The cache check ran 30 synthetic records through ledger-component-0097 on pass 2.
Sequence markers 4851 and 4852 were observed with timeout 250 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0097
synthetic_sequence=4851
local_test_timeout_ms=250
synthetic_batch=30
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The cache check ran 43 synthetic records through ledger-component-0097 on pass 3.
Sequence markers 4852 and 4853 were observed with timeout 257 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0097
synthetic_sequence=4852
local_test_timeout_ms=257
synthetic_batch=43
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The cache check ran 56 synthetic records through ledger-component-0097 on pass 4.
Sequence markers 4853 and 4854 were observed with timeout 264 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0097
synthetic_sequence=4853
local_test_timeout_ms=264
synthetic_batch=56
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The cache check ran 69 synthetic records through ledger-component-0097 on pass 5.
Sequence markers 4854 and 4855 were observed with timeout 271 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0097
synthetic_sequence=4854
local_test_timeout_ms=271
synthetic_batch=69
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The cache check ran 82 synthetic records through ledger-component-0097 on pass 6.
Sequence markers 4855 and 4856 were observed with timeout 278 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0097
synthetic_sequence=4855
local_test_timeout_ms=278
synthetic_batch=82
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The cache check ran 95 synthetic records through ledger-component-0097 on pass 7.
Sequence markers 4856 and 4857 were observed with timeout 285 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0097
synthetic_sequence=4856
local_test_timeout_ms=285
synthetic_batch=95
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The cache check ran 18 synthetic records through ledger-component-0097 on pass 8.
Sequence markers 4857 and 4858 were observed with timeout 292 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0097
synthetic_sequence=4857
local_test_timeout_ms=292
synthetic_batch=18
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The cache check ran 31 synthetic records through ledger-component-0097 on pass 9.
Sequence markers 4858 and 4859 were observed with timeout 299 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0097
synthetic_sequence=4858
local_test_timeout_ms=299
synthetic_batch=31
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The cache check ran 44 synthetic records through ledger-component-0097 on pass 10.
Sequence markers 4859 and 4860 were observed with timeout 306 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0097
synthetic_sequence=4859
local_test_timeout_ms=306
synthetic_batch=44
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The cache check ran 57 synthetic records through ledger-component-0097 on pass 11.
Sequence markers 4860 and 4861 were observed with timeout 313 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0097
synthetic_sequence=4860
local_test_timeout_ms=313
synthetic_batch=57
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
