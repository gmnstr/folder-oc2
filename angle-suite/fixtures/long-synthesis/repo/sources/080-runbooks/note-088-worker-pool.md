# worker-pool note 088

Component tag: MS-088. This working note records implementation details for
the worker pool area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The worker-pool path handles records assigned to shard group 3. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 400 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-088
topic: worker-pool
instance: 3
retry_delay_ms: 450
shard_group: 3
local_port: 4556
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
{"component":"MS-088","topic":"worker-pool","event":"lease_renewed","shard":3,"seq":968}
```

## Validation rules

1. Reject records with an empty key or a key longer than 512 bytes.
2. Reject records whose serialized value exceeds 5632 bytes in the test encoder.
3. Compute the CRC before enqueuing; recompute after dequeue.
4. Never trust a cursor that moves backwards within the same session.

## Testing notes

The worker-pool test fixture creates 5 synthetic records and checks
that cursor movement is strictly monotonic. Test names include
`worker-pool.lease-renewal` and `worker-pool.replay`. The fixture runs with a fixed
seed derived from MS-088 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed worker-pool latency?
- Is the lease reclaim timeout still appropriate for shard group 3?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 088; they do not change
the published API or operational limits.

## Detail 1: worker-pool stage 1

The worker-pool stage 1 for MS-088 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 8800. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4564.
- Rehearsal buffer target: 1288 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-1:8800.
- Checkpoint marker: worker_pool_8800.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 2: worker-pool stage 2

The worker-pool stage 2 for MS-088 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 8801. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4581.
- Rehearsal buffer target: 1319 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-2:8801.
- Checkpoint marker: worker_pool_8801.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 3: worker-pool stage 3

The worker-pool stage 3 for MS-088 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 8802. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4598.
- Rehearsal buffer target: 1350 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-3:8802.
- Checkpoint marker: worker_pool_8802.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 4: worker-pool stage 4

The worker-pool stage 4 for MS-088 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 8803. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4615.
- Rehearsal buffer target: 1381 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-4:8803.
- Checkpoint marker: worker_pool_8803.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 5: worker-pool stage 5

The worker-pool stage 5 for MS-088 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 8804. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4632.
- Rehearsal buffer target: 1412 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-5:8804.
- Checkpoint marker: worker_pool_8804.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 6: worker-pool stage 6

The worker-pool stage 6 for MS-088 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 8805. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4649.
- Rehearsal buffer target: 1443 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-6:8805.
- Checkpoint marker: worker_pool_8805.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 7: worker-pool stage 7

The worker-pool stage 7 for MS-088 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 8806. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4666.
- Rehearsal buffer target: 1474 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-7:8806.
- Checkpoint marker: worker_pool_8806.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 8: worker-pool stage 8

The worker-pool stage 8 for MS-088 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 8807. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4683.
- Rehearsal buffer target: 1505 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-8:8807.
- Checkpoint marker: worker_pool_8807.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 9: worker-pool stage 9

The worker-pool stage 9 for MS-088 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 8808. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4700.
- Rehearsal buffer target: 1536 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-9:8808.
- Checkpoint marker: worker_pool_8808.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 10: worker-pool stage 10

The worker-pool stage 10 for MS-088 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 8809. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4717.
- Rehearsal buffer target: 1567 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-10:8809.
- Checkpoint marker: worker_pool_8809.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 11: worker-pool stage 11

The worker-pool stage 11 for MS-088 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 8810. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4734.
- Rehearsal buffer target: 1598 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-11:8810.
- Checkpoint marker: worker_pool_8810.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 12: worker-pool stage 12

The worker-pool stage 12 for MS-088 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 8811. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4751.
- Rehearsal buffer target: 1629 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-12:8811.
- Checkpoint marker: worker_pool_8811.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 13: worker-pool stage 13

The worker-pool stage 13 for MS-088 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 8812. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4768.
- Rehearsal buffer target: 1660 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-13:8812.
- Checkpoint marker: worker_pool_8812.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 14: worker-pool stage 14

The worker-pool stage 14 for MS-088 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 8813. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4785.
- Rehearsal buffer target: 1691 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-14:8813.
- Checkpoint marker: worker_pool_8813.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 15: worker-pool stage 15

The worker-pool stage 15 for MS-088 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 8814. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4102.
- Rehearsal buffer target: 1722 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-15:8814.
- Checkpoint marker: worker_pool_8814.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 16: worker-pool stage 16

The worker-pool stage 16 for MS-088 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 8815. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4119.
- Rehearsal buffer target: 1753 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-16:8815.
- Checkpoint marker: worker_pool_8815.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 17: worker-pool stage 17

The worker-pool stage 17 for MS-088 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 8816. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4136.
- Rehearsal buffer target: 1784 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-17:8816.
- Checkpoint marker: worker_pool_8816.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 18: worker-pool stage 18

The worker-pool stage 18 for MS-088 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 8817. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4153.
- Rehearsal buffer target: 1815 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-18:8817.
- Checkpoint marker: worker_pool_8817.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 19: worker-pool stage 19

The worker-pool stage 19 for MS-088 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 8818. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4170.
- Rehearsal buffer target: 1846 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-19:8818.
- Checkpoint marker: worker_pool_8818.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 20: worker-pool stage 20

The worker-pool stage 20 for MS-088 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 8819. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4187.
- Rehearsal buffer target: 1877 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-20:8819.
- Checkpoint marker: worker_pool_8819.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 21: worker-pool stage 21

The worker-pool stage 21 for MS-088 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 8820. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4204.
- Rehearsal buffer target: 1908 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-21:8820.
- Checkpoint marker: worker_pool_8820.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 22: worker-pool stage 22

The worker-pool stage 22 for MS-088 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 8821. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4221.
- Rehearsal buffer target: 1939 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-22:8821.
- Checkpoint marker: worker_pool_8821.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 23: worker-pool stage 23

The worker-pool stage 23 for MS-088 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 8822. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4238.
- Rehearsal buffer target: 1970 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-23:8822.
- Checkpoint marker: worker_pool_8822.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 24: worker-pool stage 24

The worker-pool stage 24 for MS-088 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 8823. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4255.
- Rehearsal buffer target: 2001 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-24:8823.
- Checkpoint marker: worker_pool_8823.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 25: worker-pool stage 25

The worker-pool stage 25 for MS-088 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 8824. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4272.
- Rehearsal buffer target: 2032 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-25:8824.
- Checkpoint marker: worker_pool_8824.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 26: worker-pool stage 26

The worker-pool stage 26 for MS-088 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 8825. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4289.
- Rehearsal buffer target: 2063 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-26:8825.
- Checkpoint marker: worker_pool_8825.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 27: worker-pool stage 27

The worker-pool stage 27 for MS-088 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 8826. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4306.
- Rehearsal buffer target: 2094 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-27:8826.
- Checkpoint marker: worker_pool_8826.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 28: worker-pool stage 28

The worker-pool stage 28 for MS-088 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 8827. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4323.
- Rehearsal buffer target: 2125 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-28:8827.
- Checkpoint marker: worker_pool_8827.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 29: worker-pool stage 29

The worker-pool stage 29 for MS-088 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 8828. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4340.
- Rehearsal buffer target: 2156 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-29:8828.
- Checkpoint marker: worker_pool_8828.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 30: worker-pool stage 30

The worker-pool stage 30 for MS-088 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 8829. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4357.
- Rehearsal buffer target: 2187 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-30:8829.
- Checkpoint marker: worker_pool_8829.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 31: worker-pool stage 31

The worker-pool stage 31 for MS-088 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 8830. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4374.
- Rehearsal buffer target: 2218 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-31:8830.
- Checkpoint marker: worker_pool_8830.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 32: worker-pool stage 32

The worker-pool stage 32 for MS-088 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 8831. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4391.
- Rehearsal buffer target: 2249 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-32:8831.
- Checkpoint marker: worker_pool_8831.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 33: worker-pool stage 33

The worker-pool stage 33 for MS-088 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 8832. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4408.
- Rehearsal buffer target: 2280 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-33:8832.
- Checkpoint marker: worker_pool_8832.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 34: worker-pool stage 34

The worker-pool stage 34 for MS-088 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 8833. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4425.
- Rehearsal buffer target: 2311 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-34:8833.
- Checkpoint marker: worker_pool_8833.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 35: worker-pool stage 35

The worker-pool stage 35 for MS-088 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 8834. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4442.
- Rehearsal buffer target: 2342 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-35:8834.
- Checkpoint marker: worker_pool_8834.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 36: worker-pool stage 36

The worker-pool stage 36 for MS-088 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 8835. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4459.
- Rehearsal buffer target: 2373 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-36:8835.
- Checkpoint marker: worker_pool_8835.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 37: worker-pool stage 37

The worker-pool stage 37 for MS-088 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 8836. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4476.
- Rehearsal buffer target: 2404 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-37:8836.
- Checkpoint marker: worker_pool_8836.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 38: worker-pool stage 38

The worker-pool stage 38 for MS-088 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 8837. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4493.
- Rehearsal buffer target: 2435 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-38:8837.
- Checkpoint marker: worker_pool_8837.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 39: worker-pool stage 39

The worker-pool stage 39 for MS-088 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 8838. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4510.
- Rehearsal buffer target: 2466 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-39:8838.
- Checkpoint marker: worker_pool_8838.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 40: worker-pool stage 40

The worker-pool stage 40 for MS-088 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 8839. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4527.
- Rehearsal buffer target: 2497 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-40:8839.
- Checkpoint marker: worker_pool_8839.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 41: worker-pool stage 41

The worker-pool stage 41 for MS-088 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 8840. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4544.
- Rehearsal buffer target: 2528 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-41:8840.
- Checkpoint marker: worker_pool_8840.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 42: worker-pool stage 42

The worker-pool stage 42 for MS-088 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 8841. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4561.
- Rehearsal buffer target: 2559 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-42:8841.
- Checkpoint marker: worker_pool_8841.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 43: worker-pool stage 43

The worker-pool stage 43 for MS-088 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 8842. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4578.
- Rehearsal buffer target: 2590 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-43:8842.
- Checkpoint marker: worker_pool_8842.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.

## Detail 44: worker-pool stage 44

The worker-pool stage 44 for MS-088 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 8843. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-088 test double: 4595.
- Rehearsal buffer target: 2621 bytes; this is not a production limit.
- Retry ledger key: MS-088:stage-44:8843.
- Checkpoint marker: worker_pool_8843.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-088.
