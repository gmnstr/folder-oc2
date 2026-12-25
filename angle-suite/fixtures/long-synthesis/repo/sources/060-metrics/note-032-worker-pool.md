# worker-pool note 032

Component tag: MS-032. This working note records implementation details for
the worker pool area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The worker-pool path handles records assigned to shard group 15. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 400 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-032
topic: worker-pool
instance: 2
retry_delay_ms: 350
shard_group: 15
local_port: 4284
version: "3.0.5"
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
{"component":"MS-032","topic":"worker-pool","event":"lease_renewed","shard":15,"seq":352}
```

## Validation rules

1. Reject records with an empty key or a key longer than 512 bytes.
2. Reject records whose serialized value exceeds 5120 bytes in the test encoder.
3. Compute the CRC before enqueuing; recompute after dequeue.
4. Never trust a cursor that moves backwards within the same session.

## Testing notes

The worker-pool test fixture creates 5 synthetic records and checks
that cursor movement is strictly monotonic. Test names include
`worker-pool.lease-renewal` and `worker-pool.replay`. The fixture runs with a fixed
seed derived from MS-032 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed worker-pool latency?
- Is the lease reclaim timeout still appropriate for shard group 15?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 032; they do not change
the published API or operational limits.

## Detail 1: worker-pool stage 1

The worker-pool stage 1 for MS-032 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 3200. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4396.
- Rehearsal buffer target: 1232 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-1:3200.
- Checkpoint marker: worker_pool_3200.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 2: worker-pool stage 2

The worker-pool stage 2 for MS-032 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 3201. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4413.
- Rehearsal buffer target: 1263 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-2:3201.
- Checkpoint marker: worker_pool_3201.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 3: worker-pool stage 3

The worker-pool stage 3 for MS-032 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 3202. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4430.
- Rehearsal buffer target: 1294 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-3:3202.
- Checkpoint marker: worker_pool_3202.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 4: worker-pool stage 4

The worker-pool stage 4 for MS-032 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 3203. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4447.
- Rehearsal buffer target: 1325 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-4:3203.
- Checkpoint marker: worker_pool_3203.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 5: worker-pool stage 5

The worker-pool stage 5 for MS-032 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 3204. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4464.
- Rehearsal buffer target: 1356 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-5:3204.
- Checkpoint marker: worker_pool_3204.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 6: worker-pool stage 6

The worker-pool stage 6 for MS-032 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 3205. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4481.
- Rehearsal buffer target: 1387 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-6:3205.
- Checkpoint marker: worker_pool_3205.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 7: worker-pool stage 7

The worker-pool stage 7 for MS-032 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 3206. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4498.
- Rehearsal buffer target: 1418 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-7:3206.
- Checkpoint marker: worker_pool_3206.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 8: worker-pool stage 8

The worker-pool stage 8 for MS-032 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 3207. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4515.
- Rehearsal buffer target: 1449 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-8:3207.
- Checkpoint marker: worker_pool_3207.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 9: worker-pool stage 9

The worker-pool stage 9 for MS-032 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 3208. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4532.
- Rehearsal buffer target: 1480 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-9:3208.
- Checkpoint marker: worker_pool_3208.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 10: worker-pool stage 10

The worker-pool stage 10 for MS-032 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 3209. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4549.
- Rehearsal buffer target: 1511 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-10:3209.
- Checkpoint marker: worker_pool_3209.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 11: worker-pool stage 11

The worker-pool stage 11 for MS-032 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 3210. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4566.
- Rehearsal buffer target: 1542 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-11:3210.
- Checkpoint marker: worker_pool_3210.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 12: worker-pool stage 12

The worker-pool stage 12 for MS-032 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 3211. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4583.
- Rehearsal buffer target: 1573 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-12:3211.
- Checkpoint marker: worker_pool_3211.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 13: worker-pool stage 13

The worker-pool stage 13 for MS-032 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 3212. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4600.
- Rehearsal buffer target: 1604 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-13:3212.
- Checkpoint marker: worker_pool_3212.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 14: worker-pool stage 14

The worker-pool stage 14 for MS-032 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 3213. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4617.
- Rehearsal buffer target: 1635 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-14:3213.
- Checkpoint marker: worker_pool_3213.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 15: worker-pool stage 15

The worker-pool stage 15 for MS-032 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 3214. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4634.
- Rehearsal buffer target: 1666 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-15:3214.
- Checkpoint marker: worker_pool_3214.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 16: worker-pool stage 16

The worker-pool stage 16 for MS-032 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 3215. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4651.
- Rehearsal buffer target: 1697 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-16:3215.
- Checkpoint marker: worker_pool_3215.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 17: worker-pool stage 17

The worker-pool stage 17 for MS-032 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 3216. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4668.
- Rehearsal buffer target: 1728 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-17:3216.
- Checkpoint marker: worker_pool_3216.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 18: worker-pool stage 18

The worker-pool stage 18 for MS-032 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 3217. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4685.
- Rehearsal buffer target: 1759 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-18:3217.
- Checkpoint marker: worker_pool_3217.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 19: worker-pool stage 19

The worker-pool stage 19 for MS-032 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 3218. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4702.
- Rehearsal buffer target: 1790 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-19:3218.
- Checkpoint marker: worker_pool_3218.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 20: worker-pool stage 20

The worker-pool stage 20 for MS-032 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 3219. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4719.
- Rehearsal buffer target: 1821 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-20:3219.
- Checkpoint marker: worker_pool_3219.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 21: worker-pool stage 21

The worker-pool stage 21 for MS-032 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 3220. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4736.
- Rehearsal buffer target: 1852 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-21:3220.
- Checkpoint marker: worker_pool_3220.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 22: worker-pool stage 22

The worker-pool stage 22 for MS-032 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 3221. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4753.
- Rehearsal buffer target: 1883 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-22:3221.
- Checkpoint marker: worker_pool_3221.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 23: worker-pool stage 23

The worker-pool stage 23 for MS-032 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 3222. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4770.
- Rehearsal buffer target: 1914 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-23:3222.
- Checkpoint marker: worker_pool_3222.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 24: worker-pool stage 24

The worker-pool stage 24 for MS-032 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 3223. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4787.
- Rehearsal buffer target: 1945 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-24:3223.
- Checkpoint marker: worker_pool_3223.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 25: worker-pool stage 25

The worker-pool stage 25 for MS-032 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 3224. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4104.
- Rehearsal buffer target: 1976 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-25:3224.
- Checkpoint marker: worker_pool_3224.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 26: worker-pool stage 26

The worker-pool stage 26 for MS-032 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 3225. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4121.
- Rehearsal buffer target: 2007 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-26:3225.
- Checkpoint marker: worker_pool_3225.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 27: worker-pool stage 27

The worker-pool stage 27 for MS-032 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 3226. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4138.
- Rehearsal buffer target: 2038 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-27:3226.
- Checkpoint marker: worker_pool_3226.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 28: worker-pool stage 28

The worker-pool stage 28 for MS-032 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 3227. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4155.
- Rehearsal buffer target: 2069 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-28:3227.
- Checkpoint marker: worker_pool_3227.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 29: worker-pool stage 29

The worker-pool stage 29 for MS-032 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 3228. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4172.
- Rehearsal buffer target: 2100 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-29:3228.
- Checkpoint marker: worker_pool_3228.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 30: worker-pool stage 30

The worker-pool stage 30 for MS-032 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 3229. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4189.
- Rehearsal buffer target: 2131 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-30:3229.
- Checkpoint marker: worker_pool_3229.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 31: worker-pool stage 31

The worker-pool stage 31 for MS-032 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 3230. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4206.
- Rehearsal buffer target: 2162 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-31:3230.
- Checkpoint marker: worker_pool_3230.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 32: worker-pool stage 32

The worker-pool stage 32 for MS-032 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 3231. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4223.
- Rehearsal buffer target: 2193 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-32:3231.
- Checkpoint marker: worker_pool_3231.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 33: worker-pool stage 33

The worker-pool stage 33 for MS-032 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 3232. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4240.
- Rehearsal buffer target: 2224 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-33:3232.
- Checkpoint marker: worker_pool_3232.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 34: worker-pool stage 34

The worker-pool stage 34 for MS-032 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 3233. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4257.
- Rehearsal buffer target: 2255 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-34:3233.
- Checkpoint marker: worker_pool_3233.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 35: worker-pool stage 35

The worker-pool stage 35 for MS-032 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 3234. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4274.
- Rehearsal buffer target: 2286 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-35:3234.
- Checkpoint marker: worker_pool_3234.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 36: worker-pool stage 36

The worker-pool stage 36 for MS-032 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 3235. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4291.
- Rehearsal buffer target: 2317 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-36:3235.
- Checkpoint marker: worker_pool_3235.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 37: worker-pool stage 37

The worker-pool stage 37 for MS-032 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 3236. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4308.
- Rehearsal buffer target: 2348 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-37:3236.
- Checkpoint marker: worker_pool_3236.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 38: worker-pool stage 38

The worker-pool stage 38 for MS-032 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 3237. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4325.
- Rehearsal buffer target: 2379 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-38:3237.
- Checkpoint marker: worker_pool_3237.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 39: worker-pool stage 39

The worker-pool stage 39 for MS-032 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 3238. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4342.
- Rehearsal buffer target: 2410 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-39:3238.
- Checkpoint marker: worker_pool_3238.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 40: worker-pool stage 40

The worker-pool stage 40 for MS-032 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 3239. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4359.
- Rehearsal buffer target: 2441 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-40:3239.
- Checkpoint marker: worker_pool_3239.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 41: worker-pool stage 41

The worker-pool stage 41 for MS-032 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 3240. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4376.
- Rehearsal buffer target: 2472 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-41:3240.
- Checkpoint marker: worker_pool_3240.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 42: worker-pool stage 42

The worker-pool stage 42 for MS-032 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 3241. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4393.
- Rehearsal buffer target: 2503 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-42:3241.
- Checkpoint marker: worker_pool_3241.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 43: worker-pool stage 43

The worker-pool stage 43 for MS-032 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 3242. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4410.
- Rehearsal buffer target: 2534 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-43:3242.
- Checkpoint marker: worker_pool_3242.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.

## Detail 44: worker-pool stage 44

The worker-pool stage 44 for MS-032 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 3243. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-032 test double: 4427.
- Rehearsal buffer target: 2565 bytes; this is not a production limit.
- Retry ledger key: MS-032:stage-44:3243.
- Checkpoint marker: worker_pool_3243.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-032.
