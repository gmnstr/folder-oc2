# Working note 0126

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0126. The team reviewed the journal
path and recorded observations from a dry run. Sequence number 1638 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 2048 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-df4de5` (never promoted).
- Sample timeout: 1506 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft0` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The journal path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0126 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0126
component=ledger-component-0126
trial_budget=2048
candidate_channel=ch-canary-df4de5
observed_sequence=1638
status=ok
```

## Rehearsal block 1

The journal check ran 46 synthetic records through ledger-component-0126 on pass 1.
Sequence markers 6300 and 6301 were observed with timeout 794 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0126
synthetic_sequence=6300
local_test_timeout_ms=794
synthetic_batch=46
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The journal check ran 59 synthetic records through ledger-component-0126 on pass 2.
Sequence markers 6301 and 6302 were observed with timeout 801 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0126
synthetic_sequence=6301
local_test_timeout_ms=801
synthetic_batch=59
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The journal check ran 72 synthetic records through ledger-component-0126 on pass 3.
Sequence markers 6302 and 6303 were observed with timeout 808 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0126
synthetic_sequence=6302
local_test_timeout_ms=808
synthetic_batch=72
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The journal check ran 85 synthetic records through ledger-component-0126 on pass 4.
Sequence markers 6303 and 6304 were observed with timeout 815 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0126
synthetic_sequence=6303
local_test_timeout_ms=815
synthetic_batch=85
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The journal check ran 98 synthetic records through ledger-component-0126 on pass 5.
Sequence markers 6304 and 6305 were observed with timeout 822 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0126
synthetic_sequence=6304
local_test_timeout_ms=822
synthetic_batch=98
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The journal check ran 21 synthetic records through ledger-component-0126 on pass 6.
Sequence markers 6305 and 6306 were observed with timeout 829 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0126
synthetic_sequence=6305
local_test_timeout_ms=829
synthetic_batch=21
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The journal check ran 34 synthetic records through ledger-component-0126 on pass 7.
Sequence markers 6306 and 6307 were observed with timeout 836 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0126
synthetic_sequence=6306
local_test_timeout_ms=836
synthetic_batch=34
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The journal check ran 47 synthetic records through ledger-component-0126 on pass 8.
Sequence markers 6307 and 6308 were observed with timeout 843 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0126
synthetic_sequence=6307
local_test_timeout_ms=843
synthetic_batch=47
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The journal check ran 60 synthetic records through ledger-component-0126 on pass 9.
Sequence markers 6308 and 6309 were observed with timeout 850 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0126
synthetic_sequence=6308
local_test_timeout_ms=850
synthetic_batch=60
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The journal check ran 73 synthetic records through ledger-component-0126 on pass 10.
Sequence markers 6309 and 6310 were observed with timeout 857 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0126
synthetic_sequence=6309
local_test_timeout_ms=857
synthetic_batch=73
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The journal check ran 86 synthetic records through ledger-component-0126 on pass 11.
Sequence markers 6310 and 6311 were observed with timeout 864 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0126
synthetic_sequence=6310
local_test_timeout_ms=864
synthetic_batch=86
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
