# schema-checks note 077

Component tag: MS-077. This working note records implementation details for
the schema checks area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The schema-checks path handles records assigned to shard group 9. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 200 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-077
topic: schema-checks
instance: 2
retry_delay_ms: 350
shard_group: 9
local_port: 4149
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
{"component":"MS-077","topic":"schema-checks","event":"lease_renewed","shard":9,"seq":847}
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
seed derived from MS-077 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed schema-checks latency?
- Is the lease reclaim timeout still appropriate for shard group 9?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 077; they do not change
the published API or operational limits.

## Detail 1: schema-checks stage 1

The schema-checks stage 1 for MS-077 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 7700. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4681.
- Rehearsal buffer target: 1277 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-1:7700.
- Checkpoint marker: schema_checks_7700.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 2: schema-checks stage 2

The schema-checks stage 2 for MS-077 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 7701. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4698.
- Rehearsal buffer target: 1308 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-2:7701.
- Checkpoint marker: schema_checks_7701.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 3: schema-checks stage 3

The schema-checks stage 3 for MS-077 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 7702. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4715.
- Rehearsal buffer target: 1339 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-3:7702.
- Checkpoint marker: schema_checks_7702.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 4: schema-checks stage 4

The schema-checks stage 4 for MS-077 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 7703. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4732.
- Rehearsal buffer target: 1370 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-4:7703.
- Checkpoint marker: schema_checks_7703.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 5: schema-checks stage 5

The schema-checks stage 5 for MS-077 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 7704. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4749.
- Rehearsal buffer target: 1401 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-5:7704.
- Checkpoint marker: schema_checks_7704.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 6: schema-checks stage 6

The schema-checks stage 6 for MS-077 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 7705. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4766.
- Rehearsal buffer target: 1432 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-6:7705.
- Checkpoint marker: schema_checks_7705.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 7: schema-checks stage 7

The schema-checks stage 7 for MS-077 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 7706. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4783.
- Rehearsal buffer target: 1463 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-7:7706.
- Checkpoint marker: schema_checks_7706.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 8: schema-checks stage 8

The schema-checks stage 8 for MS-077 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 7707. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4100.
- Rehearsal buffer target: 1494 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-8:7707.
- Checkpoint marker: schema_checks_7707.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 9: schema-checks stage 9

The schema-checks stage 9 for MS-077 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 7708. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4117.
- Rehearsal buffer target: 1525 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-9:7708.
- Checkpoint marker: schema_checks_7708.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 10: schema-checks stage 10

The schema-checks stage 10 for MS-077 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 7709. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4134.
- Rehearsal buffer target: 1556 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-10:7709.
- Checkpoint marker: schema_checks_7709.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 11: schema-checks stage 11

The schema-checks stage 11 for MS-077 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 7710. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4151.
- Rehearsal buffer target: 1587 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-11:7710.
- Checkpoint marker: schema_checks_7710.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 12: schema-checks stage 12

The schema-checks stage 12 for MS-077 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 7711. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4168.
- Rehearsal buffer target: 1618 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-12:7711.
- Checkpoint marker: schema_checks_7711.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 13: schema-checks stage 13

The schema-checks stage 13 for MS-077 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 7712. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4185.
- Rehearsal buffer target: 1649 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-13:7712.
- Checkpoint marker: schema_checks_7712.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 14: schema-checks stage 14

The schema-checks stage 14 for MS-077 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 7713. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4202.
- Rehearsal buffer target: 1680 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-14:7713.
- Checkpoint marker: schema_checks_7713.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 15: schema-checks stage 15

The schema-checks stage 15 for MS-077 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 7714. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4219.
- Rehearsal buffer target: 1711 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-15:7714.
- Checkpoint marker: schema_checks_7714.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 16: schema-checks stage 16

The schema-checks stage 16 for MS-077 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 7715. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4236.
- Rehearsal buffer target: 1742 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-16:7715.
- Checkpoint marker: schema_checks_7715.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 17: schema-checks stage 17

The schema-checks stage 17 for MS-077 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 7716. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4253.
- Rehearsal buffer target: 1773 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-17:7716.
- Checkpoint marker: schema_checks_7716.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 18: schema-checks stage 18

The schema-checks stage 18 for MS-077 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 7717. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4270.
- Rehearsal buffer target: 1804 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-18:7717.
- Checkpoint marker: schema_checks_7717.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 19: schema-checks stage 19

The schema-checks stage 19 for MS-077 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 7718. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4287.
- Rehearsal buffer target: 1835 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-19:7718.
- Checkpoint marker: schema_checks_7718.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 20: schema-checks stage 20

The schema-checks stage 20 for MS-077 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 7719. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4304.
- Rehearsal buffer target: 1866 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-20:7719.
- Checkpoint marker: schema_checks_7719.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 21: schema-checks stage 21

The schema-checks stage 21 for MS-077 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 7720. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4321.
- Rehearsal buffer target: 1897 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-21:7720.
- Checkpoint marker: schema_checks_7720.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 22: schema-checks stage 22

The schema-checks stage 22 for MS-077 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 7721. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4338.
- Rehearsal buffer target: 1928 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-22:7721.
- Checkpoint marker: schema_checks_7721.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 23: schema-checks stage 23

The schema-checks stage 23 for MS-077 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 7722. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4355.
- Rehearsal buffer target: 1959 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-23:7722.
- Checkpoint marker: schema_checks_7722.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 24: schema-checks stage 24

The schema-checks stage 24 for MS-077 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 7723. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4372.
- Rehearsal buffer target: 1990 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-24:7723.
- Checkpoint marker: schema_checks_7723.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 25: schema-checks stage 25

The schema-checks stage 25 for MS-077 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 7724. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4389.
- Rehearsal buffer target: 2021 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-25:7724.
- Checkpoint marker: schema_checks_7724.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 26: schema-checks stage 26

The schema-checks stage 26 for MS-077 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 7725. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4406.
- Rehearsal buffer target: 2052 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-26:7725.
- Checkpoint marker: schema_checks_7725.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 27: schema-checks stage 27

The schema-checks stage 27 for MS-077 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 7726. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4423.
- Rehearsal buffer target: 2083 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-27:7726.
- Checkpoint marker: schema_checks_7726.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 28: schema-checks stage 28

The schema-checks stage 28 for MS-077 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 7727. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4440.
- Rehearsal buffer target: 2114 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-28:7727.
- Checkpoint marker: schema_checks_7727.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 29: schema-checks stage 29

The schema-checks stage 29 for MS-077 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 7728. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4457.
- Rehearsal buffer target: 2145 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-29:7728.
- Checkpoint marker: schema_checks_7728.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 30: schema-checks stage 30

The schema-checks stage 30 for MS-077 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 7729. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4474.
- Rehearsal buffer target: 2176 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-30:7729.
- Checkpoint marker: schema_checks_7729.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 31: schema-checks stage 31

The schema-checks stage 31 for MS-077 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 7730. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4491.
- Rehearsal buffer target: 2207 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-31:7730.
- Checkpoint marker: schema_checks_7730.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 32: schema-checks stage 32

The schema-checks stage 32 for MS-077 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 7731. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4508.
- Rehearsal buffer target: 2238 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-32:7731.
- Checkpoint marker: schema_checks_7731.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 33: schema-checks stage 33

The schema-checks stage 33 for MS-077 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 7732. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4525.
- Rehearsal buffer target: 2269 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-33:7732.
- Checkpoint marker: schema_checks_7732.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 34: schema-checks stage 34

The schema-checks stage 34 for MS-077 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 7733. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4542.
- Rehearsal buffer target: 2300 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-34:7733.
- Checkpoint marker: schema_checks_7733.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 35: schema-checks stage 35

The schema-checks stage 35 for MS-077 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 7734. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4559.
- Rehearsal buffer target: 2331 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-35:7734.
- Checkpoint marker: schema_checks_7734.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 36: schema-checks stage 36

The schema-checks stage 36 for MS-077 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 7735. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4576.
- Rehearsal buffer target: 2362 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-36:7735.
- Checkpoint marker: schema_checks_7735.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 37: schema-checks stage 37

The schema-checks stage 37 for MS-077 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 7736. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4593.
- Rehearsal buffer target: 2393 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-37:7736.
- Checkpoint marker: schema_checks_7736.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 38: schema-checks stage 38

The schema-checks stage 38 for MS-077 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 7737. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4610.
- Rehearsal buffer target: 2424 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-38:7737.
- Checkpoint marker: schema_checks_7737.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 39: schema-checks stage 39

The schema-checks stage 39 for MS-077 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 7738. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4627.
- Rehearsal buffer target: 2455 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-39:7738.
- Checkpoint marker: schema_checks_7738.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 40: schema-checks stage 40

The schema-checks stage 40 for MS-077 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 7739. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4644.
- Rehearsal buffer target: 2486 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-40:7739.
- Checkpoint marker: schema_checks_7739.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 41: schema-checks stage 41

The schema-checks stage 41 for MS-077 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 7740. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4661.
- Rehearsal buffer target: 2517 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-41:7740.
- Checkpoint marker: schema_checks_7740.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 42: schema-checks stage 42

The schema-checks stage 42 for MS-077 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 7741. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4678.
- Rehearsal buffer target: 2548 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-42:7741.
- Checkpoint marker: schema_checks_7741.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 43: schema-checks stage 43

The schema-checks stage 43 for MS-077 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 7742. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4695.
- Rehearsal buffer target: 2579 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-43:7742.
- Checkpoint marker: schema_checks_7742.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.

## Detail 44: schema-checks stage 44

The schema-checks stage 44 for MS-077 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 7743. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-077 test double: 4712.
- Rehearsal buffer target: 2610 bytes; this is not a production limit.
- Retry ledger key: MS-077:stage-44:7743.
- Checkpoint marker: schema_checks_7743.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-077.
