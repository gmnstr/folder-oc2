# schema-checks note 117

Component tag: MS-117. This working note records implementation details for
the schema checks area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The schema-checks path handles records assigned to shard group 15. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 450 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-117
topic: schema-checks
instance: 2
retry_delay_ms: 100
shard_group: 15
local_port: 4729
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
{"component":"MS-117","topic":"schema-checks","event":"lease_renewed","shard":15,"seq":1287}
```

## Validation rules

1. Reject records with an empty key or a key longer than 512 bytes.
2. Reject records whose serialized value exceeds 5120 bytes in the test encoder.
3. Compute the CRC before enqueuing; recompute after dequeue.
4. Never trust a cursor that moves backwards within the same session.

## Testing notes

The schema-checks test fixture creates 6 synthetic records and checks
that cursor movement is strictly monotonic. Test names include
`schema-checks.lease-renewal` and `schema-checks.replay`. The fixture runs with a fixed
seed derived from MS-117 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed schema-checks latency?
- Is the lease reclaim timeout still appropriate for shard group 15?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 117; they do not change
the published API or operational limits.

## Detail 1: schema-checks stage 1

The schema-checks stage 1 for MS-117 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 11700. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4701.
- Rehearsal buffer target: 1317 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-1:11700.
- Checkpoint marker: schema_checks_11700.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 2: schema-checks stage 2

The schema-checks stage 2 for MS-117 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 11701. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4718.
- Rehearsal buffer target: 1348 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-2:11701.
- Checkpoint marker: schema_checks_11701.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 3: schema-checks stage 3

The schema-checks stage 3 for MS-117 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 11702. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4735.
- Rehearsal buffer target: 1379 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-3:11702.
- Checkpoint marker: schema_checks_11702.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 4: schema-checks stage 4

The schema-checks stage 4 for MS-117 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 11703. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4752.
- Rehearsal buffer target: 1410 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-4:11703.
- Checkpoint marker: schema_checks_11703.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 5: schema-checks stage 5

The schema-checks stage 5 for MS-117 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 11704. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4769.
- Rehearsal buffer target: 1441 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-5:11704.
- Checkpoint marker: schema_checks_11704.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 6: schema-checks stage 6

The schema-checks stage 6 for MS-117 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 11705. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4786.
- Rehearsal buffer target: 1472 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-6:11705.
- Checkpoint marker: schema_checks_11705.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 7: schema-checks stage 7

The schema-checks stage 7 for MS-117 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 11706. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4103.
- Rehearsal buffer target: 1503 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-7:11706.
- Checkpoint marker: schema_checks_11706.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 8: schema-checks stage 8

The schema-checks stage 8 for MS-117 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 11707. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4120.
- Rehearsal buffer target: 1534 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-8:11707.
- Checkpoint marker: schema_checks_11707.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 9: schema-checks stage 9

The schema-checks stage 9 for MS-117 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 11708. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4137.
- Rehearsal buffer target: 1565 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-9:11708.
- Checkpoint marker: schema_checks_11708.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 10: schema-checks stage 10

The schema-checks stage 10 for MS-117 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 11709. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4154.
- Rehearsal buffer target: 1596 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-10:11709.
- Checkpoint marker: schema_checks_11709.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 11: schema-checks stage 11

The schema-checks stage 11 for MS-117 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 11710. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4171.
- Rehearsal buffer target: 1627 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-11:11710.
- Checkpoint marker: schema_checks_11710.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 12: schema-checks stage 12

The schema-checks stage 12 for MS-117 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 11711. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4188.
- Rehearsal buffer target: 1658 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-12:11711.
- Checkpoint marker: schema_checks_11711.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 13: schema-checks stage 13

The schema-checks stage 13 for MS-117 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 11712. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4205.
- Rehearsal buffer target: 1689 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-13:11712.
- Checkpoint marker: schema_checks_11712.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 14: schema-checks stage 14

The schema-checks stage 14 for MS-117 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 11713. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4222.
- Rehearsal buffer target: 1720 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-14:11713.
- Checkpoint marker: schema_checks_11713.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 15: schema-checks stage 15

The schema-checks stage 15 for MS-117 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 11714. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4239.
- Rehearsal buffer target: 1751 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-15:11714.
- Checkpoint marker: schema_checks_11714.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 16: schema-checks stage 16

The schema-checks stage 16 for MS-117 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 11715. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4256.
- Rehearsal buffer target: 1782 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-16:11715.
- Checkpoint marker: schema_checks_11715.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 17: schema-checks stage 17

The schema-checks stage 17 for MS-117 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 11716. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4273.
- Rehearsal buffer target: 1813 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-17:11716.
- Checkpoint marker: schema_checks_11716.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 18: schema-checks stage 18

The schema-checks stage 18 for MS-117 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 11717. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4290.
- Rehearsal buffer target: 1844 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-18:11717.
- Checkpoint marker: schema_checks_11717.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 19: schema-checks stage 19

The schema-checks stage 19 for MS-117 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 11718. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4307.
- Rehearsal buffer target: 1875 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-19:11718.
- Checkpoint marker: schema_checks_11718.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 20: schema-checks stage 20

The schema-checks stage 20 for MS-117 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 11719. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4324.
- Rehearsal buffer target: 1906 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-20:11719.
- Checkpoint marker: schema_checks_11719.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 21: schema-checks stage 21

The schema-checks stage 21 for MS-117 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 11720. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4341.
- Rehearsal buffer target: 1937 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-21:11720.
- Checkpoint marker: schema_checks_11720.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 22: schema-checks stage 22

The schema-checks stage 22 for MS-117 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 11721. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4358.
- Rehearsal buffer target: 1968 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-22:11721.
- Checkpoint marker: schema_checks_11721.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 23: schema-checks stage 23

The schema-checks stage 23 for MS-117 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 11722. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4375.
- Rehearsal buffer target: 1999 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-23:11722.
- Checkpoint marker: schema_checks_11722.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 24: schema-checks stage 24

The schema-checks stage 24 for MS-117 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 11723. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4392.
- Rehearsal buffer target: 2030 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-24:11723.
- Checkpoint marker: schema_checks_11723.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 25: schema-checks stage 25

The schema-checks stage 25 for MS-117 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 11724. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4409.
- Rehearsal buffer target: 2061 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-25:11724.
- Checkpoint marker: schema_checks_11724.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 26: schema-checks stage 26

The schema-checks stage 26 for MS-117 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 11725. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4426.
- Rehearsal buffer target: 2092 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-26:11725.
- Checkpoint marker: schema_checks_11725.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 27: schema-checks stage 27

The schema-checks stage 27 for MS-117 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 11726. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4443.
- Rehearsal buffer target: 2123 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-27:11726.
- Checkpoint marker: schema_checks_11726.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 28: schema-checks stage 28

The schema-checks stage 28 for MS-117 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 11727. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4460.
- Rehearsal buffer target: 2154 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-28:11727.
- Checkpoint marker: schema_checks_11727.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 29: schema-checks stage 29

The schema-checks stage 29 for MS-117 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 11728. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4477.
- Rehearsal buffer target: 2185 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-29:11728.
- Checkpoint marker: schema_checks_11728.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 30: schema-checks stage 30

The schema-checks stage 30 for MS-117 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 11729. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4494.
- Rehearsal buffer target: 2216 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-30:11729.
- Checkpoint marker: schema_checks_11729.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 31: schema-checks stage 31

The schema-checks stage 31 for MS-117 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 11730. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4511.
- Rehearsal buffer target: 2247 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-31:11730.
- Checkpoint marker: schema_checks_11730.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 32: schema-checks stage 32

The schema-checks stage 32 for MS-117 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 11731. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4528.
- Rehearsal buffer target: 2278 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-32:11731.
- Checkpoint marker: schema_checks_11731.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 33: schema-checks stage 33

The schema-checks stage 33 for MS-117 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 11732. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4545.
- Rehearsal buffer target: 2309 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-33:11732.
- Checkpoint marker: schema_checks_11732.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 34: schema-checks stage 34

The schema-checks stage 34 for MS-117 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 11733. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4562.
- Rehearsal buffer target: 2340 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-34:11733.
- Checkpoint marker: schema_checks_11733.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 35: schema-checks stage 35

The schema-checks stage 35 for MS-117 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 11734. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4579.
- Rehearsal buffer target: 2371 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-35:11734.
- Checkpoint marker: schema_checks_11734.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 36: schema-checks stage 36

The schema-checks stage 36 for MS-117 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 11735. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4596.
- Rehearsal buffer target: 2402 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-36:11735.
- Checkpoint marker: schema_checks_11735.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 37: schema-checks stage 37

The schema-checks stage 37 for MS-117 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 11736. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4613.
- Rehearsal buffer target: 2433 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-37:11736.
- Checkpoint marker: schema_checks_11736.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 38: schema-checks stage 38

The schema-checks stage 38 for MS-117 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 11737. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4630.
- Rehearsal buffer target: 2464 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-38:11737.
- Checkpoint marker: schema_checks_11737.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 39: schema-checks stage 39

The schema-checks stage 39 for MS-117 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 11738. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4647.
- Rehearsal buffer target: 2495 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-39:11738.
- Checkpoint marker: schema_checks_11738.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 40: schema-checks stage 40

The schema-checks stage 40 for MS-117 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 11739. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4664.
- Rehearsal buffer target: 2526 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-40:11739.
- Checkpoint marker: schema_checks_11739.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 41: schema-checks stage 41

The schema-checks stage 41 for MS-117 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 11740. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4681.
- Rehearsal buffer target: 2557 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-41:11740.
- Checkpoint marker: schema_checks_11740.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 42: schema-checks stage 42

The schema-checks stage 42 for MS-117 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 11741. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4698.
- Rehearsal buffer target: 2588 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-42:11741.
- Checkpoint marker: schema_checks_11741.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 43: schema-checks stage 43

The schema-checks stage 43 for MS-117 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 11742. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4715.
- Rehearsal buffer target: 2619 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-43:11742.
- Checkpoint marker: schema_checks_11742.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.

## Detail 44: schema-checks stage 44

The schema-checks stage 44 for MS-117 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 11743. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-117 test double: 4732.
- Rehearsal buffer target: 2650 bytes; this is not a production limit.
- Retry ledger key: MS-117:stage-44:11743.
- Checkpoint marker: schema_checks_11743.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-117.
