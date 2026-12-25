# snapshot-compaction note 066

Component tag: MS-066. This working note records implementation details for
the snapshot compaction area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The snapshot-compaction path handles records assigned to shard group 15. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 350 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-066
topic: snapshot-compaction
instance: 1
retry_delay_ms: 250
shard_group: 15
local_port: 4642
version: "3.2.3"
```

The sample port above belongs only to the local test harness for this note and
is not a production listener. The values here are illustrative; operational
limits live in the policy documents under sources/030-operations.

## Failure handling

If a snapshot-compaction worker misses two consecutive heartbeat windows it is marked
unhealthy and its leases are released. A lease is reclaimed after 15 s.
Replays are idempotent because each record carries its journal offset.

The worker logs a structured line for every transition:

```json
{"component":"MS-066","topic":"snapshot-compaction","event":"lease_renewed","shard":15,"seq":726}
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
seed derived from MS-066 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed snapshot-compaction latency?
- Is the lease reclaim timeout still appropriate for shard group 15?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 066; they do not change
the published API or operational limits.

## Detail 1: snapshot-compaction stage 1

The snapshot-compaction stage 1 for MS-066 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 6600. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4798.
- Rehearsal buffer target: 1266 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-1:6600.
- Checkpoint marker: snapshot_compaction_6600.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 2: snapshot-compaction stage 2

The snapshot-compaction stage 2 for MS-066 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 6601. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4115.
- Rehearsal buffer target: 1297 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-2:6601.
- Checkpoint marker: snapshot_compaction_6601.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 3: snapshot-compaction stage 3

The snapshot-compaction stage 3 for MS-066 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 6602. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4132.
- Rehearsal buffer target: 1328 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-3:6602.
- Checkpoint marker: snapshot_compaction_6602.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 4: snapshot-compaction stage 4

The snapshot-compaction stage 4 for MS-066 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 6603. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4149.
- Rehearsal buffer target: 1359 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-4:6603.
- Checkpoint marker: snapshot_compaction_6603.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 5: snapshot-compaction stage 5

The snapshot-compaction stage 5 for MS-066 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 6604. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4166.
- Rehearsal buffer target: 1390 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-5:6604.
- Checkpoint marker: snapshot_compaction_6604.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 6: snapshot-compaction stage 6

The snapshot-compaction stage 6 for MS-066 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 6605. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4183.
- Rehearsal buffer target: 1421 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-6:6605.
- Checkpoint marker: snapshot_compaction_6605.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 7: snapshot-compaction stage 7

The snapshot-compaction stage 7 for MS-066 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 6606. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4200.
- Rehearsal buffer target: 1452 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-7:6606.
- Checkpoint marker: snapshot_compaction_6606.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 8: snapshot-compaction stage 8

The snapshot-compaction stage 8 for MS-066 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 6607. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4217.
- Rehearsal buffer target: 1483 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-8:6607.
- Checkpoint marker: snapshot_compaction_6607.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 9: snapshot-compaction stage 9

The snapshot-compaction stage 9 for MS-066 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 6608. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4234.
- Rehearsal buffer target: 1514 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-9:6608.
- Checkpoint marker: snapshot_compaction_6608.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 10: snapshot-compaction stage 10

The snapshot-compaction stage 10 for MS-066 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 6609. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4251.
- Rehearsal buffer target: 1545 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-10:6609.
- Checkpoint marker: snapshot_compaction_6609.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 11: snapshot-compaction stage 11

The snapshot-compaction stage 11 for MS-066 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 6610. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4268.
- Rehearsal buffer target: 1576 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-11:6610.
- Checkpoint marker: snapshot_compaction_6610.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 12: snapshot-compaction stage 12

The snapshot-compaction stage 12 for MS-066 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 6611. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4285.
- Rehearsal buffer target: 1607 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-12:6611.
- Checkpoint marker: snapshot_compaction_6611.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 13: snapshot-compaction stage 13

The snapshot-compaction stage 13 for MS-066 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 6612. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4302.
- Rehearsal buffer target: 1638 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-13:6612.
- Checkpoint marker: snapshot_compaction_6612.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 14: snapshot-compaction stage 14

The snapshot-compaction stage 14 for MS-066 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 6613. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4319.
- Rehearsal buffer target: 1669 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-14:6613.
- Checkpoint marker: snapshot_compaction_6613.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 15: snapshot-compaction stage 15

The snapshot-compaction stage 15 for MS-066 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 6614. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4336.
- Rehearsal buffer target: 1700 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-15:6614.
- Checkpoint marker: snapshot_compaction_6614.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 16: snapshot-compaction stage 16

The snapshot-compaction stage 16 for MS-066 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 6615. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4353.
- Rehearsal buffer target: 1731 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-16:6615.
- Checkpoint marker: snapshot_compaction_6615.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 17: snapshot-compaction stage 17

The snapshot-compaction stage 17 for MS-066 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 6616. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4370.
- Rehearsal buffer target: 1762 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-17:6616.
- Checkpoint marker: snapshot_compaction_6616.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 18: snapshot-compaction stage 18

The snapshot-compaction stage 18 for MS-066 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 6617. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4387.
- Rehearsal buffer target: 1793 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-18:6617.
- Checkpoint marker: snapshot_compaction_6617.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 19: snapshot-compaction stage 19

The snapshot-compaction stage 19 for MS-066 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 6618. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4404.
- Rehearsal buffer target: 1824 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-19:6618.
- Checkpoint marker: snapshot_compaction_6618.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 20: snapshot-compaction stage 20

The snapshot-compaction stage 20 for MS-066 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 6619. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4421.
- Rehearsal buffer target: 1855 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-20:6619.
- Checkpoint marker: snapshot_compaction_6619.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 21: snapshot-compaction stage 21

The snapshot-compaction stage 21 for MS-066 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 6620. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4438.
- Rehearsal buffer target: 1886 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-21:6620.
- Checkpoint marker: snapshot_compaction_6620.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 22: snapshot-compaction stage 22

The snapshot-compaction stage 22 for MS-066 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 6621. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4455.
- Rehearsal buffer target: 1917 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-22:6621.
- Checkpoint marker: snapshot_compaction_6621.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 23: snapshot-compaction stage 23

The snapshot-compaction stage 23 for MS-066 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 6622. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4472.
- Rehearsal buffer target: 1948 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-23:6622.
- Checkpoint marker: snapshot_compaction_6622.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 24: snapshot-compaction stage 24

The snapshot-compaction stage 24 for MS-066 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 6623. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4489.
- Rehearsal buffer target: 1979 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-24:6623.
- Checkpoint marker: snapshot_compaction_6623.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 25: snapshot-compaction stage 25

The snapshot-compaction stage 25 for MS-066 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 6624. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4506.
- Rehearsal buffer target: 2010 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-25:6624.
- Checkpoint marker: snapshot_compaction_6624.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 26: snapshot-compaction stage 26

The snapshot-compaction stage 26 for MS-066 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 6625. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4523.
- Rehearsal buffer target: 2041 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-26:6625.
- Checkpoint marker: snapshot_compaction_6625.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 27: snapshot-compaction stage 27

The snapshot-compaction stage 27 for MS-066 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 6626. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4540.
- Rehearsal buffer target: 2072 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-27:6626.
- Checkpoint marker: snapshot_compaction_6626.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 28: snapshot-compaction stage 28

The snapshot-compaction stage 28 for MS-066 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 6627. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4557.
- Rehearsal buffer target: 2103 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-28:6627.
- Checkpoint marker: snapshot_compaction_6627.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 29: snapshot-compaction stage 29

The snapshot-compaction stage 29 for MS-066 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 6628. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4574.
- Rehearsal buffer target: 2134 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-29:6628.
- Checkpoint marker: snapshot_compaction_6628.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 30: snapshot-compaction stage 30

The snapshot-compaction stage 30 for MS-066 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 6629. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4591.
- Rehearsal buffer target: 2165 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-30:6629.
- Checkpoint marker: snapshot_compaction_6629.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 31: snapshot-compaction stage 31

The snapshot-compaction stage 31 for MS-066 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 6630. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4608.
- Rehearsal buffer target: 2196 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-31:6630.
- Checkpoint marker: snapshot_compaction_6630.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 32: snapshot-compaction stage 32

The snapshot-compaction stage 32 for MS-066 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 6631. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4625.
- Rehearsal buffer target: 2227 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-32:6631.
- Checkpoint marker: snapshot_compaction_6631.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 33: snapshot-compaction stage 33

The snapshot-compaction stage 33 for MS-066 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 6632. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4642.
- Rehearsal buffer target: 2258 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-33:6632.
- Checkpoint marker: snapshot_compaction_6632.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 34: snapshot-compaction stage 34

The snapshot-compaction stage 34 for MS-066 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 6633. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4659.
- Rehearsal buffer target: 2289 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-34:6633.
- Checkpoint marker: snapshot_compaction_6633.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 35: snapshot-compaction stage 35

The snapshot-compaction stage 35 for MS-066 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 6634. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4676.
- Rehearsal buffer target: 2320 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-35:6634.
- Checkpoint marker: snapshot_compaction_6634.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 36: snapshot-compaction stage 36

The snapshot-compaction stage 36 for MS-066 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 6635. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4693.
- Rehearsal buffer target: 2351 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-36:6635.
- Checkpoint marker: snapshot_compaction_6635.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 37: snapshot-compaction stage 37

The snapshot-compaction stage 37 for MS-066 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 6636. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4710.
- Rehearsal buffer target: 2382 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-37:6636.
- Checkpoint marker: snapshot_compaction_6636.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 38: snapshot-compaction stage 38

The snapshot-compaction stage 38 for MS-066 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 6637. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4727.
- Rehearsal buffer target: 2413 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-38:6637.
- Checkpoint marker: snapshot_compaction_6637.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 39: snapshot-compaction stage 39

The snapshot-compaction stage 39 for MS-066 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 6638. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4744.
- Rehearsal buffer target: 2444 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-39:6638.
- Checkpoint marker: snapshot_compaction_6638.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 40: snapshot-compaction stage 40

The snapshot-compaction stage 40 for MS-066 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 6639. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4761.
- Rehearsal buffer target: 2475 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-40:6639.
- Checkpoint marker: snapshot_compaction_6639.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 41: snapshot-compaction stage 41

The snapshot-compaction stage 41 for MS-066 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 6640. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4778.
- Rehearsal buffer target: 2506 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-41:6640.
- Checkpoint marker: snapshot_compaction_6640.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 42: snapshot-compaction stage 42

The snapshot-compaction stage 42 for MS-066 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 6641. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4795.
- Rehearsal buffer target: 2537 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-42:6641.
- Checkpoint marker: snapshot_compaction_6641.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 43: snapshot-compaction stage 43

The snapshot-compaction stage 43 for MS-066 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 6642. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4112.
- Rehearsal buffer target: 2568 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-43:6642.
- Checkpoint marker: snapshot_compaction_6642.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.

## Detail 44: snapshot-compaction stage 44

The snapshot-compaction stage 44 for MS-066 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 6643. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-066 test double: 4129.
- Rehearsal buffer target: 2599 bytes; this is not a production limit.
- Retry ledger key: MS-066:stage-44:6643.
- Checkpoint marker: snapshot_compaction_6643.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-066.
