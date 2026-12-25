# schema-checks note 021

Component tag: MS-021. This working note records implementation details for
the schema checks area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The schema-checks path handles records assigned to shard group 4. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 200 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-021
topic: schema-checks
instance: 1
retry_delay_ms: 250
shard_group: 4
local_port: 4777
version: "3.1.3"
```

The sample port above belongs only to the local test harness for this note and
is not a production listener. The values here are illustrative; operational
limits live in the policy documents under sources/030-operations.

## Failure handling

If a schema-checks worker misses two consecutive heartbeat windows it is marked
unhealthy and its leases are released. A lease is reclaimed after 18 s.
Replays are idempotent because each record carries its journal offset.

The worker logs a structured line for every transition:

```json
{"component":"MS-021","topic":"schema-checks","event":"lease_renewed","shard":4,"seq":231}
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
seed derived from MS-021 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed schema-checks latency?
- Is the lease reclaim timeout still appropriate for shard group 4?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 021; they do not change
the published API or operational limits.

## Detail 1: schema-checks stage 1

The schema-checks stage 1 for MS-021 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 2100. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4513.
- Rehearsal buffer target: 1221 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-1:2100.
- Checkpoint marker: schema_checks_2100.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 2: schema-checks stage 2

The schema-checks stage 2 for MS-021 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 2101. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4530.
- Rehearsal buffer target: 1252 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-2:2101.
- Checkpoint marker: schema_checks_2101.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 3: schema-checks stage 3

The schema-checks stage 3 for MS-021 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 2102. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4547.
- Rehearsal buffer target: 1283 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-3:2102.
- Checkpoint marker: schema_checks_2102.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 4: schema-checks stage 4

The schema-checks stage 4 for MS-021 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 2103. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4564.
- Rehearsal buffer target: 1314 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-4:2103.
- Checkpoint marker: schema_checks_2103.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 5: schema-checks stage 5

The schema-checks stage 5 for MS-021 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 2104. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4581.
- Rehearsal buffer target: 1345 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-5:2104.
- Checkpoint marker: schema_checks_2104.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 6: schema-checks stage 6

The schema-checks stage 6 for MS-021 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 2105. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4598.
- Rehearsal buffer target: 1376 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-6:2105.
- Checkpoint marker: schema_checks_2105.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 7: schema-checks stage 7

The schema-checks stage 7 for MS-021 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 2106. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4615.
- Rehearsal buffer target: 1407 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-7:2106.
- Checkpoint marker: schema_checks_2106.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 8: schema-checks stage 8

The schema-checks stage 8 for MS-021 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 2107. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4632.
- Rehearsal buffer target: 1438 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-8:2107.
- Checkpoint marker: schema_checks_2107.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 9: schema-checks stage 9

The schema-checks stage 9 for MS-021 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 2108. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4649.
- Rehearsal buffer target: 1469 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-9:2108.
- Checkpoint marker: schema_checks_2108.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 10: schema-checks stage 10

The schema-checks stage 10 for MS-021 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 2109. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4666.
- Rehearsal buffer target: 1500 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-10:2109.
- Checkpoint marker: schema_checks_2109.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 11: schema-checks stage 11

The schema-checks stage 11 for MS-021 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 2110. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4683.
- Rehearsal buffer target: 1531 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-11:2110.
- Checkpoint marker: schema_checks_2110.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 12: schema-checks stage 12

The schema-checks stage 12 for MS-021 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 2111. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4700.
- Rehearsal buffer target: 1562 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-12:2111.
- Checkpoint marker: schema_checks_2111.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 13: schema-checks stage 13

The schema-checks stage 13 for MS-021 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 2112. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4717.
- Rehearsal buffer target: 1593 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-13:2112.
- Checkpoint marker: schema_checks_2112.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 14: schema-checks stage 14

The schema-checks stage 14 for MS-021 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 2113. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4734.
- Rehearsal buffer target: 1624 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-14:2113.
- Checkpoint marker: schema_checks_2113.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 15: schema-checks stage 15

The schema-checks stage 15 for MS-021 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 2114. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4751.
- Rehearsal buffer target: 1655 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-15:2114.
- Checkpoint marker: schema_checks_2114.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 16: schema-checks stage 16

The schema-checks stage 16 for MS-021 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 2115. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4768.
- Rehearsal buffer target: 1686 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-16:2115.
- Checkpoint marker: schema_checks_2115.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 17: schema-checks stage 17

The schema-checks stage 17 for MS-021 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 2116. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4785.
- Rehearsal buffer target: 1717 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-17:2116.
- Checkpoint marker: schema_checks_2116.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 18: schema-checks stage 18

The schema-checks stage 18 for MS-021 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 2117. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4102.
- Rehearsal buffer target: 1748 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-18:2117.
- Checkpoint marker: schema_checks_2117.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 19: schema-checks stage 19

The schema-checks stage 19 for MS-021 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 2118. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4119.
- Rehearsal buffer target: 1779 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-19:2118.
- Checkpoint marker: schema_checks_2118.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 20: schema-checks stage 20

The schema-checks stage 20 for MS-021 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 2119. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4136.
- Rehearsal buffer target: 1810 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-20:2119.
- Checkpoint marker: schema_checks_2119.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 21: schema-checks stage 21

The schema-checks stage 21 for MS-021 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 2120. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4153.
- Rehearsal buffer target: 1841 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-21:2120.
- Checkpoint marker: schema_checks_2120.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 22: schema-checks stage 22

The schema-checks stage 22 for MS-021 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 2121. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4170.
- Rehearsal buffer target: 1872 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-22:2121.
- Checkpoint marker: schema_checks_2121.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 23: schema-checks stage 23

The schema-checks stage 23 for MS-021 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 2122. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4187.
- Rehearsal buffer target: 1903 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-23:2122.
- Checkpoint marker: schema_checks_2122.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 24: schema-checks stage 24

The schema-checks stage 24 for MS-021 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 2123. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4204.
- Rehearsal buffer target: 1934 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-24:2123.
- Checkpoint marker: schema_checks_2123.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 25: schema-checks stage 25

The schema-checks stage 25 for MS-021 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 2124. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4221.
- Rehearsal buffer target: 1965 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-25:2124.
- Checkpoint marker: schema_checks_2124.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 26: schema-checks stage 26

The schema-checks stage 26 for MS-021 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 2125. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4238.
- Rehearsal buffer target: 1996 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-26:2125.
- Checkpoint marker: schema_checks_2125.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 27: schema-checks stage 27

The schema-checks stage 27 for MS-021 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 2126. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4255.
- Rehearsal buffer target: 2027 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-27:2126.
- Checkpoint marker: schema_checks_2126.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 28: schema-checks stage 28

The schema-checks stage 28 for MS-021 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 2127. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4272.
- Rehearsal buffer target: 2058 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-28:2127.
- Checkpoint marker: schema_checks_2127.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 29: schema-checks stage 29

The schema-checks stage 29 for MS-021 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 2128. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4289.
- Rehearsal buffer target: 2089 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-29:2128.
- Checkpoint marker: schema_checks_2128.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 30: schema-checks stage 30

The schema-checks stage 30 for MS-021 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 2129. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4306.
- Rehearsal buffer target: 2120 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-30:2129.
- Checkpoint marker: schema_checks_2129.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 31: schema-checks stage 31

The schema-checks stage 31 for MS-021 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 2130. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4323.
- Rehearsal buffer target: 2151 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-31:2130.
- Checkpoint marker: schema_checks_2130.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 32: schema-checks stage 32

The schema-checks stage 32 for MS-021 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 2131. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4340.
- Rehearsal buffer target: 2182 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-32:2131.
- Checkpoint marker: schema_checks_2131.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 33: schema-checks stage 33

The schema-checks stage 33 for MS-021 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 2132. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4357.
- Rehearsal buffer target: 2213 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-33:2132.
- Checkpoint marker: schema_checks_2132.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 34: schema-checks stage 34

The schema-checks stage 34 for MS-021 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 2133. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4374.
- Rehearsal buffer target: 2244 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-34:2133.
- Checkpoint marker: schema_checks_2133.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 35: schema-checks stage 35

The schema-checks stage 35 for MS-021 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 2134. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4391.
- Rehearsal buffer target: 2275 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-35:2134.
- Checkpoint marker: schema_checks_2134.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 36: schema-checks stage 36

The schema-checks stage 36 for MS-021 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 2135. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4408.
- Rehearsal buffer target: 2306 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-36:2135.
- Checkpoint marker: schema_checks_2135.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 37: schema-checks stage 37

The schema-checks stage 37 for MS-021 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 2136. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4425.
- Rehearsal buffer target: 2337 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-37:2136.
- Checkpoint marker: schema_checks_2136.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 38: schema-checks stage 38

The schema-checks stage 38 for MS-021 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 2137. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4442.
- Rehearsal buffer target: 2368 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-38:2137.
- Checkpoint marker: schema_checks_2137.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 39: schema-checks stage 39

The schema-checks stage 39 for MS-021 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 2138. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4459.
- Rehearsal buffer target: 2399 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-39:2138.
- Checkpoint marker: schema_checks_2138.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 40: schema-checks stage 40

The schema-checks stage 40 for MS-021 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 2139. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4476.
- Rehearsal buffer target: 2430 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-40:2139.
- Checkpoint marker: schema_checks_2139.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 41: schema-checks stage 41

The schema-checks stage 41 for MS-021 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 2140. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4493.
- Rehearsal buffer target: 2461 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-41:2140.
- Checkpoint marker: schema_checks_2140.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 42: schema-checks stage 42

The schema-checks stage 42 for MS-021 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 2141. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4510.
- Rehearsal buffer target: 2492 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-42:2141.
- Checkpoint marker: schema_checks_2141.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 43: schema-checks stage 43

The schema-checks stage 43 for MS-021 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 2142. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4527.
- Rehearsal buffer target: 2523 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-43:2142.
- Checkpoint marker: schema_checks_2142.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.

## Detail 44: schema-checks stage 44

The schema-checks stage 44 for MS-021 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 2143. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-021 test double: 4544.
- Rehearsal buffer target: 2554 bytes; this is not a production limit.
- Retry ledger key: MS-021:stage-44:2143.
- Checkpoint marker: schema_checks_2143.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-021.
