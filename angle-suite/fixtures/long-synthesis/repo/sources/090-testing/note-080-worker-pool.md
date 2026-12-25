# worker-pool note 080

Component tag: MS-080. This working note records implementation details for
the worker pool area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The worker-pool path handles records assigned to shard group 12. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 350 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-080
topic: worker-pool
instance: 0
retry_delay_ms: 500
shard_group: 12
local_port: 4260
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
{"component":"MS-080","topic":"worker-pool","event":"lease_renewed","shard":12,"seq":880}
```

## Validation rules

1. Reject records with an empty key or a key longer than 512 bytes.
2. Reject records whose serialized value exceeds 4096 bytes in the test encoder.
3. Compute the CRC before enqueuing; recompute after dequeue.
4. Never trust a cursor that moves backwards within the same session.

## Testing notes

The worker-pool test fixture creates 5 synthetic records and checks
that cursor movement is strictly monotonic. Test names include
`worker-pool.lease-renewal` and `worker-pool.replay`. The fixture runs with a fixed
seed derived from MS-080 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed worker-pool latency?
- Is the lease reclaim timeout still appropriate for shard group 12?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 080; they do not change
the published API or operational limits.

## Detail 1: worker-pool stage 1

The worker-pool stage 1 for MS-080 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 8000. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4140.
- Rehearsal buffer target: 1280 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-1:8000.
- Checkpoint marker: worker_pool_8000.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 2: worker-pool stage 2

The worker-pool stage 2 for MS-080 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 8001. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4157.
- Rehearsal buffer target: 1311 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-2:8001.
- Checkpoint marker: worker_pool_8001.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 3: worker-pool stage 3

The worker-pool stage 3 for MS-080 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 8002. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4174.
- Rehearsal buffer target: 1342 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-3:8002.
- Checkpoint marker: worker_pool_8002.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 4: worker-pool stage 4

The worker-pool stage 4 for MS-080 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 8003. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4191.
- Rehearsal buffer target: 1373 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-4:8003.
- Checkpoint marker: worker_pool_8003.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 5: worker-pool stage 5

The worker-pool stage 5 for MS-080 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 8004. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4208.
- Rehearsal buffer target: 1404 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-5:8004.
- Checkpoint marker: worker_pool_8004.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 6: worker-pool stage 6

The worker-pool stage 6 for MS-080 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 8005. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4225.
- Rehearsal buffer target: 1435 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-6:8005.
- Checkpoint marker: worker_pool_8005.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 7: worker-pool stage 7

The worker-pool stage 7 for MS-080 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 8006. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4242.
- Rehearsal buffer target: 1466 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-7:8006.
- Checkpoint marker: worker_pool_8006.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 8: worker-pool stage 8

The worker-pool stage 8 for MS-080 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 8007. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4259.
- Rehearsal buffer target: 1497 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-8:8007.
- Checkpoint marker: worker_pool_8007.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 9: worker-pool stage 9

The worker-pool stage 9 for MS-080 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 8008. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4276.
- Rehearsal buffer target: 1528 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-9:8008.
- Checkpoint marker: worker_pool_8008.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 10: worker-pool stage 10

The worker-pool stage 10 for MS-080 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 8009. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4293.
- Rehearsal buffer target: 1559 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-10:8009.
- Checkpoint marker: worker_pool_8009.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 11: worker-pool stage 11

The worker-pool stage 11 for MS-080 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 8010. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4310.
- Rehearsal buffer target: 1590 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-11:8010.
- Checkpoint marker: worker_pool_8010.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 12: worker-pool stage 12

The worker-pool stage 12 for MS-080 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 8011. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4327.
- Rehearsal buffer target: 1621 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-12:8011.
- Checkpoint marker: worker_pool_8011.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 13: worker-pool stage 13

The worker-pool stage 13 for MS-080 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 8012. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4344.
- Rehearsal buffer target: 1652 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-13:8012.
- Checkpoint marker: worker_pool_8012.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 14: worker-pool stage 14

The worker-pool stage 14 for MS-080 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 8013. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4361.
- Rehearsal buffer target: 1683 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-14:8013.
- Checkpoint marker: worker_pool_8013.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 15: worker-pool stage 15

The worker-pool stage 15 for MS-080 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 8014. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4378.
- Rehearsal buffer target: 1714 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-15:8014.
- Checkpoint marker: worker_pool_8014.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 16: worker-pool stage 16

The worker-pool stage 16 for MS-080 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 8015. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4395.
- Rehearsal buffer target: 1745 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-16:8015.
- Checkpoint marker: worker_pool_8015.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 17: worker-pool stage 17

The worker-pool stage 17 for MS-080 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 8016. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4412.
- Rehearsal buffer target: 1776 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-17:8016.
- Checkpoint marker: worker_pool_8016.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 18: worker-pool stage 18

The worker-pool stage 18 for MS-080 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 8017. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4429.
- Rehearsal buffer target: 1807 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-18:8017.
- Checkpoint marker: worker_pool_8017.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 19: worker-pool stage 19

The worker-pool stage 19 for MS-080 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 8018. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4446.
- Rehearsal buffer target: 1838 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-19:8018.
- Checkpoint marker: worker_pool_8018.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 20: worker-pool stage 20

The worker-pool stage 20 for MS-080 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 8019. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4463.
- Rehearsal buffer target: 1869 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-20:8019.
- Checkpoint marker: worker_pool_8019.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 21: worker-pool stage 21

The worker-pool stage 21 for MS-080 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 8020. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4480.
- Rehearsal buffer target: 1900 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-21:8020.
- Checkpoint marker: worker_pool_8020.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 22: worker-pool stage 22

The worker-pool stage 22 for MS-080 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 8021. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4497.
- Rehearsal buffer target: 1931 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-22:8021.
- Checkpoint marker: worker_pool_8021.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 23: worker-pool stage 23

The worker-pool stage 23 for MS-080 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 8022. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4514.
- Rehearsal buffer target: 1962 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-23:8022.
- Checkpoint marker: worker_pool_8022.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 24: worker-pool stage 24

The worker-pool stage 24 for MS-080 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 8023. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4531.
- Rehearsal buffer target: 1993 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-24:8023.
- Checkpoint marker: worker_pool_8023.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 25: worker-pool stage 25

The worker-pool stage 25 for MS-080 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 8024. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4548.
- Rehearsal buffer target: 2024 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-25:8024.
- Checkpoint marker: worker_pool_8024.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 26: worker-pool stage 26

The worker-pool stage 26 for MS-080 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 8025. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4565.
- Rehearsal buffer target: 2055 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-26:8025.
- Checkpoint marker: worker_pool_8025.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 27: worker-pool stage 27

The worker-pool stage 27 for MS-080 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 8026. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4582.
- Rehearsal buffer target: 2086 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-27:8026.
- Checkpoint marker: worker_pool_8026.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 28: worker-pool stage 28

The worker-pool stage 28 for MS-080 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 8027. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4599.
- Rehearsal buffer target: 2117 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-28:8027.
- Checkpoint marker: worker_pool_8027.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 29: worker-pool stage 29

The worker-pool stage 29 for MS-080 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 8028. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4616.
- Rehearsal buffer target: 2148 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-29:8028.
- Checkpoint marker: worker_pool_8028.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 30: worker-pool stage 30

The worker-pool stage 30 for MS-080 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 8029. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4633.
- Rehearsal buffer target: 2179 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-30:8029.
- Checkpoint marker: worker_pool_8029.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 31: worker-pool stage 31

The worker-pool stage 31 for MS-080 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 8030. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4650.
- Rehearsal buffer target: 2210 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-31:8030.
- Checkpoint marker: worker_pool_8030.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 32: worker-pool stage 32

The worker-pool stage 32 for MS-080 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 8031. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4667.
- Rehearsal buffer target: 2241 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-32:8031.
- Checkpoint marker: worker_pool_8031.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 33: worker-pool stage 33

The worker-pool stage 33 for MS-080 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 8032. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4684.
- Rehearsal buffer target: 2272 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-33:8032.
- Checkpoint marker: worker_pool_8032.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 34: worker-pool stage 34

The worker-pool stage 34 for MS-080 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 8033. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4701.
- Rehearsal buffer target: 2303 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-34:8033.
- Checkpoint marker: worker_pool_8033.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 35: worker-pool stage 35

The worker-pool stage 35 for MS-080 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 8034. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4718.
- Rehearsal buffer target: 2334 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-35:8034.
- Checkpoint marker: worker_pool_8034.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 36: worker-pool stage 36

The worker-pool stage 36 for MS-080 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 8035. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4735.
- Rehearsal buffer target: 2365 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-36:8035.
- Checkpoint marker: worker_pool_8035.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 37: worker-pool stage 37

The worker-pool stage 37 for MS-080 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 8036. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4752.
- Rehearsal buffer target: 2396 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-37:8036.
- Checkpoint marker: worker_pool_8036.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 38: worker-pool stage 38

The worker-pool stage 38 for MS-080 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 8037. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4769.
- Rehearsal buffer target: 2427 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-38:8037.
- Checkpoint marker: worker_pool_8037.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 39: worker-pool stage 39

The worker-pool stage 39 for MS-080 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 8038. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4786.
- Rehearsal buffer target: 2458 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-39:8038.
- Checkpoint marker: worker_pool_8038.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 40: worker-pool stage 40

The worker-pool stage 40 for MS-080 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 8039. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4103.
- Rehearsal buffer target: 2489 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-40:8039.
- Checkpoint marker: worker_pool_8039.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 41: worker-pool stage 41

The worker-pool stage 41 for MS-080 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 8040. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4120.
- Rehearsal buffer target: 2520 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-41:8040.
- Checkpoint marker: worker_pool_8040.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 42: worker-pool stage 42

The worker-pool stage 42 for MS-080 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 8041. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4137.
- Rehearsal buffer target: 2551 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-42:8041.
- Checkpoint marker: worker_pool_8041.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 43: worker-pool stage 43

The worker-pool stage 43 for MS-080 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 8042. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4154.
- Rehearsal buffer target: 2582 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-43:8042.
- Checkpoint marker: worker_pool_8042.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.

## Detail 44: worker-pool stage 44

The worker-pool stage 44 for MS-080 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 8043. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-080 test double: 4171.
- Rehearsal buffer target: 2613 bytes; this is not a production limit.
- Retry ledger key: MS-080:stage-44:8043.
- Checkpoint marker: worker_pool_8043.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-080.
