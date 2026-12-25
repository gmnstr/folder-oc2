# edge-dispatch note 107

Component tag: MS-107. This working note records implementation details for
the edge dispatch area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The edge-dispatch path handles records assigned to shard group 5. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 300 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-107
topic: edge-dispatch
instance: 2
retry_delay_ms: 500
shard_group: 5
local_port: 4359
version: "3.3.8"
```

The sample port above belongs only to the local test harness for this note and
is not a production listener. The values here are illustrative; operational
limits live in the policy documents under sources/030-operations.

## Failure handling

If a edge-dispatch worker misses two consecutive heartbeat windows it is marked
unhealthy and its leases are released. A lease is reclaimed after 20 s.
Replays are idempotent because each record carries its journal offset.

The worker logs a structured line for every transition:

```json
{"component":"MS-107","topic":"edge-dispatch","event":"lease_renewed","shard":5,"seq":1177}
```

## Validation rules

1. Reject records with an empty key or a key longer than 512 bytes.
2. Reject records whose serialized value exceeds 5120 bytes in the test encoder.
3. Compute the CRC before enqueuing; recompute after dequeue.
4. Never trust a cursor that moves backwards within the same session.

## Testing notes

The edge-dispatch test fixture creates 8 synthetic records and checks
that cursor movement is strictly monotonic. Test names include
`edge-dispatch.lease-renewal` and `edge-dispatch.replay`. The fixture runs with a fixed
seed derived from MS-107 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed edge-dispatch latency?
- Is the lease reclaim timeout still appropriate for shard group 5?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 107; they do not change
the published API or operational limits.

## Detail 1: edge-dispatch stage 1

The edge-dispatch stage 1 for MS-107 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 10700. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4171.
- Rehearsal buffer target: 1307 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-1:10700.
- Checkpoint marker: edge_dispatch_10700.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 2: edge-dispatch stage 2

The edge-dispatch stage 2 for MS-107 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 10701. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4188.
- Rehearsal buffer target: 1338 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-2:10701.
- Checkpoint marker: edge_dispatch_10701.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 3: edge-dispatch stage 3

The edge-dispatch stage 3 for MS-107 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 10702. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4205.
- Rehearsal buffer target: 1369 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-3:10702.
- Checkpoint marker: edge_dispatch_10702.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 4: edge-dispatch stage 4

The edge-dispatch stage 4 for MS-107 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 10703. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4222.
- Rehearsal buffer target: 1400 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-4:10703.
- Checkpoint marker: edge_dispatch_10703.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 5: edge-dispatch stage 5

The edge-dispatch stage 5 for MS-107 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 10704. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4239.
- Rehearsal buffer target: 1431 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-5:10704.
- Checkpoint marker: edge_dispatch_10704.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 6: edge-dispatch stage 6

The edge-dispatch stage 6 for MS-107 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 10705. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4256.
- Rehearsal buffer target: 1462 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-6:10705.
- Checkpoint marker: edge_dispatch_10705.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 7: edge-dispatch stage 7

The edge-dispatch stage 7 for MS-107 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 10706. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4273.
- Rehearsal buffer target: 1493 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-7:10706.
- Checkpoint marker: edge_dispatch_10706.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 8: edge-dispatch stage 8

The edge-dispatch stage 8 for MS-107 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 10707. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4290.
- Rehearsal buffer target: 1524 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-8:10707.
- Checkpoint marker: edge_dispatch_10707.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 9: edge-dispatch stage 9

The edge-dispatch stage 9 for MS-107 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 10708. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4307.
- Rehearsal buffer target: 1555 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-9:10708.
- Checkpoint marker: edge_dispatch_10708.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 10: edge-dispatch stage 10

The edge-dispatch stage 10 for MS-107 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 10709. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4324.
- Rehearsal buffer target: 1586 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-10:10709.
- Checkpoint marker: edge_dispatch_10709.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 11: edge-dispatch stage 11

The edge-dispatch stage 11 for MS-107 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 10710. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4341.
- Rehearsal buffer target: 1617 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-11:10710.
- Checkpoint marker: edge_dispatch_10710.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 12: edge-dispatch stage 12

The edge-dispatch stage 12 for MS-107 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 10711. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4358.
- Rehearsal buffer target: 1648 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-12:10711.
- Checkpoint marker: edge_dispatch_10711.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 13: edge-dispatch stage 13

The edge-dispatch stage 13 for MS-107 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 10712. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4375.
- Rehearsal buffer target: 1679 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-13:10712.
- Checkpoint marker: edge_dispatch_10712.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 14: edge-dispatch stage 14

The edge-dispatch stage 14 for MS-107 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 10713. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4392.
- Rehearsal buffer target: 1710 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-14:10713.
- Checkpoint marker: edge_dispatch_10713.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 15: edge-dispatch stage 15

The edge-dispatch stage 15 for MS-107 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 10714. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4409.
- Rehearsal buffer target: 1741 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-15:10714.
- Checkpoint marker: edge_dispatch_10714.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 16: edge-dispatch stage 16

The edge-dispatch stage 16 for MS-107 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 10715. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4426.
- Rehearsal buffer target: 1772 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-16:10715.
- Checkpoint marker: edge_dispatch_10715.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 17: edge-dispatch stage 17

The edge-dispatch stage 17 for MS-107 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 10716. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4443.
- Rehearsal buffer target: 1803 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-17:10716.
- Checkpoint marker: edge_dispatch_10716.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 18: edge-dispatch stage 18

The edge-dispatch stage 18 for MS-107 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 10717. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4460.
- Rehearsal buffer target: 1834 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-18:10717.
- Checkpoint marker: edge_dispatch_10717.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 19: edge-dispatch stage 19

The edge-dispatch stage 19 for MS-107 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 10718. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4477.
- Rehearsal buffer target: 1865 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-19:10718.
- Checkpoint marker: edge_dispatch_10718.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 20: edge-dispatch stage 20

The edge-dispatch stage 20 for MS-107 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 10719. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4494.
- Rehearsal buffer target: 1896 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-20:10719.
- Checkpoint marker: edge_dispatch_10719.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 21: edge-dispatch stage 21

The edge-dispatch stage 21 for MS-107 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 10720. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4511.
- Rehearsal buffer target: 1927 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-21:10720.
- Checkpoint marker: edge_dispatch_10720.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 22: edge-dispatch stage 22

The edge-dispatch stage 22 for MS-107 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 10721. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4528.
- Rehearsal buffer target: 1958 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-22:10721.
- Checkpoint marker: edge_dispatch_10721.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 23: edge-dispatch stage 23

The edge-dispatch stage 23 for MS-107 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 10722. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4545.
- Rehearsal buffer target: 1989 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-23:10722.
- Checkpoint marker: edge_dispatch_10722.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 24: edge-dispatch stage 24

The edge-dispatch stage 24 for MS-107 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 10723. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4562.
- Rehearsal buffer target: 2020 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-24:10723.
- Checkpoint marker: edge_dispatch_10723.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 25: edge-dispatch stage 25

The edge-dispatch stage 25 for MS-107 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 10724. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4579.
- Rehearsal buffer target: 2051 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-25:10724.
- Checkpoint marker: edge_dispatch_10724.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 26: edge-dispatch stage 26

The edge-dispatch stage 26 for MS-107 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 10725. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4596.
- Rehearsal buffer target: 2082 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-26:10725.
- Checkpoint marker: edge_dispatch_10725.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 27: edge-dispatch stage 27

The edge-dispatch stage 27 for MS-107 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 10726. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4613.
- Rehearsal buffer target: 2113 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-27:10726.
- Checkpoint marker: edge_dispatch_10726.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 28: edge-dispatch stage 28

The edge-dispatch stage 28 for MS-107 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 10727. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4630.
- Rehearsal buffer target: 2144 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-28:10727.
- Checkpoint marker: edge_dispatch_10727.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 29: edge-dispatch stage 29

The edge-dispatch stage 29 for MS-107 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 10728. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4647.
- Rehearsal buffer target: 2175 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-29:10728.
- Checkpoint marker: edge_dispatch_10728.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 30: edge-dispatch stage 30

The edge-dispatch stage 30 for MS-107 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 10729. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4664.
- Rehearsal buffer target: 2206 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-30:10729.
- Checkpoint marker: edge_dispatch_10729.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 31: edge-dispatch stage 31

The edge-dispatch stage 31 for MS-107 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 10730. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4681.
- Rehearsal buffer target: 2237 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-31:10730.
- Checkpoint marker: edge_dispatch_10730.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 32: edge-dispatch stage 32

The edge-dispatch stage 32 for MS-107 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 10731. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4698.
- Rehearsal buffer target: 2268 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-32:10731.
- Checkpoint marker: edge_dispatch_10731.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 33: edge-dispatch stage 33

The edge-dispatch stage 33 for MS-107 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 10732. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4715.
- Rehearsal buffer target: 2299 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-33:10732.
- Checkpoint marker: edge_dispatch_10732.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 34: edge-dispatch stage 34

The edge-dispatch stage 34 for MS-107 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 10733. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4732.
- Rehearsal buffer target: 2330 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-34:10733.
- Checkpoint marker: edge_dispatch_10733.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 35: edge-dispatch stage 35

The edge-dispatch stage 35 for MS-107 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 10734. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4749.
- Rehearsal buffer target: 2361 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-35:10734.
- Checkpoint marker: edge_dispatch_10734.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 36: edge-dispatch stage 36

The edge-dispatch stage 36 for MS-107 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 10735. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4766.
- Rehearsal buffer target: 2392 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-36:10735.
- Checkpoint marker: edge_dispatch_10735.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 37: edge-dispatch stage 37

The edge-dispatch stage 37 for MS-107 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 10736. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4783.
- Rehearsal buffer target: 2423 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-37:10736.
- Checkpoint marker: edge_dispatch_10736.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 38: edge-dispatch stage 38

The edge-dispatch stage 38 for MS-107 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 10737. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4100.
- Rehearsal buffer target: 2454 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-38:10737.
- Checkpoint marker: edge_dispatch_10737.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 39: edge-dispatch stage 39

The edge-dispatch stage 39 for MS-107 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 10738. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4117.
- Rehearsal buffer target: 2485 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-39:10738.
- Checkpoint marker: edge_dispatch_10738.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 40: edge-dispatch stage 40

The edge-dispatch stage 40 for MS-107 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 10739. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4134.
- Rehearsal buffer target: 2516 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-40:10739.
- Checkpoint marker: edge_dispatch_10739.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 41: edge-dispatch stage 41

The edge-dispatch stage 41 for MS-107 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 10740. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4151.
- Rehearsal buffer target: 2547 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-41:10740.
- Checkpoint marker: edge_dispatch_10740.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 42: edge-dispatch stage 42

The edge-dispatch stage 42 for MS-107 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 10741. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4168.
- Rehearsal buffer target: 2578 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-42:10741.
- Checkpoint marker: edge_dispatch_10741.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 43: edge-dispatch stage 43

The edge-dispatch stage 43 for MS-107 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 10742. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4185.
- Rehearsal buffer target: 2609 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-43:10742.
- Checkpoint marker: edge_dispatch_10742.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.

## Detail 44: edge-dispatch stage 44

The edge-dispatch stage 44 for MS-107 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 10743. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-107 test double: 4202.
- Rehearsal buffer target: 2640 bytes; this is not a production limit.
- Retry ledger key: MS-107:stage-44:10743.
- Checkpoint marker: edge_dispatch_10743.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-107.
