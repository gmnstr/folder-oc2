# edge-dispatch note 011

Component tag: MS-011. This working note records implementation details for
the edge dispatch area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The edge-dispatch path handles records assigned to shard group 11. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 400 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-011
topic: edge-dispatch
instance: 1
retry_delay_ms: 200
shard_group: 11
local_port: 4407
version: "3.3.2"
```

The sample port above belongs only to the local test harness for this note and
is not a production listener. The values here are illustrative; operational
limits live in the policy documents under sources/030-operations.

## Failure handling

If a edge-dispatch worker misses two consecutive heartbeat windows it is marked
unhealthy and its leases are released. A lease is reclaimed after 20 s.
Replays are idempotent because each record carries its journal offset.

The worker logs a structured line for every transition:

```json
{"component":"MS-011","topic":"edge-dispatch","event":"lease_renewed","shard":11,"seq":121}
```

## Validation rules

1. Reject records with an empty key or a key longer than 512 bytes.
2. Reject records whose serialized value exceeds 4608 bytes in the test encoder.
3. Compute the CRC before enqueuing; recompute after dequeue.
4. Never trust a cursor that moves backwards within the same session.

## Testing notes

The edge-dispatch test fixture creates 8 synthetic records and checks
that cursor movement is strictly monotonic. Test names include
`edge-dispatch.lease-renewal` and `edge-dispatch.replay`. The fixture runs with a fixed
seed derived from MS-011 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed edge-dispatch latency?
- Is the lease reclaim timeout still appropriate for shard group 11?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 011; they do not change
the published API or operational limits.

## Detail 1: edge-dispatch stage 1

The edge-dispatch stage 1 for MS-011 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 1100. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4683.
- Rehearsal buffer target: 1211 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-1:1100.
- Checkpoint marker: edge_dispatch_1100.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 2: edge-dispatch stage 2

The edge-dispatch stage 2 for MS-011 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 1101. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4700.
- Rehearsal buffer target: 1242 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-2:1101.
- Checkpoint marker: edge_dispatch_1101.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 3: edge-dispatch stage 3

The edge-dispatch stage 3 for MS-011 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 1102. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4717.
- Rehearsal buffer target: 1273 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-3:1102.
- Checkpoint marker: edge_dispatch_1102.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 4: edge-dispatch stage 4

The edge-dispatch stage 4 for MS-011 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 1103. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4734.
- Rehearsal buffer target: 1304 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-4:1103.
- Checkpoint marker: edge_dispatch_1103.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 5: edge-dispatch stage 5

The edge-dispatch stage 5 for MS-011 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 1104. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4751.
- Rehearsal buffer target: 1335 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-5:1104.
- Checkpoint marker: edge_dispatch_1104.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 6: edge-dispatch stage 6

The edge-dispatch stage 6 for MS-011 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 1105. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4768.
- Rehearsal buffer target: 1366 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-6:1105.
- Checkpoint marker: edge_dispatch_1105.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 7: edge-dispatch stage 7

The edge-dispatch stage 7 for MS-011 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 1106. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4785.
- Rehearsal buffer target: 1397 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-7:1106.
- Checkpoint marker: edge_dispatch_1106.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 8: edge-dispatch stage 8

The edge-dispatch stage 8 for MS-011 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 1107. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4102.
- Rehearsal buffer target: 1428 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-8:1107.
- Checkpoint marker: edge_dispatch_1107.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 9: edge-dispatch stage 9

The edge-dispatch stage 9 for MS-011 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 1108. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4119.
- Rehearsal buffer target: 1459 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-9:1108.
- Checkpoint marker: edge_dispatch_1108.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 10: edge-dispatch stage 10

The edge-dispatch stage 10 for MS-011 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 1109. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4136.
- Rehearsal buffer target: 1490 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-10:1109.
- Checkpoint marker: edge_dispatch_1109.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 11: edge-dispatch stage 11

The edge-dispatch stage 11 for MS-011 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 1110. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4153.
- Rehearsal buffer target: 1521 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-11:1110.
- Checkpoint marker: edge_dispatch_1110.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 12: edge-dispatch stage 12

The edge-dispatch stage 12 for MS-011 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 1111. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4170.
- Rehearsal buffer target: 1552 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-12:1111.
- Checkpoint marker: edge_dispatch_1111.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 13: edge-dispatch stage 13

The edge-dispatch stage 13 for MS-011 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 1112. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4187.
- Rehearsal buffer target: 1583 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-13:1112.
- Checkpoint marker: edge_dispatch_1112.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 14: edge-dispatch stage 14

The edge-dispatch stage 14 for MS-011 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 1113. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4204.
- Rehearsal buffer target: 1614 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-14:1113.
- Checkpoint marker: edge_dispatch_1113.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 15: edge-dispatch stage 15

The edge-dispatch stage 15 for MS-011 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 1114. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4221.
- Rehearsal buffer target: 1645 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-15:1114.
- Checkpoint marker: edge_dispatch_1114.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 16: edge-dispatch stage 16

The edge-dispatch stage 16 for MS-011 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 1115. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4238.
- Rehearsal buffer target: 1676 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-16:1115.
- Checkpoint marker: edge_dispatch_1115.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 17: edge-dispatch stage 17

The edge-dispatch stage 17 for MS-011 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 1116. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4255.
- Rehearsal buffer target: 1707 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-17:1116.
- Checkpoint marker: edge_dispatch_1116.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 18: edge-dispatch stage 18

The edge-dispatch stage 18 for MS-011 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 1117. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4272.
- Rehearsal buffer target: 1738 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-18:1117.
- Checkpoint marker: edge_dispatch_1117.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 19: edge-dispatch stage 19

The edge-dispatch stage 19 for MS-011 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 1118. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4289.
- Rehearsal buffer target: 1769 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-19:1118.
- Checkpoint marker: edge_dispatch_1118.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 20: edge-dispatch stage 20

The edge-dispatch stage 20 for MS-011 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 1119. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4306.
- Rehearsal buffer target: 1800 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-20:1119.
- Checkpoint marker: edge_dispatch_1119.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 21: edge-dispatch stage 21

The edge-dispatch stage 21 for MS-011 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 1120. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4323.
- Rehearsal buffer target: 1831 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-21:1120.
- Checkpoint marker: edge_dispatch_1120.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 22: edge-dispatch stage 22

The edge-dispatch stage 22 for MS-011 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 1121. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4340.
- Rehearsal buffer target: 1862 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-22:1121.
- Checkpoint marker: edge_dispatch_1121.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 23: edge-dispatch stage 23

The edge-dispatch stage 23 for MS-011 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 1122. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4357.
- Rehearsal buffer target: 1893 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-23:1122.
- Checkpoint marker: edge_dispatch_1122.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 24: edge-dispatch stage 24

The edge-dispatch stage 24 for MS-011 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 1123. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4374.
- Rehearsal buffer target: 1924 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-24:1123.
- Checkpoint marker: edge_dispatch_1123.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 25: edge-dispatch stage 25

The edge-dispatch stage 25 for MS-011 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 1124. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4391.
- Rehearsal buffer target: 1955 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-25:1124.
- Checkpoint marker: edge_dispatch_1124.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 26: edge-dispatch stage 26

The edge-dispatch stage 26 for MS-011 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 1125. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4408.
- Rehearsal buffer target: 1986 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-26:1125.
- Checkpoint marker: edge_dispatch_1125.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 27: edge-dispatch stage 27

The edge-dispatch stage 27 for MS-011 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 1126. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4425.
- Rehearsal buffer target: 2017 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-27:1126.
- Checkpoint marker: edge_dispatch_1126.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 28: edge-dispatch stage 28

The edge-dispatch stage 28 for MS-011 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 1127. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4442.
- Rehearsal buffer target: 2048 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-28:1127.
- Checkpoint marker: edge_dispatch_1127.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 29: edge-dispatch stage 29

The edge-dispatch stage 29 for MS-011 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 1128. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4459.
- Rehearsal buffer target: 2079 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-29:1128.
- Checkpoint marker: edge_dispatch_1128.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 30: edge-dispatch stage 30

The edge-dispatch stage 30 for MS-011 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 1129. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4476.
- Rehearsal buffer target: 2110 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-30:1129.
- Checkpoint marker: edge_dispatch_1129.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 31: edge-dispatch stage 31

The edge-dispatch stage 31 for MS-011 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 1130. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4493.
- Rehearsal buffer target: 2141 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-31:1130.
- Checkpoint marker: edge_dispatch_1130.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 32: edge-dispatch stage 32

The edge-dispatch stage 32 for MS-011 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 1131. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4510.
- Rehearsal buffer target: 2172 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-32:1131.
- Checkpoint marker: edge_dispatch_1131.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 33: edge-dispatch stage 33

The edge-dispatch stage 33 for MS-011 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 1132. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4527.
- Rehearsal buffer target: 2203 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-33:1132.
- Checkpoint marker: edge_dispatch_1132.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 34: edge-dispatch stage 34

The edge-dispatch stage 34 for MS-011 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 1133. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4544.
- Rehearsal buffer target: 2234 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-34:1133.
- Checkpoint marker: edge_dispatch_1133.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 35: edge-dispatch stage 35

The edge-dispatch stage 35 for MS-011 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 1134. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4561.
- Rehearsal buffer target: 2265 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-35:1134.
- Checkpoint marker: edge_dispatch_1134.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 36: edge-dispatch stage 36

The edge-dispatch stage 36 for MS-011 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 1135. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4578.
- Rehearsal buffer target: 2296 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-36:1135.
- Checkpoint marker: edge_dispatch_1135.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 37: edge-dispatch stage 37

The edge-dispatch stage 37 for MS-011 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 1136. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4595.
- Rehearsal buffer target: 2327 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-37:1136.
- Checkpoint marker: edge_dispatch_1136.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 38: edge-dispatch stage 38

The edge-dispatch stage 38 for MS-011 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 1137. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4612.
- Rehearsal buffer target: 2358 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-38:1137.
- Checkpoint marker: edge_dispatch_1137.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 39: edge-dispatch stage 39

The edge-dispatch stage 39 for MS-011 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 1138. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4629.
- Rehearsal buffer target: 2389 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-39:1138.
- Checkpoint marker: edge_dispatch_1138.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 40: edge-dispatch stage 40

The edge-dispatch stage 40 for MS-011 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 1139. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4646.
- Rehearsal buffer target: 2420 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-40:1139.
- Checkpoint marker: edge_dispatch_1139.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 41: edge-dispatch stage 41

The edge-dispatch stage 41 for MS-011 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 1140. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4663.
- Rehearsal buffer target: 2451 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-41:1140.
- Checkpoint marker: edge_dispatch_1140.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 42: edge-dispatch stage 42

The edge-dispatch stage 42 for MS-011 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 1141. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4680.
- Rehearsal buffer target: 2482 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-42:1141.
- Checkpoint marker: edge_dispatch_1141.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 43: edge-dispatch stage 43

The edge-dispatch stage 43 for MS-011 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 1142. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4697.
- Rehearsal buffer target: 2513 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-43:1142.
- Checkpoint marker: edge_dispatch_1142.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.

## Detail 44: edge-dispatch stage 44

The edge-dispatch stage 44 for MS-011 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 1143. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-011 test double: 4714.
- Rehearsal buffer target: 2544 bytes; this is not a production limit.
- Retry ledger key: MS-011:stage-44:1143.
- Checkpoint marker: edge_dispatch_1143.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-011.
