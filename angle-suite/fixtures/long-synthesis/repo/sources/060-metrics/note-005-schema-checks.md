# schema-checks note 005

Component tag: MS-005. This working note records implementation details for
the schema checks area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The schema-checks path handles records assigned to shard group 5. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 450 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-005
topic: schema-checks
instance: 0
retry_delay_ms: 350
shard_group: 5
local_port: 4185
version: "3.1.5"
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
{"component":"MS-005","topic":"schema-checks","event":"lease_renewed","shard":5,"seq":55}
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
seed derived from MS-005 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed schema-checks latency?
- Is the lease reclaim timeout still appropriate for shard group 5?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 005; they do not change
the published API or operational limits.

## Detail 1: schema-checks stage 1

The schema-checks stage 1 for MS-005 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 500. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4365.
- Rehearsal buffer target: 1205 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-1:500.
- Checkpoint marker: schema_checks_500.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 2: schema-checks stage 2

The schema-checks stage 2 for MS-005 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 501. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4382.
- Rehearsal buffer target: 1236 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-2:501.
- Checkpoint marker: schema_checks_501.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 3: schema-checks stage 3

The schema-checks stage 3 for MS-005 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 502. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4399.
- Rehearsal buffer target: 1267 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-3:502.
- Checkpoint marker: schema_checks_502.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 4: schema-checks stage 4

The schema-checks stage 4 for MS-005 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 503. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4416.
- Rehearsal buffer target: 1298 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-4:503.
- Checkpoint marker: schema_checks_503.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 5: schema-checks stage 5

The schema-checks stage 5 for MS-005 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 504. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4433.
- Rehearsal buffer target: 1329 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-5:504.
- Checkpoint marker: schema_checks_504.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 6: schema-checks stage 6

The schema-checks stage 6 for MS-005 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 505. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4450.
- Rehearsal buffer target: 1360 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-6:505.
- Checkpoint marker: schema_checks_505.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 7: schema-checks stage 7

The schema-checks stage 7 for MS-005 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 506. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4467.
- Rehearsal buffer target: 1391 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-7:506.
- Checkpoint marker: schema_checks_506.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 8: schema-checks stage 8

The schema-checks stage 8 for MS-005 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 507. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4484.
- Rehearsal buffer target: 1422 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-8:507.
- Checkpoint marker: schema_checks_507.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 9: schema-checks stage 9

The schema-checks stage 9 for MS-005 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 508. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4501.
- Rehearsal buffer target: 1453 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-9:508.
- Checkpoint marker: schema_checks_508.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 10: schema-checks stage 10

The schema-checks stage 10 for MS-005 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 509. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4518.
- Rehearsal buffer target: 1484 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-10:509.
- Checkpoint marker: schema_checks_509.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 11: schema-checks stage 11

The schema-checks stage 11 for MS-005 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 510. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4535.
- Rehearsal buffer target: 1515 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-11:510.
- Checkpoint marker: schema_checks_510.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 12: schema-checks stage 12

The schema-checks stage 12 for MS-005 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 511. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4552.
- Rehearsal buffer target: 1546 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-12:511.
- Checkpoint marker: schema_checks_511.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 13: schema-checks stage 13

The schema-checks stage 13 for MS-005 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 512. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4569.
- Rehearsal buffer target: 1577 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-13:512.
- Checkpoint marker: schema_checks_512.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 14: schema-checks stage 14

The schema-checks stage 14 for MS-005 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 513. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4586.
- Rehearsal buffer target: 1608 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-14:513.
- Checkpoint marker: schema_checks_513.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 15: schema-checks stage 15

The schema-checks stage 15 for MS-005 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 514. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4603.
- Rehearsal buffer target: 1639 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-15:514.
- Checkpoint marker: schema_checks_514.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 16: schema-checks stage 16

The schema-checks stage 16 for MS-005 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 515. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4620.
- Rehearsal buffer target: 1670 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-16:515.
- Checkpoint marker: schema_checks_515.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 17: schema-checks stage 17

The schema-checks stage 17 for MS-005 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 516. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4637.
- Rehearsal buffer target: 1701 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-17:516.
- Checkpoint marker: schema_checks_516.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 18: schema-checks stage 18

The schema-checks stage 18 for MS-005 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 517. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4654.
- Rehearsal buffer target: 1732 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-18:517.
- Checkpoint marker: schema_checks_517.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 19: schema-checks stage 19

The schema-checks stage 19 for MS-005 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 518. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4671.
- Rehearsal buffer target: 1763 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-19:518.
- Checkpoint marker: schema_checks_518.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 20: schema-checks stage 20

The schema-checks stage 20 for MS-005 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 519. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4688.
- Rehearsal buffer target: 1794 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-20:519.
- Checkpoint marker: schema_checks_519.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 21: schema-checks stage 21

The schema-checks stage 21 for MS-005 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 520. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4705.
- Rehearsal buffer target: 1825 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-21:520.
- Checkpoint marker: schema_checks_520.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 22: schema-checks stage 22

The schema-checks stage 22 for MS-005 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 521. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4722.
- Rehearsal buffer target: 1856 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-22:521.
- Checkpoint marker: schema_checks_521.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 23: schema-checks stage 23

The schema-checks stage 23 for MS-005 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 522. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4739.
- Rehearsal buffer target: 1887 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-23:522.
- Checkpoint marker: schema_checks_522.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 24: schema-checks stage 24

The schema-checks stage 24 for MS-005 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 523. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4756.
- Rehearsal buffer target: 1918 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-24:523.
- Checkpoint marker: schema_checks_523.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 25: schema-checks stage 25

The schema-checks stage 25 for MS-005 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 524. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4773.
- Rehearsal buffer target: 1949 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-25:524.
- Checkpoint marker: schema_checks_524.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 26: schema-checks stage 26

The schema-checks stage 26 for MS-005 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 525. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4790.
- Rehearsal buffer target: 1980 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-26:525.
- Checkpoint marker: schema_checks_525.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 27: schema-checks stage 27

The schema-checks stage 27 for MS-005 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 526. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4107.
- Rehearsal buffer target: 2011 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-27:526.
- Checkpoint marker: schema_checks_526.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 28: schema-checks stage 28

The schema-checks stage 28 for MS-005 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 527. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4124.
- Rehearsal buffer target: 2042 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-28:527.
- Checkpoint marker: schema_checks_527.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 29: schema-checks stage 29

The schema-checks stage 29 for MS-005 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 528. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4141.
- Rehearsal buffer target: 2073 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-29:528.
- Checkpoint marker: schema_checks_528.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 30: schema-checks stage 30

The schema-checks stage 30 for MS-005 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 529. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4158.
- Rehearsal buffer target: 2104 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-30:529.
- Checkpoint marker: schema_checks_529.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 31: schema-checks stage 31

The schema-checks stage 31 for MS-005 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 530. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4175.
- Rehearsal buffer target: 2135 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-31:530.
- Checkpoint marker: schema_checks_530.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 32: schema-checks stage 32

The schema-checks stage 32 for MS-005 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 531. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4192.
- Rehearsal buffer target: 2166 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-32:531.
- Checkpoint marker: schema_checks_531.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 33: schema-checks stage 33

The schema-checks stage 33 for MS-005 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 532. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4209.
- Rehearsal buffer target: 2197 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-33:532.
- Checkpoint marker: schema_checks_532.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 34: schema-checks stage 34

The schema-checks stage 34 for MS-005 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 533. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4226.
- Rehearsal buffer target: 2228 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-34:533.
- Checkpoint marker: schema_checks_533.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 35: schema-checks stage 35

The schema-checks stage 35 for MS-005 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 534. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4243.
- Rehearsal buffer target: 2259 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-35:534.
- Checkpoint marker: schema_checks_534.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 36: schema-checks stage 36

The schema-checks stage 36 for MS-005 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 535. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4260.
- Rehearsal buffer target: 2290 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-36:535.
- Checkpoint marker: schema_checks_535.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 37: schema-checks stage 37

The schema-checks stage 37 for MS-005 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 536. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4277.
- Rehearsal buffer target: 2321 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-37:536.
- Checkpoint marker: schema_checks_536.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 38: schema-checks stage 38

The schema-checks stage 38 for MS-005 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 537. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4294.
- Rehearsal buffer target: 2352 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-38:537.
- Checkpoint marker: schema_checks_537.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 39: schema-checks stage 39

The schema-checks stage 39 for MS-005 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 538. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4311.
- Rehearsal buffer target: 2383 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-39:538.
- Checkpoint marker: schema_checks_538.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 40: schema-checks stage 40

The schema-checks stage 40 for MS-005 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 539. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4328.
- Rehearsal buffer target: 2414 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-40:539.
- Checkpoint marker: schema_checks_539.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 41: schema-checks stage 41

The schema-checks stage 41 for MS-005 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 540. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4345.
- Rehearsal buffer target: 2445 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-41:540.
- Checkpoint marker: schema_checks_540.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 42: schema-checks stage 42

The schema-checks stage 42 for MS-005 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 541. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4362.
- Rehearsal buffer target: 2476 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-42:541.
- Checkpoint marker: schema_checks_541.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 43: schema-checks stage 43

The schema-checks stage 43 for MS-005 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 542. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4379.
- Rehearsal buffer target: 2507 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-43:542.
- Checkpoint marker: schema_checks_542.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.

## Detail 44: schema-checks stage 44

The schema-checks stage 44 for MS-005 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 543. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-005 test double: 4396.
- Rehearsal buffer target: 2538 bytes; this is not a production limit.
- Retry ledger key: MS-005:stage-44:543.
- Checkpoint marker: schema_checks_543.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-005.
