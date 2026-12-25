# cursor-store note 097

Component tag: MS-097. This working note records implementation details for
the cursor store area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The cursor-store path handles records assigned to shard group 12. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 500 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-097
topic: cursor-store
instance: 2
retry_delay_ms: 450
shard_group: 12
local_port: 4889
version: "3.1.7"
```

The sample port above belongs only to the local test harness for this note and
is not a production listener. The values here are illustrative; operational
limits live in the policy documents under sources/030-operations.

## Failure handling

If a cursor-store worker misses two consecutive heartbeat windows it is marked
unhealthy and its leases are released. A lease is reclaimed after 16 s.
Replays are idempotent because each record carries its journal offset.

The worker logs a structured line for every transition:

```json
{"component":"MS-097","topic":"cursor-store","event":"lease_renewed","shard":12,"seq":1067}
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
seed derived from MS-097 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed cursor-store latency?
- Is the lease reclaim timeout still appropriate for shard group 12?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 097; they do not change
the published API or operational limits.

## Detail 1: cursor-store stage 1

The cursor-store stage 1 for MS-097 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 9700. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4341.
- Rehearsal buffer target: 1297 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-1:9700.
- Checkpoint marker: cursor_store_9700.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 2: cursor-store stage 2

The cursor-store stage 2 for MS-097 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 9701. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4358.
- Rehearsal buffer target: 1328 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-2:9701.
- Checkpoint marker: cursor_store_9701.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 3: cursor-store stage 3

The cursor-store stage 3 for MS-097 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 9702. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4375.
- Rehearsal buffer target: 1359 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-3:9702.
- Checkpoint marker: cursor_store_9702.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 4: cursor-store stage 4

The cursor-store stage 4 for MS-097 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 9703. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4392.
- Rehearsal buffer target: 1390 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-4:9703.
- Checkpoint marker: cursor_store_9703.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 5: cursor-store stage 5

The cursor-store stage 5 for MS-097 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 9704. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4409.
- Rehearsal buffer target: 1421 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-5:9704.
- Checkpoint marker: cursor_store_9704.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 6: cursor-store stage 6

The cursor-store stage 6 for MS-097 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 9705. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4426.
- Rehearsal buffer target: 1452 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-6:9705.
- Checkpoint marker: cursor_store_9705.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 7: cursor-store stage 7

The cursor-store stage 7 for MS-097 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 9706. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4443.
- Rehearsal buffer target: 1483 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-7:9706.
- Checkpoint marker: cursor_store_9706.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 8: cursor-store stage 8

The cursor-store stage 8 for MS-097 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 9707. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4460.
- Rehearsal buffer target: 1514 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-8:9707.
- Checkpoint marker: cursor_store_9707.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 9: cursor-store stage 9

The cursor-store stage 9 for MS-097 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 9708. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4477.
- Rehearsal buffer target: 1545 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-9:9708.
- Checkpoint marker: cursor_store_9708.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 10: cursor-store stage 10

The cursor-store stage 10 for MS-097 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 9709. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4494.
- Rehearsal buffer target: 1576 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-10:9709.
- Checkpoint marker: cursor_store_9709.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 11: cursor-store stage 11

The cursor-store stage 11 for MS-097 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 9710. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4511.
- Rehearsal buffer target: 1607 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-11:9710.
- Checkpoint marker: cursor_store_9710.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 12: cursor-store stage 12

The cursor-store stage 12 for MS-097 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 9711. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4528.
- Rehearsal buffer target: 1638 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-12:9711.
- Checkpoint marker: cursor_store_9711.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 13: cursor-store stage 13

The cursor-store stage 13 for MS-097 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 9712. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4545.
- Rehearsal buffer target: 1669 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-13:9712.
- Checkpoint marker: cursor_store_9712.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 14: cursor-store stage 14

The cursor-store stage 14 for MS-097 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 9713. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4562.
- Rehearsal buffer target: 1700 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-14:9713.
- Checkpoint marker: cursor_store_9713.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 15: cursor-store stage 15

The cursor-store stage 15 for MS-097 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 9714. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4579.
- Rehearsal buffer target: 1731 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-15:9714.
- Checkpoint marker: cursor_store_9714.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 16: cursor-store stage 16

The cursor-store stage 16 for MS-097 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 9715. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4596.
- Rehearsal buffer target: 1762 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-16:9715.
- Checkpoint marker: cursor_store_9715.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 17: cursor-store stage 17

The cursor-store stage 17 for MS-097 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 9716. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4613.
- Rehearsal buffer target: 1793 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-17:9716.
- Checkpoint marker: cursor_store_9716.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 18: cursor-store stage 18

The cursor-store stage 18 for MS-097 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 9717. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4630.
- Rehearsal buffer target: 1824 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-18:9717.
- Checkpoint marker: cursor_store_9717.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 19: cursor-store stage 19

The cursor-store stage 19 for MS-097 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 9718. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4647.
- Rehearsal buffer target: 1855 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-19:9718.
- Checkpoint marker: cursor_store_9718.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 20: cursor-store stage 20

The cursor-store stage 20 for MS-097 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 9719. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4664.
- Rehearsal buffer target: 1886 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-20:9719.
- Checkpoint marker: cursor_store_9719.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 21: cursor-store stage 21

The cursor-store stage 21 for MS-097 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 9720. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4681.
- Rehearsal buffer target: 1917 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-21:9720.
- Checkpoint marker: cursor_store_9720.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 22: cursor-store stage 22

The cursor-store stage 22 for MS-097 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 9721. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4698.
- Rehearsal buffer target: 1948 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-22:9721.
- Checkpoint marker: cursor_store_9721.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 23: cursor-store stage 23

The cursor-store stage 23 for MS-097 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 9722. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4715.
- Rehearsal buffer target: 1979 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-23:9722.
- Checkpoint marker: cursor_store_9722.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 24: cursor-store stage 24

The cursor-store stage 24 for MS-097 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 9723. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4732.
- Rehearsal buffer target: 2010 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-24:9723.
- Checkpoint marker: cursor_store_9723.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 25: cursor-store stage 25

The cursor-store stage 25 for MS-097 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 9724. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4749.
- Rehearsal buffer target: 2041 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-25:9724.
- Checkpoint marker: cursor_store_9724.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 26: cursor-store stage 26

The cursor-store stage 26 for MS-097 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 9725. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4766.
- Rehearsal buffer target: 2072 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-26:9725.
- Checkpoint marker: cursor_store_9725.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 27: cursor-store stage 27

The cursor-store stage 27 for MS-097 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 9726. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4783.
- Rehearsal buffer target: 2103 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-27:9726.
- Checkpoint marker: cursor_store_9726.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 28: cursor-store stage 28

The cursor-store stage 28 for MS-097 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 9727. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4100.
- Rehearsal buffer target: 2134 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-28:9727.
- Checkpoint marker: cursor_store_9727.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 29: cursor-store stage 29

The cursor-store stage 29 for MS-097 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 9728. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4117.
- Rehearsal buffer target: 2165 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-29:9728.
- Checkpoint marker: cursor_store_9728.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 30: cursor-store stage 30

The cursor-store stage 30 for MS-097 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 9729. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4134.
- Rehearsal buffer target: 2196 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-30:9729.
- Checkpoint marker: cursor_store_9729.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 31: cursor-store stage 31

The cursor-store stage 31 for MS-097 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 9730. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4151.
- Rehearsal buffer target: 2227 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-31:9730.
- Checkpoint marker: cursor_store_9730.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 32: cursor-store stage 32

The cursor-store stage 32 for MS-097 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 9731. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4168.
- Rehearsal buffer target: 2258 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-32:9731.
- Checkpoint marker: cursor_store_9731.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 33: cursor-store stage 33

The cursor-store stage 33 for MS-097 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 9732. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4185.
- Rehearsal buffer target: 2289 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-33:9732.
- Checkpoint marker: cursor_store_9732.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 34: cursor-store stage 34

The cursor-store stage 34 for MS-097 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 9733. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4202.
- Rehearsal buffer target: 2320 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-34:9733.
- Checkpoint marker: cursor_store_9733.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 35: cursor-store stage 35

The cursor-store stage 35 for MS-097 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 9734. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4219.
- Rehearsal buffer target: 2351 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-35:9734.
- Checkpoint marker: cursor_store_9734.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 36: cursor-store stage 36

The cursor-store stage 36 for MS-097 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 9735. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4236.
- Rehearsal buffer target: 2382 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-36:9735.
- Checkpoint marker: cursor_store_9735.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 37: cursor-store stage 37

The cursor-store stage 37 for MS-097 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 9736. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4253.
- Rehearsal buffer target: 2413 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-37:9736.
- Checkpoint marker: cursor_store_9736.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 38: cursor-store stage 38

The cursor-store stage 38 for MS-097 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 9737. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4270.
- Rehearsal buffer target: 2444 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-38:9737.
- Checkpoint marker: cursor_store_9737.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 39: cursor-store stage 39

The cursor-store stage 39 for MS-097 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 9738. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4287.
- Rehearsal buffer target: 2475 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-39:9738.
- Checkpoint marker: cursor_store_9738.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 40: cursor-store stage 40

The cursor-store stage 40 for MS-097 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 9739. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4304.
- Rehearsal buffer target: 2506 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-40:9739.
- Checkpoint marker: cursor_store_9739.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 41: cursor-store stage 41

The cursor-store stage 41 for MS-097 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 9740. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4321.
- Rehearsal buffer target: 2537 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-41:9740.
- Checkpoint marker: cursor_store_9740.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 42: cursor-store stage 42

The cursor-store stage 42 for MS-097 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 9741. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4338.
- Rehearsal buffer target: 2568 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-42:9741.
- Checkpoint marker: cursor_store_9741.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 43: cursor-store stage 43

The cursor-store stage 43 for MS-097 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 9742. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4355.
- Rehearsal buffer target: 2599 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-43:9742.
- Checkpoint marker: cursor_store_9742.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.

## Detail 44: cursor-store stage 44

The cursor-store stage 44 for MS-097 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 9743. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-097 test double: 4372.
- Rehearsal buffer target: 2630 bytes; this is not a production limit.
- Retry ledger key: MS-097:stage-44:9743.
- Checkpoint marker: cursor_store_9743.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-097.
