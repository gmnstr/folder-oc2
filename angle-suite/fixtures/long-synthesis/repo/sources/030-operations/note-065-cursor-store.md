# cursor-store note 065

Component tag: MS-065. This working note records implementation details for
the cursor store area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The cursor-store path handles records assigned to shard group 14. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 300 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-065
topic: cursor-store
instance: 0
retry_delay_ms: 200
shard_group: 14
local_port: 4605
version: "3.1.2"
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
{"component":"MS-065","topic":"cursor-store","event":"lease_renewed","shard":14,"seq":715}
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
seed derived from MS-065 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed cursor-store latency?
- Is the lease reclaim timeout still appropriate for shard group 14?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 065; they do not change
the published API or operational limits.

## Detail 1: cursor-store stage 1

The cursor-store stage 1 for MS-065 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 6500. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4745.
- Rehearsal buffer target: 1265 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-1:6500.
- Checkpoint marker: cursor_store_6500.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 2: cursor-store stage 2

The cursor-store stage 2 for MS-065 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 6501. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4762.
- Rehearsal buffer target: 1296 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-2:6501.
- Checkpoint marker: cursor_store_6501.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 3: cursor-store stage 3

The cursor-store stage 3 for MS-065 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 6502. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4779.
- Rehearsal buffer target: 1327 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-3:6502.
- Checkpoint marker: cursor_store_6502.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 4: cursor-store stage 4

The cursor-store stage 4 for MS-065 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 6503. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4796.
- Rehearsal buffer target: 1358 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-4:6503.
- Checkpoint marker: cursor_store_6503.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 5: cursor-store stage 5

The cursor-store stage 5 for MS-065 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 6504. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4113.
- Rehearsal buffer target: 1389 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-5:6504.
- Checkpoint marker: cursor_store_6504.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 6: cursor-store stage 6

The cursor-store stage 6 for MS-065 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 6505. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4130.
- Rehearsal buffer target: 1420 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-6:6505.
- Checkpoint marker: cursor_store_6505.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 7: cursor-store stage 7

The cursor-store stage 7 for MS-065 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 6506. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4147.
- Rehearsal buffer target: 1451 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-7:6506.
- Checkpoint marker: cursor_store_6506.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 8: cursor-store stage 8

The cursor-store stage 8 for MS-065 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 6507. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4164.
- Rehearsal buffer target: 1482 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-8:6507.
- Checkpoint marker: cursor_store_6507.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 9: cursor-store stage 9

The cursor-store stage 9 for MS-065 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 6508. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4181.
- Rehearsal buffer target: 1513 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-9:6508.
- Checkpoint marker: cursor_store_6508.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 10: cursor-store stage 10

The cursor-store stage 10 for MS-065 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 6509. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4198.
- Rehearsal buffer target: 1544 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-10:6509.
- Checkpoint marker: cursor_store_6509.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 11: cursor-store stage 11

The cursor-store stage 11 for MS-065 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 6510. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4215.
- Rehearsal buffer target: 1575 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-11:6510.
- Checkpoint marker: cursor_store_6510.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 12: cursor-store stage 12

The cursor-store stage 12 for MS-065 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 6511. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4232.
- Rehearsal buffer target: 1606 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-12:6511.
- Checkpoint marker: cursor_store_6511.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 13: cursor-store stage 13

The cursor-store stage 13 for MS-065 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 6512. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4249.
- Rehearsal buffer target: 1637 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-13:6512.
- Checkpoint marker: cursor_store_6512.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 14: cursor-store stage 14

The cursor-store stage 14 for MS-065 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 6513. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4266.
- Rehearsal buffer target: 1668 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-14:6513.
- Checkpoint marker: cursor_store_6513.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 15: cursor-store stage 15

The cursor-store stage 15 for MS-065 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 6514. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4283.
- Rehearsal buffer target: 1699 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-15:6514.
- Checkpoint marker: cursor_store_6514.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 16: cursor-store stage 16

The cursor-store stage 16 for MS-065 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 6515. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4300.
- Rehearsal buffer target: 1730 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-16:6515.
- Checkpoint marker: cursor_store_6515.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 17: cursor-store stage 17

The cursor-store stage 17 for MS-065 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 6516. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4317.
- Rehearsal buffer target: 1761 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-17:6516.
- Checkpoint marker: cursor_store_6516.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 18: cursor-store stage 18

The cursor-store stage 18 for MS-065 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 6517. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4334.
- Rehearsal buffer target: 1792 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-18:6517.
- Checkpoint marker: cursor_store_6517.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 19: cursor-store stage 19

The cursor-store stage 19 for MS-065 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 6518. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4351.
- Rehearsal buffer target: 1823 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-19:6518.
- Checkpoint marker: cursor_store_6518.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 20: cursor-store stage 20

The cursor-store stage 20 for MS-065 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 6519. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4368.
- Rehearsal buffer target: 1854 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-20:6519.
- Checkpoint marker: cursor_store_6519.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 21: cursor-store stage 21

The cursor-store stage 21 for MS-065 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 6520. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4385.
- Rehearsal buffer target: 1885 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-21:6520.
- Checkpoint marker: cursor_store_6520.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 22: cursor-store stage 22

The cursor-store stage 22 for MS-065 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 6521. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4402.
- Rehearsal buffer target: 1916 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-22:6521.
- Checkpoint marker: cursor_store_6521.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 23: cursor-store stage 23

The cursor-store stage 23 for MS-065 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 6522. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4419.
- Rehearsal buffer target: 1947 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-23:6522.
- Checkpoint marker: cursor_store_6522.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 24: cursor-store stage 24

The cursor-store stage 24 for MS-065 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 6523. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4436.
- Rehearsal buffer target: 1978 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-24:6523.
- Checkpoint marker: cursor_store_6523.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 25: cursor-store stage 25

The cursor-store stage 25 for MS-065 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 6524. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4453.
- Rehearsal buffer target: 2009 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-25:6524.
- Checkpoint marker: cursor_store_6524.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 26: cursor-store stage 26

The cursor-store stage 26 for MS-065 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 6525. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4470.
- Rehearsal buffer target: 2040 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-26:6525.
- Checkpoint marker: cursor_store_6525.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 27: cursor-store stage 27

The cursor-store stage 27 for MS-065 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 6526. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4487.
- Rehearsal buffer target: 2071 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-27:6526.
- Checkpoint marker: cursor_store_6526.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 28: cursor-store stage 28

The cursor-store stage 28 for MS-065 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 6527. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4504.
- Rehearsal buffer target: 2102 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-28:6527.
- Checkpoint marker: cursor_store_6527.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 29: cursor-store stage 29

The cursor-store stage 29 for MS-065 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 6528. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4521.
- Rehearsal buffer target: 2133 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-29:6528.
- Checkpoint marker: cursor_store_6528.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 30: cursor-store stage 30

The cursor-store stage 30 for MS-065 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 6529. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4538.
- Rehearsal buffer target: 2164 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-30:6529.
- Checkpoint marker: cursor_store_6529.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 31: cursor-store stage 31

The cursor-store stage 31 for MS-065 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 6530. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4555.
- Rehearsal buffer target: 2195 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-31:6530.
- Checkpoint marker: cursor_store_6530.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 32: cursor-store stage 32

The cursor-store stage 32 for MS-065 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 6531. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4572.
- Rehearsal buffer target: 2226 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-32:6531.
- Checkpoint marker: cursor_store_6531.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 33: cursor-store stage 33

The cursor-store stage 33 for MS-065 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 6532. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4589.
- Rehearsal buffer target: 2257 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-33:6532.
- Checkpoint marker: cursor_store_6532.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 34: cursor-store stage 34

The cursor-store stage 34 for MS-065 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 6533. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4606.
- Rehearsal buffer target: 2288 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-34:6533.
- Checkpoint marker: cursor_store_6533.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 35: cursor-store stage 35

The cursor-store stage 35 for MS-065 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 6534. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4623.
- Rehearsal buffer target: 2319 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-35:6534.
- Checkpoint marker: cursor_store_6534.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 36: cursor-store stage 36

The cursor-store stage 36 for MS-065 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 6535. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4640.
- Rehearsal buffer target: 2350 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-36:6535.
- Checkpoint marker: cursor_store_6535.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 37: cursor-store stage 37

The cursor-store stage 37 for MS-065 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 6536. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4657.
- Rehearsal buffer target: 2381 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-37:6536.
- Checkpoint marker: cursor_store_6536.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 38: cursor-store stage 38

The cursor-store stage 38 for MS-065 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 6537. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4674.
- Rehearsal buffer target: 2412 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-38:6537.
- Checkpoint marker: cursor_store_6537.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 39: cursor-store stage 39

The cursor-store stage 39 for MS-065 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 6538. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4691.
- Rehearsal buffer target: 2443 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-39:6538.
- Checkpoint marker: cursor_store_6538.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 40: cursor-store stage 40

The cursor-store stage 40 for MS-065 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 6539. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4708.
- Rehearsal buffer target: 2474 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-40:6539.
- Checkpoint marker: cursor_store_6539.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 41: cursor-store stage 41

The cursor-store stage 41 for MS-065 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 6540. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4725.
- Rehearsal buffer target: 2505 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-41:6540.
- Checkpoint marker: cursor_store_6540.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 42: cursor-store stage 42

The cursor-store stage 42 for MS-065 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 6541. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4742.
- Rehearsal buffer target: 2536 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-42:6541.
- Checkpoint marker: cursor_store_6541.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 43: cursor-store stage 43

The cursor-store stage 43 for MS-065 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 6542. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4759.
- Rehearsal buffer target: 2567 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-43:6542.
- Checkpoint marker: cursor_store_6542.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.

## Detail 44: cursor-store stage 44

The cursor-store stage 44 for MS-065 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 6543. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-065 test double: 4776.
- Rehearsal buffer target: 2598 bytes; this is not a production limit.
- Retry ledger key: MS-065:stage-44:6543.
- Checkpoint marker: cursor_store_6543.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-065.
