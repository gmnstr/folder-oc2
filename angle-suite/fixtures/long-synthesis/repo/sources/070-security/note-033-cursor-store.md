# cursor-store note 033

Component tag: MS-033. This working note records implementation details for
the cursor store area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The cursor-store path handles records assigned to shard group 16. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 450 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-033
topic: cursor-store
instance: 3
retry_delay_ms: 400
shard_group: 16
local_port: 4321
version: "3.1.6"
```

The sample port above belongs only to the local test harness for this note and
is not a production listener. The values here are illustrative; operational
limits live in the policy documents under sources/030-operations.

## Failure handling

If a cursor-store worker misses two consecutive heartbeat windows it is marked
unhealthy and its leases are released. A lease is reclaimed after 18 s.
Replays are idempotent because each record carries its journal offset.

The worker logs a structured line for every transition:

```json
{"component":"MS-033","topic":"cursor-store","event":"lease_renewed","shard":16,"seq":363}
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
seed derived from MS-033 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed cursor-store latency?
- Is the lease reclaim timeout still appropriate for shard group 16?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 033; they do not change
the published API or operational limits.

## Detail 1: cursor-store stage 1

The cursor-store stage 1 for MS-033 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 3300. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4449.
- Rehearsal buffer target: 1233 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-1:3300.
- Checkpoint marker: cursor_store_3300.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 2: cursor-store stage 2

The cursor-store stage 2 for MS-033 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 3301. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4466.
- Rehearsal buffer target: 1264 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-2:3301.
- Checkpoint marker: cursor_store_3301.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 3: cursor-store stage 3

The cursor-store stage 3 for MS-033 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 3302. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4483.
- Rehearsal buffer target: 1295 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-3:3302.
- Checkpoint marker: cursor_store_3302.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 4: cursor-store stage 4

The cursor-store stage 4 for MS-033 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 3303. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4500.
- Rehearsal buffer target: 1326 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-4:3303.
- Checkpoint marker: cursor_store_3303.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 5: cursor-store stage 5

The cursor-store stage 5 for MS-033 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 3304. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4517.
- Rehearsal buffer target: 1357 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-5:3304.
- Checkpoint marker: cursor_store_3304.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 6: cursor-store stage 6

The cursor-store stage 6 for MS-033 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 3305. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4534.
- Rehearsal buffer target: 1388 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-6:3305.
- Checkpoint marker: cursor_store_3305.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 7: cursor-store stage 7

The cursor-store stage 7 for MS-033 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 3306. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4551.
- Rehearsal buffer target: 1419 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-7:3306.
- Checkpoint marker: cursor_store_3306.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 8: cursor-store stage 8

The cursor-store stage 8 for MS-033 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 3307. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4568.
- Rehearsal buffer target: 1450 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-8:3307.
- Checkpoint marker: cursor_store_3307.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 9: cursor-store stage 9

The cursor-store stage 9 for MS-033 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 3308. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4585.
- Rehearsal buffer target: 1481 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-9:3308.
- Checkpoint marker: cursor_store_3308.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 10: cursor-store stage 10

The cursor-store stage 10 for MS-033 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 3309. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4602.
- Rehearsal buffer target: 1512 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-10:3309.
- Checkpoint marker: cursor_store_3309.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 11: cursor-store stage 11

The cursor-store stage 11 for MS-033 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 3310. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4619.
- Rehearsal buffer target: 1543 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-11:3310.
- Checkpoint marker: cursor_store_3310.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 12: cursor-store stage 12

The cursor-store stage 12 for MS-033 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 3311. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4636.
- Rehearsal buffer target: 1574 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-12:3311.
- Checkpoint marker: cursor_store_3311.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 13: cursor-store stage 13

The cursor-store stage 13 for MS-033 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 3312. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4653.
- Rehearsal buffer target: 1605 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-13:3312.
- Checkpoint marker: cursor_store_3312.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 14: cursor-store stage 14

The cursor-store stage 14 for MS-033 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 3313. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4670.
- Rehearsal buffer target: 1636 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-14:3313.
- Checkpoint marker: cursor_store_3313.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 15: cursor-store stage 15

The cursor-store stage 15 for MS-033 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 3314. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4687.
- Rehearsal buffer target: 1667 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-15:3314.
- Checkpoint marker: cursor_store_3314.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 16: cursor-store stage 16

The cursor-store stage 16 for MS-033 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 3315. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4704.
- Rehearsal buffer target: 1698 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-16:3315.
- Checkpoint marker: cursor_store_3315.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 17: cursor-store stage 17

The cursor-store stage 17 for MS-033 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 3316. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4721.
- Rehearsal buffer target: 1729 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-17:3316.
- Checkpoint marker: cursor_store_3316.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 18: cursor-store stage 18

The cursor-store stage 18 for MS-033 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 3317. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4738.
- Rehearsal buffer target: 1760 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-18:3317.
- Checkpoint marker: cursor_store_3317.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 19: cursor-store stage 19

The cursor-store stage 19 for MS-033 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 3318. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4755.
- Rehearsal buffer target: 1791 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-19:3318.
- Checkpoint marker: cursor_store_3318.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 20: cursor-store stage 20

The cursor-store stage 20 for MS-033 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 3319. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4772.
- Rehearsal buffer target: 1822 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-20:3319.
- Checkpoint marker: cursor_store_3319.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 21: cursor-store stage 21

The cursor-store stage 21 for MS-033 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 3320. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4789.
- Rehearsal buffer target: 1853 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-21:3320.
- Checkpoint marker: cursor_store_3320.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 22: cursor-store stage 22

The cursor-store stage 22 for MS-033 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 3321. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4106.
- Rehearsal buffer target: 1884 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-22:3321.
- Checkpoint marker: cursor_store_3321.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 23: cursor-store stage 23

The cursor-store stage 23 for MS-033 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 3322. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4123.
- Rehearsal buffer target: 1915 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-23:3322.
- Checkpoint marker: cursor_store_3322.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 24: cursor-store stage 24

The cursor-store stage 24 for MS-033 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 3323. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4140.
- Rehearsal buffer target: 1946 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-24:3323.
- Checkpoint marker: cursor_store_3323.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 25: cursor-store stage 25

The cursor-store stage 25 for MS-033 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 3324. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4157.
- Rehearsal buffer target: 1977 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-25:3324.
- Checkpoint marker: cursor_store_3324.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 26: cursor-store stage 26

The cursor-store stage 26 for MS-033 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 3325. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4174.
- Rehearsal buffer target: 2008 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-26:3325.
- Checkpoint marker: cursor_store_3325.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 27: cursor-store stage 27

The cursor-store stage 27 for MS-033 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 3326. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4191.
- Rehearsal buffer target: 2039 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-27:3326.
- Checkpoint marker: cursor_store_3326.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 28: cursor-store stage 28

The cursor-store stage 28 for MS-033 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 3327. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4208.
- Rehearsal buffer target: 2070 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-28:3327.
- Checkpoint marker: cursor_store_3327.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 29: cursor-store stage 29

The cursor-store stage 29 for MS-033 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 3328. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4225.
- Rehearsal buffer target: 2101 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-29:3328.
- Checkpoint marker: cursor_store_3328.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 30: cursor-store stage 30

The cursor-store stage 30 for MS-033 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 3329. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4242.
- Rehearsal buffer target: 2132 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-30:3329.
- Checkpoint marker: cursor_store_3329.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 31: cursor-store stage 31

The cursor-store stage 31 for MS-033 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 3330. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4259.
- Rehearsal buffer target: 2163 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-31:3330.
- Checkpoint marker: cursor_store_3330.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 32: cursor-store stage 32

The cursor-store stage 32 for MS-033 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 3331. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4276.
- Rehearsal buffer target: 2194 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-32:3331.
- Checkpoint marker: cursor_store_3331.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 33: cursor-store stage 33

The cursor-store stage 33 for MS-033 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 3332. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4293.
- Rehearsal buffer target: 2225 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-33:3332.
- Checkpoint marker: cursor_store_3332.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 34: cursor-store stage 34

The cursor-store stage 34 for MS-033 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 3333. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4310.
- Rehearsal buffer target: 2256 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-34:3333.
- Checkpoint marker: cursor_store_3333.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 35: cursor-store stage 35

The cursor-store stage 35 for MS-033 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 3334. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4327.
- Rehearsal buffer target: 2287 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-35:3334.
- Checkpoint marker: cursor_store_3334.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 36: cursor-store stage 36

The cursor-store stage 36 for MS-033 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 3335. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4344.
- Rehearsal buffer target: 2318 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-36:3335.
- Checkpoint marker: cursor_store_3335.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 37: cursor-store stage 37

The cursor-store stage 37 for MS-033 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 3336. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4361.
- Rehearsal buffer target: 2349 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-37:3336.
- Checkpoint marker: cursor_store_3336.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 38: cursor-store stage 38

The cursor-store stage 38 for MS-033 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 3337. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4378.
- Rehearsal buffer target: 2380 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-38:3337.
- Checkpoint marker: cursor_store_3337.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 39: cursor-store stage 39

The cursor-store stage 39 for MS-033 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 3338. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4395.
- Rehearsal buffer target: 2411 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-39:3338.
- Checkpoint marker: cursor_store_3338.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 40: cursor-store stage 40

The cursor-store stage 40 for MS-033 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 3339. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4412.
- Rehearsal buffer target: 2442 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-40:3339.
- Checkpoint marker: cursor_store_3339.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 41: cursor-store stage 41

The cursor-store stage 41 for MS-033 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 3340. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4429.
- Rehearsal buffer target: 2473 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-41:3340.
- Checkpoint marker: cursor_store_3340.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 42: cursor-store stage 42

The cursor-store stage 42 for MS-033 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 3341. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4446.
- Rehearsal buffer target: 2504 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-42:3341.
- Checkpoint marker: cursor_store_3341.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 43: cursor-store stage 43

The cursor-store stage 43 for MS-033 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 3342. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4463.
- Rehearsal buffer target: 2535 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-43:3342.
- Checkpoint marker: cursor_store_3342.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.

## Detail 44: cursor-store stage 44

The cursor-store stage 44 for MS-033 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 3343. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-033 test double: 4480.
- Rehearsal buffer target: 2566 bytes; this is not a production limit.
- Retry ledger key: MS-033:stage-44:3343.
- Checkpoint marker: cursor_store_3343.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-033.
