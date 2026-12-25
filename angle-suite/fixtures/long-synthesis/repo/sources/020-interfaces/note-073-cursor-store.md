# cursor-store note 073

Component tag: MS-073. This working note records implementation details for
the cursor store area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The cursor-store path handles records assigned to shard group 5. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 350 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-073
topic: cursor-store
instance: 3
retry_delay_ms: 150
shard_group: 5
local_port: 4001
version: "3.1.1"
```

The sample port above belongs only to the local test harness for this note and
is not a production listener. The values here are illustrative; operational
limits live in the policy documents under sources/030-operations.

## Failure handling

If a cursor-store worker misses two consecutive heartbeat windows it is marked
unhealthy and its leases are released. A lease is reclaimed after 16 s.
Replays are idempotent because each record carries its journal offset.

The worker logs a structured line for every transition:

```json
{"component":"MS-073","topic":"cursor-store","event":"lease_renewed","shard":5,"seq":803}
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
seed derived from MS-073 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed cursor-store latency?
- Is the lease reclaim timeout still appropriate for shard group 5?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 073; they do not change
the published API or operational limits.

## Detail 1: cursor-store stage 1

The cursor-store stage 1 for MS-073 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 7300. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4469.
- Rehearsal buffer target: 1273 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-1:7300.
- Checkpoint marker: cursor_store_7300.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 2: cursor-store stage 2

The cursor-store stage 2 for MS-073 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 7301. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4486.
- Rehearsal buffer target: 1304 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-2:7301.
- Checkpoint marker: cursor_store_7301.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 3: cursor-store stage 3

The cursor-store stage 3 for MS-073 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 7302. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4503.
- Rehearsal buffer target: 1335 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-3:7302.
- Checkpoint marker: cursor_store_7302.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 4: cursor-store stage 4

The cursor-store stage 4 for MS-073 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 7303. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4520.
- Rehearsal buffer target: 1366 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-4:7303.
- Checkpoint marker: cursor_store_7303.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 5: cursor-store stage 5

The cursor-store stage 5 for MS-073 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 7304. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4537.
- Rehearsal buffer target: 1397 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-5:7304.
- Checkpoint marker: cursor_store_7304.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 6: cursor-store stage 6

The cursor-store stage 6 for MS-073 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 7305. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4554.
- Rehearsal buffer target: 1428 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-6:7305.
- Checkpoint marker: cursor_store_7305.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 7: cursor-store stage 7

The cursor-store stage 7 for MS-073 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 7306. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4571.
- Rehearsal buffer target: 1459 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-7:7306.
- Checkpoint marker: cursor_store_7306.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 8: cursor-store stage 8

The cursor-store stage 8 for MS-073 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 7307. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4588.
- Rehearsal buffer target: 1490 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-8:7307.
- Checkpoint marker: cursor_store_7307.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 9: cursor-store stage 9

The cursor-store stage 9 for MS-073 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 7308. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4605.
- Rehearsal buffer target: 1521 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-9:7308.
- Checkpoint marker: cursor_store_7308.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 10: cursor-store stage 10

The cursor-store stage 10 for MS-073 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 7309. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4622.
- Rehearsal buffer target: 1552 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-10:7309.
- Checkpoint marker: cursor_store_7309.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 11: cursor-store stage 11

The cursor-store stage 11 for MS-073 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 7310. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4639.
- Rehearsal buffer target: 1583 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-11:7310.
- Checkpoint marker: cursor_store_7310.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 12: cursor-store stage 12

The cursor-store stage 12 for MS-073 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 7311. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4656.
- Rehearsal buffer target: 1614 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-12:7311.
- Checkpoint marker: cursor_store_7311.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 13: cursor-store stage 13

The cursor-store stage 13 for MS-073 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 7312. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4673.
- Rehearsal buffer target: 1645 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-13:7312.
- Checkpoint marker: cursor_store_7312.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 14: cursor-store stage 14

The cursor-store stage 14 for MS-073 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 7313. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4690.
- Rehearsal buffer target: 1676 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-14:7313.
- Checkpoint marker: cursor_store_7313.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 15: cursor-store stage 15

The cursor-store stage 15 for MS-073 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 7314. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4707.
- Rehearsal buffer target: 1707 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-15:7314.
- Checkpoint marker: cursor_store_7314.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 16: cursor-store stage 16

The cursor-store stage 16 for MS-073 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 7315. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4724.
- Rehearsal buffer target: 1738 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-16:7315.
- Checkpoint marker: cursor_store_7315.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 17: cursor-store stage 17

The cursor-store stage 17 for MS-073 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 7316. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4741.
- Rehearsal buffer target: 1769 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-17:7316.
- Checkpoint marker: cursor_store_7316.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 18: cursor-store stage 18

The cursor-store stage 18 for MS-073 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 7317. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4758.
- Rehearsal buffer target: 1800 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-18:7317.
- Checkpoint marker: cursor_store_7317.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 19: cursor-store stage 19

The cursor-store stage 19 for MS-073 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 7318. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4775.
- Rehearsal buffer target: 1831 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-19:7318.
- Checkpoint marker: cursor_store_7318.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 20: cursor-store stage 20

The cursor-store stage 20 for MS-073 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 7319. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4792.
- Rehearsal buffer target: 1862 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-20:7319.
- Checkpoint marker: cursor_store_7319.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 21: cursor-store stage 21

The cursor-store stage 21 for MS-073 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 7320. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4109.
- Rehearsal buffer target: 1893 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-21:7320.
- Checkpoint marker: cursor_store_7320.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 22: cursor-store stage 22

The cursor-store stage 22 for MS-073 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 7321. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4126.
- Rehearsal buffer target: 1924 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-22:7321.
- Checkpoint marker: cursor_store_7321.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 23: cursor-store stage 23

The cursor-store stage 23 for MS-073 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 7322. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4143.
- Rehearsal buffer target: 1955 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-23:7322.
- Checkpoint marker: cursor_store_7322.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 24: cursor-store stage 24

The cursor-store stage 24 for MS-073 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 7323. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4160.
- Rehearsal buffer target: 1986 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-24:7323.
- Checkpoint marker: cursor_store_7323.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 25: cursor-store stage 25

The cursor-store stage 25 for MS-073 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 7324. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4177.
- Rehearsal buffer target: 2017 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-25:7324.
- Checkpoint marker: cursor_store_7324.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 26: cursor-store stage 26

The cursor-store stage 26 for MS-073 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 7325. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4194.
- Rehearsal buffer target: 2048 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-26:7325.
- Checkpoint marker: cursor_store_7325.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 27: cursor-store stage 27

The cursor-store stage 27 for MS-073 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 7326. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4211.
- Rehearsal buffer target: 2079 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-27:7326.
- Checkpoint marker: cursor_store_7326.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 28: cursor-store stage 28

The cursor-store stage 28 for MS-073 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 7327. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4228.
- Rehearsal buffer target: 2110 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-28:7327.
- Checkpoint marker: cursor_store_7327.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 29: cursor-store stage 29

The cursor-store stage 29 for MS-073 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 7328. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4245.
- Rehearsal buffer target: 2141 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-29:7328.
- Checkpoint marker: cursor_store_7328.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 30: cursor-store stage 30

The cursor-store stage 30 for MS-073 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 7329. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4262.
- Rehearsal buffer target: 2172 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-30:7329.
- Checkpoint marker: cursor_store_7329.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 31: cursor-store stage 31

The cursor-store stage 31 for MS-073 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 7330. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4279.
- Rehearsal buffer target: 2203 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-31:7330.
- Checkpoint marker: cursor_store_7330.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 32: cursor-store stage 32

The cursor-store stage 32 for MS-073 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 7331. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4296.
- Rehearsal buffer target: 2234 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-32:7331.
- Checkpoint marker: cursor_store_7331.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 33: cursor-store stage 33

The cursor-store stage 33 for MS-073 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 7332. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4313.
- Rehearsal buffer target: 2265 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-33:7332.
- Checkpoint marker: cursor_store_7332.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 34: cursor-store stage 34

The cursor-store stage 34 for MS-073 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 7333. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4330.
- Rehearsal buffer target: 2296 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-34:7333.
- Checkpoint marker: cursor_store_7333.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 35: cursor-store stage 35

The cursor-store stage 35 for MS-073 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 7334. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4347.
- Rehearsal buffer target: 2327 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-35:7334.
- Checkpoint marker: cursor_store_7334.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 36: cursor-store stage 36

The cursor-store stage 36 for MS-073 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 7335. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4364.
- Rehearsal buffer target: 2358 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-36:7335.
- Checkpoint marker: cursor_store_7335.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 37: cursor-store stage 37

The cursor-store stage 37 for MS-073 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 7336. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4381.
- Rehearsal buffer target: 2389 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-37:7336.
- Checkpoint marker: cursor_store_7336.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 38: cursor-store stage 38

The cursor-store stage 38 for MS-073 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 7337. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4398.
- Rehearsal buffer target: 2420 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-38:7337.
- Checkpoint marker: cursor_store_7337.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 39: cursor-store stage 39

The cursor-store stage 39 for MS-073 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 7338. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4415.
- Rehearsal buffer target: 2451 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-39:7338.
- Checkpoint marker: cursor_store_7338.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 40: cursor-store stage 40

The cursor-store stage 40 for MS-073 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 7339. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4432.
- Rehearsal buffer target: 2482 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-40:7339.
- Checkpoint marker: cursor_store_7339.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 41: cursor-store stage 41

The cursor-store stage 41 for MS-073 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 7340. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4449.
- Rehearsal buffer target: 2513 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-41:7340.
- Checkpoint marker: cursor_store_7340.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 42: cursor-store stage 42

The cursor-store stage 42 for MS-073 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 7341. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4466.
- Rehearsal buffer target: 2544 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-42:7341.
- Checkpoint marker: cursor_store_7341.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 43: cursor-store stage 43

The cursor-store stage 43 for MS-073 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 7342. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4483.
- Rehearsal buffer target: 2575 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-43:7342.
- Checkpoint marker: cursor_store_7342.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.

## Detail 44: cursor-store stage 44

The cursor-store stage 44 for MS-073 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 7343. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-073 test double: 4500.
- Rehearsal buffer target: 2606 bytes; this is not a production limit.
- Retry ledger key: MS-073:stage-44:7343.
- Checkpoint marker: cursor_store_7343.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-073.
