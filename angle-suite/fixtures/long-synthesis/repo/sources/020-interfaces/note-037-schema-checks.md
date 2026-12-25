# schema-checks note 037

Component tag: MS-037. This working note records implementation details for
the schema checks area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The schema-checks path handles records assigned to shard group 3. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 300 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-037
topic: schema-checks
instance: 2
retry_delay_ms: 150
shard_group: 3
local_port: 4469
version: "3.1.1"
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
{"component":"MS-037","topic":"schema-checks","event":"lease_renewed","shard":3,"seq":407}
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
seed derived from MS-037 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed schema-checks latency?
- Is the lease reclaim timeout still appropriate for shard group 3?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 037; they do not change
the published API or operational limits.

## Detail 1: schema-checks stage 1

The schema-checks stage 1 for MS-037 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 3700. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4661.
- Rehearsal buffer target: 1237 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-1:3700.
- Checkpoint marker: schema_checks_3700.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 2: schema-checks stage 2

The schema-checks stage 2 for MS-037 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 3701. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4678.
- Rehearsal buffer target: 1268 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-2:3701.
- Checkpoint marker: schema_checks_3701.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 3: schema-checks stage 3

The schema-checks stage 3 for MS-037 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 3702. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4695.
- Rehearsal buffer target: 1299 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-3:3702.
- Checkpoint marker: schema_checks_3702.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 4: schema-checks stage 4

The schema-checks stage 4 for MS-037 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 3703. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4712.
- Rehearsal buffer target: 1330 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-4:3703.
- Checkpoint marker: schema_checks_3703.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 5: schema-checks stage 5

The schema-checks stage 5 for MS-037 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 3704. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4729.
- Rehearsal buffer target: 1361 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-5:3704.
- Checkpoint marker: schema_checks_3704.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 6: schema-checks stage 6

The schema-checks stage 6 for MS-037 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 3705. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4746.
- Rehearsal buffer target: 1392 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-6:3705.
- Checkpoint marker: schema_checks_3705.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 7: schema-checks stage 7

The schema-checks stage 7 for MS-037 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 3706. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4763.
- Rehearsal buffer target: 1423 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-7:3706.
- Checkpoint marker: schema_checks_3706.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 8: schema-checks stage 8

The schema-checks stage 8 for MS-037 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 3707. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4780.
- Rehearsal buffer target: 1454 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-8:3707.
- Checkpoint marker: schema_checks_3707.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 9: schema-checks stage 9

The schema-checks stage 9 for MS-037 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 3708. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4797.
- Rehearsal buffer target: 1485 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-9:3708.
- Checkpoint marker: schema_checks_3708.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 10: schema-checks stage 10

The schema-checks stage 10 for MS-037 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 3709. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4114.
- Rehearsal buffer target: 1516 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-10:3709.
- Checkpoint marker: schema_checks_3709.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 11: schema-checks stage 11

The schema-checks stage 11 for MS-037 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 3710. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4131.
- Rehearsal buffer target: 1547 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-11:3710.
- Checkpoint marker: schema_checks_3710.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 12: schema-checks stage 12

The schema-checks stage 12 for MS-037 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 3711. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4148.
- Rehearsal buffer target: 1578 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-12:3711.
- Checkpoint marker: schema_checks_3711.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 13: schema-checks stage 13

The schema-checks stage 13 for MS-037 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 3712. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4165.
- Rehearsal buffer target: 1609 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-13:3712.
- Checkpoint marker: schema_checks_3712.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 14: schema-checks stage 14

The schema-checks stage 14 for MS-037 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 3713. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4182.
- Rehearsal buffer target: 1640 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-14:3713.
- Checkpoint marker: schema_checks_3713.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 15: schema-checks stage 15

The schema-checks stage 15 for MS-037 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 3714. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4199.
- Rehearsal buffer target: 1671 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-15:3714.
- Checkpoint marker: schema_checks_3714.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 16: schema-checks stage 16

The schema-checks stage 16 for MS-037 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 3715. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4216.
- Rehearsal buffer target: 1702 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-16:3715.
- Checkpoint marker: schema_checks_3715.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 17: schema-checks stage 17

The schema-checks stage 17 for MS-037 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 3716. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4233.
- Rehearsal buffer target: 1733 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-17:3716.
- Checkpoint marker: schema_checks_3716.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 18: schema-checks stage 18

The schema-checks stage 18 for MS-037 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 3717. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4250.
- Rehearsal buffer target: 1764 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-18:3717.
- Checkpoint marker: schema_checks_3717.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 19: schema-checks stage 19

The schema-checks stage 19 for MS-037 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 3718. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4267.
- Rehearsal buffer target: 1795 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-19:3718.
- Checkpoint marker: schema_checks_3718.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 20: schema-checks stage 20

The schema-checks stage 20 for MS-037 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 3719. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4284.
- Rehearsal buffer target: 1826 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-20:3719.
- Checkpoint marker: schema_checks_3719.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 21: schema-checks stage 21

The schema-checks stage 21 for MS-037 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 3720. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4301.
- Rehearsal buffer target: 1857 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-21:3720.
- Checkpoint marker: schema_checks_3720.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 22: schema-checks stage 22

The schema-checks stage 22 for MS-037 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 3721. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4318.
- Rehearsal buffer target: 1888 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-22:3721.
- Checkpoint marker: schema_checks_3721.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 23: schema-checks stage 23

The schema-checks stage 23 for MS-037 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 3722. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4335.
- Rehearsal buffer target: 1919 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-23:3722.
- Checkpoint marker: schema_checks_3722.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 24: schema-checks stage 24

The schema-checks stage 24 for MS-037 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 3723. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4352.
- Rehearsal buffer target: 1950 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-24:3723.
- Checkpoint marker: schema_checks_3723.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 25: schema-checks stage 25

The schema-checks stage 25 for MS-037 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 3724. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4369.
- Rehearsal buffer target: 1981 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-25:3724.
- Checkpoint marker: schema_checks_3724.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 26: schema-checks stage 26

The schema-checks stage 26 for MS-037 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 3725. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4386.
- Rehearsal buffer target: 2012 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-26:3725.
- Checkpoint marker: schema_checks_3725.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 27: schema-checks stage 27

The schema-checks stage 27 for MS-037 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 3726. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4403.
- Rehearsal buffer target: 2043 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-27:3726.
- Checkpoint marker: schema_checks_3726.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 28: schema-checks stage 28

The schema-checks stage 28 for MS-037 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 3727. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4420.
- Rehearsal buffer target: 2074 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-28:3727.
- Checkpoint marker: schema_checks_3727.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 29: schema-checks stage 29

The schema-checks stage 29 for MS-037 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 3728. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4437.
- Rehearsal buffer target: 2105 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-29:3728.
- Checkpoint marker: schema_checks_3728.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 30: schema-checks stage 30

The schema-checks stage 30 for MS-037 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 3729. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4454.
- Rehearsal buffer target: 2136 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-30:3729.
- Checkpoint marker: schema_checks_3729.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 31: schema-checks stage 31

The schema-checks stage 31 for MS-037 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 3730. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4471.
- Rehearsal buffer target: 2167 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-31:3730.
- Checkpoint marker: schema_checks_3730.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 32: schema-checks stage 32

The schema-checks stage 32 for MS-037 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 3731. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4488.
- Rehearsal buffer target: 2198 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-32:3731.
- Checkpoint marker: schema_checks_3731.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 33: schema-checks stage 33

The schema-checks stage 33 for MS-037 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 3732. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4505.
- Rehearsal buffer target: 2229 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-33:3732.
- Checkpoint marker: schema_checks_3732.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 34: schema-checks stage 34

The schema-checks stage 34 for MS-037 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 3733. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4522.
- Rehearsal buffer target: 2260 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-34:3733.
- Checkpoint marker: schema_checks_3733.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 35: schema-checks stage 35

The schema-checks stage 35 for MS-037 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 3734. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4539.
- Rehearsal buffer target: 2291 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-35:3734.
- Checkpoint marker: schema_checks_3734.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 36: schema-checks stage 36

The schema-checks stage 36 for MS-037 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 3735. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4556.
- Rehearsal buffer target: 2322 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-36:3735.
- Checkpoint marker: schema_checks_3735.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 37: schema-checks stage 37

The schema-checks stage 37 for MS-037 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 3736. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4573.
- Rehearsal buffer target: 2353 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-37:3736.
- Checkpoint marker: schema_checks_3736.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 38: schema-checks stage 38

The schema-checks stage 38 for MS-037 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 3737. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4590.
- Rehearsal buffer target: 2384 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-38:3737.
- Checkpoint marker: schema_checks_3737.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 39: schema-checks stage 39

The schema-checks stage 39 for MS-037 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 3738. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4607.
- Rehearsal buffer target: 2415 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-39:3738.
- Checkpoint marker: schema_checks_3738.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 40: schema-checks stage 40

The schema-checks stage 40 for MS-037 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 3739. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4624.
- Rehearsal buffer target: 2446 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-40:3739.
- Checkpoint marker: schema_checks_3739.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 41: schema-checks stage 41

The schema-checks stage 41 for MS-037 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 3740. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4641.
- Rehearsal buffer target: 2477 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-41:3740.
- Checkpoint marker: schema_checks_3740.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 42: schema-checks stage 42

The schema-checks stage 42 for MS-037 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 3741. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4658.
- Rehearsal buffer target: 2508 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-42:3741.
- Checkpoint marker: schema_checks_3741.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 43: schema-checks stage 43

The schema-checks stage 43 for MS-037 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 3742. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4675.
- Rehearsal buffer target: 2539 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-43:3742.
- Checkpoint marker: schema_checks_3742.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.

## Detail 44: schema-checks stage 44

The schema-checks stage 44 for MS-037 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 3743. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-037 test double: 4692.
- Rehearsal buffer target: 2570 bytes; this is not a production limit.
- Retry ledger key: MS-037:stage-44:3743.
- Checkpoint marker: schema_checks_3743.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-037.
