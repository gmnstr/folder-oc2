# cursor-store note 025

Component tag: MS-025. This working note records implementation details for
the cursor store area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The cursor-store path handles records assigned to shard group 8. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 400 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-025
topic: cursor-store
instance: 0
retry_delay_ms: 450
shard_group: 8
local_port: 4025
version: "3.1.7"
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
{"component":"MS-025","topic":"cursor-store","event":"lease_renewed","shard":8,"seq":275}
```

## Validation rules

1. Reject records with an empty key or a key longer than 512 bytes.
2. Reject records whose serialized value exceeds 4096 bytes in the test encoder.
3. Compute the CRC before enqueuing; recompute after dequeue.
4. Never trust a cursor that moves backwards within the same session.

## Testing notes

The cursor-store test fixture creates 6 synthetic records and checks
that cursor movement is strictly monotonic. Test names include
`cursor-store.lease-renewal` and `cursor-store.replay`. The fixture runs with a fixed
seed derived from MS-025 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed cursor-store latency?
- Is the lease reclaim timeout still appropriate for shard group 8?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 025; they do not change
the published API or operational limits.

## Detail 1: cursor-store stage 1

The cursor-store stage 1 for MS-025 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 2500. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4725.
- Rehearsal buffer target: 1225 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-1:2500.
- Checkpoint marker: cursor_store_2500.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 2: cursor-store stage 2

The cursor-store stage 2 for MS-025 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 2501. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4742.
- Rehearsal buffer target: 1256 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-2:2501.
- Checkpoint marker: cursor_store_2501.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 3: cursor-store stage 3

The cursor-store stage 3 for MS-025 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 2502. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4759.
- Rehearsal buffer target: 1287 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-3:2502.
- Checkpoint marker: cursor_store_2502.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 4: cursor-store stage 4

The cursor-store stage 4 for MS-025 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 2503. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4776.
- Rehearsal buffer target: 1318 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-4:2503.
- Checkpoint marker: cursor_store_2503.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 5: cursor-store stage 5

The cursor-store stage 5 for MS-025 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 2504. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4793.
- Rehearsal buffer target: 1349 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-5:2504.
- Checkpoint marker: cursor_store_2504.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 6: cursor-store stage 6

The cursor-store stage 6 for MS-025 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 2505. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4110.
- Rehearsal buffer target: 1380 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-6:2505.
- Checkpoint marker: cursor_store_2505.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 7: cursor-store stage 7

The cursor-store stage 7 for MS-025 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 2506. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4127.
- Rehearsal buffer target: 1411 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-7:2506.
- Checkpoint marker: cursor_store_2506.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 8: cursor-store stage 8

The cursor-store stage 8 for MS-025 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 2507. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4144.
- Rehearsal buffer target: 1442 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-8:2507.
- Checkpoint marker: cursor_store_2507.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 9: cursor-store stage 9

The cursor-store stage 9 for MS-025 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 2508. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4161.
- Rehearsal buffer target: 1473 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-9:2508.
- Checkpoint marker: cursor_store_2508.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 10: cursor-store stage 10

The cursor-store stage 10 for MS-025 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 2509. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4178.
- Rehearsal buffer target: 1504 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-10:2509.
- Checkpoint marker: cursor_store_2509.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 11: cursor-store stage 11

The cursor-store stage 11 for MS-025 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 2510. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4195.
- Rehearsal buffer target: 1535 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-11:2510.
- Checkpoint marker: cursor_store_2510.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 12: cursor-store stage 12

The cursor-store stage 12 for MS-025 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 2511. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4212.
- Rehearsal buffer target: 1566 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-12:2511.
- Checkpoint marker: cursor_store_2511.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 13: cursor-store stage 13

The cursor-store stage 13 for MS-025 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 2512. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4229.
- Rehearsal buffer target: 1597 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-13:2512.
- Checkpoint marker: cursor_store_2512.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 14: cursor-store stage 14

The cursor-store stage 14 for MS-025 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 2513. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4246.
- Rehearsal buffer target: 1628 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-14:2513.
- Checkpoint marker: cursor_store_2513.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 15: cursor-store stage 15

The cursor-store stage 15 for MS-025 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 2514. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4263.
- Rehearsal buffer target: 1659 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-15:2514.
- Checkpoint marker: cursor_store_2514.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 16: cursor-store stage 16

The cursor-store stage 16 for MS-025 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 2515. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4280.
- Rehearsal buffer target: 1690 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-16:2515.
- Checkpoint marker: cursor_store_2515.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 17: cursor-store stage 17

The cursor-store stage 17 for MS-025 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 2516. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4297.
- Rehearsal buffer target: 1721 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-17:2516.
- Checkpoint marker: cursor_store_2516.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 18: cursor-store stage 18

The cursor-store stage 18 for MS-025 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 2517. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4314.
- Rehearsal buffer target: 1752 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-18:2517.
- Checkpoint marker: cursor_store_2517.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 19: cursor-store stage 19

The cursor-store stage 19 for MS-025 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 2518. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4331.
- Rehearsal buffer target: 1783 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-19:2518.
- Checkpoint marker: cursor_store_2518.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 20: cursor-store stage 20

The cursor-store stage 20 for MS-025 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 2519. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4348.
- Rehearsal buffer target: 1814 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-20:2519.
- Checkpoint marker: cursor_store_2519.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 21: cursor-store stage 21

The cursor-store stage 21 for MS-025 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 2520. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4365.
- Rehearsal buffer target: 1845 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-21:2520.
- Checkpoint marker: cursor_store_2520.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 22: cursor-store stage 22

The cursor-store stage 22 for MS-025 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 2521. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4382.
- Rehearsal buffer target: 1876 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-22:2521.
- Checkpoint marker: cursor_store_2521.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 23: cursor-store stage 23

The cursor-store stage 23 for MS-025 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 2522. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4399.
- Rehearsal buffer target: 1907 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-23:2522.
- Checkpoint marker: cursor_store_2522.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 24: cursor-store stage 24

The cursor-store stage 24 for MS-025 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 2523. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4416.
- Rehearsal buffer target: 1938 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-24:2523.
- Checkpoint marker: cursor_store_2523.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 25: cursor-store stage 25

The cursor-store stage 25 for MS-025 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 2524. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4433.
- Rehearsal buffer target: 1969 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-25:2524.
- Checkpoint marker: cursor_store_2524.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 26: cursor-store stage 26

The cursor-store stage 26 for MS-025 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 2525. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4450.
- Rehearsal buffer target: 2000 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-26:2525.
- Checkpoint marker: cursor_store_2525.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 27: cursor-store stage 27

The cursor-store stage 27 for MS-025 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 2526. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4467.
- Rehearsal buffer target: 2031 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-27:2526.
- Checkpoint marker: cursor_store_2526.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 28: cursor-store stage 28

The cursor-store stage 28 for MS-025 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 2527. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4484.
- Rehearsal buffer target: 2062 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-28:2527.
- Checkpoint marker: cursor_store_2527.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 29: cursor-store stage 29

The cursor-store stage 29 for MS-025 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 2528. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4501.
- Rehearsal buffer target: 2093 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-29:2528.
- Checkpoint marker: cursor_store_2528.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 30: cursor-store stage 30

The cursor-store stage 30 for MS-025 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 2529. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4518.
- Rehearsal buffer target: 2124 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-30:2529.
- Checkpoint marker: cursor_store_2529.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 31: cursor-store stage 31

The cursor-store stage 31 for MS-025 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 2530. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4535.
- Rehearsal buffer target: 2155 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-31:2530.
- Checkpoint marker: cursor_store_2530.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 32: cursor-store stage 32

The cursor-store stage 32 for MS-025 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 2531. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4552.
- Rehearsal buffer target: 2186 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-32:2531.
- Checkpoint marker: cursor_store_2531.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 33: cursor-store stage 33

The cursor-store stage 33 for MS-025 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 2532. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4569.
- Rehearsal buffer target: 2217 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-33:2532.
- Checkpoint marker: cursor_store_2532.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 34: cursor-store stage 34

The cursor-store stage 34 for MS-025 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 2533. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4586.
- Rehearsal buffer target: 2248 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-34:2533.
- Checkpoint marker: cursor_store_2533.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 35: cursor-store stage 35

The cursor-store stage 35 for MS-025 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 2534. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4603.
- Rehearsal buffer target: 2279 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-35:2534.
- Checkpoint marker: cursor_store_2534.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 36: cursor-store stage 36

The cursor-store stage 36 for MS-025 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 2535. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4620.
- Rehearsal buffer target: 2310 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-36:2535.
- Checkpoint marker: cursor_store_2535.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 37: cursor-store stage 37

The cursor-store stage 37 for MS-025 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 2536. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4637.
- Rehearsal buffer target: 2341 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-37:2536.
- Checkpoint marker: cursor_store_2536.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 38: cursor-store stage 38

The cursor-store stage 38 for MS-025 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 2537. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4654.
- Rehearsal buffer target: 2372 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-38:2537.
- Checkpoint marker: cursor_store_2537.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 39: cursor-store stage 39

The cursor-store stage 39 for MS-025 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 2538. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4671.
- Rehearsal buffer target: 2403 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-39:2538.
- Checkpoint marker: cursor_store_2538.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 40: cursor-store stage 40

The cursor-store stage 40 for MS-025 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 2539. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4688.
- Rehearsal buffer target: 2434 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-40:2539.
- Checkpoint marker: cursor_store_2539.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 41: cursor-store stage 41

The cursor-store stage 41 for MS-025 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 2540. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4705.
- Rehearsal buffer target: 2465 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-41:2540.
- Checkpoint marker: cursor_store_2540.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 42: cursor-store stage 42

The cursor-store stage 42 for MS-025 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 2541. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4722.
- Rehearsal buffer target: 2496 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-42:2541.
- Checkpoint marker: cursor_store_2541.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 43: cursor-store stage 43

The cursor-store stage 43 for MS-025 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 2542. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4739.
- Rehearsal buffer target: 2527 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-43:2542.
- Checkpoint marker: cursor_store_2542.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.

## Detail 44: cursor-store stage 44

The cursor-store stage 44 for MS-025 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 2543. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-025 test double: 4756.
- Rehearsal buffer target: 2558 bytes; this is not a production limit.
- Retry ledger key: MS-025:stage-44:2543.
- Checkpoint marker: cursor_store_2543.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-025.
