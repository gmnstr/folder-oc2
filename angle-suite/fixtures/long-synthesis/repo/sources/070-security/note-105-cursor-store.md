# cursor-store note 105

Component tag: MS-105. This working note records implementation details for
the cursor store area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The cursor-store path handles records assigned to shard group 3. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 200 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-105
topic: cursor-store
instance: 0
retry_delay_ms: 400
shard_group: 3
local_port: 4285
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
{"component":"MS-105","topic":"cursor-store","event":"lease_renewed","shard":3,"seq":1155}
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
seed derived from MS-105 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed cursor-store latency?
- Is the lease reclaim timeout still appropriate for shard group 3?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 105; they do not change
the published API or operational limits.

## Detail 1: cursor-store stage 1

The cursor-store stage 1 for MS-105 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 10500. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4765.
- Rehearsal buffer target: 1305 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-1:10500.
- Checkpoint marker: cursor_store_10500.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 2: cursor-store stage 2

The cursor-store stage 2 for MS-105 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 10501. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4782.
- Rehearsal buffer target: 1336 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-2:10501.
- Checkpoint marker: cursor_store_10501.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 3: cursor-store stage 3

The cursor-store stage 3 for MS-105 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 10502. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4799.
- Rehearsal buffer target: 1367 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-3:10502.
- Checkpoint marker: cursor_store_10502.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 4: cursor-store stage 4

The cursor-store stage 4 for MS-105 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 10503. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4116.
- Rehearsal buffer target: 1398 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-4:10503.
- Checkpoint marker: cursor_store_10503.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 5: cursor-store stage 5

The cursor-store stage 5 for MS-105 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 10504. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4133.
- Rehearsal buffer target: 1429 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-5:10504.
- Checkpoint marker: cursor_store_10504.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 6: cursor-store stage 6

The cursor-store stage 6 for MS-105 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 10505. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4150.
- Rehearsal buffer target: 1460 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-6:10505.
- Checkpoint marker: cursor_store_10505.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 7: cursor-store stage 7

The cursor-store stage 7 for MS-105 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 10506. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4167.
- Rehearsal buffer target: 1491 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-7:10506.
- Checkpoint marker: cursor_store_10506.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 8: cursor-store stage 8

The cursor-store stage 8 for MS-105 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 10507. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4184.
- Rehearsal buffer target: 1522 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-8:10507.
- Checkpoint marker: cursor_store_10507.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 9: cursor-store stage 9

The cursor-store stage 9 for MS-105 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 10508. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4201.
- Rehearsal buffer target: 1553 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-9:10508.
- Checkpoint marker: cursor_store_10508.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 10: cursor-store stage 10

The cursor-store stage 10 for MS-105 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 10509. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4218.
- Rehearsal buffer target: 1584 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-10:10509.
- Checkpoint marker: cursor_store_10509.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 11: cursor-store stage 11

The cursor-store stage 11 for MS-105 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 10510. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4235.
- Rehearsal buffer target: 1615 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-11:10510.
- Checkpoint marker: cursor_store_10510.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 12: cursor-store stage 12

The cursor-store stage 12 for MS-105 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 10511. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4252.
- Rehearsal buffer target: 1646 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-12:10511.
- Checkpoint marker: cursor_store_10511.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 13: cursor-store stage 13

The cursor-store stage 13 for MS-105 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 10512. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4269.
- Rehearsal buffer target: 1677 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-13:10512.
- Checkpoint marker: cursor_store_10512.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 14: cursor-store stage 14

The cursor-store stage 14 for MS-105 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 10513. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4286.
- Rehearsal buffer target: 1708 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-14:10513.
- Checkpoint marker: cursor_store_10513.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 15: cursor-store stage 15

The cursor-store stage 15 for MS-105 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 10514. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4303.
- Rehearsal buffer target: 1739 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-15:10514.
- Checkpoint marker: cursor_store_10514.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 16: cursor-store stage 16

The cursor-store stage 16 for MS-105 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 10515. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4320.
- Rehearsal buffer target: 1770 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-16:10515.
- Checkpoint marker: cursor_store_10515.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 17: cursor-store stage 17

The cursor-store stage 17 for MS-105 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 10516. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4337.
- Rehearsal buffer target: 1801 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-17:10516.
- Checkpoint marker: cursor_store_10516.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 18: cursor-store stage 18

The cursor-store stage 18 for MS-105 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 10517. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4354.
- Rehearsal buffer target: 1832 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-18:10517.
- Checkpoint marker: cursor_store_10517.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 19: cursor-store stage 19

The cursor-store stage 19 for MS-105 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 10518. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4371.
- Rehearsal buffer target: 1863 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-19:10518.
- Checkpoint marker: cursor_store_10518.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 20: cursor-store stage 20

The cursor-store stage 20 for MS-105 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 10519. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4388.
- Rehearsal buffer target: 1894 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-20:10519.
- Checkpoint marker: cursor_store_10519.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 21: cursor-store stage 21

The cursor-store stage 21 for MS-105 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 10520. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4405.
- Rehearsal buffer target: 1925 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-21:10520.
- Checkpoint marker: cursor_store_10520.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 22: cursor-store stage 22

The cursor-store stage 22 for MS-105 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 10521. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4422.
- Rehearsal buffer target: 1956 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-22:10521.
- Checkpoint marker: cursor_store_10521.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 23: cursor-store stage 23

The cursor-store stage 23 for MS-105 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 10522. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4439.
- Rehearsal buffer target: 1987 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-23:10522.
- Checkpoint marker: cursor_store_10522.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 24: cursor-store stage 24

The cursor-store stage 24 for MS-105 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 10523. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4456.
- Rehearsal buffer target: 2018 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-24:10523.
- Checkpoint marker: cursor_store_10523.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 25: cursor-store stage 25

The cursor-store stage 25 for MS-105 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 10524. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4473.
- Rehearsal buffer target: 2049 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-25:10524.
- Checkpoint marker: cursor_store_10524.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 26: cursor-store stage 26

The cursor-store stage 26 for MS-105 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 10525. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4490.
- Rehearsal buffer target: 2080 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-26:10525.
- Checkpoint marker: cursor_store_10525.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 27: cursor-store stage 27

The cursor-store stage 27 for MS-105 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 10526. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4507.
- Rehearsal buffer target: 2111 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-27:10526.
- Checkpoint marker: cursor_store_10526.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 28: cursor-store stage 28

The cursor-store stage 28 for MS-105 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 10527. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4524.
- Rehearsal buffer target: 2142 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-28:10527.
- Checkpoint marker: cursor_store_10527.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 29: cursor-store stage 29

The cursor-store stage 29 for MS-105 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 10528. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4541.
- Rehearsal buffer target: 2173 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-29:10528.
- Checkpoint marker: cursor_store_10528.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 30: cursor-store stage 30

The cursor-store stage 30 for MS-105 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 10529. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4558.
- Rehearsal buffer target: 2204 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-30:10529.
- Checkpoint marker: cursor_store_10529.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 31: cursor-store stage 31

The cursor-store stage 31 for MS-105 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 10530. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4575.
- Rehearsal buffer target: 2235 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-31:10530.
- Checkpoint marker: cursor_store_10530.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 32: cursor-store stage 32

The cursor-store stage 32 for MS-105 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 10531. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4592.
- Rehearsal buffer target: 2266 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-32:10531.
- Checkpoint marker: cursor_store_10531.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 33: cursor-store stage 33

The cursor-store stage 33 for MS-105 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 10532. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4609.
- Rehearsal buffer target: 2297 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-33:10532.
- Checkpoint marker: cursor_store_10532.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 34: cursor-store stage 34

The cursor-store stage 34 for MS-105 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 10533. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4626.
- Rehearsal buffer target: 2328 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-34:10533.
- Checkpoint marker: cursor_store_10533.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 35: cursor-store stage 35

The cursor-store stage 35 for MS-105 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 10534. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4643.
- Rehearsal buffer target: 2359 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-35:10534.
- Checkpoint marker: cursor_store_10534.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 36: cursor-store stage 36

The cursor-store stage 36 for MS-105 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 10535. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4660.
- Rehearsal buffer target: 2390 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-36:10535.
- Checkpoint marker: cursor_store_10535.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 37: cursor-store stage 37

The cursor-store stage 37 for MS-105 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 10536. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4677.
- Rehearsal buffer target: 2421 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-37:10536.
- Checkpoint marker: cursor_store_10536.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 38: cursor-store stage 38

The cursor-store stage 38 for MS-105 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 10537. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4694.
- Rehearsal buffer target: 2452 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-38:10537.
- Checkpoint marker: cursor_store_10537.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 39: cursor-store stage 39

The cursor-store stage 39 for MS-105 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 10538. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4711.
- Rehearsal buffer target: 2483 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-39:10538.
- Checkpoint marker: cursor_store_10538.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 40: cursor-store stage 40

The cursor-store stage 40 for MS-105 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 10539. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4728.
- Rehearsal buffer target: 2514 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-40:10539.
- Checkpoint marker: cursor_store_10539.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 41: cursor-store stage 41

The cursor-store stage 41 for MS-105 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 10540. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4745.
- Rehearsal buffer target: 2545 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-41:10540.
- Checkpoint marker: cursor_store_10540.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 42: cursor-store stage 42

The cursor-store stage 42 for MS-105 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 10541. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4762.
- Rehearsal buffer target: 2576 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-42:10541.
- Checkpoint marker: cursor_store_10541.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 43: cursor-store stage 43

The cursor-store stage 43 for MS-105 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 10542. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4779.
- Rehearsal buffer target: 2607 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-43:10542.
- Checkpoint marker: cursor_store_10542.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.

## Detail 44: cursor-store stage 44

The cursor-store stage 44 for MS-105 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 10543. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-105 test double: 4796.
- Rehearsal buffer target: 2638 bytes; this is not a production limit.
- Retry ledger key: MS-105:stage-44:10543.
- Checkpoint marker: cursor_store_10543.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-105.
