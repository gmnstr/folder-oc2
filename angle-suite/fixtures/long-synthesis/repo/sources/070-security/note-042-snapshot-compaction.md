# snapshot-compaction note 042

Component tag: MS-042. This working note records implementation details for
the snapshot compaction area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The snapshot-compaction path handles records assigned to shard group 8. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 200 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-042
topic: snapshot-compaction
instance: 2
retry_delay_ms: 400
shard_group: 8
local_port: 4654
version: "3.2.6"
```

The sample port above belongs only to the local test harness for this note and
is not a production listener. The values here are illustrative; operational
limits live in the policy documents under sources/030-operations.

## Failure handling

If a snapshot-compaction worker misses two consecutive heartbeat windows it is marked
unhealthy and its leases are released. A lease is reclaimed after 15 s.
Replays are idempotent because each record carries its journal offset.

The worker logs a structured line for every transition:

```json
{"component":"MS-042","topic":"snapshot-compaction","event":"lease_renewed","shard":8,"seq":462}
```

## Validation rules

1. Reject records with an empty key or a key longer than 512 bytes.
2. Reject records whose serialized value exceeds 5120 bytes in the test encoder.
3. Compute the CRC before enqueuing; recompute after dequeue.
4. Never trust a cursor that moves backwards within the same session.

## Testing notes

The snapshot-compaction test fixture creates 7 synthetic records and checks
that cursor movement is strictly monotonic. Test names include
`snapshot-compaction.lease-renewal` and `snapshot-compaction.replay`. The fixture runs with a fixed
seed derived from MS-042 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed snapshot-compaction latency?
- Is the lease reclaim timeout still appropriate for shard group 8?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 042; they do not change
the published API or operational limits.

## Detail 1: snapshot-compaction stage 1

The snapshot-compaction stage 1 for MS-042 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 4200. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4226.
- Rehearsal buffer target: 1242 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-1:4200.
- Checkpoint marker: snapshot_compaction_4200.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 2: snapshot-compaction stage 2

The snapshot-compaction stage 2 for MS-042 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 4201. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4243.
- Rehearsal buffer target: 1273 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-2:4201.
- Checkpoint marker: snapshot_compaction_4201.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 3: snapshot-compaction stage 3

The snapshot-compaction stage 3 for MS-042 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 4202. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4260.
- Rehearsal buffer target: 1304 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-3:4202.
- Checkpoint marker: snapshot_compaction_4202.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 4: snapshot-compaction stage 4

The snapshot-compaction stage 4 for MS-042 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 4203. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4277.
- Rehearsal buffer target: 1335 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-4:4203.
- Checkpoint marker: snapshot_compaction_4203.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 5: snapshot-compaction stage 5

The snapshot-compaction stage 5 for MS-042 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 4204. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4294.
- Rehearsal buffer target: 1366 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-5:4204.
- Checkpoint marker: snapshot_compaction_4204.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 6: snapshot-compaction stage 6

The snapshot-compaction stage 6 for MS-042 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 4205. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4311.
- Rehearsal buffer target: 1397 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-6:4205.
- Checkpoint marker: snapshot_compaction_4205.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 7: snapshot-compaction stage 7

The snapshot-compaction stage 7 for MS-042 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 4206. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4328.
- Rehearsal buffer target: 1428 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-7:4206.
- Checkpoint marker: snapshot_compaction_4206.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 8: snapshot-compaction stage 8

The snapshot-compaction stage 8 for MS-042 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 4207. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4345.
- Rehearsal buffer target: 1459 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-8:4207.
- Checkpoint marker: snapshot_compaction_4207.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 9: snapshot-compaction stage 9

The snapshot-compaction stage 9 for MS-042 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 4208. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4362.
- Rehearsal buffer target: 1490 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-9:4208.
- Checkpoint marker: snapshot_compaction_4208.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 10: snapshot-compaction stage 10

The snapshot-compaction stage 10 for MS-042 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 4209. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4379.
- Rehearsal buffer target: 1521 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-10:4209.
- Checkpoint marker: snapshot_compaction_4209.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 11: snapshot-compaction stage 11

The snapshot-compaction stage 11 for MS-042 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 4210. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4396.
- Rehearsal buffer target: 1552 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-11:4210.
- Checkpoint marker: snapshot_compaction_4210.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 12: snapshot-compaction stage 12

The snapshot-compaction stage 12 for MS-042 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 4211. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4413.
- Rehearsal buffer target: 1583 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-12:4211.
- Checkpoint marker: snapshot_compaction_4211.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 13: snapshot-compaction stage 13

The snapshot-compaction stage 13 for MS-042 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 4212. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4430.
- Rehearsal buffer target: 1614 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-13:4212.
- Checkpoint marker: snapshot_compaction_4212.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 14: snapshot-compaction stage 14

The snapshot-compaction stage 14 for MS-042 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 4213. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4447.
- Rehearsal buffer target: 1645 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-14:4213.
- Checkpoint marker: snapshot_compaction_4213.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 15: snapshot-compaction stage 15

The snapshot-compaction stage 15 for MS-042 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 4214. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4464.
- Rehearsal buffer target: 1676 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-15:4214.
- Checkpoint marker: snapshot_compaction_4214.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 16: snapshot-compaction stage 16

The snapshot-compaction stage 16 for MS-042 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 4215. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4481.
- Rehearsal buffer target: 1707 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-16:4215.
- Checkpoint marker: snapshot_compaction_4215.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 17: snapshot-compaction stage 17

The snapshot-compaction stage 17 for MS-042 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 4216. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4498.
- Rehearsal buffer target: 1738 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-17:4216.
- Checkpoint marker: snapshot_compaction_4216.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 18: snapshot-compaction stage 18

The snapshot-compaction stage 18 for MS-042 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 4217. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4515.
- Rehearsal buffer target: 1769 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-18:4217.
- Checkpoint marker: snapshot_compaction_4217.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 19: snapshot-compaction stage 19

The snapshot-compaction stage 19 for MS-042 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 4218. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4532.
- Rehearsal buffer target: 1800 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-19:4218.
- Checkpoint marker: snapshot_compaction_4218.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 20: snapshot-compaction stage 20

The snapshot-compaction stage 20 for MS-042 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 4219. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4549.
- Rehearsal buffer target: 1831 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-20:4219.
- Checkpoint marker: snapshot_compaction_4219.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 21: snapshot-compaction stage 21

The snapshot-compaction stage 21 for MS-042 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 4220. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4566.
- Rehearsal buffer target: 1862 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-21:4220.
- Checkpoint marker: snapshot_compaction_4220.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 22: snapshot-compaction stage 22

The snapshot-compaction stage 22 for MS-042 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 4221. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4583.
- Rehearsal buffer target: 1893 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-22:4221.
- Checkpoint marker: snapshot_compaction_4221.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 23: snapshot-compaction stage 23

The snapshot-compaction stage 23 for MS-042 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 4222. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4600.
- Rehearsal buffer target: 1924 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-23:4222.
- Checkpoint marker: snapshot_compaction_4222.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 24: snapshot-compaction stage 24

The snapshot-compaction stage 24 for MS-042 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 4223. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4617.
- Rehearsal buffer target: 1955 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-24:4223.
- Checkpoint marker: snapshot_compaction_4223.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 25: snapshot-compaction stage 25

The snapshot-compaction stage 25 for MS-042 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 4224. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4634.
- Rehearsal buffer target: 1986 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-25:4224.
- Checkpoint marker: snapshot_compaction_4224.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 26: snapshot-compaction stage 26

The snapshot-compaction stage 26 for MS-042 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 4225. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4651.
- Rehearsal buffer target: 2017 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-26:4225.
- Checkpoint marker: snapshot_compaction_4225.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 27: snapshot-compaction stage 27

The snapshot-compaction stage 27 for MS-042 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 4226. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4668.
- Rehearsal buffer target: 2048 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-27:4226.
- Checkpoint marker: snapshot_compaction_4226.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 28: snapshot-compaction stage 28

The snapshot-compaction stage 28 for MS-042 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 4227. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4685.
- Rehearsal buffer target: 2079 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-28:4227.
- Checkpoint marker: snapshot_compaction_4227.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 29: snapshot-compaction stage 29

The snapshot-compaction stage 29 for MS-042 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 4228. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4702.
- Rehearsal buffer target: 2110 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-29:4228.
- Checkpoint marker: snapshot_compaction_4228.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 30: snapshot-compaction stage 30

The snapshot-compaction stage 30 for MS-042 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 4229. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4719.
- Rehearsal buffer target: 2141 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-30:4229.
- Checkpoint marker: snapshot_compaction_4229.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 31: snapshot-compaction stage 31

The snapshot-compaction stage 31 for MS-042 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 4230. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4736.
- Rehearsal buffer target: 2172 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-31:4230.
- Checkpoint marker: snapshot_compaction_4230.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 32: snapshot-compaction stage 32

The snapshot-compaction stage 32 for MS-042 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 4231. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4753.
- Rehearsal buffer target: 2203 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-32:4231.
- Checkpoint marker: snapshot_compaction_4231.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 33: snapshot-compaction stage 33

The snapshot-compaction stage 33 for MS-042 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 4232. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4770.
- Rehearsal buffer target: 2234 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-33:4232.
- Checkpoint marker: snapshot_compaction_4232.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 34: snapshot-compaction stage 34

The snapshot-compaction stage 34 for MS-042 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 4233. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4787.
- Rehearsal buffer target: 2265 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-34:4233.
- Checkpoint marker: snapshot_compaction_4233.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 35: snapshot-compaction stage 35

The snapshot-compaction stage 35 for MS-042 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 4234. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4104.
- Rehearsal buffer target: 2296 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-35:4234.
- Checkpoint marker: snapshot_compaction_4234.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 36: snapshot-compaction stage 36

The snapshot-compaction stage 36 for MS-042 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 4235. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4121.
- Rehearsal buffer target: 2327 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-36:4235.
- Checkpoint marker: snapshot_compaction_4235.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 37: snapshot-compaction stage 37

The snapshot-compaction stage 37 for MS-042 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 4236. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4138.
- Rehearsal buffer target: 2358 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-37:4236.
- Checkpoint marker: snapshot_compaction_4236.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 38: snapshot-compaction stage 38

The snapshot-compaction stage 38 for MS-042 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 4237. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4155.
- Rehearsal buffer target: 2389 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-38:4237.
- Checkpoint marker: snapshot_compaction_4237.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 39: snapshot-compaction stage 39

The snapshot-compaction stage 39 for MS-042 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 4238. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4172.
- Rehearsal buffer target: 2420 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-39:4238.
- Checkpoint marker: snapshot_compaction_4238.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 40: snapshot-compaction stage 40

The snapshot-compaction stage 40 for MS-042 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 4239. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4189.
- Rehearsal buffer target: 2451 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-40:4239.
- Checkpoint marker: snapshot_compaction_4239.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 41: snapshot-compaction stage 41

The snapshot-compaction stage 41 for MS-042 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 4240. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4206.
- Rehearsal buffer target: 2482 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-41:4240.
- Checkpoint marker: snapshot_compaction_4240.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 42: snapshot-compaction stage 42

The snapshot-compaction stage 42 for MS-042 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 4241. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4223.
- Rehearsal buffer target: 2513 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-42:4241.
- Checkpoint marker: snapshot_compaction_4241.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 43: snapshot-compaction stage 43

The snapshot-compaction stage 43 for MS-042 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 4242. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4240.
- Rehearsal buffer target: 2544 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-43:4242.
- Checkpoint marker: snapshot_compaction_4242.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.

## Detail 44: snapshot-compaction stage 44

The snapshot-compaction stage 44 for MS-042 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 4243. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-042 test double: 4257.
- Rehearsal buffer target: 2575 bytes; this is not a production limit.
- Retry ledger key: MS-042:stage-44:4243.
- Checkpoint marker: snapshot_compaction_4243.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-042.
