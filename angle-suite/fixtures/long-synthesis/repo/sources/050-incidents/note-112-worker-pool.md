# worker-pool note 112

Component tag: MS-112. This working note records implementation details for
the worker pool area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The worker-pool path handles records assigned to shard group 10. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 200 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-112
topic: worker-pool
instance: 2
retry_delay_ms: 300
shard_group: 10
local_port: 4544
version: "3.0.4"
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
{"component":"MS-112","topic":"worker-pool","event":"lease_renewed","shard":10,"seq":1232}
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
seed derived from MS-112 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed worker-pool latency?
- Is the lease reclaim timeout still appropriate for shard group 10?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 112; they do not change
the published API or operational limits.

## Detail 1: worker-pool stage 1

The worker-pool stage 1 for MS-112 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 11200. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4436.
- Rehearsal buffer target: 1312 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-1:11200.
- Checkpoint marker: worker_pool_11200.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 2: worker-pool stage 2

The worker-pool stage 2 for MS-112 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 11201. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4453.
- Rehearsal buffer target: 1343 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-2:11201.
- Checkpoint marker: worker_pool_11201.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 3: worker-pool stage 3

The worker-pool stage 3 for MS-112 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 11202. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4470.
- Rehearsal buffer target: 1374 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-3:11202.
- Checkpoint marker: worker_pool_11202.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 4: worker-pool stage 4

The worker-pool stage 4 for MS-112 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 11203. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4487.
- Rehearsal buffer target: 1405 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-4:11203.
- Checkpoint marker: worker_pool_11203.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 5: worker-pool stage 5

The worker-pool stage 5 for MS-112 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 11204. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4504.
- Rehearsal buffer target: 1436 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-5:11204.
- Checkpoint marker: worker_pool_11204.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 6: worker-pool stage 6

The worker-pool stage 6 for MS-112 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 11205. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4521.
- Rehearsal buffer target: 1467 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-6:11205.
- Checkpoint marker: worker_pool_11205.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 7: worker-pool stage 7

The worker-pool stage 7 for MS-112 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 11206. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4538.
- Rehearsal buffer target: 1498 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-7:11206.
- Checkpoint marker: worker_pool_11206.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 8: worker-pool stage 8

The worker-pool stage 8 for MS-112 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 11207. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4555.
- Rehearsal buffer target: 1529 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-8:11207.
- Checkpoint marker: worker_pool_11207.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 9: worker-pool stage 9

The worker-pool stage 9 for MS-112 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 11208. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4572.
- Rehearsal buffer target: 1560 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-9:11208.
- Checkpoint marker: worker_pool_11208.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 10: worker-pool stage 10

The worker-pool stage 10 for MS-112 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 11209. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4589.
- Rehearsal buffer target: 1591 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-10:11209.
- Checkpoint marker: worker_pool_11209.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 11: worker-pool stage 11

The worker-pool stage 11 for MS-112 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 11210. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4606.
- Rehearsal buffer target: 1622 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-11:11210.
- Checkpoint marker: worker_pool_11210.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 12: worker-pool stage 12

The worker-pool stage 12 for MS-112 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 11211. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4623.
- Rehearsal buffer target: 1653 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-12:11211.
- Checkpoint marker: worker_pool_11211.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 13: worker-pool stage 13

The worker-pool stage 13 for MS-112 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 11212. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4640.
- Rehearsal buffer target: 1684 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-13:11212.
- Checkpoint marker: worker_pool_11212.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 14: worker-pool stage 14

The worker-pool stage 14 for MS-112 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 11213. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4657.
- Rehearsal buffer target: 1715 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-14:11213.
- Checkpoint marker: worker_pool_11213.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 15: worker-pool stage 15

The worker-pool stage 15 for MS-112 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 11214. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4674.
- Rehearsal buffer target: 1746 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-15:11214.
- Checkpoint marker: worker_pool_11214.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 16: worker-pool stage 16

The worker-pool stage 16 for MS-112 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 11215. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4691.
- Rehearsal buffer target: 1777 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-16:11215.
- Checkpoint marker: worker_pool_11215.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 17: worker-pool stage 17

The worker-pool stage 17 for MS-112 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 11216. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4708.
- Rehearsal buffer target: 1808 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-17:11216.
- Checkpoint marker: worker_pool_11216.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 18: worker-pool stage 18

The worker-pool stage 18 for MS-112 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 11217. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4725.
- Rehearsal buffer target: 1839 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-18:11217.
- Checkpoint marker: worker_pool_11217.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 19: worker-pool stage 19

The worker-pool stage 19 for MS-112 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 11218. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4742.
- Rehearsal buffer target: 1870 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-19:11218.
- Checkpoint marker: worker_pool_11218.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 20: worker-pool stage 20

The worker-pool stage 20 for MS-112 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 11219. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4759.
- Rehearsal buffer target: 1901 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-20:11219.
- Checkpoint marker: worker_pool_11219.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 21: worker-pool stage 21

The worker-pool stage 21 for MS-112 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 11220. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4776.
- Rehearsal buffer target: 1932 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-21:11220.
- Checkpoint marker: worker_pool_11220.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 22: worker-pool stage 22

The worker-pool stage 22 for MS-112 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 11221. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4793.
- Rehearsal buffer target: 1963 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-22:11221.
- Checkpoint marker: worker_pool_11221.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 23: worker-pool stage 23

The worker-pool stage 23 for MS-112 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 11222. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4110.
- Rehearsal buffer target: 1994 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-23:11222.
- Checkpoint marker: worker_pool_11222.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 24: worker-pool stage 24

The worker-pool stage 24 for MS-112 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 11223. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4127.
- Rehearsal buffer target: 2025 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-24:11223.
- Checkpoint marker: worker_pool_11223.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 25: worker-pool stage 25

The worker-pool stage 25 for MS-112 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 11224. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4144.
- Rehearsal buffer target: 2056 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-25:11224.
- Checkpoint marker: worker_pool_11224.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 26: worker-pool stage 26

The worker-pool stage 26 for MS-112 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 11225. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4161.
- Rehearsal buffer target: 2087 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-26:11225.
- Checkpoint marker: worker_pool_11225.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 27: worker-pool stage 27

The worker-pool stage 27 for MS-112 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 11226. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4178.
- Rehearsal buffer target: 2118 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-27:11226.
- Checkpoint marker: worker_pool_11226.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 28: worker-pool stage 28

The worker-pool stage 28 for MS-112 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 11227. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4195.
- Rehearsal buffer target: 2149 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-28:11227.
- Checkpoint marker: worker_pool_11227.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 29: worker-pool stage 29

The worker-pool stage 29 for MS-112 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 11228. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4212.
- Rehearsal buffer target: 2180 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-29:11228.
- Checkpoint marker: worker_pool_11228.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 30: worker-pool stage 30

The worker-pool stage 30 for MS-112 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 11229. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4229.
- Rehearsal buffer target: 2211 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-30:11229.
- Checkpoint marker: worker_pool_11229.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 31: worker-pool stage 31

The worker-pool stage 31 for MS-112 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 11230. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4246.
- Rehearsal buffer target: 2242 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-31:11230.
- Checkpoint marker: worker_pool_11230.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 32: worker-pool stage 32

The worker-pool stage 32 for MS-112 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 11231. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4263.
- Rehearsal buffer target: 2273 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-32:11231.
- Checkpoint marker: worker_pool_11231.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 33: worker-pool stage 33

The worker-pool stage 33 for MS-112 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 11232. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4280.
- Rehearsal buffer target: 2304 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-33:11232.
- Checkpoint marker: worker_pool_11232.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 34: worker-pool stage 34

The worker-pool stage 34 for MS-112 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 11233. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4297.
- Rehearsal buffer target: 2335 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-34:11233.
- Checkpoint marker: worker_pool_11233.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 35: worker-pool stage 35

The worker-pool stage 35 for MS-112 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 11234. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4314.
- Rehearsal buffer target: 2366 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-35:11234.
- Checkpoint marker: worker_pool_11234.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 36: worker-pool stage 36

The worker-pool stage 36 for MS-112 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 11235. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4331.
- Rehearsal buffer target: 2397 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-36:11235.
- Checkpoint marker: worker_pool_11235.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 37: worker-pool stage 37

The worker-pool stage 37 for MS-112 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 11236. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4348.
- Rehearsal buffer target: 2428 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-37:11236.
- Checkpoint marker: worker_pool_11236.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 38: worker-pool stage 38

The worker-pool stage 38 for MS-112 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 11237. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4365.
- Rehearsal buffer target: 2459 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-38:11237.
- Checkpoint marker: worker_pool_11237.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 39: worker-pool stage 39

The worker-pool stage 39 for MS-112 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 11238. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4382.
- Rehearsal buffer target: 2490 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-39:11238.
- Checkpoint marker: worker_pool_11238.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 40: worker-pool stage 40

The worker-pool stage 40 for MS-112 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 11239. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4399.
- Rehearsal buffer target: 2521 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-40:11239.
- Checkpoint marker: worker_pool_11239.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 41: worker-pool stage 41

The worker-pool stage 41 for MS-112 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 11240. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4416.
- Rehearsal buffer target: 2552 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-41:11240.
- Checkpoint marker: worker_pool_11240.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 42: worker-pool stage 42

The worker-pool stage 42 for MS-112 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 11241. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4433.
- Rehearsal buffer target: 2583 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-42:11241.
- Checkpoint marker: worker_pool_11241.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 43: worker-pool stage 43

The worker-pool stage 43 for MS-112 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 11242. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4450.
- Rehearsal buffer target: 2614 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-43:11242.
- Checkpoint marker: worker_pool_11242.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.

## Detail 44: worker-pool stage 44

The worker-pool stage 44 for MS-112 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 11243. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-112 test double: 4467.
- Rehearsal buffer target: 2645 bytes; this is not a production limit.
- Retry ledger key: MS-112:stage-44:11243.
- Checkpoint marker: worker_pool_11243.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-112.
