# schema-checks note 013

Component tag: MS-013. This working note records implementation details for
the schema checks area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The schema-checks path handles records assigned to shard group 13. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 500 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-013
topic: schema-checks
instance: 3
retry_delay_ms: 300
shard_group: 13
local_port: 4481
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
{"component":"MS-013","topic":"schema-checks","event":"lease_renewed","shard":13,"seq":143}
```

## Validation rules

1. Reject records with an empty key or a key longer than 512 bytes.
2. Reject records whose serialized value exceeds 5632 bytes in the test encoder.
3. Compute the CRC before enqueuing; recompute after dequeue.
4. Never trust a cursor that moves backwards within the same session.

## Testing notes

The schema-checks test fixture creates 6 synthetic records and checks
that cursor movement is strictly monotonic. Test names include
`schema-checks.lease-renewal` and `schema-checks.replay`. The fixture runs with a fixed
seed derived from MS-013 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed schema-checks latency?
- Is the lease reclaim timeout still appropriate for shard group 13?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 013; they do not change
the published API or operational limits.

## Detail 1: schema-checks stage 1

The schema-checks stage 1 for MS-013 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 1300. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4789.
- Rehearsal buffer target: 1213 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-1:1300.
- Checkpoint marker: schema_checks_1300.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 2: schema-checks stage 2

The schema-checks stage 2 for MS-013 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 1301. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4106.
- Rehearsal buffer target: 1244 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-2:1301.
- Checkpoint marker: schema_checks_1301.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 3: schema-checks stage 3

The schema-checks stage 3 for MS-013 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 1302. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4123.
- Rehearsal buffer target: 1275 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-3:1302.
- Checkpoint marker: schema_checks_1302.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 4: schema-checks stage 4

The schema-checks stage 4 for MS-013 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 1303. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4140.
- Rehearsal buffer target: 1306 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-4:1303.
- Checkpoint marker: schema_checks_1303.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 5: schema-checks stage 5

The schema-checks stage 5 for MS-013 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 1304. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4157.
- Rehearsal buffer target: 1337 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-5:1304.
- Checkpoint marker: schema_checks_1304.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 6: schema-checks stage 6

The schema-checks stage 6 for MS-013 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 1305. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4174.
- Rehearsal buffer target: 1368 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-6:1305.
- Checkpoint marker: schema_checks_1305.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 7: schema-checks stage 7

The schema-checks stage 7 for MS-013 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 1306. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4191.
- Rehearsal buffer target: 1399 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-7:1306.
- Checkpoint marker: schema_checks_1306.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 8: schema-checks stage 8

The schema-checks stage 8 for MS-013 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 1307. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4208.
- Rehearsal buffer target: 1430 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-8:1307.
- Checkpoint marker: schema_checks_1307.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 9: schema-checks stage 9

The schema-checks stage 9 for MS-013 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 1308. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4225.
- Rehearsal buffer target: 1461 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-9:1308.
- Checkpoint marker: schema_checks_1308.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 10: schema-checks stage 10

The schema-checks stage 10 for MS-013 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 1309. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4242.
- Rehearsal buffer target: 1492 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-10:1309.
- Checkpoint marker: schema_checks_1309.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 11: schema-checks stage 11

The schema-checks stage 11 for MS-013 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 1310. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4259.
- Rehearsal buffer target: 1523 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-11:1310.
- Checkpoint marker: schema_checks_1310.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 12: schema-checks stage 12

The schema-checks stage 12 for MS-013 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 1311. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4276.
- Rehearsal buffer target: 1554 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-12:1311.
- Checkpoint marker: schema_checks_1311.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 13: schema-checks stage 13

The schema-checks stage 13 for MS-013 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 1312. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4293.
- Rehearsal buffer target: 1585 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-13:1312.
- Checkpoint marker: schema_checks_1312.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 14: schema-checks stage 14

The schema-checks stage 14 for MS-013 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 1313. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4310.
- Rehearsal buffer target: 1616 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-14:1313.
- Checkpoint marker: schema_checks_1313.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 15: schema-checks stage 15

The schema-checks stage 15 for MS-013 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 1314. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4327.
- Rehearsal buffer target: 1647 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-15:1314.
- Checkpoint marker: schema_checks_1314.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 16: schema-checks stage 16

The schema-checks stage 16 for MS-013 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 1315. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4344.
- Rehearsal buffer target: 1678 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-16:1315.
- Checkpoint marker: schema_checks_1315.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 17: schema-checks stage 17

The schema-checks stage 17 for MS-013 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 1316. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4361.
- Rehearsal buffer target: 1709 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-17:1316.
- Checkpoint marker: schema_checks_1316.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 18: schema-checks stage 18

The schema-checks stage 18 for MS-013 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 1317. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4378.
- Rehearsal buffer target: 1740 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-18:1317.
- Checkpoint marker: schema_checks_1317.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 19: schema-checks stage 19

The schema-checks stage 19 for MS-013 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 1318. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4395.
- Rehearsal buffer target: 1771 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-19:1318.
- Checkpoint marker: schema_checks_1318.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 20: schema-checks stage 20

The schema-checks stage 20 for MS-013 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 1319. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4412.
- Rehearsal buffer target: 1802 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-20:1319.
- Checkpoint marker: schema_checks_1319.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 21: schema-checks stage 21

The schema-checks stage 21 for MS-013 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 1320. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4429.
- Rehearsal buffer target: 1833 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-21:1320.
- Checkpoint marker: schema_checks_1320.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 22: schema-checks stage 22

The schema-checks stage 22 for MS-013 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 1321. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4446.
- Rehearsal buffer target: 1864 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-22:1321.
- Checkpoint marker: schema_checks_1321.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 23: schema-checks stage 23

The schema-checks stage 23 for MS-013 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 1322. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4463.
- Rehearsal buffer target: 1895 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-23:1322.
- Checkpoint marker: schema_checks_1322.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 24: schema-checks stage 24

The schema-checks stage 24 for MS-013 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 1323. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4480.
- Rehearsal buffer target: 1926 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-24:1323.
- Checkpoint marker: schema_checks_1323.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 25: schema-checks stage 25

The schema-checks stage 25 for MS-013 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 1324. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4497.
- Rehearsal buffer target: 1957 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-25:1324.
- Checkpoint marker: schema_checks_1324.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 26: schema-checks stage 26

The schema-checks stage 26 for MS-013 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 1325. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4514.
- Rehearsal buffer target: 1988 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-26:1325.
- Checkpoint marker: schema_checks_1325.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 27: schema-checks stage 27

The schema-checks stage 27 for MS-013 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 1326. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4531.
- Rehearsal buffer target: 2019 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-27:1326.
- Checkpoint marker: schema_checks_1326.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 28: schema-checks stage 28

The schema-checks stage 28 for MS-013 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 1327. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4548.
- Rehearsal buffer target: 2050 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-28:1327.
- Checkpoint marker: schema_checks_1327.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 29: schema-checks stage 29

The schema-checks stage 29 for MS-013 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 1328. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4565.
- Rehearsal buffer target: 2081 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-29:1328.
- Checkpoint marker: schema_checks_1328.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 30: schema-checks stage 30

The schema-checks stage 30 for MS-013 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 1329. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4582.
- Rehearsal buffer target: 2112 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-30:1329.
- Checkpoint marker: schema_checks_1329.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 31: schema-checks stage 31

The schema-checks stage 31 for MS-013 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 1330. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4599.
- Rehearsal buffer target: 2143 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-31:1330.
- Checkpoint marker: schema_checks_1330.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 32: schema-checks stage 32

The schema-checks stage 32 for MS-013 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 1331. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4616.
- Rehearsal buffer target: 2174 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-32:1331.
- Checkpoint marker: schema_checks_1331.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 33: schema-checks stage 33

The schema-checks stage 33 for MS-013 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 1332. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4633.
- Rehearsal buffer target: 2205 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-33:1332.
- Checkpoint marker: schema_checks_1332.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 34: schema-checks stage 34

The schema-checks stage 34 for MS-013 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 1333. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4650.
- Rehearsal buffer target: 2236 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-34:1333.
- Checkpoint marker: schema_checks_1333.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 35: schema-checks stage 35

The schema-checks stage 35 for MS-013 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 1334. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4667.
- Rehearsal buffer target: 2267 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-35:1334.
- Checkpoint marker: schema_checks_1334.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 36: schema-checks stage 36

The schema-checks stage 36 for MS-013 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 1335. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4684.
- Rehearsal buffer target: 2298 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-36:1335.
- Checkpoint marker: schema_checks_1335.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 37: schema-checks stage 37

The schema-checks stage 37 for MS-013 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 1336. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4701.
- Rehearsal buffer target: 2329 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-37:1336.
- Checkpoint marker: schema_checks_1336.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 38: schema-checks stage 38

The schema-checks stage 38 for MS-013 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 1337. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4718.
- Rehearsal buffer target: 2360 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-38:1337.
- Checkpoint marker: schema_checks_1337.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 39: schema-checks stage 39

The schema-checks stage 39 for MS-013 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 1338. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4735.
- Rehearsal buffer target: 2391 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-39:1338.
- Checkpoint marker: schema_checks_1338.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 40: schema-checks stage 40

The schema-checks stage 40 for MS-013 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 1339. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4752.
- Rehearsal buffer target: 2422 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-40:1339.
- Checkpoint marker: schema_checks_1339.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 41: schema-checks stage 41

The schema-checks stage 41 for MS-013 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 1340. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4769.
- Rehearsal buffer target: 2453 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-41:1340.
- Checkpoint marker: schema_checks_1340.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 42: schema-checks stage 42

The schema-checks stage 42 for MS-013 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 1341. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4786.
- Rehearsal buffer target: 2484 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-42:1341.
- Checkpoint marker: schema_checks_1341.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 43: schema-checks stage 43

The schema-checks stage 43 for MS-013 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 1342. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4103.
- Rehearsal buffer target: 2515 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-43:1342.
- Checkpoint marker: schema_checks_1342.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.

## Detail 44: schema-checks stage 44

The schema-checks stage 44 for MS-013 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 1343. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-013 test double: 4120.
- Rehearsal buffer target: 2546 bytes; this is not a production limit.
- Retry ledger key: MS-013:stage-44:1343.
- Checkpoint marker: schema_checks_1343.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-013.
