# schema-checks note 093

Component tag: MS-093. This working note records implementation details for
the schema checks area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The schema-checks path handles records assigned to shard group 8. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 300 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-093
topic: schema-checks
instance: 3
retry_delay_ms: 250
shard_group: 8
local_port: 4741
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
{"component":"MS-093","topic":"schema-checks","event":"lease_renewed","shard":8,"seq":1023}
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
seed derived from MS-093 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed schema-checks latency?
- Is the lease reclaim timeout still appropriate for shard group 8?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 093; they do not change
the published API or operational limits.

## Detail 1: schema-checks stage 1

The schema-checks stage 1 for MS-093 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 9300. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4129.
- Rehearsal buffer target: 1293 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-1:9300.
- Checkpoint marker: schema_checks_9300.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 2: schema-checks stage 2

The schema-checks stage 2 for MS-093 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 9301. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4146.
- Rehearsal buffer target: 1324 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-2:9301.
- Checkpoint marker: schema_checks_9301.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 3: schema-checks stage 3

The schema-checks stage 3 for MS-093 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 9302. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4163.
- Rehearsal buffer target: 1355 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-3:9302.
- Checkpoint marker: schema_checks_9302.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 4: schema-checks stage 4

The schema-checks stage 4 for MS-093 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 9303. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4180.
- Rehearsal buffer target: 1386 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-4:9303.
- Checkpoint marker: schema_checks_9303.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 5: schema-checks stage 5

The schema-checks stage 5 for MS-093 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 9304. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4197.
- Rehearsal buffer target: 1417 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-5:9304.
- Checkpoint marker: schema_checks_9304.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 6: schema-checks stage 6

The schema-checks stage 6 for MS-093 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 9305. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4214.
- Rehearsal buffer target: 1448 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-6:9305.
- Checkpoint marker: schema_checks_9305.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 7: schema-checks stage 7

The schema-checks stage 7 for MS-093 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 9306. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4231.
- Rehearsal buffer target: 1479 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-7:9306.
- Checkpoint marker: schema_checks_9306.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 8: schema-checks stage 8

The schema-checks stage 8 for MS-093 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 9307. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4248.
- Rehearsal buffer target: 1510 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-8:9307.
- Checkpoint marker: schema_checks_9307.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 9: schema-checks stage 9

The schema-checks stage 9 for MS-093 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 9308. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4265.
- Rehearsal buffer target: 1541 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-9:9308.
- Checkpoint marker: schema_checks_9308.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 10: schema-checks stage 10

The schema-checks stage 10 for MS-093 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 9309. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4282.
- Rehearsal buffer target: 1572 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-10:9309.
- Checkpoint marker: schema_checks_9309.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 11: schema-checks stage 11

The schema-checks stage 11 for MS-093 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 9310. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4299.
- Rehearsal buffer target: 1603 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-11:9310.
- Checkpoint marker: schema_checks_9310.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 12: schema-checks stage 12

The schema-checks stage 12 for MS-093 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 9311. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4316.
- Rehearsal buffer target: 1634 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-12:9311.
- Checkpoint marker: schema_checks_9311.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 13: schema-checks stage 13

The schema-checks stage 13 for MS-093 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 9312. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4333.
- Rehearsal buffer target: 1665 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-13:9312.
- Checkpoint marker: schema_checks_9312.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 14: schema-checks stage 14

The schema-checks stage 14 for MS-093 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 9313. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4350.
- Rehearsal buffer target: 1696 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-14:9313.
- Checkpoint marker: schema_checks_9313.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 15: schema-checks stage 15

The schema-checks stage 15 for MS-093 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 9314. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4367.
- Rehearsal buffer target: 1727 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-15:9314.
- Checkpoint marker: schema_checks_9314.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 16: schema-checks stage 16

The schema-checks stage 16 for MS-093 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 9315. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4384.
- Rehearsal buffer target: 1758 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-16:9315.
- Checkpoint marker: schema_checks_9315.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 17: schema-checks stage 17

The schema-checks stage 17 for MS-093 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 9316. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4401.
- Rehearsal buffer target: 1789 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-17:9316.
- Checkpoint marker: schema_checks_9316.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 18: schema-checks stage 18

The schema-checks stage 18 for MS-093 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 9317. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4418.
- Rehearsal buffer target: 1820 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-18:9317.
- Checkpoint marker: schema_checks_9317.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 19: schema-checks stage 19

The schema-checks stage 19 for MS-093 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 9318. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4435.
- Rehearsal buffer target: 1851 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-19:9318.
- Checkpoint marker: schema_checks_9318.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 20: schema-checks stage 20

The schema-checks stage 20 for MS-093 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 9319. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4452.
- Rehearsal buffer target: 1882 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-20:9319.
- Checkpoint marker: schema_checks_9319.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 21: schema-checks stage 21

The schema-checks stage 21 for MS-093 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 9320. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4469.
- Rehearsal buffer target: 1913 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-21:9320.
- Checkpoint marker: schema_checks_9320.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 22: schema-checks stage 22

The schema-checks stage 22 for MS-093 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 9321. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4486.
- Rehearsal buffer target: 1944 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-22:9321.
- Checkpoint marker: schema_checks_9321.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 23: schema-checks stage 23

The schema-checks stage 23 for MS-093 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 9322. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4503.
- Rehearsal buffer target: 1975 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-23:9322.
- Checkpoint marker: schema_checks_9322.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 24: schema-checks stage 24

The schema-checks stage 24 for MS-093 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 9323. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4520.
- Rehearsal buffer target: 2006 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-24:9323.
- Checkpoint marker: schema_checks_9323.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 25: schema-checks stage 25

The schema-checks stage 25 for MS-093 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 9324. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4537.
- Rehearsal buffer target: 2037 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-25:9324.
- Checkpoint marker: schema_checks_9324.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 26: schema-checks stage 26

The schema-checks stage 26 for MS-093 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 9325. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4554.
- Rehearsal buffer target: 2068 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-26:9325.
- Checkpoint marker: schema_checks_9325.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 27: schema-checks stage 27

The schema-checks stage 27 for MS-093 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 9326. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4571.
- Rehearsal buffer target: 2099 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-27:9326.
- Checkpoint marker: schema_checks_9326.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 28: schema-checks stage 28

The schema-checks stage 28 for MS-093 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 9327. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4588.
- Rehearsal buffer target: 2130 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-28:9327.
- Checkpoint marker: schema_checks_9327.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 29: schema-checks stage 29

The schema-checks stage 29 for MS-093 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 9328. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4605.
- Rehearsal buffer target: 2161 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-29:9328.
- Checkpoint marker: schema_checks_9328.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 30: schema-checks stage 30

The schema-checks stage 30 for MS-093 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 9329. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4622.
- Rehearsal buffer target: 2192 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-30:9329.
- Checkpoint marker: schema_checks_9329.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 31: schema-checks stage 31

The schema-checks stage 31 for MS-093 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 9330. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4639.
- Rehearsal buffer target: 2223 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-31:9330.
- Checkpoint marker: schema_checks_9330.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 32: schema-checks stage 32

The schema-checks stage 32 for MS-093 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 9331. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4656.
- Rehearsal buffer target: 2254 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-32:9331.
- Checkpoint marker: schema_checks_9331.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 33: schema-checks stage 33

The schema-checks stage 33 for MS-093 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 9332. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4673.
- Rehearsal buffer target: 2285 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-33:9332.
- Checkpoint marker: schema_checks_9332.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 34: schema-checks stage 34

The schema-checks stage 34 for MS-093 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 9333. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4690.
- Rehearsal buffer target: 2316 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-34:9333.
- Checkpoint marker: schema_checks_9333.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 35: schema-checks stage 35

The schema-checks stage 35 for MS-093 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 9334. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4707.
- Rehearsal buffer target: 2347 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-35:9334.
- Checkpoint marker: schema_checks_9334.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 36: schema-checks stage 36

The schema-checks stage 36 for MS-093 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 9335. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4724.
- Rehearsal buffer target: 2378 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-36:9335.
- Checkpoint marker: schema_checks_9335.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 37: schema-checks stage 37

The schema-checks stage 37 for MS-093 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 9336. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4741.
- Rehearsal buffer target: 2409 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-37:9336.
- Checkpoint marker: schema_checks_9336.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 38: schema-checks stage 38

The schema-checks stage 38 for MS-093 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 9337. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4758.
- Rehearsal buffer target: 2440 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-38:9337.
- Checkpoint marker: schema_checks_9337.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 39: schema-checks stage 39

The schema-checks stage 39 for MS-093 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 9338. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4775.
- Rehearsal buffer target: 2471 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-39:9338.
- Checkpoint marker: schema_checks_9338.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 40: schema-checks stage 40

The schema-checks stage 40 for MS-093 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 9339. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4792.
- Rehearsal buffer target: 2502 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-40:9339.
- Checkpoint marker: schema_checks_9339.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 41: schema-checks stage 41

The schema-checks stage 41 for MS-093 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 9340. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4109.
- Rehearsal buffer target: 2533 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-41:9340.
- Checkpoint marker: schema_checks_9340.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 42: schema-checks stage 42

The schema-checks stage 42 for MS-093 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 9341. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4126.
- Rehearsal buffer target: 2564 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-42:9341.
- Checkpoint marker: schema_checks_9341.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 43: schema-checks stage 43

The schema-checks stage 43 for MS-093 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 9342. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4143.
- Rehearsal buffer target: 2595 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-43:9342.
- Checkpoint marker: schema_checks_9342.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.

## Detail 44: schema-checks stage 44

The schema-checks stage 44 for MS-093 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 9343. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-093 test double: 4160.
- Rehearsal buffer target: 2626 bytes; this is not a production limit.
- Retry ledger key: MS-093:stage-44:9343.
- Checkpoint marker: schema_checks_9343.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-093.
