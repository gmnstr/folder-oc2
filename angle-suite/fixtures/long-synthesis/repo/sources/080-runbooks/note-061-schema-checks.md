# schema-checks note 061

Component tag: MS-061. This working note records implementation details for
the schema checks area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The schema-checks path handles records assigned to shard group 10. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 450 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-061
topic: schema-checks
instance: 1
retry_delay_ms: 450
shard_group: 10
local_port: 4457
version: "3.1.7"
```

The sample port above belongs only to the local test harness for this note and
is not a production listener. The values here are illustrative; operational
limits live in the policy documents under sources/030-operations.

## Failure handling

If a schema-checks worker misses two consecutive heartbeat windows it is marked
unhealthy and its leases are released. A lease is reclaimed after 16 s.
Replays are idempotent because each record carries its journal offset.

The worker logs a structured line for every transition:

```json
{"component":"MS-061","topic":"schema-checks","event":"lease_renewed","shard":10,"seq":671}
```

## Validation rules

1. Reject records with an empty key or a key longer than 512 bytes.
2. Reject records whose serialized value exceeds 4608 bytes in the test encoder.
3. Compute the CRC before enqueuing; recompute after dequeue.
4. Never trust a cursor that moves backwards within the same session.

## Testing notes

The schema-checks test fixture creates 6 synthetic records and checks
that cursor movement is strictly monotonic. Test names include
`schema-checks.lease-renewal` and `schema-checks.replay`. The fixture runs with a fixed
seed derived from MS-061 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed schema-checks latency?
- Is the lease reclaim timeout still appropriate for shard group 10?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 061; they do not change
the published API or operational limits.

## Detail 1: schema-checks stage 1

The schema-checks stage 1 for MS-061 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 6100. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4533.
- Rehearsal buffer target: 1261 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-1:6100.
- Checkpoint marker: schema_checks_6100.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 2: schema-checks stage 2

The schema-checks stage 2 for MS-061 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 6101. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4550.
- Rehearsal buffer target: 1292 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-2:6101.
- Checkpoint marker: schema_checks_6101.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 3: schema-checks stage 3

The schema-checks stage 3 for MS-061 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 6102. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4567.
- Rehearsal buffer target: 1323 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-3:6102.
- Checkpoint marker: schema_checks_6102.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 4: schema-checks stage 4

The schema-checks stage 4 for MS-061 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 6103. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4584.
- Rehearsal buffer target: 1354 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-4:6103.
- Checkpoint marker: schema_checks_6103.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 5: schema-checks stage 5

The schema-checks stage 5 for MS-061 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 6104. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4601.
- Rehearsal buffer target: 1385 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-5:6104.
- Checkpoint marker: schema_checks_6104.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 6: schema-checks stage 6

The schema-checks stage 6 for MS-061 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 6105. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4618.
- Rehearsal buffer target: 1416 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-6:6105.
- Checkpoint marker: schema_checks_6105.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 7: schema-checks stage 7

The schema-checks stage 7 for MS-061 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 6106. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4635.
- Rehearsal buffer target: 1447 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-7:6106.
- Checkpoint marker: schema_checks_6106.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 8: schema-checks stage 8

The schema-checks stage 8 for MS-061 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 6107. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4652.
- Rehearsal buffer target: 1478 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-8:6107.
- Checkpoint marker: schema_checks_6107.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 9: schema-checks stage 9

The schema-checks stage 9 for MS-061 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 6108. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4669.
- Rehearsal buffer target: 1509 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-9:6108.
- Checkpoint marker: schema_checks_6108.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 10: schema-checks stage 10

The schema-checks stage 10 for MS-061 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 6109. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4686.
- Rehearsal buffer target: 1540 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-10:6109.
- Checkpoint marker: schema_checks_6109.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 11: schema-checks stage 11

The schema-checks stage 11 for MS-061 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 6110. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4703.
- Rehearsal buffer target: 1571 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-11:6110.
- Checkpoint marker: schema_checks_6110.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 12: schema-checks stage 12

The schema-checks stage 12 for MS-061 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 6111. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4720.
- Rehearsal buffer target: 1602 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-12:6111.
- Checkpoint marker: schema_checks_6111.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 13: schema-checks stage 13

The schema-checks stage 13 for MS-061 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 6112. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4737.
- Rehearsal buffer target: 1633 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-13:6112.
- Checkpoint marker: schema_checks_6112.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 14: schema-checks stage 14

The schema-checks stage 14 for MS-061 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 6113. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4754.
- Rehearsal buffer target: 1664 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-14:6113.
- Checkpoint marker: schema_checks_6113.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 15: schema-checks stage 15

The schema-checks stage 15 for MS-061 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 6114. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4771.
- Rehearsal buffer target: 1695 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-15:6114.
- Checkpoint marker: schema_checks_6114.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 16: schema-checks stage 16

The schema-checks stage 16 for MS-061 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 6115. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4788.
- Rehearsal buffer target: 1726 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-16:6115.
- Checkpoint marker: schema_checks_6115.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 17: schema-checks stage 17

The schema-checks stage 17 for MS-061 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 6116. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4105.
- Rehearsal buffer target: 1757 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-17:6116.
- Checkpoint marker: schema_checks_6116.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 18: schema-checks stage 18

The schema-checks stage 18 for MS-061 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 6117. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4122.
- Rehearsal buffer target: 1788 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-18:6117.
- Checkpoint marker: schema_checks_6117.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 19: schema-checks stage 19

The schema-checks stage 19 for MS-061 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 6118. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4139.
- Rehearsal buffer target: 1819 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-19:6118.
- Checkpoint marker: schema_checks_6118.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 20: schema-checks stage 20

The schema-checks stage 20 for MS-061 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 6119. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4156.
- Rehearsal buffer target: 1850 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-20:6119.
- Checkpoint marker: schema_checks_6119.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 21: schema-checks stage 21

The schema-checks stage 21 for MS-061 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 6120. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4173.
- Rehearsal buffer target: 1881 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-21:6120.
- Checkpoint marker: schema_checks_6120.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 22: schema-checks stage 22

The schema-checks stage 22 for MS-061 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 6121. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4190.
- Rehearsal buffer target: 1912 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-22:6121.
- Checkpoint marker: schema_checks_6121.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 23: schema-checks stage 23

The schema-checks stage 23 for MS-061 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 6122. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4207.
- Rehearsal buffer target: 1943 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-23:6122.
- Checkpoint marker: schema_checks_6122.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 24: schema-checks stage 24

The schema-checks stage 24 for MS-061 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 6123. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4224.
- Rehearsal buffer target: 1974 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-24:6123.
- Checkpoint marker: schema_checks_6123.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 25: schema-checks stage 25

The schema-checks stage 25 for MS-061 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 6124. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4241.
- Rehearsal buffer target: 2005 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-25:6124.
- Checkpoint marker: schema_checks_6124.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 26: schema-checks stage 26

The schema-checks stage 26 for MS-061 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 6125. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4258.
- Rehearsal buffer target: 2036 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-26:6125.
- Checkpoint marker: schema_checks_6125.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 27: schema-checks stage 27

The schema-checks stage 27 for MS-061 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 6126. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4275.
- Rehearsal buffer target: 2067 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-27:6126.
- Checkpoint marker: schema_checks_6126.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 28: schema-checks stage 28

The schema-checks stage 28 for MS-061 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 6127. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4292.
- Rehearsal buffer target: 2098 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-28:6127.
- Checkpoint marker: schema_checks_6127.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 29: schema-checks stage 29

The schema-checks stage 29 for MS-061 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 6128. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4309.
- Rehearsal buffer target: 2129 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-29:6128.
- Checkpoint marker: schema_checks_6128.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 30: schema-checks stage 30

The schema-checks stage 30 for MS-061 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 6129. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4326.
- Rehearsal buffer target: 2160 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-30:6129.
- Checkpoint marker: schema_checks_6129.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 31: schema-checks stage 31

The schema-checks stage 31 for MS-061 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 6130. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4343.
- Rehearsal buffer target: 2191 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-31:6130.
- Checkpoint marker: schema_checks_6130.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 32: schema-checks stage 32

The schema-checks stage 32 for MS-061 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 6131. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4360.
- Rehearsal buffer target: 2222 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-32:6131.
- Checkpoint marker: schema_checks_6131.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 33: schema-checks stage 33

The schema-checks stage 33 for MS-061 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 6132. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4377.
- Rehearsal buffer target: 2253 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-33:6132.
- Checkpoint marker: schema_checks_6132.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 34: schema-checks stage 34

The schema-checks stage 34 for MS-061 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 6133. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4394.
- Rehearsal buffer target: 2284 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-34:6133.
- Checkpoint marker: schema_checks_6133.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 35: schema-checks stage 35

The schema-checks stage 35 for MS-061 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 6134. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4411.
- Rehearsal buffer target: 2315 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-35:6134.
- Checkpoint marker: schema_checks_6134.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 36: schema-checks stage 36

The schema-checks stage 36 for MS-061 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 6135. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4428.
- Rehearsal buffer target: 2346 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-36:6135.
- Checkpoint marker: schema_checks_6135.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 37: schema-checks stage 37

The schema-checks stage 37 for MS-061 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 6136. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4445.
- Rehearsal buffer target: 2377 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-37:6136.
- Checkpoint marker: schema_checks_6136.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 38: schema-checks stage 38

The schema-checks stage 38 for MS-061 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 6137. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4462.
- Rehearsal buffer target: 2408 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-38:6137.
- Checkpoint marker: schema_checks_6137.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 39: schema-checks stage 39

The schema-checks stage 39 for MS-061 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 6138. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4479.
- Rehearsal buffer target: 2439 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-39:6138.
- Checkpoint marker: schema_checks_6138.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 40: schema-checks stage 40

The schema-checks stage 40 for MS-061 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 6139. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4496.
- Rehearsal buffer target: 2470 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-40:6139.
- Checkpoint marker: schema_checks_6139.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 41: schema-checks stage 41

The schema-checks stage 41 for MS-061 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 6140. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4513.
- Rehearsal buffer target: 2501 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-41:6140.
- Checkpoint marker: schema_checks_6140.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 42: schema-checks stage 42

The schema-checks stage 42 for MS-061 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 6141. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4530.
- Rehearsal buffer target: 2532 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-42:6141.
- Checkpoint marker: schema_checks_6141.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 43: schema-checks stage 43

The schema-checks stage 43 for MS-061 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 6142. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4547.
- Rehearsal buffer target: 2563 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-43:6142.
- Checkpoint marker: schema_checks_6142.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.

## Detail 44: schema-checks stage 44

The schema-checks stage 44 for MS-061 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 6143. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-061 test double: 4564.
- Rehearsal buffer target: 2594 bytes; this is not a production limit.
- Retry ledger key: MS-061:stage-44:6143.
- Checkpoint marker: schema_checks_6143.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-061.
