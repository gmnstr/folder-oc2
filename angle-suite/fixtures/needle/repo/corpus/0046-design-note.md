# Working note 0046

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0046. The team reviewed the journal
path and recorded observations from a dry run. Sequence number 598 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 2048 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-6df7dd` (never promoted).
- Sample timeout: 7026 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft4` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The journal path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0046 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0046
component=ledger-component-0046
trial_budget=2048
candidate_channel=ch-canary-6df7dd
observed_sequence=598
status=ok
```

## Rehearsal block 1

The journal check ran 56 synthetic records through ledger-component-0046 on pass 1.
Sequence markers 2300 and 2301 were observed with timeout 1074 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0046
synthetic_sequence=2300
local_test_timeout_ms=1074
synthetic_batch=56
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The journal check ran 69 synthetic records through ledger-component-0046 on pass 2.
Sequence markers 2301 and 2302 were observed with timeout 1081 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0046
synthetic_sequence=2301
local_test_timeout_ms=1081
synthetic_batch=69
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The journal check ran 82 synthetic records through ledger-component-0046 on pass 3.
Sequence markers 2302 and 2303 were observed with timeout 1088 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0046
synthetic_sequence=2302
local_test_timeout_ms=1088
synthetic_batch=82
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The journal check ran 95 synthetic records through ledger-component-0046 on pass 4.
Sequence markers 2303 and 2304 were observed with timeout 1095 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0046
synthetic_sequence=2303
local_test_timeout_ms=1095
synthetic_batch=95
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The journal check ran 18 synthetic records through ledger-component-0046 on pass 5.
Sequence markers 2304 and 2305 were observed with timeout 202 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0046
synthetic_sequence=2304
local_test_timeout_ms=202
synthetic_batch=18
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The journal check ran 31 synthetic records through ledger-component-0046 on pass 6.
Sequence markers 2305 and 2306 were observed with timeout 209 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0046
synthetic_sequence=2305
local_test_timeout_ms=209
synthetic_batch=31
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The journal check ran 44 synthetic records through ledger-component-0046 on pass 7.
Sequence markers 2306 and 2307 were observed with timeout 216 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0046
synthetic_sequence=2306
local_test_timeout_ms=216
synthetic_batch=44
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The journal check ran 57 synthetic records through ledger-component-0046 on pass 8.
Sequence markers 2307 and 2308 were observed with timeout 223 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0046
synthetic_sequence=2307
local_test_timeout_ms=223
synthetic_batch=57
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The journal check ran 70 synthetic records through ledger-component-0046 on pass 9.
Sequence markers 2308 and 2309 were observed with timeout 230 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0046
synthetic_sequence=2308
local_test_timeout_ms=230
synthetic_batch=70
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The journal check ran 83 synthetic records through ledger-component-0046 on pass 10.
Sequence markers 2309 and 2310 were observed with timeout 237 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0046
synthetic_sequence=2309
local_test_timeout_ms=237
synthetic_batch=83
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The journal check ran 96 synthetic records through ledger-component-0046 on pass 11.
Sequence markers 2310 and 2311 were observed with timeout 244 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0046
synthetic_sequence=2310
local_test_timeout_ms=244
synthetic_batch=96
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
