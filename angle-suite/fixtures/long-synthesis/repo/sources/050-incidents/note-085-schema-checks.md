# schema-checks note 085

Component tag: MS-085. This working note records implementation details for
the schema checks area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The schema-checks path handles records assigned to shard group 0. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 250 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-085
topic: schema-checks
instance: 0
retry_delay_ms: 300
shard_group: 0
local_port: 4445
version: "3.1.4"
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
{"component":"MS-085","topic":"schema-checks","event":"lease_renewed","shard":0,"seq":935}
```

## Validation rules

1. Reject records with an empty key or a key longer than 512 bytes.
2. Reject records whose serialized value exceeds 4096 bytes in the test encoder.
3. Compute the CRC before enqueuing; recompute after dequeue.
4. Never trust a cursor that moves backwards within the same session.

## Testing notes

The schema-checks test fixture creates 6 synthetic records and checks
that cursor movement is strictly monotonic. Test names include
`schema-checks.lease-renewal` and `schema-checks.replay`. The fixture runs with a fixed
seed derived from MS-085 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed schema-checks latency?
- Is the lease reclaim timeout still appropriate for shard group 0?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 085; they do not change
the published API or operational limits.

## Detail 1: schema-checks stage 1

The schema-checks stage 1 for MS-085 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 8500. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4405.
- Rehearsal buffer target: 1285 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-1:8500.
- Checkpoint marker: schema_checks_8500.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 2: schema-checks stage 2

The schema-checks stage 2 for MS-085 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 8501. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4422.
- Rehearsal buffer target: 1316 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-2:8501.
- Checkpoint marker: schema_checks_8501.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 3: schema-checks stage 3

The schema-checks stage 3 for MS-085 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 8502. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4439.
- Rehearsal buffer target: 1347 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-3:8502.
- Checkpoint marker: schema_checks_8502.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 4: schema-checks stage 4

The schema-checks stage 4 for MS-085 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 8503. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4456.
- Rehearsal buffer target: 1378 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-4:8503.
- Checkpoint marker: schema_checks_8503.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 5: schema-checks stage 5

The schema-checks stage 5 for MS-085 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 8504. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4473.
- Rehearsal buffer target: 1409 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-5:8504.
- Checkpoint marker: schema_checks_8504.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 6: schema-checks stage 6

The schema-checks stage 6 for MS-085 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 8505. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4490.
- Rehearsal buffer target: 1440 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-6:8505.
- Checkpoint marker: schema_checks_8505.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 7: schema-checks stage 7

The schema-checks stage 7 for MS-085 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 8506. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4507.
- Rehearsal buffer target: 1471 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-7:8506.
- Checkpoint marker: schema_checks_8506.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 8: schema-checks stage 8

The schema-checks stage 8 for MS-085 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 8507. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4524.
- Rehearsal buffer target: 1502 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-8:8507.
- Checkpoint marker: schema_checks_8507.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 9: schema-checks stage 9

The schema-checks stage 9 for MS-085 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 8508. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4541.
- Rehearsal buffer target: 1533 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-9:8508.
- Checkpoint marker: schema_checks_8508.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 10: schema-checks stage 10

The schema-checks stage 10 for MS-085 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 8509. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4558.
- Rehearsal buffer target: 1564 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-10:8509.
- Checkpoint marker: schema_checks_8509.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 11: schema-checks stage 11

The schema-checks stage 11 for MS-085 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 8510. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4575.
- Rehearsal buffer target: 1595 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-11:8510.
- Checkpoint marker: schema_checks_8510.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 12: schema-checks stage 12

The schema-checks stage 12 for MS-085 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 8511. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4592.
- Rehearsal buffer target: 1626 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-12:8511.
- Checkpoint marker: schema_checks_8511.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 13: schema-checks stage 13

The schema-checks stage 13 for MS-085 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 8512. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4609.
- Rehearsal buffer target: 1657 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-13:8512.
- Checkpoint marker: schema_checks_8512.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 14: schema-checks stage 14

The schema-checks stage 14 for MS-085 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 8513. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4626.
- Rehearsal buffer target: 1688 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-14:8513.
- Checkpoint marker: schema_checks_8513.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 15: schema-checks stage 15

The schema-checks stage 15 for MS-085 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 8514. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4643.
- Rehearsal buffer target: 1719 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-15:8514.
- Checkpoint marker: schema_checks_8514.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 16: schema-checks stage 16

The schema-checks stage 16 for MS-085 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 8515. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4660.
- Rehearsal buffer target: 1750 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-16:8515.
- Checkpoint marker: schema_checks_8515.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 17: schema-checks stage 17

The schema-checks stage 17 for MS-085 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 8516. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4677.
- Rehearsal buffer target: 1781 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-17:8516.
- Checkpoint marker: schema_checks_8516.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 18: schema-checks stage 18

The schema-checks stage 18 for MS-085 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 8517. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4694.
- Rehearsal buffer target: 1812 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-18:8517.
- Checkpoint marker: schema_checks_8517.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 19: schema-checks stage 19

The schema-checks stage 19 for MS-085 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 8518. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4711.
- Rehearsal buffer target: 1843 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-19:8518.
- Checkpoint marker: schema_checks_8518.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 20: schema-checks stage 20

The schema-checks stage 20 for MS-085 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 8519. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4728.
- Rehearsal buffer target: 1874 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-20:8519.
- Checkpoint marker: schema_checks_8519.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 21: schema-checks stage 21

The schema-checks stage 21 for MS-085 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 8520. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4745.
- Rehearsal buffer target: 1905 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-21:8520.
- Checkpoint marker: schema_checks_8520.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 22: schema-checks stage 22

The schema-checks stage 22 for MS-085 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 8521. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4762.
- Rehearsal buffer target: 1936 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-22:8521.
- Checkpoint marker: schema_checks_8521.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 23: schema-checks stage 23

The schema-checks stage 23 for MS-085 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 8522. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4779.
- Rehearsal buffer target: 1967 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-23:8522.
- Checkpoint marker: schema_checks_8522.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 24: schema-checks stage 24

The schema-checks stage 24 for MS-085 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 8523. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4796.
- Rehearsal buffer target: 1998 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-24:8523.
- Checkpoint marker: schema_checks_8523.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 25: schema-checks stage 25

The schema-checks stage 25 for MS-085 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 8524. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4113.
- Rehearsal buffer target: 2029 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-25:8524.
- Checkpoint marker: schema_checks_8524.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 26: schema-checks stage 26

The schema-checks stage 26 for MS-085 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 8525. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4130.
- Rehearsal buffer target: 2060 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-26:8525.
- Checkpoint marker: schema_checks_8525.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 27: schema-checks stage 27

The schema-checks stage 27 for MS-085 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 8526. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4147.
- Rehearsal buffer target: 2091 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-27:8526.
- Checkpoint marker: schema_checks_8526.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 28: schema-checks stage 28

The schema-checks stage 28 for MS-085 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 8527. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4164.
- Rehearsal buffer target: 2122 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-28:8527.
- Checkpoint marker: schema_checks_8527.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 29: schema-checks stage 29

The schema-checks stage 29 for MS-085 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 8528. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4181.
- Rehearsal buffer target: 2153 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-29:8528.
- Checkpoint marker: schema_checks_8528.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 30: schema-checks stage 30

The schema-checks stage 30 for MS-085 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 8529. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4198.
- Rehearsal buffer target: 2184 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-30:8529.
- Checkpoint marker: schema_checks_8529.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 31: schema-checks stage 31

The schema-checks stage 31 for MS-085 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 8530. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4215.
- Rehearsal buffer target: 2215 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-31:8530.
- Checkpoint marker: schema_checks_8530.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 32: schema-checks stage 32

The schema-checks stage 32 for MS-085 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 8531. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4232.
- Rehearsal buffer target: 2246 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-32:8531.
- Checkpoint marker: schema_checks_8531.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 33: schema-checks stage 33

The schema-checks stage 33 for MS-085 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 8532. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4249.
- Rehearsal buffer target: 2277 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-33:8532.
- Checkpoint marker: schema_checks_8532.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 34: schema-checks stage 34

The schema-checks stage 34 for MS-085 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 8533. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4266.
- Rehearsal buffer target: 2308 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-34:8533.
- Checkpoint marker: schema_checks_8533.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 35: schema-checks stage 35

The schema-checks stage 35 for MS-085 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 8534. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4283.
- Rehearsal buffer target: 2339 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-35:8534.
- Checkpoint marker: schema_checks_8534.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 36: schema-checks stage 36

The schema-checks stage 36 for MS-085 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 8535. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4300.
- Rehearsal buffer target: 2370 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-36:8535.
- Checkpoint marker: schema_checks_8535.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 37: schema-checks stage 37

The schema-checks stage 37 for MS-085 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 8536. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4317.
- Rehearsal buffer target: 2401 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-37:8536.
- Checkpoint marker: schema_checks_8536.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 38: schema-checks stage 38

The schema-checks stage 38 for MS-085 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 8537. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4334.
- Rehearsal buffer target: 2432 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-38:8537.
- Checkpoint marker: schema_checks_8537.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 39: schema-checks stage 39

The schema-checks stage 39 for MS-085 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 8538. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4351.
- Rehearsal buffer target: 2463 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-39:8538.
- Checkpoint marker: schema_checks_8538.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 40: schema-checks stage 40

The schema-checks stage 40 for MS-085 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 8539. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4368.
- Rehearsal buffer target: 2494 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-40:8539.
- Checkpoint marker: schema_checks_8539.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 41: schema-checks stage 41

The schema-checks stage 41 for MS-085 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 8540. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4385.
- Rehearsal buffer target: 2525 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-41:8540.
- Checkpoint marker: schema_checks_8540.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 42: schema-checks stage 42

The schema-checks stage 42 for MS-085 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 8541. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4402.
- Rehearsal buffer target: 2556 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-42:8541.
- Checkpoint marker: schema_checks_8541.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 43: schema-checks stage 43

The schema-checks stage 43 for MS-085 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 8542. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4419.
- Rehearsal buffer target: 2587 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-43:8542.
- Checkpoint marker: schema_checks_8542.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.

## Detail 44: schema-checks stage 44

The schema-checks stage 44 for MS-085 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 8543. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-085 test double: 4436.
- Rehearsal buffer target: 2618 bytes; this is not a production limit.
- Retry ledger key: MS-085:stage-44:8543.
- Checkpoint marker: schema_checks_8543.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-085.
