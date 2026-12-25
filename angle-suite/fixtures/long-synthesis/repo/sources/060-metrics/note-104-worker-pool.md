# worker-pool note 104

Component tag: MS-104. This working note records implementation details for
the worker pool area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The worker-pool path handles records assigned to shard group 2. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 500 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-104
topic: worker-pool
instance: 4
retry_delay_ms: 350
shard_group: 2
local_port: 4248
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
{"component":"MS-104","topic":"worker-pool","event":"lease_renewed","shard":2,"seq":1144}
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
seed derived from MS-104 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed worker-pool latency?
- Is the lease reclaim timeout still appropriate for shard group 2?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 104; they do not change
the published API or operational limits.

## Detail 1: worker-pool stage 1

The worker-pool stage 1 for MS-104 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 10400. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4712.
- Rehearsal buffer target: 1304 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-1:10400.
- Checkpoint marker: worker_pool_10400.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 2: worker-pool stage 2

The worker-pool stage 2 for MS-104 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 10401. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4729.
- Rehearsal buffer target: 1335 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-2:10401.
- Checkpoint marker: worker_pool_10401.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 3: worker-pool stage 3

The worker-pool stage 3 for MS-104 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 10402. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4746.
- Rehearsal buffer target: 1366 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-3:10402.
- Checkpoint marker: worker_pool_10402.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 4: worker-pool stage 4

The worker-pool stage 4 for MS-104 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 10403. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4763.
- Rehearsal buffer target: 1397 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-4:10403.
- Checkpoint marker: worker_pool_10403.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 5: worker-pool stage 5

The worker-pool stage 5 for MS-104 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 10404. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4780.
- Rehearsal buffer target: 1428 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-5:10404.
- Checkpoint marker: worker_pool_10404.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 6: worker-pool stage 6

The worker-pool stage 6 for MS-104 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 10405. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4797.
- Rehearsal buffer target: 1459 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-6:10405.
- Checkpoint marker: worker_pool_10405.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 7: worker-pool stage 7

The worker-pool stage 7 for MS-104 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 10406. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4114.
- Rehearsal buffer target: 1490 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-7:10406.
- Checkpoint marker: worker_pool_10406.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 8: worker-pool stage 8

The worker-pool stage 8 for MS-104 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 10407. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4131.
- Rehearsal buffer target: 1521 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-8:10407.
- Checkpoint marker: worker_pool_10407.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 9: worker-pool stage 9

The worker-pool stage 9 for MS-104 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 10408. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4148.
- Rehearsal buffer target: 1552 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-9:10408.
- Checkpoint marker: worker_pool_10408.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 10: worker-pool stage 10

The worker-pool stage 10 for MS-104 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 10409. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4165.
- Rehearsal buffer target: 1583 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-10:10409.
- Checkpoint marker: worker_pool_10409.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 11: worker-pool stage 11

The worker-pool stage 11 for MS-104 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 10410. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4182.
- Rehearsal buffer target: 1614 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-11:10410.
- Checkpoint marker: worker_pool_10410.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 12: worker-pool stage 12

The worker-pool stage 12 for MS-104 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 10411. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4199.
- Rehearsal buffer target: 1645 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-12:10411.
- Checkpoint marker: worker_pool_10411.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 13: worker-pool stage 13

The worker-pool stage 13 for MS-104 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 10412. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4216.
- Rehearsal buffer target: 1676 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-13:10412.
- Checkpoint marker: worker_pool_10412.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 14: worker-pool stage 14

The worker-pool stage 14 for MS-104 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 10413. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4233.
- Rehearsal buffer target: 1707 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-14:10413.
- Checkpoint marker: worker_pool_10413.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 15: worker-pool stage 15

The worker-pool stage 15 for MS-104 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 10414. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4250.
- Rehearsal buffer target: 1738 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-15:10414.
- Checkpoint marker: worker_pool_10414.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 16: worker-pool stage 16

The worker-pool stage 16 for MS-104 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 10415. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4267.
- Rehearsal buffer target: 1769 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-16:10415.
- Checkpoint marker: worker_pool_10415.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 17: worker-pool stage 17

The worker-pool stage 17 for MS-104 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 10416. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4284.
- Rehearsal buffer target: 1800 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-17:10416.
- Checkpoint marker: worker_pool_10416.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 18: worker-pool stage 18

The worker-pool stage 18 for MS-104 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 10417. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4301.
- Rehearsal buffer target: 1831 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-18:10417.
- Checkpoint marker: worker_pool_10417.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 19: worker-pool stage 19

The worker-pool stage 19 for MS-104 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 10418. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4318.
- Rehearsal buffer target: 1862 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-19:10418.
- Checkpoint marker: worker_pool_10418.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 20: worker-pool stage 20

The worker-pool stage 20 for MS-104 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 10419. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4335.
- Rehearsal buffer target: 1893 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-20:10419.
- Checkpoint marker: worker_pool_10419.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 21: worker-pool stage 21

The worker-pool stage 21 for MS-104 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 10420. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4352.
- Rehearsal buffer target: 1924 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-21:10420.
- Checkpoint marker: worker_pool_10420.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 22: worker-pool stage 22

The worker-pool stage 22 for MS-104 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 10421. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4369.
- Rehearsal buffer target: 1955 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-22:10421.
- Checkpoint marker: worker_pool_10421.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 23: worker-pool stage 23

The worker-pool stage 23 for MS-104 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 10422. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4386.
- Rehearsal buffer target: 1986 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-23:10422.
- Checkpoint marker: worker_pool_10422.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 24: worker-pool stage 24

The worker-pool stage 24 for MS-104 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 10423. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4403.
- Rehearsal buffer target: 2017 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-24:10423.
- Checkpoint marker: worker_pool_10423.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 25: worker-pool stage 25

The worker-pool stage 25 for MS-104 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 10424. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4420.
- Rehearsal buffer target: 2048 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-25:10424.
- Checkpoint marker: worker_pool_10424.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 26: worker-pool stage 26

The worker-pool stage 26 for MS-104 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 10425. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4437.
- Rehearsal buffer target: 2079 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-26:10425.
- Checkpoint marker: worker_pool_10425.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 27: worker-pool stage 27

The worker-pool stage 27 for MS-104 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 10426. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4454.
- Rehearsal buffer target: 2110 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-27:10426.
- Checkpoint marker: worker_pool_10426.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 28: worker-pool stage 28

The worker-pool stage 28 for MS-104 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 10427. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4471.
- Rehearsal buffer target: 2141 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-28:10427.
- Checkpoint marker: worker_pool_10427.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 29: worker-pool stage 29

The worker-pool stage 29 for MS-104 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 10428. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4488.
- Rehearsal buffer target: 2172 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-29:10428.
- Checkpoint marker: worker_pool_10428.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 30: worker-pool stage 30

The worker-pool stage 30 for MS-104 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 10429. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4505.
- Rehearsal buffer target: 2203 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-30:10429.
- Checkpoint marker: worker_pool_10429.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 31: worker-pool stage 31

The worker-pool stage 31 for MS-104 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 10430. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4522.
- Rehearsal buffer target: 2234 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-31:10430.
- Checkpoint marker: worker_pool_10430.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 32: worker-pool stage 32

The worker-pool stage 32 for MS-104 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 10431. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4539.
- Rehearsal buffer target: 2265 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-32:10431.
- Checkpoint marker: worker_pool_10431.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 33: worker-pool stage 33

The worker-pool stage 33 for MS-104 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 10432. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4556.
- Rehearsal buffer target: 2296 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-33:10432.
- Checkpoint marker: worker_pool_10432.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 34: worker-pool stage 34

The worker-pool stage 34 for MS-104 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 10433. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4573.
- Rehearsal buffer target: 2327 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-34:10433.
- Checkpoint marker: worker_pool_10433.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 35: worker-pool stage 35

The worker-pool stage 35 for MS-104 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 10434. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4590.
- Rehearsal buffer target: 2358 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-35:10434.
- Checkpoint marker: worker_pool_10434.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 36: worker-pool stage 36

The worker-pool stage 36 for MS-104 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 10435. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4607.
- Rehearsal buffer target: 2389 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-36:10435.
- Checkpoint marker: worker_pool_10435.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 37: worker-pool stage 37

The worker-pool stage 37 for MS-104 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 10436. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4624.
- Rehearsal buffer target: 2420 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-37:10436.
- Checkpoint marker: worker_pool_10436.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 38: worker-pool stage 38

The worker-pool stage 38 for MS-104 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 10437. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4641.
- Rehearsal buffer target: 2451 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-38:10437.
- Checkpoint marker: worker_pool_10437.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 39: worker-pool stage 39

The worker-pool stage 39 for MS-104 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 10438. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4658.
- Rehearsal buffer target: 2482 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-39:10438.
- Checkpoint marker: worker_pool_10438.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 40: worker-pool stage 40

The worker-pool stage 40 for MS-104 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 10439. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4675.
- Rehearsal buffer target: 2513 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-40:10439.
- Checkpoint marker: worker_pool_10439.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 41: worker-pool stage 41

The worker-pool stage 41 for MS-104 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 10440. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4692.
- Rehearsal buffer target: 2544 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-41:10440.
- Checkpoint marker: worker_pool_10440.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 42: worker-pool stage 42

The worker-pool stage 42 for MS-104 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 10441. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4709.
- Rehearsal buffer target: 2575 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-42:10441.
- Checkpoint marker: worker_pool_10441.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 43: worker-pool stage 43

The worker-pool stage 43 for MS-104 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 10442. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4726.
- Rehearsal buffer target: 2606 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-43:10442.
- Checkpoint marker: worker_pool_10442.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.

## Detail 44: worker-pool stage 44

The worker-pool stage 44 for MS-104 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 10443. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-104 test double: 4743.
- Rehearsal buffer target: 2637 bytes; this is not a production limit.
- Retry ledger key: MS-104:stage-44:10443.
- Checkpoint marker: worker_pool_10443.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-104.
