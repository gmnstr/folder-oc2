# replay-guard note 046

Component tag: MS-046. This working note records implementation details for
the replay guard area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The replay-guard path handles records assigned to shard group 12. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 400 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-046
topic: replay-guard
instance: 1
retry_delay_ms: 150
shard_group: 12
local_port: 4802
version: "3.2.1"
```

The sample port above belongs only to the local test harness for this note and
is not a production listener. The values here are illustrative; operational
limits live in the policy documents under sources/030-operations.

## Failure handling

If a replay-guard worker misses two consecutive heartbeat windows it is marked
unhealthy and its leases are released. A lease is reclaimed after 19 s.
Replays are idempotent because each record carries its journal offset.

The worker logs a structured line for every transition:

```json
{"component":"MS-046","topic":"replay-guard","event":"lease_renewed","shard":12,"seq":506}
```

## Validation rules

1. Reject records with an empty key or a key longer than 512 bytes.
2. Reject records whose serialized value exceeds 4608 bytes in the test encoder.
3. Compute the CRC before enqueuing; recompute after dequeue.
4. Never trust a cursor that moves backwards within the same session.

## Testing notes

The replay-guard test fixture creates 7 synthetic records and checks
that cursor movement is strictly monotonic. Test names include
`replay-guard.lease-renewal` and `replay-guard.replay`. The fixture runs with a fixed
seed derived from MS-046 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed replay-guard latency?
- Is the lease reclaim timeout still appropriate for shard group 12?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 046; they do not change
the published API or operational limits.

## Detail 1: replay-guard stage 1

The replay-guard stage 1 for MS-046 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 4600. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4438.
- Rehearsal buffer target: 1246 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-1:4600.
- Checkpoint marker: replay_guard_4600.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 2: replay-guard stage 2

The replay-guard stage 2 for MS-046 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 4601. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4455.
- Rehearsal buffer target: 1277 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-2:4601.
- Checkpoint marker: replay_guard_4601.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 3: replay-guard stage 3

The replay-guard stage 3 for MS-046 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 4602. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4472.
- Rehearsal buffer target: 1308 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-3:4602.
- Checkpoint marker: replay_guard_4602.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 4: replay-guard stage 4

The replay-guard stage 4 for MS-046 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 4603. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4489.
- Rehearsal buffer target: 1339 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-4:4603.
- Checkpoint marker: replay_guard_4603.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 5: replay-guard stage 5

The replay-guard stage 5 for MS-046 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 4604. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4506.
- Rehearsal buffer target: 1370 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-5:4604.
- Checkpoint marker: replay_guard_4604.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 6: replay-guard stage 6

The replay-guard stage 6 for MS-046 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 4605. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4523.
- Rehearsal buffer target: 1401 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-6:4605.
- Checkpoint marker: replay_guard_4605.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 7: replay-guard stage 7

The replay-guard stage 7 for MS-046 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 4606. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4540.
- Rehearsal buffer target: 1432 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-7:4606.
- Checkpoint marker: replay_guard_4606.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 8: replay-guard stage 8

The replay-guard stage 8 for MS-046 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 4607. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4557.
- Rehearsal buffer target: 1463 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-8:4607.
- Checkpoint marker: replay_guard_4607.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 9: replay-guard stage 9

The replay-guard stage 9 for MS-046 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 4608. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4574.
- Rehearsal buffer target: 1494 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-9:4608.
- Checkpoint marker: replay_guard_4608.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 10: replay-guard stage 10

The replay-guard stage 10 for MS-046 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 4609. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4591.
- Rehearsal buffer target: 1525 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-10:4609.
- Checkpoint marker: replay_guard_4609.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 11: replay-guard stage 11

The replay-guard stage 11 for MS-046 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 4610. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4608.
- Rehearsal buffer target: 1556 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-11:4610.
- Checkpoint marker: replay_guard_4610.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 12: replay-guard stage 12

The replay-guard stage 12 for MS-046 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 4611. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4625.
- Rehearsal buffer target: 1587 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-12:4611.
- Checkpoint marker: replay_guard_4611.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 13: replay-guard stage 13

The replay-guard stage 13 for MS-046 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 4612. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4642.
- Rehearsal buffer target: 1618 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-13:4612.
- Checkpoint marker: replay_guard_4612.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 14: replay-guard stage 14

The replay-guard stage 14 for MS-046 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 4613. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4659.
- Rehearsal buffer target: 1649 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-14:4613.
- Checkpoint marker: replay_guard_4613.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 15: replay-guard stage 15

The replay-guard stage 15 for MS-046 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 4614. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4676.
- Rehearsal buffer target: 1680 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-15:4614.
- Checkpoint marker: replay_guard_4614.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 16: replay-guard stage 16

The replay-guard stage 16 for MS-046 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 4615. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4693.
- Rehearsal buffer target: 1711 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-16:4615.
- Checkpoint marker: replay_guard_4615.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 17: replay-guard stage 17

The replay-guard stage 17 for MS-046 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 4616. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4710.
- Rehearsal buffer target: 1742 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-17:4616.
- Checkpoint marker: replay_guard_4616.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 18: replay-guard stage 18

The replay-guard stage 18 for MS-046 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 4617. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4727.
- Rehearsal buffer target: 1773 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-18:4617.
- Checkpoint marker: replay_guard_4617.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 19: replay-guard stage 19

The replay-guard stage 19 for MS-046 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 4618. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4744.
- Rehearsal buffer target: 1804 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-19:4618.
- Checkpoint marker: replay_guard_4618.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 20: replay-guard stage 20

The replay-guard stage 20 for MS-046 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 4619. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4761.
- Rehearsal buffer target: 1835 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-20:4619.
- Checkpoint marker: replay_guard_4619.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 21: replay-guard stage 21

The replay-guard stage 21 for MS-046 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 4620. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4778.
- Rehearsal buffer target: 1866 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-21:4620.
- Checkpoint marker: replay_guard_4620.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 22: replay-guard stage 22

The replay-guard stage 22 for MS-046 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 4621. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4795.
- Rehearsal buffer target: 1897 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-22:4621.
- Checkpoint marker: replay_guard_4621.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 23: replay-guard stage 23

The replay-guard stage 23 for MS-046 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 4622. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4112.
- Rehearsal buffer target: 1928 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-23:4622.
- Checkpoint marker: replay_guard_4622.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 24: replay-guard stage 24

The replay-guard stage 24 for MS-046 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 4623. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4129.
- Rehearsal buffer target: 1959 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-24:4623.
- Checkpoint marker: replay_guard_4623.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 25: replay-guard stage 25

The replay-guard stage 25 for MS-046 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 4624. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4146.
- Rehearsal buffer target: 1990 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-25:4624.
- Checkpoint marker: replay_guard_4624.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 26: replay-guard stage 26

The replay-guard stage 26 for MS-046 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 4625. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4163.
- Rehearsal buffer target: 2021 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-26:4625.
- Checkpoint marker: replay_guard_4625.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 27: replay-guard stage 27

The replay-guard stage 27 for MS-046 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 4626. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4180.
- Rehearsal buffer target: 2052 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-27:4626.
- Checkpoint marker: replay_guard_4626.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 28: replay-guard stage 28

The replay-guard stage 28 for MS-046 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 4627. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4197.
- Rehearsal buffer target: 2083 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-28:4627.
- Checkpoint marker: replay_guard_4627.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 29: replay-guard stage 29

The replay-guard stage 29 for MS-046 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 4628. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4214.
- Rehearsal buffer target: 2114 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-29:4628.
- Checkpoint marker: replay_guard_4628.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 30: replay-guard stage 30

The replay-guard stage 30 for MS-046 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 4629. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4231.
- Rehearsal buffer target: 2145 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-30:4629.
- Checkpoint marker: replay_guard_4629.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 31: replay-guard stage 31

The replay-guard stage 31 for MS-046 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 4630. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4248.
- Rehearsal buffer target: 2176 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-31:4630.
- Checkpoint marker: replay_guard_4630.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 32: replay-guard stage 32

The replay-guard stage 32 for MS-046 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 4631. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4265.
- Rehearsal buffer target: 2207 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-32:4631.
- Checkpoint marker: replay_guard_4631.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 33: replay-guard stage 33

The replay-guard stage 33 for MS-046 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 4632. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4282.
- Rehearsal buffer target: 2238 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-33:4632.
- Checkpoint marker: replay_guard_4632.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 34: replay-guard stage 34

The replay-guard stage 34 for MS-046 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 4633. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4299.
- Rehearsal buffer target: 2269 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-34:4633.
- Checkpoint marker: replay_guard_4633.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 35: replay-guard stage 35

The replay-guard stage 35 for MS-046 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 4634. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4316.
- Rehearsal buffer target: 2300 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-35:4634.
- Checkpoint marker: replay_guard_4634.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 36: replay-guard stage 36

The replay-guard stage 36 for MS-046 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 4635. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4333.
- Rehearsal buffer target: 2331 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-36:4635.
- Checkpoint marker: replay_guard_4635.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 37: replay-guard stage 37

The replay-guard stage 37 for MS-046 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 4636. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4350.
- Rehearsal buffer target: 2362 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-37:4636.
- Checkpoint marker: replay_guard_4636.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 38: replay-guard stage 38

The replay-guard stage 38 for MS-046 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 4637. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4367.
- Rehearsal buffer target: 2393 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-38:4637.
- Checkpoint marker: replay_guard_4637.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 39: replay-guard stage 39

The replay-guard stage 39 for MS-046 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 4638. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4384.
- Rehearsal buffer target: 2424 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-39:4638.
- Checkpoint marker: replay_guard_4638.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 40: replay-guard stage 40

The replay-guard stage 40 for MS-046 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 4639. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4401.
- Rehearsal buffer target: 2455 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-40:4639.
- Checkpoint marker: replay_guard_4639.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 41: replay-guard stage 41

The replay-guard stage 41 for MS-046 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 4640. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4418.
- Rehearsal buffer target: 2486 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-41:4640.
- Checkpoint marker: replay_guard_4640.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 42: replay-guard stage 42

The replay-guard stage 42 for MS-046 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 4641. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4435.
- Rehearsal buffer target: 2517 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-42:4641.
- Checkpoint marker: replay_guard_4641.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 43: replay-guard stage 43

The replay-guard stage 43 for MS-046 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 4642. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4452.
- Rehearsal buffer target: 2548 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-43:4642.
- Checkpoint marker: replay_guard_4642.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.

## Detail 44: replay-guard stage 44

The replay-guard stage 44 for MS-046 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 4643. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-046 test double: 4469.
- Rehearsal buffer target: 2579 bytes; this is not a production limit.
- Retry ledger key: MS-046:stage-44:4643.
- Checkpoint marker: replay_guard_4643.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-046.
