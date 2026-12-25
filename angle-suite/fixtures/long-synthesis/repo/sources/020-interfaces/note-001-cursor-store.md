# cursor-store note 001

Component tag: MS-001. This working note records implementation details for
the cursor store area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The cursor-store path handles records assigned to shard group 1. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 250 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-001
topic: cursor-store
instance: 1
retry_delay_ms: 150
shard_group: 1
local_port: 4037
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
{"component":"MS-001","topic":"cursor-store","event":"lease_renewed","shard":1,"seq":11}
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
seed derived from MS-001 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed cursor-store latency?
- Is the lease reclaim timeout still appropriate for shard group 1?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 001; they do not change
the published API or operational limits.

## Detail 1: cursor-store stage 1

The cursor-store stage 1 for MS-001 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 100. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4153.
- Rehearsal buffer target: 1201 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-1:100.
- Checkpoint marker: cursor_store_100.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 2: cursor-store stage 2

The cursor-store stage 2 for MS-001 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 101. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4170.
- Rehearsal buffer target: 1232 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-2:101.
- Checkpoint marker: cursor_store_101.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 3: cursor-store stage 3

The cursor-store stage 3 for MS-001 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 102. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4187.
- Rehearsal buffer target: 1263 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-3:102.
- Checkpoint marker: cursor_store_102.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 4: cursor-store stage 4

The cursor-store stage 4 for MS-001 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 103. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4204.
- Rehearsal buffer target: 1294 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-4:103.
- Checkpoint marker: cursor_store_103.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 5: cursor-store stage 5

The cursor-store stage 5 for MS-001 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 104. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4221.
- Rehearsal buffer target: 1325 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-5:104.
- Checkpoint marker: cursor_store_104.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 6: cursor-store stage 6

The cursor-store stage 6 for MS-001 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 105. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4238.
- Rehearsal buffer target: 1356 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-6:105.
- Checkpoint marker: cursor_store_105.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 7: cursor-store stage 7

The cursor-store stage 7 for MS-001 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 106. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4255.
- Rehearsal buffer target: 1387 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-7:106.
- Checkpoint marker: cursor_store_106.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 8: cursor-store stage 8

The cursor-store stage 8 for MS-001 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 107. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4272.
- Rehearsal buffer target: 1418 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-8:107.
- Checkpoint marker: cursor_store_107.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 9: cursor-store stage 9

The cursor-store stage 9 for MS-001 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 108. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4289.
- Rehearsal buffer target: 1449 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-9:108.
- Checkpoint marker: cursor_store_108.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 10: cursor-store stage 10

The cursor-store stage 10 for MS-001 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 109. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4306.
- Rehearsal buffer target: 1480 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-10:109.
- Checkpoint marker: cursor_store_109.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 11: cursor-store stage 11

The cursor-store stage 11 for MS-001 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 110. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4323.
- Rehearsal buffer target: 1511 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-11:110.
- Checkpoint marker: cursor_store_110.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 12: cursor-store stage 12

The cursor-store stage 12 for MS-001 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 111. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4340.
- Rehearsal buffer target: 1542 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-12:111.
- Checkpoint marker: cursor_store_111.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 13: cursor-store stage 13

The cursor-store stage 13 for MS-001 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 112. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4357.
- Rehearsal buffer target: 1573 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-13:112.
- Checkpoint marker: cursor_store_112.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 14: cursor-store stage 14

The cursor-store stage 14 for MS-001 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 113. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4374.
- Rehearsal buffer target: 1604 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-14:113.
- Checkpoint marker: cursor_store_113.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 15: cursor-store stage 15

The cursor-store stage 15 for MS-001 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 114. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4391.
- Rehearsal buffer target: 1635 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-15:114.
- Checkpoint marker: cursor_store_114.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 16: cursor-store stage 16

The cursor-store stage 16 for MS-001 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 115. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4408.
- Rehearsal buffer target: 1666 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-16:115.
- Checkpoint marker: cursor_store_115.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 17: cursor-store stage 17

The cursor-store stage 17 for MS-001 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 116. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4425.
- Rehearsal buffer target: 1697 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-17:116.
- Checkpoint marker: cursor_store_116.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 18: cursor-store stage 18

The cursor-store stage 18 for MS-001 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 117. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4442.
- Rehearsal buffer target: 1728 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-18:117.
- Checkpoint marker: cursor_store_117.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 19: cursor-store stage 19

The cursor-store stage 19 for MS-001 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 118. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4459.
- Rehearsal buffer target: 1759 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-19:118.
- Checkpoint marker: cursor_store_118.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 20: cursor-store stage 20

The cursor-store stage 20 for MS-001 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 119. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4476.
- Rehearsal buffer target: 1790 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-20:119.
- Checkpoint marker: cursor_store_119.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 21: cursor-store stage 21

The cursor-store stage 21 for MS-001 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 120. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4493.
- Rehearsal buffer target: 1821 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-21:120.
- Checkpoint marker: cursor_store_120.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 22: cursor-store stage 22

The cursor-store stage 22 for MS-001 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 121. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4510.
- Rehearsal buffer target: 1852 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-22:121.
- Checkpoint marker: cursor_store_121.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 23: cursor-store stage 23

The cursor-store stage 23 for MS-001 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 122. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4527.
- Rehearsal buffer target: 1883 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-23:122.
- Checkpoint marker: cursor_store_122.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 24: cursor-store stage 24

The cursor-store stage 24 for MS-001 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 123. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4544.
- Rehearsal buffer target: 1914 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-24:123.
- Checkpoint marker: cursor_store_123.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 25: cursor-store stage 25

The cursor-store stage 25 for MS-001 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 124. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4561.
- Rehearsal buffer target: 1945 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-25:124.
- Checkpoint marker: cursor_store_124.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 26: cursor-store stage 26

The cursor-store stage 26 for MS-001 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 125. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4578.
- Rehearsal buffer target: 1976 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-26:125.
- Checkpoint marker: cursor_store_125.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 27: cursor-store stage 27

The cursor-store stage 27 for MS-001 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 126. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4595.
- Rehearsal buffer target: 2007 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-27:126.
- Checkpoint marker: cursor_store_126.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 28: cursor-store stage 28

The cursor-store stage 28 for MS-001 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 127. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4612.
- Rehearsal buffer target: 2038 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-28:127.
- Checkpoint marker: cursor_store_127.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 29: cursor-store stage 29

The cursor-store stage 29 for MS-001 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 128. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4629.
- Rehearsal buffer target: 2069 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-29:128.
- Checkpoint marker: cursor_store_128.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 30: cursor-store stage 30

The cursor-store stage 30 for MS-001 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 129. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4646.
- Rehearsal buffer target: 2100 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-30:129.
- Checkpoint marker: cursor_store_129.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 31: cursor-store stage 31

The cursor-store stage 31 for MS-001 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 130. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4663.
- Rehearsal buffer target: 2131 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-31:130.
- Checkpoint marker: cursor_store_130.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 32: cursor-store stage 32

The cursor-store stage 32 for MS-001 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 131. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4680.
- Rehearsal buffer target: 2162 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-32:131.
- Checkpoint marker: cursor_store_131.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 33: cursor-store stage 33

The cursor-store stage 33 for MS-001 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 132. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4697.
- Rehearsal buffer target: 2193 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-33:132.
- Checkpoint marker: cursor_store_132.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 34: cursor-store stage 34

The cursor-store stage 34 for MS-001 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 133. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4714.
- Rehearsal buffer target: 2224 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-34:133.
- Checkpoint marker: cursor_store_133.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 35: cursor-store stage 35

The cursor-store stage 35 for MS-001 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 134. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4731.
- Rehearsal buffer target: 2255 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-35:134.
- Checkpoint marker: cursor_store_134.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 36: cursor-store stage 36

The cursor-store stage 36 for MS-001 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 135. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4748.
- Rehearsal buffer target: 2286 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-36:135.
- Checkpoint marker: cursor_store_135.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 37: cursor-store stage 37

The cursor-store stage 37 for MS-001 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 136. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4765.
- Rehearsal buffer target: 2317 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-37:136.
- Checkpoint marker: cursor_store_136.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 38: cursor-store stage 38

The cursor-store stage 38 for MS-001 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 137. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4782.
- Rehearsal buffer target: 2348 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-38:137.
- Checkpoint marker: cursor_store_137.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 39: cursor-store stage 39

The cursor-store stage 39 for MS-001 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 138. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4799.
- Rehearsal buffer target: 2379 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-39:138.
- Checkpoint marker: cursor_store_138.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 40: cursor-store stage 40

The cursor-store stage 40 for MS-001 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 139. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4116.
- Rehearsal buffer target: 2410 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-40:139.
- Checkpoint marker: cursor_store_139.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 41: cursor-store stage 41

The cursor-store stage 41 for MS-001 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 140. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4133.
- Rehearsal buffer target: 2441 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-41:140.
- Checkpoint marker: cursor_store_140.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 42: cursor-store stage 42

The cursor-store stage 42 for MS-001 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 141. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4150.
- Rehearsal buffer target: 2472 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-42:141.
- Checkpoint marker: cursor_store_141.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 43: cursor-store stage 43

The cursor-store stage 43 for MS-001 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 142. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4167.
- Rehearsal buffer target: 2503 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-43:142.
- Checkpoint marker: cursor_store_142.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.

## Detail 44: cursor-store stage 44

The cursor-store stage 44 for MS-001 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 143. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-001 test double: 4184.
- Rehearsal buffer target: 2534 bytes; this is not a production limit.
- Retry ledger key: MS-001:stage-44:143.
- Checkpoint marker: cursor_store_143.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-001.
