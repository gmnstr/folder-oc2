# schema-checks note 101

Component tag: MS-101. This working note records implementation details for
the schema checks area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The schema-checks path handles records assigned to shard group 16. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 350 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-101
topic: schema-checks
instance: 1
retry_delay_ms: 200
shard_group: 16
local_port: 4137
version: "3.1.2"
```

The sample port above belongs only to the local test harness for this note and
is not a production listener. The values here are illustrative; operational
limits live in the policy documents under sources/030-operations.

## Failure handling

If a schema-checks worker misses two consecutive heartbeat windows it is marked
unhealthy and its leases are released. A lease is reclaimed after 20 s.
Replays are idempotent because each record carries its journal offset.

The worker logs a structured line for every transition:

```json
{"component":"MS-101","topic":"schema-checks","event":"lease_renewed","shard":16,"seq":1111}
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
seed derived from MS-101 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed schema-checks latency?
- Is the lease reclaim timeout still appropriate for shard group 16?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 101; they do not change
the published API or operational limits.

## Detail 1: schema-checks stage 1

The schema-checks stage 1 for MS-101 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 10100. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4553.
- Rehearsal buffer target: 1301 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-1:10100.
- Checkpoint marker: schema_checks_10100.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 2: schema-checks stage 2

The schema-checks stage 2 for MS-101 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 10101. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4570.
- Rehearsal buffer target: 1332 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-2:10101.
- Checkpoint marker: schema_checks_10101.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 3: schema-checks stage 3

The schema-checks stage 3 for MS-101 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 10102. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4587.
- Rehearsal buffer target: 1363 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-3:10102.
- Checkpoint marker: schema_checks_10102.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 4: schema-checks stage 4

The schema-checks stage 4 for MS-101 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 10103. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4604.
- Rehearsal buffer target: 1394 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-4:10103.
- Checkpoint marker: schema_checks_10103.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 5: schema-checks stage 5

The schema-checks stage 5 for MS-101 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 10104. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4621.
- Rehearsal buffer target: 1425 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-5:10104.
- Checkpoint marker: schema_checks_10104.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 6: schema-checks stage 6

The schema-checks stage 6 for MS-101 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 10105. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4638.
- Rehearsal buffer target: 1456 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-6:10105.
- Checkpoint marker: schema_checks_10105.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 7: schema-checks stage 7

The schema-checks stage 7 for MS-101 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 10106. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4655.
- Rehearsal buffer target: 1487 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-7:10106.
- Checkpoint marker: schema_checks_10106.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 8: schema-checks stage 8

The schema-checks stage 8 for MS-101 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 10107. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4672.
- Rehearsal buffer target: 1518 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-8:10107.
- Checkpoint marker: schema_checks_10107.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 9: schema-checks stage 9

The schema-checks stage 9 for MS-101 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 10108. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4689.
- Rehearsal buffer target: 1549 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-9:10108.
- Checkpoint marker: schema_checks_10108.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 10: schema-checks stage 10

The schema-checks stage 10 for MS-101 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 10109. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4706.
- Rehearsal buffer target: 1580 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-10:10109.
- Checkpoint marker: schema_checks_10109.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 11: schema-checks stage 11

The schema-checks stage 11 for MS-101 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 10110. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4723.
- Rehearsal buffer target: 1611 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-11:10110.
- Checkpoint marker: schema_checks_10110.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 12: schema-checks stage 12

The schema-checks stage 12 for MS-101 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 10111. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4740.
- Rehearsal buffer target: 1642 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-12:10111.
- Checkpoint marker: schema_checks_10111.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 13: schema-checks stage 13

The schema-checks stage 13 for MS-101 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 10112. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4757.
- Rehearsal buffer target: 1673 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-13:10112.
- Checkpoint marker: schema_checks_10112.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 14: schema-checks stage 14

The schema-checks stage 14 for MS-101 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 10113. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4774.
- Rehearsal buffer target: 1704 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-14:10113.
- Checkpoint marker: schema_checks_10113.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 15: schema-checks stage 15

The schema-checks stage 15 for MS-101 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 10114. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4791.
- Rehearsal buffer target: 1735 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-15:10114.
- Checkpoint marker: schema_checks_10114.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 16: schema-checks stage 16

The schema-checks stage 16 for MS-101 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 10115. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4108.
- Rehearsal buffer target: 1766 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-16:10115.
- Checkpoint marker: schema_checks_10115.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 17: schema-checks stage 17

The schema-checks stage 17 for MS-101 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 10116. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4125.
- Rehearsal buffer target: 1797 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-17:10116.
- Checkpoint marker: schema_checks_10116.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 18: schema-checks stage 18

The schema-checks stage 18 for MS-101 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 10117. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4142.
- Rehearsal buffer target: 1828 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-18:10117.
- Checkpoint marker: schema_checks_10117.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 19: schema-checks stage 19

The schema-checks stage 19 for MS-101 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 10118. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4159.
- Rehearsal buffer target: 1859 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-19:10118.
- Checkpoint marker: schema_checks_10118.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 20: schema-checks stage 20

The schema-checks stage 20 for MS-101 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 10119. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4176.
- Rehearsal buffer target: 1890 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-20:10119.
- Checkpoint marker: schema_checks_10119.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 21: schema-checks stage 21

The schema-checks stage 21 for MS-101 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 10120. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4193.
- Rehearsal buffer target: 1921 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-21:10120.
- Checkpoint marker: schema_checks_10120.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 22: schema-checks stage 22

The schema-checks stage 22 for MS-101 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 10121. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4210.
- Rehearsal buffer target: 1952 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-22:10121.
- Checkpoint marker: schema_checks_10121.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 23: schema-checks stage 23

The schema-checks stage 23 for MS-101 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 10122. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4227.
- Rehearsal buffer target: 1983 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-23:10122.
- Checkpoint marker: schema_checks_10122.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 24: schema-checks stage 24

The schema-checks stage 24 for MS-101 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 10123. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4244.
- Rehearsal buffer target: 2014 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-24:10123.
- Checkpoint marker: schema_checks_10123.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 25: schema-checks stage 25

The schema-checks stage 25 for MS-101 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 10124. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4261.
- Rehearsal buffer target: 2045 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-25:10124.
- Checkpoint marker: schema_checks_10124.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 26: schema-checks stage 26

The schema-checks stage 26 for MS-101 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 10125. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4278.
- Rehearsal buffer target: 2076 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-26:10125.
- Checkpoint marker: schema_checks_10125.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 27: schema-checks stage 27

The schema-checks stage 27 for MS-101 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 10126. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4295.
- Rehearsal buffer target: 2107 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-27:10126.
- Checkpoint marker: schema_checks_10126.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 28: schema-checks stage 28

The schema-checks stage 28 for MS-101 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 10127. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4312.
- Rehearsal buffer target: 2138 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-28:10127.
- Checkpoint marker: schema_checks_10127.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 29: schema-checks stage 29

The schema-checks stage 29 for MS-101 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 10128. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4329.
- Rehearsal buffer target: 2169 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-29:10128.
- Checkpoint marker: schema_checks_10128.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 30: schema-checks stage 30

The schema-checks stage 30 for MS-101 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 10129. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4346.
- Rehearsal buffer target: 2200 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-30:10129.
- Checkpoint marker: schema_checks_10129.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 31: schema-checks stage 31

The schema-checks stage 31 for MS-101 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 10130. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4363.
- Rehearsal buffer target: 2231 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-31:10130.
- Checkpoint marker: schema_checks_10130.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 32: schema-checks stage 32

The schema-checks stage 32 for MS-101 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 10131. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4380.
- Rehearsal buffer target: 2262 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-32:10131.
- Checkpoint marker: schema_checks_10131.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 33: schema-checks stage 33

The schema-checks stage 33 for MS-101 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 10132. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4397.
- Rehearsal buffer target: 2293 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-33:10132.
- Checkpoint marker: schema_checks_10132.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 34: schema-checks stage 34

The schema-checks stage 34 for MS-101 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 10133. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4414.
- Rehearsal buffer target: 2324 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-34:10133.
- Checkpoint marker: schema_checks_10133.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 35: schema-checks stage 35

The schema-checks stage 35 for MS-101 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 10134. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4431.
- Rehearsal buffer target: 2355 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-35:10134.
- Checkpoint marker: schema_checks_10134.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 36: schema-checks stage 36

The schema-checks stage 36 for MS-101 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 10135. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4448.
- Rehearsal buffer target: 2386 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-36:10135.
- Checkpoint marker: schema_checks_10135.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 37: schema-checks stage 37

The schema-checks stage 37 for MS-101 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 10136. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4465.
- Rehearsal buffer target: 2417 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-37:10136.
- Checkpoint marker: schema_checks_10136.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 38: schema-checks stage 38

The schema-checks stage 38 for MS-101 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 10137. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4482.
- Rehearsal buffer target: 2448 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-38:10137.
- Checkpoint marker: schema_checks_10137.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 39: schema-checks stage 39

The schema-checks stage 39 for MS-101 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 10138. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4499.
- Rehearsal buffer target: 2479 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-39:10138.
- Checkpoint marker: schema_checks_10138.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 40: schema-checks stage 40

The schema-checks stage 40 for MS-101 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 10139. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4516.
- Rehearsal buffer target: 2510 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-40:10139.
- Checkpoint marker: schema_checks_10139.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 41: schema-checks stage 41

The schema-checks stage 41 for MS-101 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 10140. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4533.
- Rehearsal buffer target: 2541 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-41:10140.
- Checkpoint marker: schema_checks_10140.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 42: schema-checks stage 42

The schema-checks stage 42 for MS-101 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 10141. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4550.
- Rehearsal buffer target: 2572 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-42:10141.
- Checkpoint marker: schema_checks_10141.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 43: schema-checks stage 43

The schema-checks stage 43 for MS-101 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 10142. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4567.
- Rehearsal buffer target: 2603 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-43:10142.
- Checkpoint marker: schema_checks_10142.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.

## Detail 44: schema-checks stage 44

The schema-checks stage 44 for MS-101 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 10143. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-101 test double: 4584.
- Rehearsal buffer target: 2634 bytes; this is not a production limit.
- Retry ledger key: MS-101:stage-44:10143.
- Checkpoint marker: schema_checks_10143.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-101.
