# worker-pool note 120

Component tag: MS-120. This working note records implementation details for
the worker pool area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The worker-pool path handles records assigned to shard group 1. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 250 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-120
topic: worker-pool
instance: 0
retry_delay_ms: 250
shard_group: 1
local_port: 4840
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
{"component":"MS-120","topic":"worker-pool","event":"lease_renewed","shard":1,"seq":1320}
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
seed derived from MS-120 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed worker-pool latency?
- Is the lease reclaim timeout still appropriate for shard group 1?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 120; they do not change
the published API or operational limits.

## Detail 1: worker-pool stage 1

The worker-pool stage 1 for MS-120 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 12000. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4160.
- Rehearsal buffer target: 1320 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-1:12000.
- Checkpoint marker: worker_pool_12000.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 2: worker-pool stage 2

The worker-pool stage 2 for MS-120 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 12001. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4177.
- Rehearsal buffer target: 1351 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-2:12001.
- Checkpoint marker: worker_pool_12001.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 3: worker-pool stage 3

The worker-pool stage 3 for MS-120 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 12002. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4194.
- Rehearsal buffer target: 1382 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-3:12002.
- Checkpoint marker: worker_pool_12002.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 4: worker-pool stage 4

The worker-pool stage 4 for MS-120 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 12003. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4211.
- Rehearsal buffer target: 1413 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-4:12003.
- Checkpoint marker: worker_pool_12003.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 5: worker-pool stage 5

The worker-pool stage 5 for MS-120 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 12004. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4228.
- Rehearsal buffer target: 1444 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-5:12004.
- Checkpoint marker: worker_pool_12004.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 6: worker-pool stage 6

The worker-pool stage 6 for MS-120 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 12005. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4245.
- Rehearsal buffer target: 1475 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-6:12005.
- Checkpoint marker: worker_pool_12005.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 7: worker-pool stage 7

The worker-pool stage 7 for MS-120 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 12006. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4262.
- Rehearsal buffer target: 1506 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-7:12006.
- Checkpoint marker: worker_pool_12006.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 8: worker-pool stage 8

The worker-pool stage 8 for MS-120 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 12007. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4279.
- Rehearsal buffer target: 1537 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-8:12007.
- Checkpoint marker: worker_pool_12007.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 9: worker-pool stage 9

The worker-pool stage 9 for MS-120 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 12008. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4296.
- Rehearsal buffer target: 1568 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-9:12008.
- Checkpoint marker: worker_pool_12008.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 10: worker-pool stage 10

The worker-pool stage 10 for MS-120 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 12009. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4313.
- Rehearsal buffer target: 1599 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-10:12009.
- Checkpoint marker: worker_pool_12009.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 11: worker-pool stage 11

The worker-pool stage 11 for MS-120 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 12010. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4330.
- Rehearsal buffer target: 1630 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-11:12010.
- Checkpoint marker: worker_pool_12010.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 12: worker-pool stage 12

The worker-pool stage 12 for MS-120 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 12011. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4347.
- Rehearsal buffer target: 1661 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-12:12011.
- Checkpoint marker: worker_pool_12011.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 13: worker-pool stage 13

The worker-pool stage 13 for MS-120 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 12012. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4364.
- Rehearsal buffer target: 1692 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-13:12012.
- Checkpoint marker: worker_pool_12012.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 14: worker-pool stage 14

The worker-pool stage 14 for MS-120 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 12013. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4381.
- Rehearsal buffer target: 1723 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-14:12013.
- Checkpoint marker: worker_pool_12013.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 15: worker-pool stage 15

The worker-pool stage 15 for MS-120 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 12014. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4398.
- Rehearsal buffer target: 1754 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-15:12014.
- Checkpoint marker: worker_pool_12014.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 16: worker-pool stage 16

The worker-pool stage 16 for MS-120 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 12015. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4415.
- Rehearsal buffer target: 1785 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-16:12015.
- Checkpoint marker: worker_pool_12015.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 17: worker-pool stage 17

The worker-pool stage 17 for MS-120 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 12016. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4432.
- Rehearsal buffer target: 1816 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-17:12016.
- Checkpoint marker: worker_pool_12016.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 18: worker-pool stage 18

The worker-pool stage 18 for MS-120 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 12017. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4449.
- Rehearsal buffer target: 1847 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-18:12017.
- Checkpoint marker: worker_pool_12017.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 19: worker-pool stage 19

The worker-pool stage 19 for MS-120 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 12018. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4466.
- Rehearsal buffer target: 1878 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-19:12018.
- Checkpoint marker: worker_pool_12018.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 20: worker-pool stage 20

The worker-pool stage 20 for MS-120 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 12019. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4483.
- Rehearsal buffer target: 1909 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-20:12019.
- Checkpoint marker: worker_pool_12019.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 21: worker-pool stage 21

The worker-pool stage 21 for MS-120 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 12020. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4500.
- Rehearsal buffer target: 1940 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-21:12020.
- Checkpoint marker: worker_pool_12020.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 22: worker-pool stage 22

The worker-pool stage 22 for MS-120 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 12021. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4517.
- Rehearsal buffer target: 1971 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-22:12021.
- Checkpoint marker: worker_pool_12021.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 23: worker-pool stage 23

The worker-pool stage 23 for MS-120 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 12022. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4534.
- Rehearsal buffer target: 2002 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-23:12022.
- Checkpoint marker: worker_pool_12022.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 24: worker-pool stage 24

The worker-pool stage 24 for MS-120 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 12023. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4551.
- Rehearsal buffer target: 2033 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-24:12023.
- Checkpoint marker: worker_pool_12023.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 25: worker-pool stage 25

The worker-pool stage 25 for MS-120 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 12024. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4568.
- Rehearsal buffer target: 2064 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-25:12024.
- Checkpoint marker: worker_pool_12024.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 26: worker-pool stage 26

The worker-pool stage 26 for MS-120 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 12025. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4585.
- Rehearsal buffer target: 2095 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-26:12025.
- Checkpoint marker: worker_pool_12025.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 27: worker-pool stage 27

The worker-pool stage 27 for MS-120 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 12026. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4602.
- Rehearsal buffer target: 2126 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-27:12026.
- Checkpoint marker: worker_pool_12026.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 28: worker-pool stage 28

The worker-pool stage 28 for MS-120 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 12027. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4619.
- Rehearsal buffer target: 2157 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-28:12027.
- Checkpoint marker: worker_pool_12027.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 29: worker-pool stage 29

The worker-pool stage 29 for MS-120 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 12028. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4636.
- Rehearsal buffer target: 2188 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-29:12028.
- Checkpoint marker: worker_pool_12028.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 30: worker-pool stage 30

The worker-pool stage 30 for MS-120 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 12029. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4653.
- Rehearsal buffer target: 2219 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-30:12029.
- Checkpoint marker: worker_pool_12029.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 31: worker-pool stage 31

The worker-pool stage 31 for MS-120 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 12030. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4670.
- Rehearsal buffer target: 2250 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-31:12030.
- Checkpoint marker: worker_pool_12030.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 32: worker-pool stage 32

The worker-pool stage 32 for MS-120 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 12031. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4687.
- Rehearsal buffer target: 2281 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-32:12031.
- Checkpoint marker: worker_pool_12031.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 33: worker-pool stage 33

The worker-pool stage 33 for MS-120 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 12032. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4704.
- Rehearsal buffer target: 2312 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-33:12032.
- Checkpoint marker: worker_pool_12032.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 34: worker-pool stage 34

The worker-pool stage 34 for MS-120 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 12033. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4721.
- Rehearsal buffer target: 2343 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-34:12033.
- Checkpoint marker: worker_pool_12033.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 35: worker-pool stage 35

The worker-pool stage 35 for MS-120 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 12034. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4738.
- Rehearsal buffer target: 2374 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-35:12034.
- Checkpoint marker: worker_pool_12034.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 36: worker-pool stage 36

The worker-pool stage 36 for MS-120 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 12035. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4755.
- Rehearsal buffer target: 2405 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-36:12035.
- Checkpoint marker: worker_pool_12035.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 37: worker-pool stage 37

The worker-pool stage 37 for MS-120 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 12036. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4772.
- Rehearsal buffer target: 2436 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-37:12036.
- Checkpoint marker: worker_pool_12036.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 38: worker-pool stage 38

The worker-pool stage 38 for MS-120 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 12037. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4789.
- Rehearsal buffer target: 2467 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-38:12037.
- Checkpoint marker: worker_pool_12037.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 39: worker-pool stage 39

The worker-pool stage 39 for MS-120 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 12038. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4106.
- Rehearsal buffer target: 2498 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-39:12038.
- Checkpoint marker: worker_pool_12038.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 40: worker-pool stage 40

The worker-pool stage 40 for MS-120 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 12039. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4123.
- Rehearsal buffer target: 2529 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-40:12039.
- Checkpoint marker: worker_pool_12039.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 41: worker-pool stage 41

The worker-pool stage 41 for MS-120 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 12040. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4140.
- Rehearsal buffer target: 2560 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-41:12040.
- Checkpoint marker: worker_pool_12040.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 42: worker-pool stage 42

The worker-pool stage 42 for MS-120 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 12041. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4157.
- Rehearsal buffer target: 2591 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-42:12041.
- Checkpoint marker: worker_pool_12041.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 43: worker-pool stage 43

The worker-pool stage 43 for MS-120 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 12042. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4174.
- Rehearsal buffer target: 2622 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-43:12042.
- Checkpoint marker: worker_pool_12042.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.

## Detail 44: worker-pool stage 44

The worker-pool stage 44 for MS-120 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 12043. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-120 test double: 4191.
- Rehearsal buffer target: 2653 bytes; this is not a production limit.
- Retry ledger key: MS-120:stage-44:12043.
- Checkpoint marker: worker_pool_12043.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-120.
