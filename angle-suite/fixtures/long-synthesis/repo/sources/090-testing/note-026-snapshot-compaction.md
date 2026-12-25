# snapshot-compaction note 026

Component tag: MS-026. This working note records implementation details for
the snapshot compaction area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The snapshot-compaction path handles records assigned to shard group 9. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 450 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-026
topic: snapshot-compaction
instance: 1
retry_delay_ms: 500
shard_group: 9
local_port: 4062
version: "3.2.8"
```

The sample port above belongs only to the local test harness for this note and
is not a production listener. The values here are illustrative; operational
limits live in the policy documents under sources/030-operations.

## Failure handling

If a snapshot-compaction worker misses two consecutive heartbeat windows it is marked
unhealthy and its leases are released. A lease is reclaimed after 17 s.
Replays are idempotent because each record carries its journal offset.

The worker logs a structured line for every transition:

```json
{"component":"MS-026","topic":"snapshot-compaction","event":"lease_renewed","shard":9,"seq":286}
```

## Validation rules

1. Reject records with an empty key or a key longer than 512 bytes.
2. Reject records whose serialized value exceeds 4608 bytes in the test encoder.
3. Compute the CRC before enqueuing; recompute after dequeue.
4. Never trust a cursor that moves backwards within the same session.

## Testing notes

The snapshot-compaction test fixture creates 7 synthetic records and checks
that cursor movement is strictly monotonic. Test names include
`snapshot-compaction.lease-renewal` and `snapshot-compaction.replay`. The fixture runs with a fixed
seed derived from MS-026 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed snapshot-compaction latency?
- Is the lease reclaim timeout still appropriate for shard group 9?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 026; they do not change
the published API or operational limits.

## Detail 1: snapshot-compaction stage 1

The snapshot-compaction stage 1 for MS-026 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 2600. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4778.
- Rehearsal buffer target: 1226 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-1:2600.
- Checkpoint marker: snapshot_compaction_2600.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 2: snapshot-compaction stage 2

The snapshot-compaction stage 2 for MS-026 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 2601. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4795.
- Rehearsal buffer target: 1257 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-2:2601.
- Checkpoint marker: snapshot_compaction_2601.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 3: snapshot-compaction stage 3

The snapshot-compaction stage 3 for MS-026 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 2602. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4112.
- Rehearsal buffer target: 1288 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-3:2602.
- Checkpoint marker: snapshot_compaction_2602.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 4: snapshot-compaction stage 4

The snapshot-compaction stage 4 for MS-026 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 2603. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4129.
- Rehearsal buffer target: 1319 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-4:2603.
- Checkpoint marker: snapshot_compaction_2603.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 5: snapshot-compaction stage 5

The snapshot-compaction stage 5 for MS-026 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 2604. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4146.
- Rehearsal buffer target: 1350 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-5:2604.
- Checkpoint marker: snapshot_compaction_2604.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 6: snapshot-compaction stage 6

The snapshot-compaction stage 6 for MS-026 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 2605. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4163.
- Rehearsal buffer target: 1381 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-6:2605.
- Checkpoint marker: snapshot_compaction_2605.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 7: snapshot-compaction stage 7

The snapshot-compaction stage 7 for MS-026 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 2606. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4180.
- Rehearsal buffer target: 1412 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-7:2606.
- Checkpoint marker: snapshot_compaction_2606.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 8: snapshot-compaction stage 8

The snapshot-compaction stage 8 for MS-026 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 2607. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4197.
- Rehearsal buffer target: 1443 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-8:2607.
- Checkpoint marker: snapshot_compaction_2607.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 9: snapshot-compaction stage 9

The snapshot-compaction stage 9 for MS-026 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 2608. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4214.
- Rehearsal buffer target: 1474 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-9:2608.
- Checkpoint marker: snapshot_compaction_2608.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 10: snapshot-compaction stage 10

The snapshot-compaction stage 10 for MS-026 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 2609. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4231.
- Rehearsal buffer target: 1505 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-10:2609.
- Checkpoint marker: snapshot_compaction_2609.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 11: snapshot-compaction stage 11

The snapshot-compaction stage 11 for MS-026 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 2610. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4248.
- Rehearsal buffer target: 1536 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-11:2610.
- Checkpoint marker: snapshot_compaction_2610.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 12: snapshot-compaction stage 12

The snapshot-compaction stage 12 for MS-026 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 2611. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4265.
- Rehearsal buffer target: 1567 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-12:2611.
- Checkpoint marker: snapshot_compaction_2611.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 13: snapshot-compaction stage 13

The snapshot-compaction stage 13 for MS-026 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 2612. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4282.
- Rehearsal buffer target: 1598 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-13:2612.
- Checkpoint marker: snapshot_compaction_2612.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 14: snapshot-compaction stage 14

The snapshot-compaction stage 14 for MS-026 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 2613. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4299.
- Rehearsal buffer target: 1629 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-14:2613.
- Checkpoint marker: snapshot_compaction_2613.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 15: snapshot-compaction stage 15

The snapshot-compaction stage 15 for MS-026 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 2614. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4316.
- Rehearsal buffer target: 1660 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-15:2614.
- Checkpoint marker: snapshot_compaction_2614.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 16: snapshot-compaction stage 16

The snapshot-compaction stage 16 for MS-026 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 2615. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4333.
- Rehearsal buffer target: 1691 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-16:2615.
- Checkpoint marker: snapshot_compaction_2615.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 17: snapshot-compaction stage 17

The snapshot-compaction stage 17 for MS-026 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 2616. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4350.
- Rehearsal buffer target: 1722 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-17:2616.
- Checkpoint marker: snapshot_compaction_2616.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 18: snapshot-compaction stage 18

The snapshot-compaction stage 18 for MS-026 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 2617. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4367.
- Rehearsal buffer target: 1753 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-18:2617.
- Checkpoint marker: snapshot_compaction_2617.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 19: snapshot-compaction stage 19

The snapshot-compaction stage 19 for MS-026 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 2618. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4384.
- Rehearsal buffer target: 1784 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-19:2618.
- Checkpoint marker: snapshot_compaction_2618.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 20: snapshot-compaction stage 20

The snapshot-compaction stage 20 for MS-026 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 2619. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4401.
- Rehearsal buffer target: 1815 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-20:2619.
- Checkpoint marker: snapshot_compaction_2619.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 21: snapshot-compaction stage 21

The snapshot-compaction stage 21 for MS-026 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 2620. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4418.
- Rehearsal buffer target: 1846 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-21:2620.
- Checkpoint marker: snapshot_compaction_2620.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 22: snapshot-compaction stage 22

The snapshot-compaction stage 22 for MS-026 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 2621. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4435.
- Rehearsal buffer target: 1877 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-22:2621.
- Checkpoint marker: snapshot_compaction_2621.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 23: snapshot-compaction stage 23

The snapshot-compaction stage 23 for MS-026 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 2622. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4452.
- Rehearsal buffer target: 1908 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-23:2622.
- Checkpoint marker: snapshot_compaction_2622.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 24: snapshot-compaction stage 24

The snapshot-compaction stage 24 for MS-026 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 2623. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4469.
- Rehearsal buffer target: 1939 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-24:2623.
- Checkpoint marker: snapshot_compaction_2623.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 25: snapshot-compaction stage 25

The snapshot-compaction stage 25 for MS-026 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 2624. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4486.
- Rehearsal buffer target: 1970 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-25:2624.
- Checkpoint marker: snapshot_compaction_2624.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 26: snapshot-compaction stage 26

The snapshot-compaction stage 26 for MS-026 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 2625. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4503.
- Rehearsal buffer target: 2001 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-26:2625.
- Checkpoint marker: snapshot_compaction_2625.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 27: snapshot-compaction stage 27

The snapshot-compaction stage 27 for MS-026 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 2626. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4520.
- Rehearsal buffer target: 2032 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-27:2626.
- Checkpoint marker: snapshot_compaction_2626.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 28: snapshot-compaction stage 28

The snapshot-compaction stage 28 for MS-026 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 2627. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4537.
- Rehearsal buffer target: 2063 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-28:2627.
- Checkpoint marker: snapshot_compaction_2627.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 29: snapshot-compaction stage 29

The snapshot-compaction stage 29 for MS-026 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 2628. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4554.
- Rehearsal buffer target: 2094 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-29:2628.
- Checkpoint marker: snapshot_compaction_2628.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 30: snapshot-compaction stage 30

The snapshot-compaction stage 30 for MS-026 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 2629. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4571.
- Rehearsal buffer target: 2125 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-30:2629.
- Checkpoint marker: snapshot_compaction_2629.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 31: snapshot-compaction stage 31

The snapshot-compaction stage 31 for MS-026 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 2630. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4588.
- Rehearsal buffer target: 2156 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-31:2630.
- Checkpoint marker: snapshot_compaction_2630.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 32: snapshot-compaction stage 32

The snapshot-compaction stage 32 for MS-026 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 2631. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4605.
- Rehearsal buffer target: 2187 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-32:2631.
- Checkpoint marker: snapshot_compaction_2631.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 33: snapshot-compaction stage 33

The snapshot-compaction stage 33 for MS-026 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 2632. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4622.
- Rehearsal buffer target: 2218 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-33:2632.
- Checkpoint marker: snapshot_compaction_2632.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 34: snapshot-compaction stage 34

The snapshot-compaction stage 34 for MS-026 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 2633. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4639.
- Rehearsal buffer target: 2249 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-34:2633.
- Checkpoint marker: snapshot_compaction_2633.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 35: snapshot-compaction stage 35

The snapshot-compaction stage 35 for MS-026 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 2634. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4656.
- Rehearsal buffer target: 2280 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-35:2634.
- Checkpoint marker: snapshot_compaction_2634.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 36: snapshot-compaction stage 36

The snapshot-compaction stage 36 for MS-026 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 2635. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4673.
- Rehearsal buffer target: 2311 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-36:2635.
- Checkpoint marker: snapshot_compaction_2635.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 37: snapshot-compaction stage 37

The snapshot-compaction stage 37 for MS-026 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 2636. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4690.
- Rehearsal buffer target: 2342 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-37:2636.
- Checkpoint marker: snapshot_compaction_2636.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 38: snapshot-compaction stage 38

The snapshot-compaction stage 38 for MS-026 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 2637. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4707.
- Rehearsal buffer target: 2373 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-38:2637.
- Checkpoint marker: snapshot_compaction_2637.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 39: snapshot-compaction stage 39

The snapshot-compaction stage 39 for MS-026 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 2638. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4724.
- Rehearsal buffer target: 2404 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-39:2638.
- Checkpoint marker: snapshot_compaction_2638.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 40: snapshot-compaction stage 40

The snapshot-compaction stage 40 for MS-026 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 2639. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4741.
- Rehearsal buffer target: 2435 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-40:2639.
- Checkpoint marker: snapshot_compaction_2639.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 41: snapshot-compaction stage 41

The snapshot-compaction stage 41 for MS-026 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 2640. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4758.
- Rehearsal buffer target: 2466 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-41:2640.
- Checkpoint marker: snapshot_compaction_2640.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 42: snapshot-compaction stage 42

The snapshot-compaction stage 42 for MS-026 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 2641. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4775.
- Rehearsal buffer target: 2497 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-42:2641.
- Checkpoint marker: snapshot_compaction_2641.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 43: snapshot-compaction stage 43

The snapshot-compaction stage 43 for MS-026 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 2642. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4792.
- Rehearsal buffer target: 2528 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-43:2642.
- Checkpoint marker: snapshot_compaction_2642.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.

## Detail 44: snapshot-compaction stage 44

The snapshot-compaction stage 44 for MS-026 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 2643. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-026 test double: 4109.
- Rehearsal buffer target: 2559 bytes; this is not a production limit.
- Retry ledger key: MS-026:stage-44:2643.
- Checkpoint marker: snapshot_compaction_2643.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-026.
