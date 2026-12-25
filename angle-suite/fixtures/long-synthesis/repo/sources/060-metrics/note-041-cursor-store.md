# cursor-store note 041

Component tag: MS-041. This working note records implementation details for
the cursor store area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The cursor-store path handles records assigned to shard group 7. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 500 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-041
topic: cursor-store
instance: 1
retry_delay_ms: 350
shard_group: 7
local_port: 4617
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
{"component":"MS-041","topic":"cursor-store","event":"lease_renewed","shard":7,"seq":451}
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
seed derived from MS-041 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed cursor-store latency?
- Is the lease reclaim timeout still appropriate for shard group 7?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 041; they do not change
the published API or operational limits.

## Detail 1: cursor-store stage 1

The cursor-store stage 1 for MS-041 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 4100. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4173.
- Rehearsal buffer target: 1241 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-1:4100.
- Checkpoint marker: cursor_store_4100.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 2: cursor-store stage 2

The cursor-store stage 2 for MS-041 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 4101. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4190.
- Rehearsal buffer target: 1272 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-2:4101.
- Checkpoint marker: cursor_store_4101.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 3: cursor-store stage 3

The cursor-store stage 3 for MS-041 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 4102. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4207.
- Rehearsal buffer target: 1303 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-3:4102.
- Checkpoint marker: cursor_store_4102.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 4: cursor-store stage 4

The cursor-store stage 4 for MS-041 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 4103. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4224.
- Rehearsal buffer target: 1334 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-4:4103.
- Checkpoint marker: cursor_store_4103.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 5: cursor-store stage 5

The cursor-store stage 5 for MS-041 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 4104. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4241.
- Rehearsal buffer target: 1365 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-5:4104.
- Checkpoint marker: cursor_store_4104.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 6: cursor-store stage 6

The cursor-store stage 6 for MS-041 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 4105. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4258.
- Rehearsal buffer target: 1396 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-6:4105.
- Checkpoint marker: cursor_store_4105.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 7: cursor-store stage 7

The cursor-store stage 7 for MS-041 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 4106. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4275.
- Rehearsal buffer target: 1427 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-7:4106.
- Checkpoint marker: cursor_store_4106.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 8: cursor-store stage 8

The cursor-store stage 8 for MS-041 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 4107. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4292.
- Rehearsal buffer target: 1458 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-8:4107.
- Checkpoint marker: cursor_store_4107.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 9: cursor-store stage 9

The cursor-store stage 9 for MS-041 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 4108. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4309.
- Rehearsal buffer target: 1489 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-9:4108.
- Checkpoint marker: cursor_store_4108.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 10: cursor-store stage 10

The cursor-store stage 10 for MS-041 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 4109. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4326.
- Rehearsal buffer target: 1520 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-10:4109.
- Checkpoint marker: cursor_store_4109.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 11: cursor-store stage 11

The cursor-store stage 11 for MS-041 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 4110. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4343.
- Rehearsal buffer target: 1551 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-11:4110.
- Checkpoint marker: cursor_store_4110.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 12: cursor-store stage 12

The cursor-store stage 12 for MS-041 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 4111. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4360.
- Rehearsal buffer target: 1582 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-12:4111.
- Checkpoint marker: cursor_store_4111.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 13: cursor-store stage 13

The cursor-store stage 13 for MS-041 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 4112. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4377.
- Rehearsal buffer target: 1613 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-13:4112.
- Checkpoint marker: cursor_store_4112.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 14: cursor-store stage 14

The cursor-store stage 14 for MS-041 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 4113. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4394.
- Rehearsal buffer target: 1644 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-14:4113.
- Checkpoint marker: cursor_store_4113.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 15: cursor-store stage 15

The cursor-store stage 15 for MS-041 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 4114. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4411.
- Rehearsal buffer target: 1675 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-15:4114.
- Checkpoint marker: cursor_store_4114.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 16: cursor-store stage 16

The cursor-store stage 16 for MS-041 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 4115. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4428.
- Rehearsal buffer target: 1706 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-16:4115.
- Checkpoint marker: cursor_store_4115.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 17: cursor-store stage 17

The cursor-store stage 17 for MS-041 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 4116. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4445.
- Rehearsal buffer target: 1737 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-17:4116.
- Checkpoint marker: cursor_store_4116.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 18: cursor-store stage 18

The cursor-store stage 18 for MS-041 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 4117. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4462.
- Rehearsal buffer target: 1768 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-18:4117.
- Checkpoint marker: cursor_store_4117.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 19: cursor-store stage 19

The cursor-store stage 19 for MS-041 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 4118. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4479.
- Rehearsal buffer target: 1799 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-19:4118.
- Checkpoint marker: cursor_store_4118.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 20: cursor-store stage 20

The cursor-store stage 20 for MS-041 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 4119. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4496.
- Rehearsal buffer target: 1830 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-20:4119.
- Checkpoint marker: cursor_store_4119.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 21: cursor-store stage 21

The cursor-store stage 21 for MS-041 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 4120. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4513.
- Rehearsal buffer target: 1861 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-21:4120.
- Checkpoint marker: cursor_store_4120.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 22: cursor-store stage 22

The cursor-store stage 22 for MS-041 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 4121. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4530.
- Rehearsal buffer target: 1892 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-22:4121.
- Checkpoint marker: cursor_store_4121.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 23: cursor-store stage 23

The cursor-store stage 23 for MS-041 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 4122. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4547.
- Rehearsal buffer target: 1923 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-23:4122.
- Checkpoint marker: cursor_store_4122.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 24: cursor-store stage 24

The cursor-store stage 24 for MS-041 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 4123. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4564.
- Rehearsal buffer target: 1954 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-24:4123.
- Checkpoint marker: cursor_store_4123.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 25: cursor-store stage 25

The cursor-store stage 25 for MS-041 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 4124. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4581.
- Rehearsal buffer target: 1985 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-25:4124.
- Checkpoint marker: cursor_store_4124.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 26: cursor-store stage 26

The cursor-store stage 26 for MS-041 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 4125. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4598.
- Rehearsal buffer target: 2016 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-26:4125.
- Checkpoint marker: cursor_store_4125.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 27: cursor-store stage 27

The cursor-store stage 27 for MS-041 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 4126. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4615.
- Rehearsal buffer target: 2047 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-27:4126.
- Checkpoint marker: cursor_store_4126.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 28: cursor-store stage 28

The cursor-store stage 28 for MS-041 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 4127. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4632.
- Rehearsal buffer target: 2078 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-28:4127.
- Checkpoint marker: cursor_store_4127.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 29: cursor-store stage 29

The cursor-store stage 29 for MS-041 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 4128. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4649.
- Rehearsal buffer target: 2109 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-29:4128.
- Checkpoint marker: cursor_store_4128.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 30: cursor-store stage 30

The cursor-store stage 30 for MS-041 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 4129. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4666.
- Rehearsal buffer target: 2140 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-30:4129.
- Checkpoint marker: cursor_store_4129.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 31: cursor-store stage 31

The cursor-store stage 31 for MS-041 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 4130. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4683.
- Rehearsal buffer target: 2171 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-31:4130.
- Checkpoint marker: cursor_store_4130.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 32: cursor-store stage 32

The cursor-store stage 32 for MS-041 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 4131. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4700.
- Rehearsal buffer target: 2202 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-32:4131.
- Checkpoint marker: cursor_store_4131.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 33: cursor-store stage 33

The cursor-store stage 33 for MS-041 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 4132. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4717.
- Rehearsal buffer target: 2233 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-33:4132.
- Checkpoint marker: cursor_store_4132.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 34: cursor-store stage 34

The cursor-store stage 34 for MS-041 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 4133. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4734.
- Rehearsal buffer target: 2264 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-34:4133.
- Checkpoint marker: cursor_store_4133.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 35: cursor-store stage 35

The cursor-store stage 35 for MS-041 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 4134. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4751.
- Rehearsal buffer target: 2295 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-35:4134.
- Checkpoint marker: cursor_store_4134.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 36: cursor-store stage 36

The cursor-store stage 36 for MS-041 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 4135. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4768.
- Rehearsal buffer target: 2326 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-36:4135.
- Checkpoint marker: cursor_store_4135.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 37: cursor-store stage 37

The cursor-store stage 37 for MS-041 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 4136. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4785.
- Rehearsal buffer target: 2357 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-37:4136.
- Checkpoint marker: cursor_store_4136.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 38: cursor-store stage 38

The cursor-store stage 38 for MS-041 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 4137. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4102.
- Rehearsal buffer target: 2388 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-38:4137.
- Checkpoint marker: cursor_store_4137.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 39: cursor-store stage 39

The cursor-store stage 39 for MS-041 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 4138. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4119.
- Rehearsal buffer target: 2419 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-39:4138.
- Checkpoint marker: cursor_store_4138.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 40: cursor-store stage 40

The cursor-store stage 40 for MS-041 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 4139. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4136.
- Rehearsal buffer target: 2450 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-40:4139.
- Checkpoint marker: cursor_store_4139.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 41: cursor-store stage 41

The cursor-store stage 41 for MS-041 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 4140. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4153.
- Rehearsal buffer target: 2481 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-41:4140.
- Checkpoint marker: cursor_store_4140.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 42: cursor-store stage 42

The cursor-store stage 42 for MS-041 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 4141. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4170.
- Rehearsal buffer target: 2512 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-42:4141.
- Checkpoint marker: cursor_store_4141.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 43: cursor-store stage 43

The cursor-store stage 43 for MS-041 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 4142. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4187.
- Rehearsal buffer target: 2543 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-43:4142.
- Checkpoint marker: cursor_store_4142.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.

## Detail 44: cursor-store stage 44

The cursor-store stage 44 for MS-041 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 4143. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-041 test double: 4204.
- Rehearsal buffer target: 2574 bytes; this is not a production limit.
- Retry ledger key: MS-041:stage-44:4143.
- Checkpoint marker: cursor_store_4143.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-041.
