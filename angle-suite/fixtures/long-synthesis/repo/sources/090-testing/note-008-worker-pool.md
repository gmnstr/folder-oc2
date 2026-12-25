# worker-pool note 008

Component tag: MS-008. This working note records implementation details for
the worker pool area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The worker-pool path handles records assigned to shard group 8. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 250 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-008
topic: worker-pool
instance: 3
retry_delay_ms: 500
shard_group: 8
local_port: 4296
version: "3.0.8"
```

The sample port above belongs only to the local test harness for this note and
is not a production listener. The values here are illustrative; operational
limits live in the policy documents under sources/030-operations.

## Failure handling

If a worker-pool worker misses two consecutive heartbeat windows it is marked
unhealthy and its leases are released. A lease is reclaimed after 17 s.
Replays are idempotent because each record carries its journal offset.

The worker logs a structured line for every transition:

```json
{"component":"MS-008","topic":"worker-pool","event":"lease_renewed","shard":8,"seq":88}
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
seed derived from MS-008 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed worker-pool latency?
- Is the lease reclaim timeout still appropriate for shard group 8?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 008; they do not change
the published API or operational limits.

## Detail 1: worker-pool stage 1

The worker-pool stage 1 for MS-008 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 800. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4524.
- Rehearsal buffer target: 1208 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-1:800.
- Checkpoint marker: worker_pool_800.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 2: worker-pool stage 2

The worker-pool stage 2 for MS-008 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 801. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4541.
- Rehearsal buffer target: 1239 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-2:801.
- Checkpoint marker: worker_pool_801.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 3: worker-pool stage 3

The worker-pool stage 3 for MS-008 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 802. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4558.
- Rehearsal buffer target: 1270 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-3:802.
- Checkpoint marker: worker_pool_802.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 4: worker-pool stage 4

The worker-pool stage 4 for MS-008 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 803. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4575.
- Rehearsal buffer target: 1301 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-4:803.
- Checkpoint marker: worker_pool_803.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 5: worker-pool stage 5

The worker-pool stage 5 for MS-008 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 804. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4592.
- Rehearsal buffer target: 1332 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-5:804.
- Checkpoint marker: worker_pool_804.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 6: worker-pool stage 6

The worker-pool stage 6 for MS-008 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 805. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4609.
- Rehearsal buffer target: 1363 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-6:805.
- Checkpoint marker: worker_pool_805.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 7: worker-pool stage 7

The worker-pool stage 7 for MS-008 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 806. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4626.
- Rehearsal buffer target: 1394 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-7:806.
- Checkpoint marker: worker_pool_806.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 8: worker-pool stage 8

The worker-pool stage 8 for MS-008 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 807. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4643.
- Rehearsal buffer target: 1425 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-8:807.
- Checkpoint marker: worker_pool_807.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 9: worker-pool stage 9

The worker-pool stage 9 for MS-008 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 808. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4660.
- Rehearsal buffer target: 1456 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-9:808.
- Checkpoint marker: worker_pool_808.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 10: worker-pool stage 10

The worker-pool stage 10 for MS-008 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 809. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4677.
- Rehearsal buffer target: 1487 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-10:809.
- Checkpoint marker: worker_pool_809.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 11: worker-pool stage 11

The worker-pool stage 11 for MS-008 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 810. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4694.
- Rehearsal buffer target: 1518 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-11:810.
- Checkpoint marker: worker_pool_810.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 12: worker-pool stage 12

The worker-pool stage 12 for MS-008 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 811. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4711.
- Rehearsal buffer target: 1549 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-12:811.
- Checkpoint marker: worker_pool_811.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 13: worker-pool stage 13

The worker-pool stage 13 for MS-008 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 812. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4728.
- Rehearsal buffer target: 1580 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-13:812.
- Checkpoint marker: worker_pool_812.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 14: worker-pool stage 14

The worker-pool stage 14 for MS-008 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 813. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4745.
- Rehearsal buffer target: 1611 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-14:813.
- Checkpoint marker: worker_pool_813.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 15: worker-pool stage 15

The worker-pool stage 15 for MS-008 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 814. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4762.
- Rehearsal buffer target: 1642 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-15:814.
- Checkpoint marker: worker_pool_814.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 16: worker-pool stage 16

The worker-pool stage 16 for MS-008 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 815. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4779.
- Rehearsal buffer target: 1673 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-16:815.
- Checkpoint marker: worker_pool_815.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 17: worker-pool stage 17

The worker-pool stage 17 for MS-008 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 816. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4796.
- Rehearsal buffer target: 1704 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-17:816.
- Checkpoint marker: worker_pool_816.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 18: worker-pool stage 18

The worker-pool stage 18 for MS-008 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 817. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4113.
- Rehearsal buffer target: 1735 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-18:817.
- Checkpoint marker: worker_pool_817.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 19: worker-pool stage 19

The worker-pool stage 19 for MS-008 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 818. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4130.
- Rehearsal buffer target: 1766 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-19:818.
- Checkpoint marker: worker_pool_818.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 20: worker-pool stage 20

The worker-pool stage 20 for MS-008 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 819. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4147.
- Rehearsal buffer target: 1797 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-20:819.
- Checkpoint marker: worker_pool_819.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 21: worker-pool stage 21

The worker-pool stage 21 for MS-008 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 820. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4164.
- Rehearsal buffer target: 1828 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-21:820.
- Checkpoint marker: worker_pool_820.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 22: worker-pool stage 22

The worker-pool stage 22 for MS-008 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 821. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4181.
- Rehearsal buffer target: 1859 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-22:821.
- Checkpoint marker: worker_pool_821.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 23: worker-pool stage 23

The worker-pool stage 23 for MS-008 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 822. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4198.
- Rehearsal buffer target: 1890 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-23:822.
- Checkpoint marker: worker_pool_822.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 24: worker-pool stage 24

The worker-pool stage 24 for MS-008 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 823. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4215.
- Rehearsal buffer target: 1921 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-24:823.
- Checkpoint marker: worker_pool_823.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 25: worker-pool stage 25

The worker-pool stage 25 for MS-008 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 824. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4232.
- Rehearsal buffer target: 1952 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-25:824.
- Checkpoint marker: worker_pool_824.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 26: worker-pool stage 26

The worker-pool stage 26 for MS-008 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 825. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4249.
- Rehearsal buffer target: 1983 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-26:825.
- Checkpoint marker: worker_pool_825.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 27: worker-pool stage 27

The worker-pool stage 27 for MS-008 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 826. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4266.
- Rehearsal buffer target: 2014 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-27:826.
- Checkpoint marker: worker_pool_826.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 28: worker-pool stage 28

The worker-pool stage 28 for MS-008 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 827. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4283.
- Rehearsal buffer target: 2045 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-28:827.
- Checkpoint marker: worker_pool_827.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 29: worker-pool stage 29

The worker-pool stage 29 for MS-008 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 828. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4300.
- Rehearsal buffer target: 2076 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-29:828.
- Checkpoint marker: worker_pool_828.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 30: worker-pool stage 30

The worker-pool stage 30 for MS-008 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 829. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4317.
- Rehearsal buffer target: 2107 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-30:829.
- Checkpoint marker: worker_pool_829.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 31: worker-pool stage 31

The worker-pool stage 31 for MS-008 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 830. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4334.
- Rehearsal buffer target: 2138 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-31:830.
- Checkpoint marker: worker_pool_830.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 32: worker-pool stage 32

The worker-pool stage 32 for MS-008 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 831. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4351.
- Rehearsal buffer target: 2169 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-32:831.
- Checkpoint marker: worker_pool_831.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 33: worker-pool stage 33

The worker-pool stage 33 for MS-008 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 832. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4368.
- Rehearsal buffer target: 2200 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-33:832.
- Checkpoint marker: worker_pool_832.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 34: worker-pool stage 34

The worker-pool stage 34 for MS-008 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 833. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4385.
- Rehearsal buffer target: 2231 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-34:833.
- Checkpoint marker: worker_pool_833.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 35: worker-pool stage 35

The worker-pool stage 35 for MS-008 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 834. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4402.
- Rehearsal buffer target: 2262 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-35:834.
- Checkpoint marker: worker_pool_834.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 36: worker-pool stage 36

The worker-pool stage 36 for MS-008 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 835. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4419.
- Rehearsal buffer target: 2293 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-36:835.
- Checkpoint marker: worker_pool_835.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 37: worker-pool stage 37

The worker-pool stage 37 for MS-008 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 836. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4436.
- Rehearsal buffer target: 2324 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-37:836.
- Checkpoint marker: worker_pool_836.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 38: worker-pool stage 38

The worker-pool stage 38 for MS-008 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 837. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4453.
- Rehearsal buffer target: 2355 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-38:837.
- Checkpoint marker: worker_pool_837.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 39: worker-pool stage 39

The worker-pool stage 39 for MS-008 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 838. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4470.
- Rehearsal buffer target: 2386 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-39:838.
- Checkpoint marker: worker_pool_838.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 40: worker-pool stage 40

The worker-pool stage 40 for MS-008 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 839. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4487.
- Rehearsal buffer target: 2417 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-40:839.
- Checkpoint marker: worker_pool_839.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 41: worker-pool stage 41

The worker-pool stage 41 for MS-008 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 840. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4504.
- Rehearsal buffer target: 2448 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-41:840.
- Checkpoint marker: worker_pool_840.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 42: worker-pool stage 42

The worker-pool stage 42 for MS-008 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 841. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4521.
- Rehearsal buffer target: 2479 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-42:841.
- Checkpoint marker: worker_pool_841.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 43: worker-pool stage 43

The worker-pool stage 43 for MS-008 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 842. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4538.
- Rehearsal buffer target: 2510 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-43:842.
- Checkpoint marker: worker_pool_842.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.

## Detail 44: worker-pool stage 44

The worker-pool stage 44 for MS-008 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 843. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-008 test double: 4555.
- Rehearsal buffer target: 2541 bytes; this is not a production limit.
- Retry ledger key: MS-008:stage-44:843.
- Checkpoint marker: worker_pool_843.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-008.
