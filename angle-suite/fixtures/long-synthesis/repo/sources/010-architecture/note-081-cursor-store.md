# cursor-store note 081

Component tag: MS-081. This working note records implementation details for
the cursor store area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The cursor-store path handles records assigned to shard group 13. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 400 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-081
topic: cursor-store
instance: 1
retry_delay_ms: 100
shard_group: 13
local_port: 4297
version: "3.1.0"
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
{"component":"MS-081","topic":"cursor-store","event":"lease_renewed","shard":13,"seq":891}
```

## Validation rules

1. Reject records with an empty key or a key longer than 512 bytes.
2. Reject records whose serialized value exceeds 4608 bytes in the test encoder.
3. Compute the CRC before enqueuing; recompute after dequeue.
4. Never trust a cursor that moves backwards within the same session.

## Testing notes

The cursor-store test fixture creates 6 synthetic records and checks
that cursor movement is strictly monotonic. Test names include
`cursor-store.lease-renewal` and `cursor-store.replay`. The fixture runs with a fixed
seed derived from MS-081 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed cursor-store latency?
- Is the lease reclaim timeout still appropriate for shard group 13?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 081; they do not change
the published API or operational limits.

## Detail 1: cursor-store stage 1

The cursor-store stage 1 for MS-081 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 8100. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4193.
- Rehearsal buffer target: 1281 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-1:8100.
- Checkpoint marker: cursor_store_8100.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 2: cursor-store stage 2

The cursor-store stage 2 for MS-081 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 8101. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4210.
- Rehearsal buffer target: 1312 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-2:8101.
- Checkpoint marker: cursor_store_8101.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 3: cursor-store stage 3

The cursor-store stage 3 for MS-081 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 8102. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4227.
- Rehearsal buffer target: 1343 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-3:8102.
- Checkpoint marker: cursor_store_8102.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 4: cursor-store stage 4

The cursor-store stage 4 for MS-081 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 8103. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4244.
- Rehearsal buffer target: 1374 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-4:8103.
- Checkpoint marker: cursor_store_8103.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 5: cursor-store stage 5

The cursor-store stage 5 for MS-081 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 8104. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4261.
- Rehearsal buffer target: 1405 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-5:8104.
- Checkpoint marker: cursor_store_8104.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 6: cursor-store stage 6

The cursor-store stage 6 for MS-081 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 8105. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4278.
- Rehearsal buffer target: 1436 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-6:8105.
- Checkpoint marker: cursor_store_8105.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 7: cursor-store stage 7

The cursor-store stage 7 for MS-081 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 8106. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4295.
- Rehearsal buffer target: 1467 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-7:8106.
- Checkpoint marker: cursor_store_8106.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 8: cursor-store stage 8

The cursor-store stage 8 for MS-081 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 8107. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4312.
- Rehearsal buffer target: 1498 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-8:8107.
- Checkpoint marker: cursor_store_8107.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 9: cursor-store stage 9

The cursor-store stage 9 for MS-081 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 8108. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4329.
- Rehearsal buffer target: 1529 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-9:8108.
- Checkpoint marker: cursor_store_8108.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 10: cursor-store stage 10

The cursor-store stage 10 for MS-081 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 8109. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4346.
- Rehearsal buffer target: 1560 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-10:8109.
- Checkpoint marker: cursor_store_8109.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 11: cursor-store stage 11

The cursor-store stage 11 for MS-081 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 8110. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4363.
- Rehearsal buffer target: 1591 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-11:8110.
- Checkpoint marker: cursor_store_8110.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 12: cursor-store stage 12

The cursor-store stage 12 for MS-081 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 8111. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4380.
- Rehearsal buffer target: 1622 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-12:8111.
- Checkpoint marker: cursor_store_8111.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 13: cursor-store stage 13

The cursor-store stage 13 for MS-081 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 8112. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4397.
- Rehearsal buffer target: 1653 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-13:8112.
- Checkpoint marker: cursor_store_8112.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 14: cursor-store stage 14

The cursor-store stage 14 for MS-081 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 8113. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4414.
- Rehearsal buffer target: 1684 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-14:8113.
- Checkpoint marker: cursor_store_8113.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 15: cursor-store stage 15

The cursor-store stage 15 for MS-081 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 8114. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4431.
- Rehearsal buffer target: 1715 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-15:8114.
- Checkpoint marker: cursor_store_8114.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 16: cursor-store stage 16

The cursor-store stage 16 for MS-081 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 8115. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4448.
- Rehearsal buffer target: 1746 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-16:8115.
- Checkpoint marker: cursor_store_8115.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 17: cursor-store stage 17

The cursor-store stage 17 for MS-081 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 8116. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4465.
- Rehearsal buffer target: 1777 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-17:8116.
- Checkpoint marker: cursor_store_8116.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 18: cursor-store stage 18

The cursor-store stage 18 for MS-081 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 8117. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4482.
- Rehearsal buffer target: 1808 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-18:8117.
- Checkpoint marker: cursor_store_8117.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 19: cursor-store stage 19

The cursor-store stage 19 for MS-081 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 8118. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4499.
- Rehearsal buffer target: 1839 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-19:8118.
- Checkpoint marker: cursor_store_8118.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 20: cursor-store stage 20

The cursor-store stage 20 for MS-081 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 8119. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4516.
- Rehearsal buffer target: 1870 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-20:8119.
- Checkpoint marker: cursor_store_8119.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 21: cursor-store stage 21

The cursor-store stage 21 for MS-081 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 8120. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4533.
- Rehearsal buffer target: 1901 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-21:8120.
- Checkpoint marker: cursor_store_8120.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 22: cursor-store stage 22

The cursor-store stage 22 for MS-081 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 8121. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4550.
- Rehearsal buffer target: 1932 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-22:8121.
- Checkpoint marker: cursor_store_8121.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 23: cursor-store stage 23

The cursor-store stage 23 for MS-081 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 8122. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4567.
- Rehearsal buffer target: 1963 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-23:8122.
- Checkpoint marker: cursor_store_8122.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 24: cursor-store stage 24

The cursor-store stage 24 for MS-081 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 8123. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4584.
- Rehearsal buffer target: 1994 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-24:8123.
- Checkpoint marker: cursor_store_8123.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 25: cursor-store stage 25

The cursor-store stage 25 for MS-081 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 8124. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4601.
- Rehearsal buffer target: 2025 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-25:8124.
- Checkpoint marker: cursor_store_8124.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 26: cursor-store stage 26

The cursor-store stage 26 for MS-081 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 8125. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4618.
- Rehearsal buffer target: 2056 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-26:8125.
- Checkpoint marker: cursor_store_8125.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 27: cursor-store stage 27

The cursor-store stage 27 for MS-081 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 8126. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4635.
- Rehearsal buffer target: 2087 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-27:8126.
- Checkpoint marker: cursor_store_8126.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 28: cursor-store stage 28

The cursor-store stage 28 for MS-081 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 8127. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4652.
- Rehearsal buffer target: 2118 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-28:8127.
- Checkpoint marker: cursor_store_8127.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 29: cursor-store stage 29

The cursor-store stage 29 for MS-081 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 8128. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4669.
- Rehearsal buffer target: 2149 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-29:8128.
- Checkpoint marker: cursor_store_8128.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 30: cursor-store stage 30

The cursor-store stage 30 for MS-081 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 8129. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4686.
- Rehearsal buffer target: 2180 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-30:8129.
- Checkpoint marker: cursor_store_8129.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 31: cursor-store stage 31

The cursor-store stage 31 for MS-081 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 8130. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4703.
- Rehearsal buffer target: 2211 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-31:8130.
- Checkpoint marker: cursor_store_8130.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 32: cursor-store stage 32

The cursor-store stage 32 for MS-081 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 8131. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4720.
- Rehearsal buffer target: 2242 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-32:8131.
- Checkpoint marker: cursor_store_8131.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 33: cursor-store stage 33

The cursor-store stage 33 for MS-081 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 8132. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4737.
- Rehearsal buffer target: 2273 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-33:8132.
- Checkpoint marker: cursor_store_8132.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 34: cursor-store stage 34

The cursor-store stage 34 for MS-081 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 8133. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4754.
- Rehearsal buffer target: 2304 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-34:8133.
- Checkpoint marker: cursor_store_8133.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 35: cursor-store stage 35

The cursor-store stage 35 for MS-081 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 8134. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4771.
- Rehearsal buffer target: 2335 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-35:8134.
- Checkpoint marker: cursor_store_8134.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 36: cursor-store stage 36

The cursor-store stage 36 for MS-081 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 8135. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4788.
- Rehearsal buffer target: 2366 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-36:8135.
- Checkpoint marker: cursor_store_8135.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 37: cursor-store stage 37

The cursor-store stage 37 for MS-081 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 8136. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4105.
- Rehearsal buffer target: 2397 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-37:8136.
- Checkpoint marker: cursor_store_8136.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 38: cursor-store stage 38

The cursor-store stage 38 for MS-081 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 8137. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4122.
- Rehearsal buffer target: 2428 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-38:8137.
- Checkpoint marker: cursor_store_8137.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 39: cursor-store stage 39

The cursor-store stage 39 for MS-081 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 8138. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4139.
- Rehearsal buffer target: 2459 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-39:8138.
- Checkpoint marker: cursor_store_8138.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 40: cursor-store stage 40

The cursor-store stage 40 for MS-081 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 8139. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4156.
- Rehearsal buffer target: 2490 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-40:8139.
- Checkpoint marker: cursor_store_8139.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 41: cursor-store stage 41

The cursor-store stage 41 for MS-081 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 8140. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4173.
- Rehearsal buffer target: 2521 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-41:8140.
- Checkpoint marker: cursor_store_8140.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 42: cursor-store stage 42

The cursor-store stage 42 for MS-081 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 8141. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4190.
- Rehearsal buffer target: 2552 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-42:8141.
- Checkpoint marker: cursor_store_8141.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 43: cursor-store stage 43

The cursor-store stage 43 for MS-081 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 8142. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4207.
- Rehearsal buffer target: 2583 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-43:8142.
- Checkpoint marker: cursor_store_8142.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.

## Detail 44: cursor-store stage 44

The cursor-store stage 44 for MS-081 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 8143. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-081 test double: 4224.
- Rehearsal buffer target: 2614 bytes; this is not a production limit.
- Retry ledger key: MS-081:stage-44:8143.
- Checkpoint marker: cursor_store_8143.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-081.
