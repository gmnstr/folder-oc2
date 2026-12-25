# snapshot-compaction note 106

Component tag: MS-106. This working note records implementation details for
the snapshot compaction area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The snapshot-compaction path handles records assigned to shard group 4. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 250 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-106
topic: snapshot-compaction
instance: 1
retry_delay_ms: 450
shard_group: 4
local_port: 4322
version: "3.2.7"
```

The sample port above belongs only to the local test harness for this note and
is not a production listener. The values here are illustrative; operational
limits live in the policy documents under sources/030-operations.

## Failure handling

If a snapshot-compaction worker misses two consecutive heartbeat windows it is marked
unhealthy and its leases are released. A lease is reclaimed after 19 s.
Replays are idempotent because each record carries its journal offset.

The worker logs a structured line for every transition:

```json
{"component":"MS-106","topic":"snapshot-compaction","event":"lease_renewed","shard":4,"seq":1166}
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
seed derived from MS-106 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed snapshot-compaction latency?
- Is the lease reclaim timeout still appropriate for shard group 4?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 106; they do not change
the published API or operational limits.

## Detail 1: snapshot-compaction stage 1

The snapshot-compaction stage 1 for MS-106 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 10600. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4118.
- Rehearsal buffer target: 1306 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-1:10600.
- Checkpoint marker: snapshot_compaction_10600.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 2: snapshot-compaction stage 2

The snapshot-compaction stage 2 for MS-106 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 10601. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4135.
- Rehearsal buffer target: 1337 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-2:10601.
- Checkpoint marker: snapshot_compaction_10601.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 3: snapshot-compaction stage 3

The snapshot-compaction stage 3 for MS-106 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 10602. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4152.
- Rehearsal buffer target: 1368 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-3:10602.
- Checkpoint marker: snapshot_compaction_10602.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 4: snapshot-compaction stage 4

The snapshot-compaction stage 4 for MS-106 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 10603. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4169.
- Rehearsal buffer target: 1399 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-4:10603.
- Checkpoint marker: snapshot_compaction_10603.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 5: snapshot-compaction stage 5

The snapshot-compaction stage 5 for MS-106 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 10604. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4186.
- Rehearsal buffer target: 1430 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-5:10604.
- Checkpoint marker: snapshot_compaction_10604.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 6: snapshot-compaction stage 6

The snapshot-compaction stage 6 for MS-106 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 10605. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4203.
- Rehearsal buffer target: 1461 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-6:10605.
- Checkpoint marker: snapshot_compaction_10605.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 7: snapshot-compaction stage 7

The snapshot-compaction stage 7 for MS-106 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 10606. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4220.
- Rehearsal buffer target: 1492 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-7:10606.
- Checkpoint marker: snapshot_compaction_10606.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 8: snapshot-compaction stage 8

The snapshot-compaction stage 8 for MS-106 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 10607. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4237.
- Rehearsal buffer target: 1523 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-8:10607.
- Checkpoint marker: snapshot_compaction_10607.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 9: snapshot-compaction stage 9

The snapshot-compaction stage 9 for MS-106 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 10608. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4254.
- Rehearsal buffer target: 1554 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-9:10608.
- Checkpoint marker: snapshot_compaction_10608.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 10: snapshot-compaction stage 10

The snapshot-compaction stage 10 for MS-106 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 10609. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4271.
- Rehearsal buffer target: 1585 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-10:10609.
- Checkpoint marker: snapshot_compaction_10609.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 11: snapshot-compaction stage 11

The snapshot-compaction stage 11 for MS-106 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 10610. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4288.
- Rehearsal buffer target: 1616 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-11:10610.
- Checkpoint marker: snapshot_compaction_10610.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 12: snapshot-compaction stage 12

The snapshot-compaction stage 12 for MS-106 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 10611. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4305.
- Rehearsal buffer target: 1647 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-12:10611.
- Checkpoint marker: snapshot_compaction_10611.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 13: snapshot-compaction stage 13

The snapshot-compaction stage 13 for MS-106 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 10612. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4322.
- Rehearsal buffer target: 1678 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-13:10612.
- Checkpoint marker: snapshot_compaction_10612.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 14: snapshot-compaction stage 14

The snapshot-compaction stage 14 for MS-106 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 10613. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4339.
- Rehearsal buffer target: 1709 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-14:10613.
- Checkpoint marker: snapshot_compaction_10613.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 15: snapshot-compaction stage 15

The snapshot-compaction stage 15 for MS-106 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 10614. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4356.
- Rehearsal buffer target: 1740 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-15:10614.
- Checkpoint marker: snapshot_compaction_10614.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 16: snapshot-compaction stage 16

The snapshot-compaction stage 16 for MS-106 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 10615. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4373.
- Rehearsal buffer target: 1771 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-16:10615.
- Checkpoint marker: snapshot_compaction_10615.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 17: snapshot-compaction stage 17

The snapshot-compaction stage 17 for MS-106 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 10616. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4390.
- Rehearsal buffer target: 1802 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-17:10616.
- Checkpoint marker: snapshot_compaction_10616.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 18: snapshot-compaction stage 18

The snapshot-compaction stage 18 for MS-106 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 10617. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4407.
- Rehearsal buffer target: 1833 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-18:10617.
- Checkpoint marker: snapshot_compaction_10617.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 19: snapshot-compaction stage 19

The snapshot-compaction stage 19 for MS-106 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 10618. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4424.
- Rehearsal buffer target: 1864 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-19:10618.
- Checkpoint marker: snapshot_compaction_10618.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 20: snapshot-compaction stage 20

The snapshot-compaction stage 20 for MS-106 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 10619. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4441.
- Rehearsal buffer target: 1895 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-20:10619.
- Checkpoint marker: snapshot_compaction_10619.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 21: snapshot-compaction stage 21

The snapshot-compaction stage 21 for MS-106 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 10620. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4458.
- Rehearsal buffer target: 1926 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-21:10620.
- Checkpoint marker: snapshot_compaction_10620.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 22: snapshot-compaction stage 22

The snapshot-compaction stage 22 for MS-106 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 10621. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4475.
- Rehearsal buffer target: 1957 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-22:10621.
- Checkpoint marker: snapshot_compaction_10621.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 23: snapshot-compaction stage 23

The snapshot-compaction stage 23 for MS-106 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 10622. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4492.
- Rehearsal buffer target: 1988 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-23:10622.
- Checkpoint marker: snapshot_compaction_10622.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 24: snapshot-compaction stage 24

The snapshot-compaction stage 24 for MS-106 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 10623. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4509.
- Rehearsal buffer target: 2019 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-24:10623.
- Checkpoint marker: snapshot_compaction_10623.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 25: snapshot-compaction stage 25

The snapshot-compaction stage 25 for MS-106 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 10624. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4526.
- Rehearsal buffer target: 2050 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-25:10624.
- Checkpoint marker: snapshot_compaction_10624.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 26: snapshot-compaction stage 26

The snapshot-compaction stage 26 for MS-106 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 10625. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4543.
- Rehearsal buffer target: 2081 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-26:10625.
- Checkpoint marker: snapshot_compaction_10625.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 27: snapshot-compaction stage 27

The snapshot-compaction stage 27 for MS-106 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 10626. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4560.
- Rehearsal buffer target: 2112 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-27:10626.
- Checkpoint marker: snapshot_compaction_10626.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 28: snapshot-compaction stage 28

The snapshot-compaction stage 28 for MS-106 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 10627. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4577.
- Rehearsal buffer target: 2143 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-28:10627.
- Checkpoint marker: snapshot_compaction_10627.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 29: snapshot-compaction stage 29

The snapshot-compaction stage 29 for MS-106 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 10628. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4594.
- Rehearsal buffer target: 2174 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-29:10628.
- Checkpoint marker: snapshot_compaction_10628.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 30: snapshot-compaction stage 30

The snapshot-compaction stage 30 for MS-106 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 10629. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4611.
- Rehearsal buffer target: 2205 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-30:10629.
- Checkpoint marker: snapshot_compaction_10629.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 31: snapshot-compaction stage 31

The snapshot-compaction stage 31 for MS-106 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 10630. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4628.
- Rehearsal buffer target: 2236 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-31:10630.
- Checkpoint marker: snapshot_compaction_10630.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 32: snapshot-compaction stage 32

The snapshot-compaction stage 32 for MS-106 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 10631. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4645.
- Rehearsal buffer target: 2267 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-32:10631.
- Checkpoint marker: snapshot_compaction_10631.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 33: snapshot-compaction stage 33

The snapshot-compaction stage 33 for MS-106 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 10632. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4662.
- Rehearsal buffer target: 2298 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-33:10632.
- Checkpoint marker: snapshot_compaction_10632.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 34: snapshot-compaction stage 34

The snapshot-compaction stage 34 for MS-106 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 10633. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4679.
- Rehearsal buffer target: 2329 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-34:10633.
- Checkpoint marker: snapshot_compaction_10633.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 35: snapshot-compaction stage 35

The snapshot-compaction stage 35 for MS-106 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 10634. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4696.
- Rehearsal buffer target: 2360 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-35:10634.
- Checkpoint marker: snapshot_compaction_10634.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 36: snapshot-compaction stage 36

The snapshot-compaction stage 36 for MS-106 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 10635. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4713.
- Rehearsal buffer target: 2391 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-36:10635.
- Checkpoint marker: snapshot_compaction_10635.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 37: snapshot-compaction stage 37

The snapshot-compaction stage 37 for MS-106 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 10636. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4730.
- Rehearsal buffer target: 2422 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-37:10636.
- Checkpoint marker: snapshot_compaction_10636.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 38: snapshot-compaction stage 38

The snapshot-compaction stage 38 for MS-106 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 10637. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4747.
- Rehearsal buffer target: 2453 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-38:10637.
- Checkpoint marker: snapshot_compaction_10637.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 39: snapshot-compaction stage 39

The snapshot-compaction stage 39 for MS-106 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 10638. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4764.
- Rehearsal buffer target: 2484 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-39:10638.
- Checkpoint marker: snapshot_compaction_10638.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 40: snapshot-compaction stage 40

The snapshot-compaction stage 40 for MS-106 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 10639. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4781.
- Rehearsal buffer target: 2515 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-40:10639.
- Checkpoint marker: snapshot_compaction_10639.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 41: snapshot-compaction stage 41

The snapshot-compaction stage 41 for MS-106 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 10640. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4798.
- Rehearsal buffer target: 2546 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-41:10640.
- Checkpoint marker: snapshot_compaction_10640.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 42: snapshot-compaction stage 42

The snapshot-compaction stage 42 for MS-106 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 10641. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4115.
- Rehearsal buffer target: 2577 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-42:10641.
- Checkpoint marker: snapshot_compaction_10641.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 43: snapshot-compaction stage 43

The snapshot-compaction stage 43 for MS-106 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 10642. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4132.
- Rehearsal buffer target: 2608 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-43:10642.
- Checkpoint marker: snapshot_compaction_10642.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.

## Detail 44: snapshot-compaction stage 44

The snapshot-compaction stage 44 for MS-106 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 10643. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-106 test double: 4149.
- Rehearsal buffer target: 2639 bytes; this is not a production limit.
- Retry ledger key: MS-106:stage-44:10643.
- Checkpoint marker: snapshot_compaction_10643.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-106.
