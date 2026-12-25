# worker-pool note 096

Component tag: MS-096. This working note records implementation details for
the worker pool area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The worker-pool path handles records assigned to shard group 11. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 450 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-096
topic: worker-pool
instance: 1
retry_delay_ms: 400
shard_group: 11
local_port: 4852
version: "3.0.6"
```

The sample port above belongs only to the local test harness for this note and
is not a production listener. The values here are illustrative; operational
limits live in the policy documents under sources/030-operations.

## Failure handling

If a worker-pool worker misses two consecutive heartbeat windows it is marked
unhealthy and its leases are released. A lease is reclaimed after 15 s.
Replays are idempotent because each record carries its journal offset.

The worker logs a structured line for every transition:

```json
{"component":"MS-096","topic":"worker-pool","event":"lease_renewed","shard":11,"seq":1056}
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
seed derived from MS-096 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed worker-pool latency?
- Is the lease reclaim timeout still appropriate for shard group 11?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 096; they do not change
the published API or operational limits.

## Detail 1: worker-pool stage 1

The worker-pool stage 1 for MS-096 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 9600. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4288.
- Rehearsal buffer target: 1296 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-1:9600.
- Checkpoint marker: worker_pool_9600.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 2: worker-pool stage 2

The worker-pool stage 2 for MS-096 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 9601. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4305.
- Rehearsal buffer target: 1327 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-2:9601.
- Checkpoint marker: worker_pool_9601.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 3: worker-pool stage 3

The worker-pool stage 3 for MS-096 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 9602. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4322.
- Rehearsal buffer target: 1358 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-3:9602.
- Checkpoint marker: worker_pool_9602.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 4: worker-pool stage 4

The worker-pool stage 4 for MS-096 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 9603. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4339.
- Rehearsal buffer target: 1389 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-4:9603.
- Checkpoint marker: worker_pool_9603.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 5: worker-pool stage 5

The worker-pool stage 5 for MS-096 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 9604. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4356.
- Rehearsal buffer target: 1420 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-5:9604.
- Checkpoint marker: worker_pool_9604.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 6: worker-pool stage 6

The worker-pool stage 6 for MS-096 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 9605. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4373.
- Rehearsal buffer target: 1451 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-6:9605.
- Checkpoint marker: worker_pool_9605.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 7: worker-pool stage 7

The worker-pool stage 7 for MS-096 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 9606. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4390.
- Rehearsal buffer target: 1482 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-7:9606.
- Checkpoint marker: worker_pool_9606.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 8: worker-pool stage 8

The worker-pool stage 8 for MS-096 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 9607. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4407.
- Rehearsal buffer target: 1513 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-8:9607.
- Checkpoint marker: worker_pool_9607.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 9: worker-pool stage 9

The worker-pool stage 9 for MS-096 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 9608. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4424.
- Rehearsal buffer target: 1544 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-9:9608.
- Checkpoint marker: worker_pool_9608.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 10: worker-pool stage 10

The worker-pool stage 10 for MS-096 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 9609. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4441.
- Rehearsal buffer target: 1575 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-10:9609.
- Checkpoint marker: worker_pool_9609.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 11: worker-pool stage 11

The worker-pool stage 11 for MS-096 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 9610. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4458.
- Rehearsal buffer target: 1606 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-11:9610.
- Checkpoint marker: worker_pool_9610.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 12: worker-pool stage 12

The worker-pool stage 12 for MS-096 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 9611. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4475.
- Rehearsal buffer target: 1637 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-12:9611.
- Checkpoint marker: worker_pool_9611.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 13: worker-pool stage 13

The worker-pool stage 13 for MS-096 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 9612. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4492.
- Rehearsal buffer target: 1668 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-13:9612.
- Checkpoint marker: worker_pool_9612.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 14: worker-pool stage 14

The worker-pool stage 14 for MS-096 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 9613. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4509.
- Rehearsal buffer target: 1699 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-14:9613.
- Checkpoint marker: worker_pool_9613.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 15: worker-pool stage 15

The worker-pool stage 15 for MS-096 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 9614. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4526.
- Rehearsal buffer target: 1730 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-15:9614.
- Checkpoint marker: worker_pool_9614.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 16: worker-pool stage 16

The worker-pool stage 16 for MS-096 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 9615. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4543.
- Rehearsal buffer target: 1761 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-16:9615.
- Checkpoint marker: worker_pool_9615.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 17: worker-pool stage 17

The worker-pool stage 17 for MS-096 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 9616. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4560.
- Rehearsal buffer target: 1792 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-17:9616.
- Checkpoint marker: worker_pool_9616.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 18: worker-pool stage 18

The worker-pool stage 18 for MS-096 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 9617. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4577.
- Rehearsal buffer target: 1823 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-18:9617.
- Checkpoint marker: worker_pool_9617.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 19: worker-pool stage 19

The worker-pool stage 19 for MS-096 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 9618. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4594.
- Rehearsal buffer target: 1854 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-19:9618.
- Checkpoint marker: worker_pool_9618.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 20: worker-pool stage 20

The worker-pool stage 20 for MS-096 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 9619. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4611.
- Rehearsal buffer target: 1885 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-20:9619.
- Checkpoint marker: worker_pool_9619.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 21: worker-pool stage 21

The worker-pool stage 21 for MS-096 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 9620. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4628.
- Rehearsal buffer target: 1916 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-21:9620.
- Checkpoint marker: worker_pool_9620.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 22: worker-pool stage 22

The worker-pool stage 22 for MS-096 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 9621. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4645.
- Rehearsal buffer target: 1947 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-22:9621.
- Checkpoint marker: worker_pool_9621.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 23: worker-pool stage 23

The worker-pool stage 23 for MS-096 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 9622. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4662.
- Rehearsal buffer target: 1978 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-23:9622.
- Checkpoint marker: worker_pool_9622.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 24: worker-pool stage 24

The worker-pool stage 24 for MS-096 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 9623. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4679.
- Rehearsal buffer target: 2009 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-24:9623.
- Checkpoint marker: worker_pool_9623.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 25: worker-pool stage 25

The worker-pool stage 25 for MS-096 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 9624. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4696.
- Rehearsal buffer target: 2040 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-25:9624.
- Checkpoint marker: worker_pool_9624.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 26: worker-pool stage 26

The worker-pool stage 26 for MS-096 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 9625. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4713.
- Rehearsal buffer target: 2071 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-26:9625.
- Checkpoint marker: worker_pool_9625.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 27: worker-pool stage 27

The worker-pool stage 27 for MS-096 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 9626. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4730.
- Rehearsal buffer target: 2102 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-27:9626.
- Checkpoint marker: worker_pool_9626.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 28: worker-pool stage 28

The worker-pool stage 28 for MS-096 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 9627. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4747.
- Rehearsal buffer target: 2133 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-28:9627.
- Checkpoint marker: worker_pool_9627.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 29: worker-pool stage 29

The worker-pool stage 29 for MS-096 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 9628. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4764.
- Rehearsal buffer target: 2164 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-29:9628.
- Checkpoint marker: worker_pool_9628.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 30: worker-pool stage 30

The worker-pool stage 30 for MS-096 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 9629. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4781.
- Rehearsal buffer target: 2195 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-30:9629.
- Checkpoint marker: worker_pool_9629.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 31: worker-pool stage 31

The worker-pool stage 31 for MS-096 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 9630. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4798.
- Rehearsal buffer target: 2226 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-31:9630.
- Checkpoint marker: worker_pool_9630.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 32: worker-pool stage 32

The worker-pool stage 32 for MS-096 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 9631. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4115.
- Rehearsal buffer target: 2257 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-32:9631.
- Checkpoint marker: worker_pool_9631.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 33: worker-pool stage 33

The worker-pool stage 33 for MS-096 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 9632. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4132.
- Rehearsal buffer target: 2288 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-33:9632.
- Checkpoint marker: worker_pool_9632.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 34: worker-pool stage 34

The worker-pool stage 34 for MS-096 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 9633. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4149.
- Rehearsal buffer target: 2319 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-34:9633.
- Checkpoint marker: worker_pool_9633.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 35: worker-pool stage 35

The worker-pool stage 35 for MS-096 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 9634. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4166.
- Rehearsal buffer target: 2350 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-35:9634.
- Checkpoint marker: worker_pool_9634.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 36: worker-pool stage 36

The worker-pool stage 36 for MS-096 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 9635. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4183.
- Rehearsal buffer target: 2381 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-36:9635.
- Checkpoint marker: worker_pool_9635.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 37: worker-pool stage 37

The worker-pool stage 37 for MS-096 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 9636. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4200.
- Rehearsal buffer target: 2412 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-37:9636.
- Checkpoint marker: worker_pool_9636.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 38: worker-pool stage 38

The worker-pool stage 38 for MS-096 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 9637. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4217.
- Rehearsal buffer target: 2443 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-38:9637.
- Checkpoint marker: worker_pool_9637.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 39: worker-pool stage 39

The worker-pool stage 39 for MS-096 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 9638. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4234.
- Rehearsal buffer target: 2474 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-39:9638.
- Checkpoint marker: worker_pool_9638.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 40: worker-pool stage 40

The worker-pool stage 40 for MS-096 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 9639. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4251.
- Rehearsal buffer target: 2505 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-40:9639.
- Checkpoint marker: worker_pool_9639.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 41: worker-pool stage 41

The worker-pool stage 41 for MS-096 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 9640. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4268.
- Rehearsal buffer target: 2536 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-41:9640.
- Checkpoint marker: worker_pool_9640.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 42: worker-pool stage 42

The worker-pool stage 42 for MS-096 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 9641. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4285.
- Rehearsal buffer target: 2567 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-42:9641.
- Checkpoint marker: worker_pool_9641.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 43: worker-pool stage 43

The worker-pool stage 43 for MS-096 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 9642. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4302.
- Rehearsal buffer target: 2598 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-43:9642.
- Checkpoint marker: worker_pool_9642.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.

## Detail 44: worker-pool stage 44

The worker-pool stage 44 for MS-096 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 9643. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-096 test double: 4319.
- Rehearsal buffer target: 2629 bytes; this is not a production limit.
- Retry ledger key: MS-096:stage-44:9643.
- Checkpoint marker: worker_pool_9643.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-096.
