# cursor-store note 017

Component tag: MS-017. This working note records implementation details for
the cursor store area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The cursor-store path handles records assigned to shard group 0. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 350 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-017
topic: cursor-store
instance: 2
retry_delay_ms: 500
shard_group: 0
local_port: 4629
version: "3.1.8"
```

The sample port above belongs only to the local test harness for this note and
is not a production listener. The values here are illustrative; operational
limits live in the policy documents under sources/030-operations.

## Failure handling

If a cursor-store worker misses two consecutive heartbeat windows it is marked
unhealthy and its leases are released. A lease is reclaimed after 20 s.
Replays are idempotent because each record carries its journal offset.

The worker logs a structured line for every transition:

```json
{"component":"MS-017","topic":"cursor-store","event":"lease_renewed","shard":0,"seq":187}
```

## Validation rules

1. Reject records with an empty key or a key longer than 512 bytes.
2. Reject records whose serialized value exceeds 5120 bytes in the test encoder.
3. Compute the CRC before enqueuing; recompute after dequeue.
4. Never trust a cursor that moves backwards within the same session.

## Testing notes

The cursor-store test fixture creates 6 synthetic records and checks
that cursor movement is strictly monotonic. Test names include
`cursor-store.lease-renewal` and `cursor-store.replay`. The fixture runs with a fixed
seed derived from MS-017 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed cursor-store latency?
- Is the lease reclaim timeout still appropriate for shard group 0?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 017; they do not change
the published API or operational limits.

## Detail 1: cursor-store stage 1

The cursor-store stage 1 for MS-017 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 1700. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4301.
- Rehearsal buffer target: 1217 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-1:1700.
- Checkpoint marker: cursor_store_1700.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 2: cursor-store stage 2

The cursor-store stage 2 for MS-017 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 1701. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4318.
- Rehearsal buffer target: 1248 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-2:1701.
- Checkpoint marker: cursor_store_1701.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 3: cursor-store stage 3

The cursor-store stage 3 for MS-017 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 1702. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4335.
- Rehearsal buffer target: 1279 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-3:1702.
- Checkpoint marker: cursor_store_1702.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 4: cursor-store stage 4

The cursor-store stage 4 for MS-017 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 1703. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4352.
- Rehearsal buffer target: 1310 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-4:1703.
- Checkpoint marker: cursor_store_1703.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 5: cursor-store stage 5

The cursor-store stage 5 for MS-017 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 1704. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4369.
- Rehearsal buffer target: 1341 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-5:1704.
- Checkpoint marker: cursor_store_1704.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 6: cursor-store stage 6

The cursor-store stage 6 for MS-017 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 1705. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4386.
- Rehearsal buffer target: 1372 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-6:1705.
- Checkpoint marker: cursor_store_1705.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 7: cursor-store stage 7

The cursor-store stage 7 for MS-017 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 1706. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4403.
- Rehearsal buffer target: 1403 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-7:1706.
- Checkpoint marker: cursor_store_1706.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 8: cursor-store stage 8

The cursor-store stage 8 for MS-017 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 1707. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4420.
- Rehearsal buffer target: 1434 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-8:1707.
- Checkpoint marker: cursor_store_1707.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 9: cursor-store stage 9

The cursor-store stage 9 for MS-017 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 1708. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4437.
- Rehearsal buffer target: 1465 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-9:1708.
- Checkpoint marker: cursor_store_1708.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 10: cursor-store stage 10

The cursor-store stage 10 for MS-017 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 1709. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4454.
- Rehearsal buffer target: 1496 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-10:1709.
- Checkpoint marker: cursor_store_1709.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 11: cursor-store stage 11

The cursor-store stage 11 for MS-017 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 1710. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4471.
- Rehearsal buffer target: 1527 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-11:1710.
- Checkpoint marker: cursor_store_1710.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 12: cursor-store stage 12

The cursor-store stage 12 for MS-017 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 1711. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4488.
- Rehearsal buffer target: 1558 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-12:1711.
- Checkpoint marker: cursor_store_1711.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 13: cursor-store stage 13

The cursor-store stage 13 for MS-017 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 1712. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4505.
- Rehearsal buffer target: 1589 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-13:1712.
- Checkpoint marker: cursor_store_1712.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 14: cursor-store stage 14

The cursor-store stage 14 for MS-017 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 1713. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4522.
- Rehearsal buffer target: 1620 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-14:1713.
- Checkpoint marker: cursor_store_1713.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 15: cursor-store stage 15

The cursor-store stage 15 for MS-017 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 1714. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4539.
- Rehearsal buffer target: 1651 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-15:1714.
- Checkpoint marker: cursor_store_1714.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 16: cursor-store stage 16

The cursor-store stage 16 for MS-017 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 1715. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4556.
- Rehearsal buffer target: 1682 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-16:1715.
- Checkpoint marker: cursor_store_1715.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 17: cursor-store stage 17

The cursor-store stage 17 for MS-017 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 1716. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4573.
- Rehearsal buffer target: 1713 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-17:1716.
- Checkpoint marker: cursor_store_1716.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 18: cursor-store stage 18

The cursor-store stage 18 for MS-017 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 1717. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4590.
- Rehearsal buffer target: 1744 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-18:1717.
- Checkpoint marker: cursor_store_1717.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 19: cursor-store stage 19

The cursor-store stage 19 for MS-017 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 1718. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4607.
- Rehearsal buffer target: 1775 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-19:1718.
- Checkpoint marker: cursor_store_1718.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 20: cursor-store stage 20

The cursor-store stage 20 for MS-017 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 1719. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4624.
- Rehearsal buffer target: 1806 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-20:1719.
- Checkpoint marker: cursor_store_1719.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 21: cursor-store stage 21

The cursor-store stage 21 for MS-017 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 1720. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4641.
- Rehearsal buffer target: 1837 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-21:1720.
- Checkpoint marker: cursor_store_1720.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 22: cursor-store stage 22

The cursor-store stage 22 for MS-017 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 1721. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4658.
- Rehearsal buffer target: 1868 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-22:1721.
- Checkpoint marker: cursor_store_1721.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 23: cursor-store stage 23

The cursor-store stage 23 for MS-017 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 1722. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4675.
- Rehearsal buffer target: 1899 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-23:1722.
- Checkpoint marker: cursor_store_1722.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 24: cursor-store stage 24

The cursor-store stage 24 for MS-017 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 1723. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4692.
- Rehearsal buffer target: 1930 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-24:1723.
- Checkpoint marker: cursor_store_1723.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 25: cursor-store stage 25

The cursor-store stage 25 for MS-017 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 1724. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4709.
- Rehearsal buffer target: 1961 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-25:1724.
- Checkpoint marker: cursor_store_1724.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 26: cursor-store stage 26

The cursor-store stage 26 for MS-017 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 1725. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4726.
- Rehearsal buffer target: 1992 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-26:1725.
- Checkpoint marker: cursor_store_1725.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 27: cursor-store stage 27

The cursor-store stage 27 for MS-017 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 1726. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4743.
- Rehearsal buffer target: 2023 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-27:1726.
- Checkpoint marker: cursor_store_1726.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 28: cursor-store stage 28

The cursor-store stage 28 for MS-017 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 1727. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4760.
- Rehearsal buffer target: 2054 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-28:1727.
- Checkpoint marker: cursor_store_1727.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 29: cursor-store stage 29

The cursor-store stage 29 for MS-017 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 1728. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4777.
- Rehearsal buffer target: 2085 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-29:1728.
- Checkpoint marker: cursor_store_1728.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 30: cursor-store stage 30

The cursor-store stage 30 for MS-017 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 1729. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4794.
- Rehearsal buffer target: 2116 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-30:1729.
- Checkpoint marker: cursor_store_1729.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 31: cursor-store stage 31

The cursor-store stage 31 for MS-017 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 1730. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4111.
- Rehearsal buffer target: 2147 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-31:1730.
- Checkpoint marker: cursor_store_1730.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 32: cursor-store stage 32

The cursor-store stage 32 for MS-017 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 1731. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4128.
- Rehearsal buffer target: 2178 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-32:1731.
- Checkpoint marker: cursor_store_1731.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 33: cursor-store stage 33

The cursor-store stage 33 for MS-017 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 1732. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4145.
- Rehearsal buffer target: 2209 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-33:1732.
- Checkpoint marker: cursor_store_1732.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 34: cursor-store stage 34

The cursor-store stage 34 for MS-017 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 1733. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4162.
- Rehearsal buffer target: 2240 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-34:1733.
- Checkpoint marker: cursor_store_1733.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 35: cursor-store stage 35

The cursor-store stage 35 for MS-017 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 1734. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4179.
- Rehearsal buffer target: 2271 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-35:1734.
- Checkpoint marker: cursor_store_1734.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 36: cursor-store stage 36

The cursor-store stage 36 for MS-017 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 1735. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4196.
- Rehearsal buffer target: 2302 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-36:1735.
- Checkpoint marker: cursor_store_1735.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 37: cursor-store stage 37

The cursor-store stage 37 for MS-017 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 1736. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4213.
- Rehearsal buffer target: 2333 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-37:1736.
- Checkpoint marker: cursor_store_1736.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 38: cursor-store stage 38

The cursor-store stage 38 for MS-017 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 1737. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4230.
- Rehearsal buffer target: 2364 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-38:1737.
- Checkpoint marker: cursor_store_1737.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 39: cursor-store stage 39

The cursor-store stage 39 for MS-017 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 1738. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4247.
- Rehearsal buffer target: 2395 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-39:1738.
- Checkpoint marker: cursor_store_1738.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 40: cursor-store stage 40

The cursor-store stage 40 for MS-017 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 1739. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4264.
- Rehearsal buffer target: 2426 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-40:1739.
- Checkpoint marker: cursor_store_1739.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 41: cursor-store stage 41

The cursor-store stage 41 for MS-017 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 1740. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4281.
- Rehearsal buffer target: 2457 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-41:1740.
- Checkpoint marker: cursor_store_1740.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 42: cursor-store stage 42

The cursor-store stage 42 for MS-017 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 1741. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4298.
- Rehearsal buffer target: 2488 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-42:1741.
- Checkpoint marker: cursor_store_1741.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 43: cursor-store stage 43

The cursor-store stage 43 for MS-017 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 1742. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4315.
- Rehearsal buffer target: 2519 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-43:1742.
- Checkpoint marker: cursor_store_1742.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.

## Detail 44: cursor-store stage 44

The cursor-store stage 44 for MS-017 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 1743. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-017 test double: 4332.
- Rehearsal buffer target: 2550 bytes; this is not a production limit.
- Retry ledger key: MS-017:stage-44:1743.
- Checkpoint marker: cursor_store_1743.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-017.
