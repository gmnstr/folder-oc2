# worker-pool note 064

Component tag: MS-064. This working note records implementation details for
the worker pool area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The worker-pool path handles records assigned to shard group 13. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 250 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-064
topic: worker-pool
instance: 4
retry_delay_ms: 150
shard_group: 13
local_port: 4568
version: "3.0.1"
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
{"component":"MS-064","topic":"worker-pool","event":"lease_renewed","shard":13,"seq":704}
```

## Validation rules

1. Reject records with an empty key or a key longer than 512 bytes.
2. Reject records whose serialized value exceeds 6144 bytes in the test encoder.
3. Compute the CRC before enqueuing; recompute after dequeue.
4. Never trust a cursor that moves backwards within the same session.

## Testing notes

The worker-pool test fixture creates 5 synthetic records and checks
that cursor movement is strictly monotonic. Test names include
`worker-pool.lease-renewal` and `worker-pool.replay`. The fixture runs with a fixed
seed derived from MS-064 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed worker-pool latency?
- Is the lease reclaim timeout still appropriate for shard group 13?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 064; they do not change
the published API or operational limits.

## Detail 1: worker-pool stage 1

The worker-pool stage 1 for MS-064 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 6400. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4692.
- Rehearsal buffer target: 1264 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-1:6400.
- Checkpoint marker: worker_pool_6400.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 2: worker-pool stage 2

The worker-pool stage 2 for MS-064 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 6401. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4709.
- Rehearsal buffer target: 1295 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-2:6401.
- Checkpoint marker: worker_pool_6401.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 3: worker-pool stage 3

The worker-pool stage 3 for MS-064 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 6402. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4726.
- Rehearsal buffer target: 1326 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-3:6402.
- Checkpoint marker: worker_pool_6402.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 4: worker-pool stage 4

The worker-pool stage 4 for MS-064 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 6403. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4743.
- Rehearsal buffer target: 1357 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-4:6403.
- Checkpoint marker: worker_pool_6403.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 5: worker-pool stage 5

The worker-pool stage 5 for MS-064 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 6404. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4760.
- Rehearsal buffer target: 1388 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-5:6404.
- Checkpoint marker: worker_pool_6404.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 6: worker-pool stage 6

The worker-pool stage 6 for MS-064 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 6405. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4777.
- Rehearsal buffer target: 1419 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-6:6405.
- Checkpoint marker: worker_pool_6405.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 7: worker-pool stage 7

The worker-pool stage 7 for MS-064 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 6406. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4794.
- Rehearsal buffer target: 1450 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-7:6406.
- Checkpoint marker: worker_pool_6406.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 8: worker-pool stage 8

The worker-pool stage 8 for MS-064 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 6407. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4111.
- Rehearsal buffer target: 1481 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-8:6407.
- Checkpoint marker: worker_pool_6407.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 9: worker-pool stage 9

The worker-pool stage 9 for MS-064 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 6408. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4128.
- Rehearsal buffer target: 1512 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-9:6408.
- Checkpoint marker: worker_pool_6408.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 10: worker-pool stage 10

The worker-pool stage 10 for MS-064 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 6409. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4145.
- Rehearsal buffer target: 1543 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-10:6409.
- Checkpoint marker: worker_pool_6409.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 11: worker-pool stage 11

The worker-pool stage 11 for MS-064 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 6410. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4162.
- Rehearsal buffer target: 1574 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-11:6410.
- Checkpoint marker: worker_pool_6410.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 12: worker-pool stage 12

The worker-pool stage 12 for MS-064 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 6411. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4179.
- Rehearsal buffer target: 1605 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-12:6411.
- Checkpoint marker: worker_pool_6411.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 13: worker-pool stage 13

The worker-pool stage 13 for MS-064 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 6412. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4196.
- Rehearsal buffer target: 1636 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-13:6412.
- Checkpoint marker: worker_pool_6412.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 14: worker-pool stage 14

The worker-pool stage 14 for MS-064 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 6413. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4213.
- Rehearsal buffer target: 1667 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-14:6413.
- Checkpoint marker: worker_pool_6413.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 15: worker-pool stage 15

The worker-pool stage 15 for MS-064 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 6414. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4230.
- Rehearsal buffer target: 1698 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-15:6414.
- Checkpoint marker: worker_pool_6414.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 16: worker-pool stage 16

The worker-pool stage 16 for MS-064 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 6415. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4247.
- Rehearsal buffer target: 1729 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-16:6415.
- Checkpoint marker: worker_pool_6415.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 17: worker-pool stage 17

The worker-pool stage 17 for MS-064 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 6416. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4264.
- Rehearsal buffer target: 1760 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-17:6416.
- Checkpoint marker: worker_pool_6416.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 18: worker-pool stage 18

The worker-pool stage 18 for MS-064 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 6417. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4281.
- Rehearsal buffer target: 1791 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-18:6417.
- Checkpoint marker: worker_pool_6417.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 19: worker-pool stage 19

The worker-pool stage 19 for MS-064 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 6418. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4298.
- Rehearsal buffer target: 1822 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-19:6418.
- Checkpoint marker: worker_pool_6418.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 20: worker-pool stage 20

The worker-pool stage 20 for MS-064 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 6419. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4315.
- Rehearsal buffer target: 1853 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-20:6419.
- Checkpoint marker: worker_pool_6419.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 21: worker-pool stage 21

The worker-pool stage 21 for MS-064 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 6420. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4332.
- Rehearsal buffer target: 1884 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-21:6420.
- Checkpoint marker: worker_pool_6420.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 22: worker-pool stage 22

The worker-pool stage 22 for MS-064 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 6421. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4349.
- Rehearsal buffer target: 1915 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-22:6421.
- Checkpoint marker: worker_pool_6421.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 23: worker-pool stage 23

The worker-pool stage 23 for MS-064 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 6422. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4366.
- Rehearsal buffer target: 1946 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-23:6422.
- Checkpoint marker: worker_pool_6422.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 24: worker-pool stage 24

The worker-pool stage 24 for MS-064 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 6423. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4383.
- Rehearsal buffer target: 1977 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-24:6423.
- Checkpoint marker: worker_pool_6423.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 25: worker-pool stage 25

The worker-pool stage 25 for MS-064 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 6424. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4400.
- Rehearsal buffer target: 2008 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-25:6424.
- Checkpoint marker: worker_pool_6424.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 26: worker-pool stage 26

The worker-pool stage 26 for MS-064 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 6425. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4417.
- Rehearsal buffer target: 2039 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-26:6425.
- Checkpoint marker: worker_pool_6425.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 27: worker-pool stage 27

The worker-pool stage 27 for MS-064 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 6426. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4434.
- Rehearsal buffer target: 2070 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-27:6426.
- Checkpoint marker: worker_pool_6426.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 28: worker-pool stage 28

The worker-pool stage 28 for MS-064 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 6427. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4451.
- Rehearsal buffer target: 2101 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-28:6427.
- Checkpoint marker: worker_pool_6427.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 29: worker-pool stage 29

The worker-pool stage 29 for MS-064 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 6428. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4468.
- Rehearsal buffer target: 2132 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-29:6428.
- Checkpoint marker: worker_pool_6428.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 30: worker-pool stage 30

The worker-pool stage 30 for MS-064 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 6429. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4485.
- Rehearsal buffer target: 2163 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-30:6429.
- Checkpoint marker: worker_pool_6429.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 31: worker-pool stage 31

The worker-pool stage 31 for MS-064 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 6430. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4502.
- Rehearsal buffer target: 2194 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-31:6430.
- Checkpoint marker: worker_pool_6430.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 32: worker-pool stage 32

The worker-pool stage 32 for MS-064 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 6431. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4519.
- Rehearsal buffer target: 2225 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-32:6431.
- Checkpoint marker: worker_pool_6431.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 33: worker-pool stage 33

The worker-pool stage 33 for MS-064 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 6432. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4536.
- Rehearsal buffer target: 2256 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-33:6432.
- Checkpoint marker: worker_pool_6432.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 34: worker-pool stage 34

The worker-pool stage 34 for MS-064 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 6433. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4553.
- Rehearsal buffer target: 2287 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-34:6433.
- Checkpoint marker: worker_pool_6433.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 35: worker-pool stage 35

The worker-pool stage 35 for MS-064 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 6434. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4570.
- Rehearsal buffer target: 2318 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-35:6434.
- Checkpoint marker: worker_pool_6434.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 36: worker-pool stage 36

The worker-pool stage 36 for MS-064 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 6435. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4587.
- Rehearsal buffer target: 2349 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-36:6435.
- Checkpoint marker: worker_pool_6435.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 37: worker-pool stage 37

The worker-pool stage 37 for MS-064 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 6436. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4604.
- Rehearsal buffer target: 2380 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-37:6436.
- Checkpoint marker: worker_pool_6436.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 38: worker-pool stage 38

The worker-pool stage 38 for MS-064 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 6437. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4621.
- Rehearsal buffer target: 2411 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-38:6437.
- Checkpoint marker: worker_pool_6437.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 39: worker-pool stage 39

The worker-pool stage 39 for MS-064 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 6438. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4638.
- Rehearsal buffer target: 2442 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-39:6438.
- Checkpoint marker: worker_pool_6438.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 40: worker-pool stage 40

The worker-pool stage 40 for MS-064 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 6439. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4655.
- Rehearsal buffer target: 2473 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-40:6439.
- Checkpoint marker: worker_pool_6439.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 41: worker-pool stage 41

The worker-pool stage 41 for MS-064 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 6440. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4672.
- Rehearsal buffer target: 2504 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-41:6440.
- Checkpoint marker: worker_pool_6440.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 42: worker-pool stage 42

The worker-pool stage 42 for MS-064 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 6441. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4689.
- Rehearsal buffer target: 2535 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-42:6441.
- Checkpoint marker: worker_pool_6441.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 43: worker-pool stage 43

The worker-pool stage 43 for MS-064 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 6442. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4706.
- Rehearsal buffer target: 2566 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-43:6442.
- Checkpoint marker: worker_pool_6442.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.

## Detail 44: worker-pool stage 44

The worker-pool stage 44 for MS-064 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 6443. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-064 test double: 4723.
- Rehearsal buffer target: 2597 bytes; this is not a production limit.
- Retry ledger key: MS-064:stage-44:6443.
- Checkpoint marker: worker_pool_6443.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-064.
