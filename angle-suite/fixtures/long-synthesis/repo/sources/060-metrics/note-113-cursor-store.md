# cursor-store note 113

Component tag: MS-113. This working note records implementation details for
the cursor store area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The cursor-store path handles records assigned to shard group 11. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 250 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-113
topic: cursor-store
instance: 3
retry_delay_ms: 350
shard_group: 11
local_port: 4581
version: "3.1.5"
```

The sample port above belongs only to the local test harness for this note and
is not a production listener. The values here are illustrative; operational
limits live in the policy documents under sources/030-operations.

## Failure handling

If a cursor-store worker misses two consecutive heartbeat windows it is marked
unhealthy and its leases are released. A lease is reclaimed after 20 s.
Replays are idempotent because each record carries its journal offset.

The worker logs a structured line for every transition:

```json
{"component":"MS-113","topic":"cursor-store","event":"lease_renewed","shard":11,"seq":1243}
```

## Validation rules

1. Reject records with an empty key or a key longer than 512 bytes.
2. Reject records whose serialized value exceeds 5632 bytes in the test encoder.
3. Compute the CRC before enqueuing; recompute after dequeue.
4. Never trust a cursor that moves backwards within the same session.

## Testing notes

The cursor-store test fixture creates 6 synthetic records and checks
that cursor movement is strictly monotonic. Test names include
`cursor-store.lease-renewal` and `cursor-store.replay`. The fixture runs with a fixed
seed derived from MS-113 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed cursor-store latency?
- Is the lease reclaim timeout still appropriate for shard group 11?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 113; they do not change
the published API or operational limits.

## Detail 1: cursor-store stage 1

The cursor-store stage 1 for MS-113 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 11300. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4489.
- Rehearsal buffer target: 1313 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-1:11300.
- Checkpoint marker: cursor_store_11300.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 2: cursor-store stage 2

The cursor-store stage 2 for MS-113 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 11301. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4506.
- Rehearsal buffer target: 1344 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-2:11301.
- Checkpoint marker: cursor_store_11301.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 3: cursor-store stage 3

The cursor-store stage 3 for MS-113 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 11302. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4523.
- Rehearsal buffer target: 1375 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-3:11302.
- Checkpoint marker: cursor_store_11302.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 4: cursor-store stage 4

The cursor-store stage 4 for MS-113 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 11303. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4540.
- Rehearsal buffer target: 1406 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-4:11303.
- Checkpoint marker: cursor_store_11303.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 5: cursor-store stage 5

The cursor-store stage 5 for MS-113 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 11304. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4557.
- Rehearsal buffer target: 1437 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-5:11304.
- Checkpoint marker: cursor_store_11304.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 6: cursor-store stage 6

The cursor-store stage 6 for MS-113 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 11305. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4574.
- Rehearsal buffer target: 1468 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-6:11305.
- Checkpoint marker: cursor_store_11305.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 7: cursor-store stage 7

The cursor-store stage 7 for MS-113 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 11306. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4591.
- Rehearsal buffer target: 1499 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-7:11306.
- Checkpoint marker: cursor_store_11306.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 8: cursor-store stage 8

The cursor-store stage 8 for MS-113 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 11307. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4608.
- Rehearsal buffer target: 1530 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-8:11307.
- Checkpoint marker: cursor_store_11307.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 9: cursor-store stage 9

The cursor-store stage 9 for MS-113 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 11308. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4625.
- Rehearsal buffer target: 1561 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-9:11308.
- Checkpoint marker: cursor_store_11308.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 10: cursor-store stage 10

The cursor-store stage 10 for MS-113 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 11309. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4642.
- Rehearsal buffer target: 1592 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-10:11309.
- Checkpoint marker: cursor_store_11309.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 11: cursor-store stage 11

The cursor-store stage 11 for MS-113 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 11310. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4659.
- Rehearsal buffer target: 1623 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-11:11310.
- Checkpoint marker: cursor_store_11310.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 12: cursor-store stage 12

The cursor-store stage 12 for MS-113 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 11311. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4676.
- Rehearsal buffer target: 1654 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-12:11311.
- Checkpoint marker: cursor_store_11311.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 13: cursor-store stage 13

The cursor-store stage 13 for MS-113 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 11312. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4693.
- Rehearsal buffer target: 1685 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-13:11312.
- Checkpoint marker: cursor_store_11312.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 14: cursor-store stage 14

The cursor-store stage 14 for MS-113 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 11313. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4710.
- Rehearsal buffer target: 1716 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-14:11313.
- Checkpoint marker: cursor_store_11313.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 15: cursor-store stage 15

The cursor-store stage 15 for MS-113 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 11314. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4727.
- Rehearsal buffer target: 1747 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-15:11314.
- Checkpoint marker: cursor_store_11314.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 16: cursor-store stage 16

The cursor-store stage 16 for MS-113 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 11315. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4744.
- Rehearsal buffer target: 1778 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-16:11315.
- Checkpoint marker: cursor_store_11315.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 17: cursor-store stage 17

The cursor-store stage 17 for MS-113 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 11316. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4761.
- Rehearsal buffer target: 1809 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-17:11316.
- Checkpoint marker: cursor_store_11316.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 18: cursor-store stage 18

The cursor-store stage 18 for MS-113 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 11317. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4778.
- Rehearsal buffer target: 1840 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-18:11317.
- Checkpoint marker: cursor_store_11317.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 19: cursor-store stage 19

The cursor-store stage 19 for MS-113 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 11318. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4795.
- Rehearsal buffer target: 1871 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-19:11318.
- Checkpoint marker: cursor_store_11318.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 20: cursor-store stage 20

The cursor-store stage 20 for MS-113 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 11319. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4112.
- Rehearsal buffer target: 1902 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-20:11319.
- Checkpoint marker: cursor_store_11319.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 21: cursor-store stage 21

The cursor-store stage 21 for MS-113 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 11320. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4129.
- Rehearsal buffer target: 1933 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-21:11320.
- Checkpoint marker: cursor_store_11320.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 22: cursor-store stage 22

The cursor-store stage 22 for MS-113 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 11321. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4146.
- Rehearsal buffer target: 1964 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-22:11321.
- Checkpoint marker: cursor_store_11321.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 23: cursor-store stage 23

The cursor-store stage 23 for MS-113 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 11322. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4163.
- Rehearsal buffer target: 1995 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-23:11322.
- Checkpoint marker: cursor_store_11322.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 24: cursor-store stage 24

The cursor-store stage 24 for MS-113 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 11323. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4180.
- Rehearsal buffer target: 2026 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-24:11323.
- Checkpoint marker: cursor_store_11323.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 25: cursor-store stage 25

The cursor-store stage 25 for MS-113 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 11324. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4197.
- Rehearsal buffer target: 2057 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-25:11324.
- Checkpoint marker: cursor_store_11324.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 26: cursor-store stage 26

The cursor-store stage 26 for MS-113 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 11325. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4214.
- Rehearsal buffer target: 2088 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-26:11325.
- Checkpoint marker: cursor_store_11325.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 27: cursor-store stage 27

The cursor-store stage 27 for MS-113 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 11326. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4231.
- Rehearsal buffer target: 2119 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-27:11326.
- Checkpoint marker: cursor_store_11326.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 28: cursor-store stage 28

The cursor-store stage 28 for MS-113 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 11327. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4248.
- Rehearsal buffer target: 2150 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-28:11327.
- Checkpoint marker: cursor_store_11327.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 29: cursor-store stage 29

The cursor-store stage 29 for MS-113 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 11328. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4265.
- Rehearsal buffer target: 2181 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-29:11328.
- Checkpoint marker: cursor_store_11328.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 30: cursor-store stage 30

The cursor-store stage 30 for MS-113 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 11329. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4282.
- Rehearsal buffer target: 2212 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-30:11329.
- Checkpoint marker: cursor_store_11329.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 31: cursor-store stage 31

The cursor-store stage 31 for MS-113 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 11330. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4299.
- Rehearsal buffer target: 2243 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-31:11330.
- Checkpoint marker: cursor_store_11330.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 32: cursor-store stage 32

The cursor-store stage 32 for MS-113 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 11331. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4316.
- Rehearsal buffer target: 2274 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-32:11331.
- Checkpoint marker: cursor_store_11331.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 33: cursor-store stage 33

The cursor-store stage 33 for MS-113 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 11332. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4333.
- Rehearsal buffer target: 2305 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-33:11332.
- Checkpoint marker: cursor_store_11332.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 34: cursor-store stage 34

The cursor-store stage 34 for MS-113 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 11333. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4350.
- Rehearsal buffer target: 2336 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-34:11333.
- Checkpoint marker: cursor_store_11333.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 35: cursor-store stage 35

The cursor-store stage 35 for MS-113 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 11334. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4367.
- Rehearsal buffer target: 2367 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-35:11334.
- Checkpoint marker: cursor_store_11334.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 36: cursor-store stage 36

The cursor-store stage 36 for MS-113 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 11335. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4384.
- Rehearsal buffer target: 2398 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-36:11335.
- Checkpoint marker: cursor_store_11335.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 37: cursor-store stage 37

The cursor-store stage 37 for MS-113 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 11336. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4401.
- Rehearsal buffer target: 2429 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-37:11336.
- Checkpoint marker: cursor_store_11336.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 38: cursor-store stage 38

The cursor-store stage 38 for MS-113 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 11337. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4418.
- Rehearsal buffer target: 2460 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-38:11337.
- Checkpoint marker: cursor_store_11337.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 39: cursor-store stage 39

The cursor-store stage 39 for MS-113 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 11338. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4435.
- Rehearsal buffer target: 2491 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-39:11338.
- Checkpoint marker: cursor_store_11338.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 40: cursor-store stage 40

The cursor-store stage 40 for MS-113 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 11339. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4452.
- Rehearsal buffer target: 2522 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-40:11339.
- Checkpoint marker: cursor_store_11339.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 41: cursor-store stage 41

The cursor-store stage 41 for MS-113 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 11340. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4469.
- Rehearsal buffer target: 2553 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-41:11340.
- Checkpoint marker: cursor_store_11340.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 42: cursor-store stage 42

The cursor-store stage 42 for MS-113 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 11341. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4486.
- Rehearsal buffer target: 2584 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-42:11341.
- Checkpoint marker: cursor_store_11341.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 43: cursor-store stage 43

The cursor-store stage 43 for MS-113 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 11342. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4503.
- Rehearsal buffer target: 2615 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-43:11342.
- Checkpoint marker: cursor_store_11342.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.

## Detail 44: cursor-store stage 44

The cursor-store stage 44 for MS-113 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 11343. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-113 test double: 4520.
- Rehearsal buffer target: 2646 bytes; this is not a production limit.
- Retry ledger key: MS-113:stage-44:11343.
- Checkpoint marker: cursor_store_11343.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-113.
