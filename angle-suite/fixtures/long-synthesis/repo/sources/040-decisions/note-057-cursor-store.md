# cursor-store note 057

Component tag: MS-057. This working note records implementation details for
the cursor store area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The cursor-store path handles records assigned to shard group 6. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 250 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-057
topic: cursor-store
instance: 2
retry_delay_ms: 250
shard_group: 6
local_port: 4309
version: "3.1.3"
```

The sample port above belongs only to the local test harness for this note and
is not a production listener. The values here are illustrative; operational
limits live in the policy documents under sources/030-operations.

## Failure handling

If a cursor-store worker misses two consecutive heartbeat windows it is marked
unhealthy and its leases are released. A lease is reclaimed after 18 s.
Replays are idempotent because each record carries its journal offset.

The worker logs a structured line for every transition:

```json
{"component":"MS-057","topic":"cursor-store","event":"lease_renewed","shard":6,"seq":627}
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
seed derived from MS-057 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed cursor-store latency?
- Is the lease reclaim timeout still appropriate for shard group 6?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 057; they do not change
the published API or operational limits.

## Detail 1: cursor-store stage 1

The cursor-store stage 1 for MS-057 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 5700. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4321.
- Rehearsal buffer target: 1257 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-1:5700.
- Checkpoint marker: cursor_store_5700.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 2: cursor-store stage 2

The cursor-store stage 2 for MS-057 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 5701. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4338.
- Rehearsal buffer target: 1288 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-2:5701.
- Checkpoint marker: cursor_store_5701.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 3: cursor-store stage 3

The cursor-store stage 3 for MS-057 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 5702. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4355.
- Rehearsal buffer target: 1319 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-3:5702.
- Checkpoint marker: cursor_store_5702.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 4: cursor-store stage 4

The cursor-store stage 4 for MS-057 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 5703. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4372.
- Rehearsal buffer target: 1350 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-4:5703.
- Checkpoint marker: cursor_store_5703.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 5: cursor-store stage 5

The cursor-store stage 5 for MS-057 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 5704. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4389.
- Rehearsal buffer target: 1381 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-5:5704.
- Checkpoint marker: cursor_store_5704.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 6: cursor-store stage 6

The cursor-store stage 6 for MS-057 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 5705. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4406.
- Rehearsal buffer target: 1412 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-6:5705.
- Checkpoint marker: cursor_store_5705.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 7: cursor-store stage 7

The cursor-store stage 7 for MS-057 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 5706. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4423.
- Rehearsal buffer target: 1443 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-7:5706.
- Checkpoint marker: cursor_store_5706.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 8: cursor-store stage 8

The cursor-store stage 8 for MS-057 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 5707. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4440.
- Rehearsal buffer target: 1474 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-8:5707.
- Checkpoint marker: cursor_store_5707.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 9: cursor-store stage 9

The cursor-store stage 9 for MS-057 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 5708. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4457.
- Rehearsal buffer target: 1505 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-9:5708.
- Checkpoint marker: cursor_store_5708.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 10: cursor-store stage 10

The cursor-store stage 10 for MS-057 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 5709. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4474.
- Rehearsal buffer target: 1536 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-10:5709.
- Checkpoint marker: cursor_store_5709.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 11: cursor-store stage 11

The cursor-store stage 11 for MS-057 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 5710. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4491.
- Rehearsal buffer target: 1567 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-11:5710.
- Checkpoint marker: cursor_store_5710.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 12: cursor-store stage 12

The cursor-store stage 12 for MS-057 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 5711. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4508.
- Rehearsal buffer target: 1598 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-12:5711.
- Checkpoint marker: cursor_store_5711.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 13: cursor-store stage 13

The cursor-store stage 13 for MS-057 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 5712. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4525.
- Rehearsal buffer target: 1629 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-13:5712.
- Checkpoint marker: cursor_store_5712.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 14: cursor-store stage 14

The cursor-store stage 14 for MS-057 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 5713. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4542.
- Rehearsal buffer target: 1660 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-14:5713.
- Checkpoint marker: cursor_store_5713.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 15: cursor-store stage 15

The cursor-store stage 15 for MS-057 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 5714. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4559.
- Rehearsal buffer target: 1691 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-15:5714.
- Checkpoint marker: cursor_store_5714.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 16: cursor-store stage 16

The cursor-store stage 16 for MS-057 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 5715. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4576.
- Rehearsal buffer target: 1722 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-16:5715.
- Checkpoint marker: cursor_store_5715.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 17: cursor-store stage 17

The cursor-store stage 17 for MS-057 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 5716. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4593.
- Rehearsal buffer target: 1753 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-17:5716.
- Checkpoint marker: cursor_store_5716.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 18: cursor-store stage 18

The cursor-store stage 18 for MS-057 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 5717. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4610.
- Rehearsal buffer target: 1784 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-18:5717.
- Checkpoint marker: cursor_store_5717.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 19: cursor-store stage 19

The cursor-store stage 19 for MS-057 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 5718. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4627.
- Rehearsal buffer target: 1815 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-19:5718.
- Checkpoint marker: cursor_store_5718.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 20: cursor-store stage 20

The cursor-store stage 20 for MS-057 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 5719. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4644.
- Rehearsal buffer target: 1846 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-20:5719.
- Checkpoint marker: cursor_store_5719.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 21: cursor-store stage 21

The cursor-store stage 21 for MS-057 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 5720. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4661.
- Rehearsal buffer target: 1877 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-21:5720.
- Checkpoint marker: cursor_store_5720.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 22: cursor-store stage 22

The cursor-store stage 22 for MS-057 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 5721. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4678.
- Rehearsal buffer target: 1908 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-22:5721.
- Checkpoint marker: cursor_store_5721.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 23: cursor-store stage 23

The cursor-store stage 23 for MS-057 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 5722. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4695.
- Rehearsal buffer target: 1939 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-23:5722.
- Checkpoint marker: cursor_store_5722.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 24: cursor-store stage 24

The cursor-store stage 24 for MS-057 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 5723. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4712.
- Rehearsal buffer target: 1970 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-24:5723.
- Checkpoint marker: cursor_store_5723.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 25: cursor-store stage 25

The cursor-store stage 25 for MS-057 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 5724. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4729.
- Rehearsal buffer target: 2001 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-25:5724.
- Checkpoint marker: cursor_store_5724.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 26: cursor-store stage 26

The cursor-store stage 26 for MS-057 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 5725. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4746.
- Rehearsal buffer target: 2032 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-26:5725.
- Checkpoint marker: cursor_store_5725.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 27: cursor-store stage 27

The cursor-store stage 27 for MS-057 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 5726. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4763.
- Rehearsal buffer target: 2063 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-27:5726.
- Checkpoint marker: cursor_store_5726.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 28: cursor-store stage 28

The cursor-store stage 28 for MS-057 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 5727. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4780.
- Rehearsal buffer target: 2094 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-28:5727.
- Checkpoint marker: cursor_store_5727.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 29: cursor-store stage 29

The cursor-store stage 29 for MS-057 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 5728. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4797.
- Rehearsal buffer target: 2125 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-29:5728.
- Checkpoint marker: cursor_store_5728.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 30: cursor-store stage 30

The cursor-store stage 30 for MS-057 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 5729. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4114.
- Rehearsal buffer target: 2156 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-30:5729.
- Checkpoint marker: cursor_store_5729.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 31: cursor-store stage 31

The cursor-store stage 31 for MS-057 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 5730. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4131.
- Rehearsal buffer target: 2187 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-31:5730.
- Checkpoint marker: cursor_store_5730.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 32: cursor-store stage 32

The cursor-store stage 32 for MS-057 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 5731. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4148.
- Rehearsal buffer target: 2218 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-32:5731.
- Checkpoint marker: cursor_store_5731.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 33: cursor-store stage 33

The cursor-store stage 33 for MS-057 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 5732. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4165.
- Rehearsal buffer target: 2249 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-33:5732.
- Checkpoint marker: cursor_store_5732.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 34: cursor-store stage 34

The cursor-store stage 34 for MS-057 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 5733. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4182.
- Rehearsal buffer target: 2280 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-34:5733.
- Checkpoint marker: cursor_store_5733.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 35: cursor-store stage 35

The cursor-store stage 35 for MS-057 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 5734. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4199.
- Rehearsal buffer target: 2311 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-35:5734.
- Checkpoint marker: cursor_store_5734.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 36: cursor-store stage 36

The cursor-store stage 36 for MS-057 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 5735. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4216.
- Rehearsal buffer target: 2342 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-36:5735.
- Checkpoint marker: cursor_store_5735.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 37: cursor-store stage 37

The cursor-store stage 37 for MS-057 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 5736. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4233.
- Rehearsal buffer target: 2373 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-37:5736.
- Checkpoint marker: cursor_store_5736.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 38: cursor-store stage 38

The cursor-store stage 38 for MS-057 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 5737. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4250.
- Rehearsal buffer target: 2404 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-38:5737.
- Checkpoint marker: cursor_store_5737.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 39: cursor-store stage 39

The cursor-store stage 39 for MS-057 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 5738. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4267.
- Rehearsal buffer target: 2435 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-39:5738.
- Checkpoint marker: cursor_store_5738.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 40: cursor-store stage 40

The cursor-store stage 40 for MS-057 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 5739. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4284.
- Rehearsal buffer target: 2466 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-40:5739.
- Checkpoint marker: cursor_store_5739.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 41: cursor-store stage 41

The cursor-store stage 41 for MS-057 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 5740. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4301.
- Rehearsal buffer target: 2497 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-41:5740.
- Checkpoint marker: cursor_store_5740.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 42: cursor-store stage 42

The cursor-store stage 42 for MS-057 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 5741. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4318.
- Rehearsal buffer target: 2528 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-42:5741.
- Checkpoint marker: cursor_store_5741.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 43: cursor-store stage 43

The cursor-store stage 43 for MS-057 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 5742. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4335.
- Rehearsal buffer target: 2559 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-43:5742.
- Checkpoint marker: cursor_store_5742.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.

## Detail 44: cursor-store stage 44

The cursor-store stage 44 for MS-057 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 5743. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-057 test double: 4352.
- Rehearsal buffer target: 2590 bytes; this is not a production limit.
- Retry ledger key: MS-057:stage-44:5743.
- Checkpoint marker: cursor_store_5743.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-057.
