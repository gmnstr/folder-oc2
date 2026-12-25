# schema-checks note 053

Component tag: MS-053. This working note records implementation details for
the schema checks area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The schema-checks path handles records assigned to shard group 2. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 400 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-053
topic: schema-checks
instance: 3
retry_delay_ms: 500
shard_group: 2
local_port: 4161
version: "3.1.8"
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
{"component":"MS-053","topic":"schema-checks","event":"lease_renewed","shard":2,"seq":583}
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
seed derived from MS-053 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed schema-checks latency?
- Is the lease reclaim timeout still appropriate for shard group 2?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 053; they do not change
the published API or operational limits.

## Detail 1: schema-checks stage 1

The schema-checks stage 1 for MS-053 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 5300. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4109.
- Rehearsal buffer target: 1253 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-1:5300.
- Checkpoint marker: schema_checks_5300.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 2: schema-checks stage 2

The schema-checks stage 2 for MS-053 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 5301. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4126.
- Rehearsal buffer target: 1284 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-2:5301.
- Checkpoint marker: schema_checks_5301.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 3: schema-checks stage 3

The schema-checks stage 3 for MS-053 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 5302. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4143.
- Rehearsal buffer target: 1315 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-3:5302.
- Checkpoint marker: schema_checks_5302.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 4: schema-checks stage 4

The schema-checks stage 4 for MS-053 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 5303. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4160.
- Rehearsal buffer target: 1346 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-4:5303.
- Checkpoint marker: schema_checks_5303.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 5: schema-checks stage 5

The schema-checks stage 5 for MS-053 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 5304. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4177.
- Rehearsal buffer target: 1377 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-5:5304.
- Checkpoint marker: schema_checks_5304.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 6: schema-checks stage 6

The schema-checks stage 6 for MS-053 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 5305. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4194.
- Rehearsal buffer target: 1408 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-6:5305.
- Checkpoint marker: schema_checks_5305.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 7: schema-checks stage 7

The schema-checks stage 7 for MS-053 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 5306. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4211.
- Rehearsal buffer target: 1439 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-7:5306.
- Checkpoint marker: schema_checks_5306.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 8: schema-checks stage 8

The schema-checks stage 8 for MS-053 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 5307. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4228.
- Rehearsal buffer target: 1470 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-8:5307.
- Checkpoint marker: schema_checks_5307.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 9: schema-checks stage 9

The schema-checks stage 9 for MS-053 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 5308. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4245.
- Rehearsal buffer target: 1501 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-9:5308.
- Checkpoint marker: schema_checks_5308.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 10: schema-checks stage 10

The schema-checks stage 10 for MS-053 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 5309. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4262.
- Rehearsal buffer target: 1532 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-10:5309.
- Checkpoint marker: schema_checks_5309.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 11: schema-checks stage 11

The schema-checks stage 11 for MS-053 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 5310. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4279.
- Rehearsal buffer target: 1563 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-11:5310.
- Checkpoint marker: schema_checks_5310.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 12: schema-checks stage 12

The schema-checks stage 12 for MS-053 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 5311. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4296.
- Rehearsal buffer target: 1594 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-12:5311.
- Checkpoint marker: schema_checks_5311.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 13: schema-checks stage 13

The schema-checks stage 13 for MS-053 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 5312. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4313.
- Rehearsal buffer target: 1625 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-13:5312.
- Checkpoint marker: schema_checks_5312.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 14: schema-checks stage 14

The schema-checks stage 14 for MS-053 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 5313. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4330.
- Rehearsal buffer target: 1656 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-14:5313.
- Checkpoint marker: schema_checks_5313.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 15: schema-checks stage 15

The schema-checks stage 15 for MS-053 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 5314. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4347.
- Rehearsal buffer target: 1687 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-15:5314.
- Checkpoint marker: schema_checks_5314.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 16: schema-checks stage 16

The schema-checks stage 16 for MS-053 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 5315. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4364.
- Rehearsal buffer target: 1718 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-16:5315.
- Checkpoint marker: schema_checks_5315.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 17: schema-checks stage 17

The schema-checks stage 17 for MS-053 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 5316. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4381.
- Rehearsal buffer target: 1749 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-17:5316.
- Checkpoint marker: schema_checks_5316.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 18: schema-checks stage 18

The schema-checks stage 18 for MS-053 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 5317. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4398.
- Rehearsal buffer target: 1780 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-18:5317.
- Checkpoint marker: schema_checks_5317.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 19: schema-checks stage 19

The schema-checks stage 19 for MS-053 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 5318. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4415.
- Rehearsal buffer target: 1811 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-19:5318.
- Checkpoint marker: schema_checks_5318.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 20: schema-checks stage 20

The schema-checks stage 20 for MS-053 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 5319. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4432.
- Rehearsal buffer target: 1842 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-20:5319.
- Checkpoint marker: schema_checks_5319.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 21: schema-checks stage 21

The schema-checks stage 21 for MS-053 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 5320. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4449.
- Rehearsal buffer target: 1873 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-21:5320.
- Checkpoint marker: schema_checks_5320.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 22: schema-checks stage 22

The schema-checks stage 22 for MS-053 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 5321. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4466.
- Rehearsal buffer target: 1904 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-22:5321.
- Checkpoint marker: schema_checks_5321.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 23: schema-checks stage 23

The schema-checks stage 23 for MS-053 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 5322. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4483.
- Rehearsal buffer target: 1935 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-23:5322.
- Checkpoint marker: schema_checks_5322.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 24: schema-checks stage 24

The schema-checks stage 24 for MS-053 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 5323. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4500.
- Rehearsal buffer target: 1966 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-24:5323.
- Checkpoint marker: schema_checks_5323.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 25: schema-checks stage 25

The schema-checks stage 25 for MS-053 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 5324. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4517.
- Rehearsal buffer target: 1997 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-25:5324.
- Checkpoint marker: schema_checks_5324.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 26: schema-checks stage 26

The schema-checks stage 26 for MS-053 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 5325. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4534.
- Rehearsal buffer target: 2028 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-26:5325.
- Checkpoint marker: schema_checks_5325.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 27: schema-checks stage 27

The schema-checks stage 27 for MS-053 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 5326. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4551.
- Rehearsal buffer target: 2059 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-27:5326.
- Checkpoint marker: schema_checks_5326.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 28: schema-checks stage 28

The schema-checks stage 28 for MS-053 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 5327. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4568.
- Rehearsal buffer target: 2090 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-28:5327.
- Checkpoint marker: schema_checks_5327.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 29: schema-checks stage 29

The schema-checks stage 29 for MS-053 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 5328. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4585.
- Rehearsal buffer target: 2121 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-29:5328.
- Checkpoint marker: schema_checks_5328.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 30: schema-checks stage 30

The schema-checks stage 30 for MS-053 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 5329. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4602.
- Rehearsal buffer target: 2152 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-30:5329.
- Checkpoint marker: schema_checks_5329.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 31: schema-checks stage 31

The schema-checks stage 31 for MS-053 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 5330. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4619.
- Rehearsal buffer target: 2183 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-31:5330.
- Checkpoint marker: schema_checks_5330.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 32: schema-checks stage 32

The schema-checks stage 32 for MS-053 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 5331. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4636.
- Rehearsal buffer target: 2214 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-32:5331.
- Checkpoint marker: schema_checks_5331.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 33: schema-checks stage 33

The schema-checks stage 33 for MS-053 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 5332. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4653.
- Rehearsal buffer target: 2245 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-33:5332.
- Checkpoint marker: schema_checks_5332.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 34: schema-checks stage 34

The schema-checks stage 34 for MS-053 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 5333. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4670.
- Rehearsal buffer target: 2276 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-34:5333.
- Checkpoint marker: schema_checks_5333.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 35: schema-checks stage 35

The schema-checks stage 35 for MS-053 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 5334. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4687.
- Rehearsal buffer target: 2307 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-35:5334.
- Checkpoint marker: schema_checks_5334.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 36: schema-checks stage 36

The schema-checks stage 36 for MS-053 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 5335. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4704.
- Rehearsal buffer target: 2338 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-36:5335.
- Checkpoint marker: schema_checks_5335.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 37: schema-checks stage 37

The schema-checks stage 37 for MS-053 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 5336. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4721.
- Rehearsal buffer target: 2369 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-37:5336.
- Checkpoint marker: schema_checks_5336.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 38: schema-checks stage 38

The schema-checks stage 38 for MS-053 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 5337. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4738.
- Rehearsal buffer target: 2400 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-38:5337.
- Checkpoint marker: schema_checks_5337.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 39: schema-checks stage 39

The schema-checks stage 39 for MS-053 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 5338. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4755.
- Rehearsal buffer target: 2431 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-39:5338.
- Checkpoint marker: schema_checks_5338.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 40: schema-checks stage 40

The schema-checks stage 40 for MS-053 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 5339. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4772.
- Rehearsal buffer target: 2462 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-40:5339.
- Checkpoint marker: schema_checks_5339.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 41: schema-checks stage 41

The schema-checks stage 41 for MS-053 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 5340. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4789.
- Rehearsal buffer target: 2493 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-41:5340.
- Checkpoint marker: schema_checks_5340.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 42: schema-checks stage 42

The schema-checks stage 42 for MS-053 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 5341. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4106.
- Rehearsal buffer target: 2524 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-42:5341.
- Checkpoint marker: schema_checks_5341.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 43: schema-checks stage 43

The schema-checks stage 43 for MS-053 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 5342. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4123.
- Rehearsal buffer target: 2555 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-43:5342.
- Checkpoint marker: schema_checks_5342.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.

## Detail 44: schema-checks stage 44

The schema-checks stage 44 for MS-053 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 5343. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-053 test double: 4140.
- Rehearsal buffer target: 2586 bytes; this is not a production limit.
- Retry ledger key: MS-053:stage-44:5343.
- Checkpoint marker: schema_checks_5343.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-053.
