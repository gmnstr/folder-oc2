# schema-checks note 045

Component tag: MS-045. This working note records implementation details for
the schema checks area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The schema-checks path handles records assigned to shard group 11. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 350 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-045
topic: schema-checks
instance: 0
retry_delay_ms: 100
shard_group: 11
local_port: 4765
version: "3.1.0"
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
{"component":"MS-045","topic":"schema-checks","event":"lease_renewed","shard":11,"seq":495}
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
seed derived from MS-045 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed schema-checks latency?
- Is the lease reclaim timeout still appropriate for shard group 11?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 045; they do not change
the published API or operational limits.

## Detail 1: schema-checks stage 1

The schema-checks stage 1 for MS-045 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 4500. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4385.
- Rehearsal buffer target: 1245 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-1:4500.
- Checkpoint marker: schema_checks_4500.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 2: schema-checks stage 2

The schema-checks stage 2 for MS-045 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 4501. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4402.
- Rehearsal buffer target: 1276 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-2:4501.
- Checkpoint marker: schema_checks_4501.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 3: schema-checks stage 3

The schema-checks stage 3 for MS-045 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 4502. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4419.
- Rehearsal buffer target: 1307 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-3:4502.
- Checkpoint marker: schema_checks_4502.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 4: schema-checks stage 4

The schema-checks stage 4 for MS-045 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 4503. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4436.
- Rehearsal buffer target: 1338 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-4:4503.
- Checkpoint marker: schema_checks_4503.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 5: schema-checks stage 5

The schema-checks stage 5 for MS-045 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 4504. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4453.
- Rehearsal buffer target: 1369 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-5:4504.
- Checkpoint marker: schema_checks_4504.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 6: schema-checks stage 6

The schema-checks stage 6 for MS-045 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 4505. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4470.
- Rehearsal buffer target: 1400 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-6:4505.
- Checkpoint marker: schema_checks_4505.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 7: schema-checks stage 7

The schema-checks stage 7 for MS-045 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 4506. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4487.
- Rehearsal buffer target: 1431 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-7:4506.
- Checkpoint marker: schema_checks_4506.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 8: schema-checks stage 8

The schema-checks stage 8 for MS-045 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 4507. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4504.
- Rehearsal buffer target: 1462 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-8:4507.
- Checkpoint marker: schema_checks_4507.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 9: schema-checks stage 9

The schema-checks stage 9 for MS-045 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 4508. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4521.
- Rehearsal buffer target: 1493 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-9:4508.
- Checkpoint marker: schema_checks_4508.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 10: schema-checks stage 10

The schema-checks stage 10 for MS-045 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 4509. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4538.
- Rehearsal buffer target: 1524 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-10:4509.
- Checkpoint marker: schema_checks_4509.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 11: schema-checks stage 11

The schema-checks stage 11 for MS-045 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 4510. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4555.
- Rehearsal buffer target: 1555 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-11:4510.
- Checkpoint marker: schema_checks_4510.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 12: schema-checks stage 12

The schema-checks stage 12 for MS-045 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 4511. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4572.
- Rehearsal buffer target: 1586 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-12:4511.
- Checkpoint marker: schema_checks_4511.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 13: schema-checks stage 13

The schema-checks stage 13 for MS-045 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 4512. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4589.
- Rehearsal buffer target: 1617 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-13:4512.
- Checkpoint marker: schema_checks_4512.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 14: schema-checks stage 14

The schema-checks stage 14 for MS-045 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 4513. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4606.
- Rehearsal buffer target: 1648 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-14:4513.
- Checkpoint marker: schema_checks_4513.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 15: schema-checks stage 15

The schema-checks stage 15 for MS-045 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 4514. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4623.
- Rehearsal buffer target: 1679 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-15:4514.
- Checkpoint marker: schema_checks_4514.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 16: schema-checks stage 16

The schema-checks stage 16 for MS-045 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 4515. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4640.
- Rehearsal buffer target: 1710 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-16:4515.
- Checkpoint marker: schema_checks_4515.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 17: schema-checks stage 17

The schema-checks stage 17 for MS-045 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 4516. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4657.
- Rehearsal buffer target: 1741 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-17:4516.
- Checkpoint marker: schema_checks_4516.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 18: schema-checks stage 18

The schema-checks stage 18 for MS-045 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 4517. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4674.
- Rehearsal buffer target: 1772 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-18:4517.
- Checkpoint marker: schema_checks_4517.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 19: schema-checks stage 19

The schema-checks stage 19 for MS-045 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 4518. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4691.
- Rehearsal buffer target: 1803 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-19:4518.
- Checkpoint marker: schema_checks_4518.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 20: schema-checks stage 20

The schema-checks stage 20 for MS-045 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 4519. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4708.
- Rehearsal buffer target: 1834 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-20:4519.
- Checkpoint marker: schema_checks_4519.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 21: schema-checks stage 21

The schema-checks stage 21 for MS-045 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 4520. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4725.
- Rehearsal buffer target: 1865 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-21:4520.
- Checkpoint marker: schema_checks_4520.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 22: schema-checks stage 22

The schema-checks stage 22 for MS-045 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 4521. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4742.
- Rehearsal buffer target: 1896 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-22:4521.
- Checkpoint marker: schema_checks_4521.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 23: schema-checks stage 23

The schema-checks stage 23 for MS-045 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 4522. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4759.
- Rehearsal buffer target: 1927 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-23:4522.
- Checkpoint marker: schema_checks_4522.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 24: schema-checks stage 24

The schema-checks stage 24 for MS-045 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 4523. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4776.
- Rehearsal buffer target: 1958 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-24:4523.
- Checkpoint marker: schema_checks_4523.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 25: schema-checks stage 25

The schema-checks stage 25 for MS-045 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 4524. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4793.
- Rehearsal buffer target: 1989 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-25:4524.
- Checkpoint marker: schema_checks_4524.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 26: schema-checks stage 26

The schema-checks stage 26 for MS-045 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 4525. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4110.
- Rehearsal buffer target: 2020 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-26:4525.
- Checkpoint marker: schema_checks_4525.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 27: schema-checks stage 27

The schema-checks stage 27 for MS-045 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 4526. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4127.
- Rehearsal buffer target: 2051 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-27:4526.
- Checkpoint marker: schema_checks_4526.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 28: schema-checks stage 28

The schema-checks stage 28 for MS-045 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 4527. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4144.
- Rehearsal buffer target: 2082 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-28:4527.
- Checkpoint marker: schema_checks_4527.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 29: schema-checks stage 29

The schema-checks stage 29 for MS-045 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 4528. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4161.
- Rehearsal buffer target: 2113 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-29:4528.
- Checkpoint marker: schema_checks_4528.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 30: schema-checks stage 30

The schema-checks stage 30 for MS-045 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 4529. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4178.
- Rehearsal buffer target: 2144 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-30:4529.
- Checkpoint marker: schema_checks_4529.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 31: schema-checks stage 31

The schema-checks stage 31 for MS-045 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 4530. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4195.
- Rehearsal buffer target: 2175 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-31:4530.
- Checkpoint marker: schema_checks_4530.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 32: schema-checks stage 32

The schema-checks stage 32 for MS-045 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 4531. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4212.
- Rehearsal buffer target: 2206 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-32:4531.
- Checkpoint marker: schema_checks_4531.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 33: schema-checks stage 33

The schema-checks stage 33 for MS-045 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 4532. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4229.
- Rehearsal buffer target: 2237 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-33:4532.
- Checkpoint marker: schema_checks_4532.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 34: schema-checks stage 34

The schema-checks stage 34 for MS-045 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 4533. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4246.
- Rehearsal buffer target: 2268 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-34:4533.
- Checkpoint marker: schema_checks_4533.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 35: schema-checks stage 35

The schema-checks stage 35 for MS-045 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 4534. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4263.
- Rehearsal buffer target: 2299 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-35:4534.
- Checkpoint marker: schema_checks_4534.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 36: schema-checks stage 36

The schema-checks stage 36 for MS-045 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 4535. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4280.
- Rehearsal buffer target: 2330 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-36:4535.
- Checkpoint marker: schema_checks_4535.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 37: schema-checks stage 37

The schema-checks stage 37 for MS-045 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 4536. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4297.
- Rehearsal buffer target: 2361 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-37:4536.
- Checkpoint marker: schema_checks_4536.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 38: schema-checks stage 38

The schema-checks stage 38 for MS-045 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 4537. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4314.
- Rehearsal buffer target: 2392 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-38:4537.
- Checkpoint marker: schema_checks_4537.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 39: schema-checks stage 39

The schema-checks stage 39 for MS-045 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 4538. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4331.
- Rehearsal buffer target: 2423 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-39:4538.
- Checkpoint marker: schema_checks_4538.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 40: schema-checks stage 40

The schema-checks stage 40 for MS-045 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 4539. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4348.
- Rehearsal buffer target: 2454 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-40:4539.
- Checkpoint marker: schema_checks_4539.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 41: schema-checks stage 41

The schema-checks stage 41 for MS-045 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 4540. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4365.
- Rehearsal buffer target: 2485 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-41:4540.
- Checkpoint marker: schema_checks_4540.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 42: schema-checks stage 42

The schema-checks stage 42 for MS-045 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 4541. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4382.
- Rehearsal buffer target: 2516 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-42:4541.
- Checkpoint marker: schema_checks_4541.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 43: schema-checks stage 43

The schema-checks stage 43 for MS-045 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 4542. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4399.
- Rehearsal buffer target: 2547 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-43:4542.
- Checkpoint marker: schema_checks_4542.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.

## Detail 44: schema-checks stage 44

The schema-checks stage 44 for MS-045 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 4543. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-045 test double: 4416.
- Rehearsal buffer target: 2578 bytes; this is not a production limit.
- Retry ledger key: MS-045:stage-44:4543.
- Checkpoint marker: schema_checks_4543.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-045.
