# replay-guard note 086

Component tag: MS-086. This working note records implementation details for
the replay guard area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The replay-guard path handles records assigned to shard group 1. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 300 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-086
topic: replay-guard
instance: 1
retry_delay_ms: 350
shard_group: 1
local_port: 4482
version: "3.2.5"
```

The sample port above belongs only to the local test harness for this note and
is not a production listener. The values here are illustrative; operational
limits live in the policy documents under sources/030-operations.

## Failure handling

If a replay-guard worker misses two consecutive heartbeat windows it is marked
unhealthy and its leases are released. A lease is reclaimed after 17 s.
Replays are idempotent because each record carries its journal offset.

The worker logs a structured line for every transition:

```json
{"component":"MS-086","topic":"replay-guard","event":"lease_renewed","shard":1,"seq":946}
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
seed derived from MS-086 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed replay-guard latency?
- Is the lease reclaim timeout still appropriate for shard group 1?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 086; they do not change
the published API or operational limits.

## Detail 1: replay-guard stage 1

The replay-guard stage 1 for MS-086 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 8600. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4458.
- Rehearsal buffer target: 1286 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-1:8600.
- Checkpoint marker: replay_guard_8600.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 2: replay-guard stage 2

The replay-guard stage 2 for MS-086 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 8601. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4475.
- Rehearsal buffer target: 1317 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-2:8601.
- Checkpoint marker: replay_guard_8601.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 3: replay-guard stage 3

The replay-guard stage 3 for MS-086 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 8602. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4492.
- Rehearsal buffer target: 1348 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-3:8602.
- Checkpoint marker: replay_guard_8602.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 4: replay-guard stage 4

The replay-guard stage 4 for MS-086 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 8603. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4509.
- Rehearsal buffer target: 1379 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-4:8603.
- Checkpoint marker: replay_guard_8603.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 5: replay-guard stage 5

The replay-guard stage 5 for MS-086 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 8604. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4526.
- Rehearsal buffer target: 1410 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-5:8604.
- Checkpoint marker: replay_guard_8604.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 6: replay-guard stage 6

The replay-guard stage 6 for MS-086 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 8605. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4543.
- Rehearsal buffer target: 1441 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-6:8605.
- Checkpoint marker: replay_guard_8605.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 7: replay-guard stage 7

The replay-guard stage 7 for MS-086 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 8606. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4560.
- Rehearsal buffer target: 1472 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-7:8606.
- Checkpoint marker: replay_guard_8606.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 8: replay-guard stage 8

The replay-guard stage 8 for MS-086 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 8607. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4577.
- Rehearsal buffer target: 1503 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-8:8607.
- Checkpoint marker: replay_guard_8607.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 9: replay-guard stage 9

The replay-guard stage 9 for MS-086 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 8608. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4594.
- Rehearsal buffer target: 1534 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-9:8608.
- Checkpoint marker: replay_guard_8608.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 10: replay-guard stage 10

The replay-guard stage 10 for MS-086 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 8609. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4611.
- Rehearsal buffer target: 1565 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-10:8609.
- Checkpoint marker: replay_guard_8609.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 11: replay-guard stage 11

The replay-guard stage 11 for MS-086 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 8610. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4628.
- Rehearsal buffer target: 1596 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-11:8610.
- Checkpoint marker: replay_guard_8610.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 12: replay-guard stage 12

The replay-guard stage 12 for MS-086 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 8611. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4645.
- Rehearsal buffer target: 1627 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-12:8611.
- Checkpoint marker: replay_guard_8611.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 13: replay-guard stage 13

The replay-guard stage 13 for MS-086 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 8612. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4662.
- Rehearsal buffer target: 1658 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-13:8612.
- Checkpoint marker: replay_guard_8612.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 14: replay-guard stage 14

The replay-guard stage 14 for MS-086 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 8613. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4679.
- Rehearsal buffer target: 1689 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-14:8613.
- Checkpoint marker: replay_guard_8613.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 15: replay-guard stage 15

The replay-guard stage 15 for MS-086 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 8614. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4696.
- Rehearsal buffer target: 1720 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-15:8614.
- Checkpoint marker: replay_guard_8614.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 16: replay-guard stage 16

The replay-guard stage 16 for MS-086 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 8615. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4713.
- Rehearsal buffer target: 1751 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-16:8615.
- Checkpoint marker: replay_guard_8615.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 17: replay-guard stage 17

The replay-guard stage 17 for MS-086 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 8616. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4730.
- Rehearsal buffer target: 1782 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-17:8616.
- Checkpoint marker: replay_guard_8616.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 18: replay-guard stage 18

The replay-guard stage 18 for MS-086 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 8617. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4747.
- Rehearsal buffer target: 1813 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-18:8617.
- Checkpoint marker: replay_guard_8617.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 19: replay-guard stage 19

The replay-guard stage 19 for MS-086 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 8618. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4764.
- Rehearsal buffer target: 1844 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-19:8618.
- Checkpoint marker: replay_guard_8618.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 20: replay-guard stage 20

The replay-guard stage 20 for MS-086 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 8619. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4781.
- Rehearsal buffer target: 1875 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-20:8619.
- Checkpoint marker: replay_guard_8619.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 21: replay-guard stage 21

The replay-guard stage 21 for MS-086 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 8620. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4798.
- Rehearsal buffer target: 1906 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-21:8620.
- Checkpoint marker: replay_guard_8620.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 22: replay-guard stage 22

The replay-guard stage 22 for MS-086 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 8621. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4115.
- Rehearsal buffer target: 1937 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-22:8621.
- Checkpoint marker: replay_guard_8621.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 23: replay-guard stage 23

The replay-guard stage 23 for MS-086 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 8622. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4132.
- Rehearsal buffer target: 1968 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-23:8622.
- Checkpoint marker: replay_guard_8622.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 24: replay-guard stage 24

The replay-guard stage 24 for MS-086 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 8623. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4149.
- Rehearsal buffer target: 1999 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-24:8623.
- Checkpoint marker: replay_guard_8623.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 25: replay-guard stage 25

The replay-guard stage 25 for MS-086 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 8624. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4166.
- Rehearsal buffer target: 2030 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-25:8624.
- Checkpoint marker: replay_guard_8624.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 26: replay-guard stage 26

The replay-guard stage 26 for MS-086 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 8625. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4183.
- Rehearsal buffer target: 2061 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-26:8625.
- Checkpoint marker: replay_guard_8625.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 27: replay-guard stage 27

The replay-guard stage 27 for MS-086 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 8626. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4200.
- Rehearsal buffer target: 2092 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-27:8626.
- Checkpoint marker: replay_guard_8626.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 28: replay-guard stage 28

The replay-guard stage 28 for MS-086 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 8627. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4217.
- Rehearsal buffer target: 2123 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-28:8627.
- Checkpoint marker: replay_guard_8627.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 29: replay-guard stage 29

The replay-guard stage 29 for MS-086 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 8628. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4234.
- Rehearsal buffer target: 2154 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-29:8628.
- Checkpoint marker: replay_guard_8628.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 30: replay-guard stage 30

The replay-guard stage 30 for MS-086 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 8629. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4251.
- Rehearsal buffer target: 2185 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-30:8629.
- Checkpoint marker: replay_guard_8629.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 31: replay-guard stage 31

The replay-guard stage 31 for MS-086 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 8630. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4268.
- Rehearsal buffer target: 2216 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-31:8630.
- Checkpoint marker: replay_guard_8630.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 32: replay-guard stage 32

The replay-guard stage 32 for MS-086 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 8631. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4285.
- Rehearsal buffer target: 2247 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-32:8631.
- Checkpoint marker: replay_guard_8631.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 33: replay-guard stage 33

The replay-guard stage 33 for MS-086 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 8632. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4302.
- Rehearsal buffer target: 2278 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-33:8632.
- Checkpoint marker: replay_guard_8632.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 34: replay-guard stage 34

The replay-guard stage 34 for MS-086 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 8633. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4319.
- Rehearsal buffer target: 2309 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-34:8633.
- Checkpoint marker: replay_guard_8633.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 35: replay-guard stage 35

The replay-guard stage 35 for MS-086 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 8634. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4336.
- Rehearsal buffer target: 2340 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-35:8634.
- Checkpoint marker: replay_guard_8634.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 36: replay-guard stage 36

The replay-guard stage 36 for MS-086 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 8635. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4353.
- Rehearsal buffer target: 2371 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-36:8635.
- Checkpoint marker: replay_guard_8635.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 37: replay-guard stage 37

The replay-guard stage 37 for MS-086 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 8636. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4370.
- Rehearsal buffer target: 2402 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-37:8636.
- Checkpoint marker: replay_guard_8636.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 38: replay-guard stage 38

The replay-guard stage 38 for MS-086 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 8637. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4387.
- Rehearsal buffer target: 2433 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-38:8637.
- Checkpoint marker: replay_guard_8637.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 39: replay-guard stage 39

The replay-guard stage 39 for MS-086 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 8638. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4404.
- Rehearsal buffer target: 2464 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-39:8638.
- Checkpoint marker: replay_guard_8638.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 40: replay-guard stage 40

The replay-guard stage 40 for MS-086 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 8639. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4421.
- Rehearsal buffer target: 2495 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-40:8639.
- Checkpoint marker: replay_guard_8639.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 41: replay-guard stage 41

The replay-guard stage 41 for MS-086 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 8640. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4438.
- Rehearsal buffer target: 2526 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-41:8640.
- Checkpoint marker: replay_guard_8640.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 42: replay-guard stage 42

The replay-guard stage 42 for MS-086 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 8641. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4455.
- Rehearsal buffer target: 2557 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-42:8641.
- Checkpoint marker: replay_guard_8641.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 43: replay-guard stage 43

The replay-guard stage 43 for MS-086 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 8642. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4472.
- Rehearsal buffer target: 2588 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-43:8642.
- Checkpoint marker: replay_guard_8642.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.

## Detail 44: replay-guard stage 44

The replay-guard stage 44 for MS-086 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 8643. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-086 test double: 4489.
- Rehearsal buffer target: 2619 bytes; this is not a production limit.
- Retry ledger key: MS-086:stage-44:8643.
- Checkpoint marker: replay_guard_8643.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-086.
