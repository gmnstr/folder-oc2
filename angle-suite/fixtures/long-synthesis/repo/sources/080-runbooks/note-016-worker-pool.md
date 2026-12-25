# worker-pool note 016

Component tag: MS-016. This working note records implementation details for
the worker pool area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The worker-pool path handles records assigned to shard group 16. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 300 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-016
topic: worker-pool
instance: 1
retry_delay_ms: 450
shard_group: 16
local_port: 4592
version: "3.0.7"
```

The sample port above belongs only to the local test harness for this note and
is not a production listener. The values here are illustrative; operational
limits live in the policy documents under sources/030-operations.

## Failure handling

If a worker-pool worker misses two consecutive heartbeat windows it is marked
unhealthy and its leases are released. A lease is reclaimed after 19 s.
Replays are idempotent because each record carries its journal offset.

The worker logs a structured line for every transition:

```json
{"component":"MS-016","topic":"worker-pool","event":"lease_renewed","shard":16,"seq":176}
```

## Validation rules

1. Reject records with an empty key or a key longer than 512 bytes.
2. Reject records whose serialized value exceeds 4608 bytes in the test encoder.
3. Compute the CRC before enqueuing; recompute after dequeue.
4. Never trust a cursor that moves backwards within the same session.

## Testing notes

The worker-pool test fixture creates 5 synthetic records and checks
that cursor movement is strictly monotonic. Test names include
`worker-pool.lease-renewal` and `worker-pool.replay`. The fixture runs with a fixed
seed derived from MS-016 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed worker-pool latency?
- Is the lease reclaim timeout still appropriate for shard group 16?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 016; they do not change
the published API or operational limits.

## Detail 1: worker-pool stage 1

The worker-pool stage 1 for MS-016 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 1600. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4248.
- Rehearsal buffer target: 1216 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-1:1600.
- Checkpoint marker: worker_pool_1600.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 2: worker-pool stage 2

The worker-pool stage 2 for MS-016 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 1601. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4265.
- Rehearsal buffer target: 1247 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-2:1601.
- Checkpoint marker: worker_pool_1601.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 3: worker-pool stage 3

The worker-pool stage 3 for MS-016 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 1602. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4282.
- Rehearsal buffer target: 1278 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-3:1602.
- Checkpoint marker: worker_pool_1602.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 4: worker-pool stage 4

The worker-pool stage 4 for MS-016 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 1603. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4299.
- Rehearsal buffer target: 1309 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-4:1603.
- Checkpoint marker: worker_pool_1603.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 5: worker-pool stage 5

The worker-pool stage 5 for MS-016 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 1604. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4316.
- Rehearsal buffer target: 1340 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-5:1604.
- Checkpoint marker: worker_pool_1604.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 6: worker-pool stage 6

The worker-pool stage 6 for MS-016 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 1605. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4333.
- Rehearsal buffer target: 1371 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-6:1605.
- Checkpoint marker: worker_pool_1605.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 7: worker-pool stage 7

The worker-pool stage 7 for MS-016 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 1606. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4350.
- Rehearsal buffer target: 1402 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-7:1606.
- Checkpoint marker: worker_pool_1606.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 8: worker-pool stage 8

The worker-pool stage 8 for MS-016 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 1607. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4367.
- Rehearsal buffer target: 1433 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-8:1607.
- Checkpoint marker: worker_pool_1607.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 9: worker-pool stage 9

The worker-pool stage 9 for MS-016 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 1608. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4384.
- Rehearsal buffer target: 1464 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-9:1608.
- Checkpoint marker: worker_pool_1608.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 10: worker-pool stage 10

The worker-pool stage 10 for MS-016 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 1609. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4401.
- Rehearsal buffer target: 1495 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-10:1609.
- Checkpoint marker: worker_pool_1609.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 11: worker-pool stage 11

The worker-pool stage 11 for MS-016 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 1610. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4418.
- Rehearsal buffer target: 1526 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-11:1610.
- Checkpoint marker: worker_pool_1610.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 12: worker-pool stage 12

The worker-pool stage 12 for MS-016 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 1611. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4435.
- Rehearsal buffer target: 1557 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-12:1611.
- Checkpoint marker: worker_pool_1611.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 13: worker-pool stage 13

The worker-pool stage 13 for MS-016 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 1612. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4452.
- Rehearsal buffer target: 1588 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-13:1612.
- Checkpoint marker: worker_pool_1612.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 14: worker-pool stage 14

The worker-pool stage 14 for MS-016 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 1613. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4469.
- Rehearsal buffer target: 1619 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-14:1613.
- Checkpoint marker: worker_pool_1613.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 15: worker-pool stage 15

The worker-pool stage 15 for MS-016 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 1614. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4486.
- Rehearsal buffer target: 1650 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-15:1614.
- Checkpoint marker: worker_pool_1614.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 16: worker-pool stage 16

The worker-pool stage 16 for MS-016 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 1615. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4503.
- Rehearsal buffer target: 1681 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-16:1615.
- Checkpoint marker: worker_pool_1615.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 17: worker-pool stage 17

The worker-pool stage 17 for MS-016 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 1616. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4520.
- Rehearsal buffer target: 1712 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-17:1616.
- Checkpoint marker: worker_pool_1616.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 18: worker-pool stage 18

The worker-pool stage 18 for MS-016 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 1617. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4537.
- Rehearsal buffer target: 1743 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-18:1617.
- Checkpoint marker: worker_pool_1617.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 19: worker-pool stage 19

The worker-pool stage 19 for MS-016 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 1618. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4554.
- Rehearsal buffer target: 1774 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-19:1618.
- Checkpoint marker: worker_pool_1618.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 20: worker-pool stage 20

The worker-pool stage 20 for MS-016 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 1619. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4571.
- Rehearsal buffer target: 1805 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-20:1619.
- Checkpoint marker: worker_pool_1619.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 21: worker-pool stage 21

The worker-pool stage 21 for MS-016 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 1620. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4588.
- Rehearsal buffer target: 1836 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-21:1620.
- Checkpoint marker: worker_pool_1620.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 22: worker-pool stage 22

The worker-pool stage 22 for MS-016 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 1621. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4605.
- Rehearsal buffer target: 1867 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-22:1621.
- Checkpoint marker: worker_pool_1621.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 23: worker-pool stage 23

The worker-pool stage 23 for MS-016 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 1622. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4622.
- Rehearsal buffer target: 1898 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-23:1622.
- Checkpoint marker: worker_pool_1622.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 24: worker-pool stage 24

The worker-pool stage 24 for MS-016 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 1623. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4639.
- Rehearsal buffer target: 1929 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-24:1623.
- Checkpoint marker: worker_pool_1623.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 25: worker-pool stage 25

The worker-pool stage 25 for MS-016 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 1624. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4656.
- Rehearsal buffer target: 1960 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-25:1624.
- Checkpoint marker: worker_pool_1624.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 26: worker-pool stage 26

The worker-pool stage 26 for MS-016 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 1625. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4673.
- Rehearsal buffer target: 1991 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-26:1625.
- Checkpoint marker: worker_pool_1625.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 27: worker-pool stage 27

The worker-pool stage 27 for MS-016 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 1626. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4690.
- Rehearsal buffer target: 2022 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-27:1626.
- Checkpoint marker: worker_pool_1626.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 28: worker-pool stage 28

The worker-pool stage 28 for MS-016 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 1627. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4707.
- Rehearsal buffer target: 2053 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-28:1627.
- Checkpoint marker: worker_pool_1627.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 29: worker-pool stage 29

The worker-pool stage 29 for MS-016 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 1628. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4724.
- Rehearsal buffer target: 2084 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-29:1628.
- Checkpoint marker: worker_pool_1628.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 30: worker-pool stage 30

The worker-pool stage 30 for MS-016 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 1629. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4741.
- Rehearsal buffer target: 2115 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-30:1629.
- Checkpoint marker: worker_pool_1629.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 31: worker-pool stage 31

The worker-pool stage 31 for MS-016 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 1630. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4758.
- Rehearsal buffer target: 2146 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-31:1630.
- Checkpoint marker: worker_pool_1630.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 32: worker-pool stage 32

The worker-pool stage 32 for MS-016 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 1631. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4775.
- Rehearsal buffer target: 2177 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-32:1631.
- Checkpoint marker: worker_pool_1631.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 33: worker-pool stage 33

The worker-pool stage 33 for MS-016 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 1632. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4792.
- Rehearsal buffer target: 2208 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-33:1632.
- Checkpoint marker: worker_pool_1632.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 34: worker-pool stage 34

The worker-pool stage 34 for MS-016 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 1633. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4109.
- Rehearsal buffer target: 2239 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-34:1633.
- Checkpoint marker: worker_pool_1633.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 35: worker-pool stage 35

The worker-pool stage 35 for MS-016 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 1634. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4126.
- Rehearsal buffer target: 2270 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-35:1634.
- Checkpoint marker: worker_pool_1634.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 36: worker-pool stage 36

The worker-pool stage 36 for MS-016 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 1635. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4143.
- Rehearsal buffer target: 2301 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-36:1635.
- Checkpoint marker: worker_pool_1635.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 37: worker-pool stage 37

The worker-pool stage 37 for MS-016 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 1636. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4160.
- Rehearsal buffer target: 2332 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-37:1636.
- Checkpoint marker: worker_pool_1636.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 38: worker-pool stage 38

The worker-pool stage 38 for MS-016 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 1637. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4177.
- Rehearsal buffer target: 2363 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-38:1637.
- Checkpoint marker: worker_pool_1637.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 39: worker-pool stage 39

The worker-pool stage 39 for MS-016 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 1638. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4194.
- Rehearsal buffer target: 2394 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-39:1638.
- Checkpoint marker: worker_pool_1638.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 40: worker-pool stage 40

The worker-pool stage 40 for MS-016 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 1639. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4211.
- Rehearsal buffer target: 2425 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-40:1639.
- Checkpoint marker: worker_pool_1639.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 41: worker-pool stage 41

The worker-pool stage 41 for MS-016 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 1640. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4228.
- Rehearsal buffer target: 2456 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-41:1640.
- Checkpoint marker: worker_pool_1640.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 42: worker-pool stage 42

The worker-pool stage 42 for MS-016 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 1641. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4245.
- Rehearsal buffer target: 2487 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-42:1641.
- Checkpoint marker: worker_pool_1641.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 43: worker-pool stage 43

The worker-pool stage 43 for MS-016 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 1642. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4262.
- Rehearsal buffer target: 2518 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-43:1642.
- Checkpoint marker: worker_pool_1642.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.

## Detail 44: worker-pool stage 44

The worker-pool stage 44 for MS-016 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 1643. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-016 test double: 4279.
- Rehearsal buffer target: 2549 bytes; this is not a production limit.
- Retry ledger key: MS-016:stage-44:1643.
- Checkpoint marker: worker_pool_1643.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-016.
