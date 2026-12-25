# snapshot-compaction note 034

Component tag: MS-034. This working note records implementation details for
the snapshot compaction area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The snapshot-compaction path handles records assigned to shard group 0. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 500 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-034
topic: snapshot-compaction
instance: 4
retry_delay_ms: 450
shard_group: 0
local_port: 4358
version: "3.2.7"
```

The sample port above belongs only to the local test harness for this note and
is not a production listener. The values here are illustrative; operational
limits live in the policy documents under sources/030-operations.

## Failure handling

If a snapshot-compaction worker misses two consecutive heartbeat windows it is marked
unhealthy and its leases are released. A lease is reclaimed after 19 s.
Replays are idempotent because each record carries its journal offset.

The worker logs a structured line for every transition:

```json
{"component":"MS-034","topic":"snapshot-compaction","event":"lease_renewed","shard":0,"seq":374}
```

## Validation rules

1. Reject records with an empty key or a key longer than 512 bytes.
2. Reject records whose serialized value exceeds 6144 bytes in the test encoder.
3. Compute the CRC before enqueuing; recompute after dequeue.
4. Never trust a cursor that moves backwards within the same session.

## Testing notes

The snapshot-compaction test fixture creates 7 synthetic records and checks
that cursor movement is strictly monotonic. Test names include
`snapshot-compaction.lease-renewal` and `snapshot-compaction.replay`. The fixture runs with a fixed
seed derived from MS-034 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed snapshot-compaction latency?
- Is the lease reclaim timeout still appropriate for shard group 0?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 034; they do not change
the published API or operational limits.

## Detail 1: snapshot-compaction stage 1

The snapshot-compaction stage 1 for MS-034 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 3400. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4502.
- Rehearsal buffer target: 1234 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-1:3400.
- Checkpoint marker: snapshot_compaction_3400.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 2: snapshot-compaction stage 2

The snapshot-compaction stage 2 for MS-034 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 3401. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4519.
- Rehearsal buffer target: 1265 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-2:3401.
- Checkpoint marker: snapshot_compaction_3401.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 3: snapshot-compaction stage 3

The snapshot-compaction stage 3 for MS-034 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 3402. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4536.
- Rehearsal buffer target: 1296 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-3:3402.
- Checkpoint marker: snapshot_compaction_3402.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 4: snapshot-compaction stage 4

The snapshot-compaction stage 4 for MS-034 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 3403. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4553.
- Rehearsal buffer target: 1327 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-4:3403.
- Checkpoint marker: snapshot_compaction_3403.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 5: snapshot-compaction stage 5

The snapshot-compaction stage 5 for MS-034 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 3404. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4570.
- Rehearsal buffer target: 1358 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-5:3404.
- Checkpoint marker: snapshot_compaction_3404.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 6: snapshot-compaction stage 6

The snapshot-compaction stage 6 for MS-034 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 3405. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4587.
- Rehearsal buffer target: 1389 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-6:3405.
- Checkpoint marker: snapshot_compaction_3405.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 7: snapshot-compaction stage 7

The snapshot-compaction stage 7 for MS-034 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 3406. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4604.
- Rehearsal buffer target: 1420 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-7:3406.
- Checkpoint marker: snapshot_compaction_3406.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 8: snapshot-compaction stage 8

The snapshot-compaction stage 8 for MS-034 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 3407. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4621.
- Rehearsal buffer target: 1451 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-8:3407.
- Checkpoint marker: snapshot_compaction_3407.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 9: snapshot-compaction stage 9

The snapshot-compaction stage 9 for MS-034 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 3408. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4638.
- Rehearsal buffer target: 1482 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-9:3408.
- Checkpoint marker: snapshot_compaction_3408.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 10: snapshot-compaction stage 10

The snapshot-compaction stage 10 for MS-034 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 3409. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4655.
- Rehearsal buffer target: 1513 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-10:3409.
- Checkpoint marker: snapshot_compaction_3409.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 11: snapshot-compaction stage 11

The snapshot-compaction stage 11 for MS-034 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 3410. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4672.
- Rehearsal buffer target: 1544 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-11:3410.
- Checkpoint marker: snapshot_compaction_3410.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 12: snapshot-compaction stage 12

The snapshot-compaction stage 12 for MS-034 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 3411. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4689.
- Rehearsal buffer target: 1575 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-12:3411.
- Checkpoint marker: snapshot_compaction_3411.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 13: snapshot-compaction stage 13

The snapshot-compaction stage 13 for MS-034 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 3412. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4706.
- Rehearsal buffer target: 1606 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-13:3412.
- Checkpoint marker: snapshot_compaction_3412.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 14: snapshot-compaction stage 14

The snapshot-compaction stage 14 for MS-034 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 3413. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4723.
- Rehearsal buffer target: 1637 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-14:3413.
- Checkpoint marker: snapshot_compaction_3413.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 15: snapshot-compaction stage 15

The snapshot-compaction stage 15 for MS-034 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 3414. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4740.
- Rehearsal buffer target: 1668 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-15:3414.
- Checkpoint marker: snapshot_compaction_3414.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 16: snapshot-compaction stage 16

The snapshot-compaction stage 16 for MS-034 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 3415. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4757.
- Rehearsal buffer target: 1699 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-16:3415.
- Checkpoint marker: snapshot_compaction_3415.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 17: snapshot-compaction stage 17

The snapshot-compaction stage 17 for MS-034 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 3416. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4774.
- Rehearsal buffer target: 1730 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-17:3416.
- Checkpoint marker: snapshot_compaction_3416.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 18: snapshot-compaction stage 18

The snapshot-compaction stage 18 for MS-034 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 3417. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4791.
- Rehearsal buffer target: 1761 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-18:3417.
- Checkpoint marker: snapshot_compaction_3417.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 19: snapshot-compaction stage 19

The snapshot-compaction stage 19 for MS-034 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 3418. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4108.
- Rehearsal buffer target: 1792 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-19:3418.
- Checkpoint marker: snapshot_compaction_3418.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 20: snapshot-compaction stage 20

The snapshot-compaction stage 20 for MS-034 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 3419. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4125.
- Rehearsal buffer target: 1823 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-20:3419.
- Checkpoint marker: snapshot_compaction_3419.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 21: snapshot-compaction stage 21

The snapshot-compaction stage 21 for MS-034 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 3420. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4142.
- Rehearsal buffer target: 1854 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-21:3420.
- Checkpoint marker: snapshot_compaction_3420.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 22: snapshot-compaction stage 22

The snapshot-compaction stage 22 for MS-034 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 3421. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4159.
- Rehearsal buffer target: 1885 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-22:3421.
- Checkpoint marker: snapshot_compaction_3421.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 23: snapshot-compaction stage 23

The snapshot-compaction stage 23 for MS-034 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 3422. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4176.
- Rehearsal buffer target: 1916 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-23:3422.
- Checkpoint marker: snapshot_compaction_3422.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 24: snapshot-compaction stage 24

The snapshot-compaction stage 24 for MS-034 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 3423. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4193.
- Rehearsal buffer target: 1947 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-24:3423.
- Checkpoint marker: snapshot_compaction_3423.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 25: snapshot-compaction stage 25

The snapshot-compaction stage 25 for MS-034 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 3424. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4210.
- Rehearsal buffer target: 1978 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-25:3424.
- Checkpoint marker: snapshot_compaction_3424.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 26: snapshot-compaction stage 26

The snapshot-compaction stage 26 for MS-034 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 3425. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4227.
- Rehearsal buffer target: 2009 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-26:3425.
- Checkpoint marker: snapshot_compaction_3425.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 27: snapshot-compaction stage 27

The snapshot-compaction stage 27 for MS-034 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 3426. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4244.
- Rehearsal buffer target: 2040 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-27:3426.
- Checkpoint marker: snapshot_compaction_3426.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 28: snapshot-compaction stage 28

The snapshot-compaction stage 28 for MS-034 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 3427. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4261.
- Rehearsal buffer target: 2071 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-28:3427.
- Checkpoint marker: snapshot_compaction_3427.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 29: snapshot-compaction stage 29

The snapshot-compaction stage 29 for MS-034 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 3428. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4278.
- Rehearsal buffer target: 2102 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-29:3428.
- Checkpoint marker: snapshot_compaction_3428.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 30: snapshot-compaction stage 30

The snapshot-compaction stage 30 for MS-034 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 3429. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4295.
- Rehearsal buffer target: 2133 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-30:3429.
- Checkpoint marker: snapshot_compaction_3429.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 31: snapshot-compaction stage 31

The snapshot-compaction stage 31 for MS-034 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 3430. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4312.
- Rehearsal buffer target: 2164 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-31:3430.
- Checkpoint marker: snapshot_compaction_3430.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 32: snapshot-compaction stage 32

The snapshot-compaction stage 32 for MS-034 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 3431. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4329.
- Rehearsal buffer target: 2195 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-32:3431.
- Checkpoint marker: snapshot_compaction_3431.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 33: snapshot-compaction stage 33

The snapshot-compaction stage 33 for MS-034 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 3432. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4346.
- Rehearsal buffer target: 2226 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-33:3432.
- Checkpoint marker: snapshot_compaction_3432.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 34: snapshot-compaction stage 34

The snapshot-compaction stage 34 for MS-034 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 3433. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4363.
- Rehearsal buffer target: 2257 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-34:3433.
- Checkpoint marker: snapshot_compaction_3433.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 35: snapshot-compaction stage 35

The snapshot-compaction stage 35 for MS-034 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 3434. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4380.
- Rehearsal buffer target: 2288 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-35:3434.
- Checkpoint marker: snapshot_compaction_3434.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 36: snapshot-compaction stage 36

The snapshot-compaction stage 36 for MS-034 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 3435. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4397.
- Rehearsal buffer target: 2319 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-36:3435.
- Checkpoint marker: snapshot_compaction_3435.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 37: snapshot-compaction stage 37

The snapshot-compaction stage 37 for MS-034 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 3436. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4414.
- Rehearsal buffer target: 2350 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-37:3436.
- Checkpoint marker: snapshot_compaction_3436.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 38: snapshot-compaction stage 38

The snapshot-compaction stage 38 for MS-034 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 3437. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4431.
- Rehearsal buffer target: 2381 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-38:3437.
- Checkpoint marker: snapshot_compaction_3437.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 39: snapshot-compaction stage 39

The snapshot-compaction stage 39 for MS-034 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 3438. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4448.
- Rehearsal buffer target: 2412 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-39:3438.
- Checkpoint marker: snapshot_compaction_3438.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 40: snapshot-compaction stage 40

The snapshot-compaction stage 40 for MS-034 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 3439. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4465.
- Rehearsal buffer target: 2443 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-40:3439.
- Checkpoint marker: snapshot_compaction_3439.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 41: snapshot-compaction stage 41

The snapshot-compaction stage 41 for MS-034 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 3440. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4482.
- Rehearsal buffer target: 2474 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-41:3440.
- Checkpoint marker: snapshot_compaction_3440.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 42: snapshot-compaction stage 42

The snapshot-compaction stage 42 for MS-034 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 3441. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4499.
- Rehearsal buffer target: 2505 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-42:3441.
- Checkpoint marker: snapshot_compaction_3441.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 43: snapshot-compaction stage 43

The snapshot-compaction stage 43 for MS-034 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 3442. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4516.
- Rehearsal buffer target: 2536 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-43:3442.
- Checkpoint marker: snapshot_compaction_3442.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.

## Detail 44: snapshot-compaction stage 44

The snapshot-compaction stage 44 for MS-034 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 3443. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-034 test double: 4533.
- Rehearsal buffer target: 2567 bytes; this is not a production limit.
- Retry ledger key: MS-034:stage-44:3443.
- Checkpoint marker: snapshot_compaction_3443.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-034.
