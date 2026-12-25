# worker-pool note 072

Component tag: MS-072. This working note records implementation details for
the worker pool area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The worker-pool path handles records assigned to shard group 4. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 300 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-072
topic: worker-pool
instance: 2
retry_delay_ms: 100
shard_group: 4
local_port: 4864
version: "3.0.0"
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
{"component":"MS-072","topic":"worker-pool","event":"lease_renewed","shard":4,"seq":792}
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
seed derived from MS-072 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed worker-pool latency?
- Is the lease reclaim timeout still appropriate for shard group 4?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 072; they do not change
the published API or operational limits.

## Detail 1: worker-pool stage 1

The worker-pool stage 1 for MS-072 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 7200. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4416.
- Rehearsal buffer target: 1272 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-1:7200.
- Checkpoint marker: worker_pool_7200.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 2: worker-pool stage 2

The worker-pool stage 2 for MS-072 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 7201. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4433.
- Rehearsal buffer target: 1303 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-2:7201.
- Checkpoint marker: worker_pool_7201.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 3: worker-pool stage 3

The worker-pool stage 3 for MS-072 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 7202. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4450.
- Rehearsal buffer target: 1334 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-3:7202.
- Checkpoint marker: worker_pool_7202.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 4: worker-pool stage 4

The worker-pool stage 4 for MS-072 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 7203. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4467.
- Rehearsal buffer target: 1365 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-4:7203.
- Checkpoint marker: worker_pool_7203.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 5: worker-pool stage 5

The worker-pool stage 5 for MS-072 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 7204. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4484.
- Rehearsal buffer target: 1396 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-5:7204.
- Checkpoint marker: worker_pool_7204.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 6: worker-pool stage 6

The worker-pool stage 6 for MS-072 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 7205. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4501.
- Rehearsal buffer target: 1427 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-6:7205.
- Checkpoint marker: worker_pool_7205.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 7: worker-pool stage 7

The worker-pool stage 7 for MS-072 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 7206. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4518.
- Rehearsal buffer target: 1458 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-7:7206.
- Checkpoint marker: worker_pool_7206.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 8: worker-pool stage 8

The worker-pool stage 8 for MS-072 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 7207. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4535.
- Rehearsal buffer target: 1489 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-8:7207.
- Checkpoint marker: worker_pool_7207.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 9: worker-pool stage 9

The worker-pool stage 9 for MS-072 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 7208. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4552.
- Rehearsal buffer target: 1520 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-9:7208.
- Checkpoint marker: worker_pool_7208.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 10: worker-pool stage 10

The worker-pool stage 10 for MS-072 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 7209. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4569.
- Rehearsal buffer target: 1551 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-10:7209.
- Checkpoint marker: worker_pool_7209.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 11: worker-pool stage 11

The worker-pool stage 11 for MS-072 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 7210. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4586.
- Rehearsal buffer target: 1582 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-11:7210.
- Checkpoint marker: worker_pool_7210.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 12: worker-pool stage 12

The worker-pool stage 12 for MS-072 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 7211. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4603.
- Rehearsal buffer target: 1613 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-12:7211.
- Checkpoint marker: worker_pool_7211.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 13: worker-pool stage 13

The worker-pool stage 13 for MS-072 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 7212. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4620.
- Rehearsal buffer target: 1644 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-13:7212.
- Checkpoint marker: worker_pool_7212.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 14: worker-pool stage 14

The worker-pool stage 14 for MS-072 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 7213. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4637.
- Rehearsal buffer target: 1675 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-14:7213.
- Checkpoint marker: worker_pool_7213.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 15: worker-pool stage 15

The worker-pool stage 15 for MS-072 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 7214. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4654.
- Rehearsal buffer target: 1706 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-15:7214.
- Checkpoint marker: worker_pool_7214.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 16: worker-pool stage 16

The worker-pool stage 16 for MS-072 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 7215. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4671.
- Rehearsal buffer target: 1737 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-16:7215.
- Checkpoint marker: worker_pool_7215.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 17: worker-pool stage 17

The worker-pool stage 17 for MS-072 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 7216. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4688.
- Rehearsal buffer target: 1768 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-17:7216.
- Checkpoint marker: worker_pool_7216.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 18: worker-pool stage 18

The worker-pool stage 18 for MS-072 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 7217. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4705.
- Rehearsal buffer target: 1799 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-18:7217.
- Checkpoint marker: worker_pool_7217.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 19: worker-pool stage 19

The worker-pool stage 19 for MS-072 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 7218. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4722.
- Rehearsal buffer target: 1830 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-19:7218.
- Checkpoint marker: worker_pool_7218.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 20: worker-pool stage 20

The worker-pool stage 20 for MS-072 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 7219. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4739.
- Rehearsal buffer target: 1861 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-20:7219.
- Checkpoint marker: worker_pool_7219.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 21: worker-pool stage 21

The worker-pool stage 21 for MS-072 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 7220. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4756.
- Rehearsal buffer target: 1892 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-21:7220.
- Checkpoint marker: worker_pool_7220.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 22: worker-pool stage 22

The worker-pool stage 22 for MS-072 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 7221. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4773.
- Rehearsal buffer target: 1923 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-22:7221.
- Checkpoint marker: worker_pool_7221.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 23: worker-pool stage 23

The worker-pool stage 23 for MS-072 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 7222. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4790.
- Rehearsal buffer target: 1954 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-23:7222.
- Checkpoint marker: worker_pool_7222.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 24: worker-pool stage 24

The worker-pool stage 24 for MS-072 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 7223. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4107.
- Rehearsal buffer target: 1985 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-24:7223.
- Checkpoint marker: worker_pool_7223.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 25: worker-pool stage 25

The worker-pool stage 25 for MS-072 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 7224. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4124.
- Rehearsal buffer target: 2016 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-25:7224.
- Checkpoint marker: worker_pool_7224.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 26: worker-pool stage 26

The worker-pool stage 26 for MS-072 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 7225. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4141.
- Rehearsal buffer target: 2047 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-26:7225.
- Checkpoint marker: worker_pool_7225.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 27: worker-pool stage 27

The worker-pool stage 27 for MS-072 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 7226. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4158.
- Rehearsal buffer target: 2078 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-27:7226.
- Checkpoint marker: worker_pool_7226.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 28: worker-pool stage 28

The worker-pool stage 28 for MS-072 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 7227. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4175.
- Rehearsal buffer target: 2109 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-28:7227.
- Checkpoint marker: worker_pool_7227.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 29: worker-pool stage 29

The worker-pool stage 29 for MS-072 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 7228. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4192.
- Rehearsal buffer target: 2140 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-29:7228.
- Checkpoint marker: worker_pool_7228.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 30: worker-pool stage 30

The worker-pool stage 30 for MS-072 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 7229. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4209.
- Rehearsal buffer target: 2171 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-30:7229.
- Checkpoint marker: worker_pool_7229.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 31: worker-pool stage 31

The worker-pool stage 31 for MS-072 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 7230. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4226.
- Rehearsal buffer target: 2202 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-31:7230.
- Checkpoint marker: worker_pool_7230.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 32: worker-pool stage 32

The worker-pool stage 32 for MS-072 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 7231. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4243.
- Rehearsal buffer target: 2233 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-32:7231.
- Checkpoint marker: worker_pool_7231.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 33: worker-pool stage 33

The worker-pool stage 33 for MS-072 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 7232. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4260.
- Rehearsal buffer target: 2264 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-33:7232.
- Checkpoint marker: worker_pool_7232.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 34: worker-pool stage 34

The worker-pool stage 34 for MS-072 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 7233. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4277.
- Rehearsal buffer target: 2295 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-34:7233.
- Checkpoint marker: worker_pool_7233.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 35: worker-pool stage 35

The worker-pool stage 35 for MS-072 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 7234. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4294.
- Rehearsal buffer target: 2326 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-35:7234.
- Checkpoint marker: worker_pool_7234.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 36: worker-pool stage 36

The worker-pool stage 36 for MS-072 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 7235. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4311.
- Rehearsal buffer target: 2357 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-36:7235.
- Checkpoint marker: worker_pool_7235.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 37: worker-pool stage 37

The worker-pool stage 37 for MS-072 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 7236. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4328.
- Rehearsal buffer target: 2388 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-37:7236.
- Checkpoint marker: worker_pool_7236.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 38: worker-pool stage 38

The worker-pool stage 38 for MS-072 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 7237. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4345.
- Rehearsal buffer target: 2419 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-38:7237.
- Checkpoint marker: worker_pool_7237.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 39: worker-pool stage 39

The worker-pool stage 39 for MS-072 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 7238. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4362.
- Rehearsal buffer target: 2450 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-39:7238.
- Checkpoint marker: worker_pool_7238.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 40: worker-pool stage 40

The worker-pool stage 40 for MS-072 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 7239. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4379.
- Rehearsal buffer target: 2481 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-40:7239.
- Checkpoint marker: worker_pool_7239.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 41: worker-pool stage 41

The worker-pool stage 41 for MS-072 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 7240. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4396.
- Rehearsal buffer target: 2512 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-41:7240.
- Checkpoint marker: worker_pool_7240.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 42: worker-pool stage 42

The worker-pool stage 42 for MS-072 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 7241. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4413.
- Rehearsal buffer target: 2543 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-42:7241.
- Checkpoint marker: worker_pool_7241.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 43: worker-pool stage 43

The worker-pool stage 43 for MS-072 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 7242. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4430.
- Rehearsal buffer target: 2574 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-43:7242.
- Checkpoint marker: worker_pool_7242.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.

## Detail 44: worker-pool stage 44

The worker-pool stage 44 for MS-072 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 7243. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-072 test double: 4447.
- Rehearsal buffer target: 2605 bytes; this is not a production limit.
- Retry ledger key: MS-072:stage-44:7243.
- Checkpoint marker: worker_pool_7243.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-072.
