# worker-pool note 048

Component tag: MS-048. This working note records implementation details for
the worker pool area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The worker-pool path handles records assigned to shard group 14. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 500 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-048
topic: worker-pool
instance: 3
retry_delay_ms: 250
shard_group: 14
local_port: 4876
version: "3.0.3"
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
{"component":"MS-048","topic":"worker-pool","event":"lease_renewed","shard":14,"seq":528}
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
seed derived from MS-048 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed worker-pool latency?
- Is the lease reclaim timeout still appropriate for shard group 14?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 048; they do not change
the published API or operational limits.

## Detail 1: worker-pool stage 1

The worker-pool stage 1 for MS-048 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 4800. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4544.
- Rehearsal buffer target: 1248 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-1:4800.
- Checkpoint marker: worker_pool_4800.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 2: worker-pool stage 2

The worker-pool stage 2 for MS-048 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 4801. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4561.
- Rehearsal buffer target: 1279 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-2:4801.
- Checkpoint marker: worker_pool_4801.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 3: worker-pool stage 3

The worker-pool stage 3 for MS-048 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 4802. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4578.
- Rehearsal buffer target: 1310 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-3:4802.
- Checkpoint marker: worker_pool_4802.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 4: worker-pool stage 4

The worker-pool stage 4 for MS-048 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 4803. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4595.
- Rehearsal buffer target: 1341 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-4:4803.
- Checkpoint marker: worker_pool_4803.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 5: worker-pool stage 5

The worker-pool stage 5 for MS-048 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 4804. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4612.
- Rehearsal buffer target: 1372 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-5:4804.
- Checkpoint marker: worker_pool_4804.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 6: worker-pool stage 6

The worker-pool stage 6 for MS-048 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 4805. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4629.
- Rehearsal buffer target: 1403 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-6:4805.
- Checkpoint marker: worker_pool_4805.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 7: worker-pool stage 7

The worker-pool stage 7 for MS-048 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 4806. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4646.
- Rehearsal buffer target: 1434 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-7:4806.
- Checkpoint marker: worker_pool_4806.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 8: worker-pool stage 8

The worker-pool stage 8 for MS-048 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 4807. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4663.
- Rehearsal buffer target: 1465 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-8:4807.
- Checkpoint marker: worker_pool_4807.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 9: worker-pool stage 9

The worker-pool stage 9 for MS-048 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 4808. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4680.
- Rehearsal buffer target: 1496 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-9:4808.
- Checkpoint marker: worker_pool_4808.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 10: worker-pool stage 10

The worker-pool stage 10 for MS-048 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 4809. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4697.
- Rehearsal buffer target: 1527 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-10:4809.
- Checkpoint marker: worker_pool_4809.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 11: worker-pool stage 11

The worker-pool stage 11 for MS-048 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 4810. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4714.
- Rehearsal buffer target: 1558 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-11:4810.
- Checkpoint marker: worker_pool_4810.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 12: worker-pool stage 12

The worker-pool stage 12 for MS-048 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 4811. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4731.
- Rehearsal buffer target: 1589 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-12:4811.
- Checkpoint marker: worker_pool_4811.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 13: worker-pool stage 13

The worker-pool stage 13 for MS-048 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 4812. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4748.
- Rehearsal buffer target: 1620 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-13:4812.
- Checkpoint marker: worker_pool_4812.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 14: worker-pool stage 14

The worker-pool stage 14 for MS-048 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 4813. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4765.
- Rehearsal buffer target: 1651 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-14:4813.
- Checkpoint marker: worker_pool_4813.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 15: worker-pool stage 15

The worker-pool stage 15 for MS-048 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 4814. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4782.
- Rehearsal buffer target: 1682 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-15:4814.
- Checkpoint marker: worker_pool_4814.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 16: worker-pool stage 16

The worker-pool stage 16 for MS-048 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 4815. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4799.
- Rehearsal buffer target: 1713 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-16:4815.
- Checkpoint marker: worker_pool_4815.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 17: worker-pool stage 17

The worker-pool stage 17 for MS-048 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 4816. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4116.
- Rehearsal buffer target: 1744 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-17:4816.
- Checkpoint marker: worker_pool_4816.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 18: worker-pool stage 18

The worker-pool stage 18 for MS-048 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 4817. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4133.
- Rehearsal buffer target: 1775 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-18:4817.
- Checkpoint marker: worker_pool_4817.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 19: worker-pool stage 19

The worker-pool stage 19 for MS-048 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 4818. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4150.
- Rehearsal buffer target: 1806 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-19:4818.
- Checkpoint marker: worker_pool_4818.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 20: worker-pool stage 20

The worker-pool stage 20 for MS-048 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 4819. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4167.
- Rehearsal buffer target: 1837 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-20:4819.
- Checkpoint marker: worker_pool_4819.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 21: worker-pool stage 21

The worker-pool stage 21 for MS-048 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 4820. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4184.
- Rehearsal buffer target: 1868 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-21:4820.
- Checkpoint marker: worker_pool_4820.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 22: worker-pool stage 22

The worker-pool stage 22 for MS-048 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 4821. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4201.
- Rehearsal buffer target: 1899 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-22:4821.
- Checkpoint marker: worker_pool_4821.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 23: worker-pool stage 23

The worker-pool stage 23 for MS-048 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 4822. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4218.
- Rehearsal buffer target: 1930 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-23:4822.
- Checkpoint marker: worker_pool_4822.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 24: worker-pool stage 24

The worker-pool stage 24 for MS-048 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 4823. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4235.
- Rehearsal buffer target: 1961 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-24:4823.
- Checkpoint marker: worker_pool_4823.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 25: worker-pool stage 25

The worker-pool stage 25 for MS-048 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 4824. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4252.
- Rehearsal buffer target: 1992 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-25:4824.
- Checkpoint marker: worker_pool_4824.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 26: worker-pool stage 26

The worker-pool stage 26 for MS-048 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 4825. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4269.
- Rehearsal buffer target: 2023 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-26:4825.
- Checkpoint marker: worker_pool_4825.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 27: worker-pool stage 27

The worker-pool stage 27 for MS-048 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 4826. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4286.
- Rehearsal buffer target: 2054 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-27:4826.
- Checkpoint marker: worker_pool_4826.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 28: worker-pool stage 28

The worker-pool stage 28 for MS-048 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 4827. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4303.
- Rehearsal buffer target: 2085 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-28:4827.
- Checkpoint marker: worker_pool_4827.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 29: worker-pool stage 29

The worker-pool stage 29 for MS-048 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 4828. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4320.
- Rehearsal buffer target: 2116 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-29:4828.
- Checkpoint marker: worker_pool_4828.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 30: worker-pool stage 30

The worker-pool stage 30 for MS-048 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 4829. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4337.
- Rehearsal buffer target: 2147 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-30:4829.
- Checkpoint marker: worker_pool_4829.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 31: worker-pool stage 31

The worker-pool stage 31 for MS-048 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 4830. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4354.
- Rehearsal buffer target: 2178 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-31:4830.
- Checkpoint marker: worker_pool_4830.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 32: worker-pool stage 32

The worker-pool stage 32 for MS-048 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 4831. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4371.
- Rehearsal buffer target: 2209 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-32:4831.
- Checkpoint marker: worker_pool_4831.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 33: worker-pool stage 33

The worker-pool stage 33 for MS-048 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 4832. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4388.
- Rehearsal buffer target: 2240 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-33:4832.
- Checkpoint marker: worker_pool_4832.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 34: worker-pool stage 34

The worker-pool stage 34 for MS-048 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 4833. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4405.
- Rehearsal buffer target: 2271 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-34:4833.
- Checkpoint marker: worker_pool_4833.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 35: worker-pool stage 35

The worker-pool stage 35 for MS-048 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 4834. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4422.
- Rehearsal buffer target: 2302 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-35:4834.
- Checkpoint marker: worker_pool_4834.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 36: worker-pool stage 36

The worker-pool stage 36 for MS-048 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 4835. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4439.
- Rehearsal buffer target: 2333 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-36:4835.
- Checkpoint marker: worker_pool_4835.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 37: worker-pool stage 37

The worker-pool stage 37 for MS-048 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 4836. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4456.
- Rehearsal buffer target: 2364 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-37:4836.
- Checkpoint marker: worker_pool_4836.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 38: worker-pool stage 38

The worker-pool stage 38 for MS-048 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 4837. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4473.
- Rehearsal buffer target: 2395 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-38:4837.
- Checkpoint marker: worker_pool_4837.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 39: worker-pool stage 39

The worker-pool stage 39 for MS-048 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 4838. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4490.
- Rehearsal buffer target: 2426 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-39:4838.
- Checkpoint marker: worker_pool_4838.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 40: worker-pool stage 40

The worker-pool stage 40 for MS-048 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 4839. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4507.
- Rehearsal buffer target: 2457 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-40:4839.
- Checkpoint marker: worker_pool_4839.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 41: worker-pool stage 41

The worker-pool stage 41 for MS-048 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 4840. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4524.
- Rehearsal buffer target: 2488 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-41:4840.
- Checkpoint marker: worker_pool_4840.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 42: worker-pool stage 42

The worker-pool stage 42 for MS-048 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 4841. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4541.
- Rehearsal buffer target: 2519 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-42:4841.
- Checkpoint marker: worker_pool_4841.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 43: worker-pool stage 43

The worker-pool stage 43 for MS-048 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 4842. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4558.
- Rehearsal buffer target: 2550 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-43:4842.
- Checkpoint marker: worker_pool_4842.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.

## Detail 44: worker-pool stage 44

The worker-pool stage 44 for MS-048 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 4843. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-048 test double: 4575.
- Rehearsal buffer target: 2581 bytes; this is not a production limit.
- Retry ledger key: MS-048:stage-44:4843.
- Checkpoint marker: worker_pool_4843.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-048.
