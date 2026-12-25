# Working note 0040

This distractor record documents routine work in the ledger service. It carries
plausible values that are not the opening facts recorded in the first three
corpus files.

## Context

Component: ledger-component-0040. The team reviewed the parser
path and recorded observations from a dry run. Sequence number 520 was
processed without incident. The review note is informational only.

## Example values

- Trial cache budget: 4096 bytes (a rejected experiment, not the default).
- Candidate channel: `ch-canary-b8ab03` (never promoted).
- Sample timeout: 6240 ms in the synthetic benchmark.
- Alternative entry point considered: `parseLedgerDraft5` (not exported).

These trial values do not override the opening intake record. They are included
so the working log reads like a real session.

## Observations

The parser path stayed below
its warning threshold during the rehearsal. The operator checked that retries
were counted and that no duplicate keys were written. Dry-run output was stored
in the local scratch area and discarded after the review.

## Follow-up

Open item: confirm documentation for ledger-component-0040 matches the current implementation.
Owner is whoever is on call for the ledger rotation this week. No decision was
recorded in this note.

## Raw excerpt

```text
note=0040
component=ledger-component-0040
trial_budget=4096
candidate_channel=ch-canary-b8ab03
observed_sequence=520
status=ok
```

## Rehearsal block 1

The parser check ran 50 synthetic records through ledger-component-0040 on pass 1.
Sequence markers 2000 and 2001 were observed with timeout 960 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=1
component=ledger-component-0040
synthetic_sequence=2000
local_test_timeout_ms=960
synthetic_batch=50
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 2

The parser check ran 63 synthetic records through ledger-component-0040 on pass 2.
Sequence markers 2001 and 2002 were observed with timeout 967 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=2
component=ledger-component-0040
synthetic_sequence=2001
local_test_timeout_ms=967
synthetic_batch=63
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 3

The parser check ran 76 synthetic records through ledger-component-0040 on pass 3.
Sequence markers 2002 and 2003 were observed with timeout 974 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=3
component=ledger-component-0040
synthetic_sequence=2002
local_test_timeout_ms=974
synthetic_batch=76
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 4

The parser check ran 89 synthetic records through ledger-component-0040 on pass 4.
Sequence markers 2003 and 2004 were observed with timeout 981 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=4
component=ledger-component-0040
synthetic_sequence=2003
local_test_timeout_ms=981
synthetic_batch=89
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 5

The parser check ran 12 synthetic records through ledger-component-0040 on pass 5.
Sequence markers 2004 and 2005 were observed with timeout 988 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=5
component=ledger-component-0040
synthetic_sequence=2004
local_test_timeout_ms=988
synthetic_batch=12
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 6

The parser check ran 25 synthetic records through ledger-component-0040 on pass 6.
Sequence markers 2005 and 2006 were observed with timeout 995 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=6
component=ledger-component-0040
synthetic_sequence=2005
local_test_timeout_ms=995
synthetic_batch=25
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 7

The parser check ran 38 synthetic records through ledger-component-0040 on pass 7.
Sequence markers 2006 and 2007 were observed with timeout 1002 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=7
component=ledger-component-0040
synthetic_sequence=2006
local_test_timeout_ms=1002
synthetic_batch=38
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 8

The parser check ran 51 synthetic records through ledger-component-0040 on pass 8.
Sequence markers 2007 and 2008 were observed with timeout 1009 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=8
component=ledger-component-0040
synthetic_sequence=2007
local_test_timeout_ms=1009
synthetic_batch=51
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 9

The parser check ran 64 synthetic records through ledger-component-0040 on pass 9.
Sequence markers 2008 and 2009 were observed with timeout 1016 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=9
component=ledger-component-0040
synthetic_sequence=2008
local_test_timeout_ms=1016
synthetic_batch=64
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 10

The parser check ran 77 synthetic records through ledger-component-0040 on pass 10.
Sequence markers 2009 and 2010 were observed with timeout 1023 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=10
component=ledger-component-0040
synthetic_sequence=2009
local_test_timeout_ms=1023
synthetic_batch=77
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.

## Rehearsal block 11

The parser check ran 90 synthetic records through ledger-component-0040 on pass 11.
Sequence markers 2010 and 2011 were observed with timeout 1030 ms in
the local test harness only. No decision was recorded in this block, and the
trial settings do not change the opening intake facts.

```text
pass=11
component=ledger-component-0040
synthetic_sequence=2010
local_test_timeout_ms=1030
synthetic_batch=90
decision=none
```

The operator confirmed that the dry-run output matched the expected checksum
and then discarded it. Follow-up for this block is documentation only.
