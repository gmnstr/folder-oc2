# edge-dispatch note 027

Component tag: MS-027. This working note records implementation details for
the edge dispatch area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The edge-dispatch path handles records assigned to shard group 10. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 500 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-027
topic: edge-dispatch
instance: 2
retry_delay_ms: 100
shard_group: 10
local_port: 4099
version: "3.3.0"
```

The sample port above belongs only to the local test harness for this note and
is not a production listener. The values here are illustrative; operational
limits live in the policy documents under sources/030-operations.

## Failure handling

If a edge-dispatch worker misses two consecutive heartbeat windows it is marked
unhealthy and its leases are released. A lease is reclaimed after 18 s.
Replays are idempotent because each record carries its journal offset.

The worker logs a structured line for every transition:

```json
{"component":"MS-027","topic":"edge-dispatch","event":"lease_renewed","shard":10,"seq":297}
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
seed derived from MS-027 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed edge-dispatch latency?
- Is the lease reclaim timeout still appropriate for shard group 10?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 027; they do not change
the published API or operational limits.

## Detail 1: edge-dispatch stage 1

The edge-dispatch stage 1 for MS-027 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 2700. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4131.
- Rehearsal buffer target: 1227 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-1:2700.
- Checkpoint marker: edge_dispatch_2700.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 2: edge-dispatch stage 2

The edge-dispatch stage 2 for MS-027 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 2701. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4148.
- Rehearsal buffer target: 1258 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-2:2701.
- Checkpoint marker: edge_dispatch_2701.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 3: edge-dispatch stage 3

The edge-dispatch stage 3 for MS-027 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 2702. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4165.
- Rehearsal buffer target: 1289 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-3:2702.
- Checkpoint marker: edge_dispatch_2702.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 4: edge-dispatch stage 4

The edge-dispatch stage 4 for MS-027 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 2703. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4182.
- Rehearsal buffer target: 1320 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-4:2703.
- Checkpoint marker: edge_dispatch_2703.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 5: edge-dispatch stage 5

The edge-dispatch stage 5 for MS-027 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 2704. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4199.
- Rehearsal buffer target: 1351 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-5:2704.
- Checkpoint marker: edge_dispatch_2704.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 6: edge-dispatch stage 6

The edge-dispatch stage 6 for MS-027 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 2705. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4216.
- Rehearsal buffer target: 1382 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-6:2705.
- Checkpoint marker: edge_dispatch_2705.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 7: edge-dispatch stage 7

The edge-dispatch stage 7 for MS-027 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 2706. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4233.
- Rehearsal buffer target: 1413 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-7:2706.
- Checkpoint marker: edge_dispatch_2706.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 8: edge-dispatch stage 8

The edge-dispatch stage 8 for MS-027 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 2707. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4250.
- Rehearsal buffer target: 1444 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-8:2707.
- Checkpoint marker: edge_dispatch_2707.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 9: edge-dispatch stage 9

The edge-dispatch stage 9 for MS-027 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 2708. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4267.
- Rehearsal buffer target: 1475 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-9:2708.
- Checkpoint marker: edge_dispatch_2708.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 10: edge-dispatch stage 10

The edge-dispatch stage 10 for MS-027 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 2709. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4284.
- Rehearsal buffer target: 1506 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-10:2709.
- Checkpoint marker: edge_dispatch_2709.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 11: edge-dispatch stage 11

The edge-dispatch stage 11 for MS-027 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 2710. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4301.
- Rehearsal buffer target: 1537 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-11:2710.
- Checkpoint marker: edge_dispatch_2710.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 12: edge-dispatch stage 12

The edge-dispatch stage 12 for MS-027 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 2711. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4318.
- Rehearsal buffer target: 1568 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-12:2711.
- Checkpoint marker: edge_dispatch_2711.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 13: edge-dispatch stage 13

The edge-dispatch stage 13 for MS-027 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 2712. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4335.
- Rehearsal buffer target: 1599 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-13:2712.
- Checkpoint marker: edge_dispatch_2712.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 14: edge-dispatch stage 14

The edge-dispatch stage 14 for MS-027 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 2713. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4352.
- Rehearsal buffer target: 1630 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-14:2713.
- Checkpoint marker: edge_dispatch_2713.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 15: edge-dispatch stage 15

The edge-dispatch stage 15 for MS-027 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 2714. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4369.
- Rehearsal buffer target: 1661 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-15:2714.
- Checkpoint marker: edge_dispatch_2714.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 16: edge-dispatch stage 16

The edge-dispatch stage 16 for MS-027 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 2715. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4386.
- Rehearsal buffer target: 1692 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-16:2715.
- Checkpoint marker: edge_dispatch_2715.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 17: edge-dispatch stage 17

The edge-dispatch stage 17 for MS-027 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 2716. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4403.
- Rehearsal buffer target: 1723 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-17:2716.
- Checkpoint marker: edge_dispatch_2716.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 18: edge-dispatch stage 18

The edge-dispatch stage 18 for MS-027 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 2717. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4420.
- Rehearsal buffer target: 1754 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-18:2717.
- Checkpoint marker: edge_dispatch_2717.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 19: edge-dispatch stage 19

The edge-dispatch stage 19 for MS-027 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 2718. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4437.
- Rehearsal buffer target: 1785 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-19:2718.
- Checkpoint marker: edge_dispatch_2718.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 20: edge-dispatch stage 20

The edge-dispatch stage 20 for MS-027 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 2719. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4454.
- Rehearsal buffer target: 1816 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-20:2719.
- Checkpoint marker: edge_dispatch_2719.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 21: edge-dispatch stage 21

The edge-dispatch stage 21 for MS-027 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 2720. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4471.
- Rehearsal buffer target: 1847 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-21:2720.
- Checkpoint marker: edge_dispatch_2720.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 22: edge-dispatch stage 22

The edge-dispatch stage 22 for MS-027 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 2721. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4488.
- Rehearsal buffer target: 1878 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-22:2721.
- Checkpoint marker: edge_dispatch_2721.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 23: edge-dispatch stage 23

The edge-dispatch stage 23 for MS-027 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 2722. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4505.
- Rehearsal buffer target: 1909 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-23:2722.
- Checkpoint marker: edge_dispatch_2722.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 24: edge-dispatch stage 24

The edge-dispatch stage 24 for MS-027 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 2723. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4522.
- Rehearsal buffer target: 1940 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-24:2723.
- Checkpoint marker: edge_dispatch_2723.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 25: edge-dispatch stage 25

The edge-dispatch stage 25 for MS-027 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 2724. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4539.
- Rehearsal buffer target: 1971 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-25:2724.
- Checkpoint marker: edge_dispatch_2724.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 26: edge-dispatch stage 26

The edge-dispatch stage 26 for MS-027 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 2725. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4556.
- Rehearsal buffer target: 2002 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-26:2725.
- Checkpoint marker: edge_dispatch_2725.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 27: edge-dispatch stage 27

The edge-dispatch stage 27 for MS-027 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 2726. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4573.
- Rehearsal buffer target: 2033 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-27:2726.
- Checkpoint marker: edge_dispatch_2726.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 28: edge-dispatch stage 28

The edge-dispatch stage 28 for MS-027 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 2727. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4590.
- Rehearsal buffer target: 2064 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-28:2727.
- Checkpoint marker: edge_dispatch_2727.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 29: edge-dispatch stage 29

The edge-dispatch stage 29 for MS-027 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 2728. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4607.
- Rehearsal buffer target: 2095 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-29:2728.
- Checkpoint marker: edge_dispatch_2728.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 30: edge-dispatch stage 30

The edge-dispatch stage 30 for MS-027 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 2729. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4624.
- Rehearsal buffer target: 2126 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-30:2729.
- Checkpoint marker: edge_dispatch_2729.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 31: edge-dispatch stage 31

The edge-dispatch stage 31 for MS-027 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 2730. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4641.
- Rehearsal buffer target: 2157 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-31:2730.
- Checkpoint marker: edge_dispatch_2730.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 32: edge-dispatch stage 32

The edge-dispatch stage 32 for MS-027 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 2731. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4658.
- Rehearsal buffer target: 2188 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-32:2731.
- Checkpoint marker: edge_dispatch_2731.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 33: edge-dispatch stage 33

The edge-dispatch stage 33 for MS-027 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 2732. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4675.
- Rehearsal buffer target: 2219 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-33:2732.
- Checkpoint marker: edge_dispatch_2732.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 34: edge-dispatch stage 34

The edge-dispatch stage 34 for MS-027 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 2733. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4692.
- Rehearsal buffer target: 2250 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-34:2733.
- Checkpoint marker: edge_dispatch_2733.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 35: edge-dispatch stage 35

The edge-dispatch stage 35 for MS-027 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 2734. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4709.
- Rehearsal buffer target: 2281 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-35:2734.
- Checkpoint marker: edge_dispatch_2734.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 36: edge-dispatch stage 36

The edge-dispatch stage 36 for MS-027 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 2735. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4726.
- Rehearsal buffer target: 2312 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-36:2735.
- Checkpoint marker: edge_dispatch_2735.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 37: edge-dispatch stage 37

The edge-dispatch stage 37 for MS-027 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 2736. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4743.
- Rehearsal buffer target: 2343 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-37:2736.
- Checkpoint marker: edge_dispatch_2736.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 38: edge-dispatch stage 38

The edge-dispatch stage 38 for MS-027 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 2737. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4760.
- Rehearsal buffer target: 2374 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-38:2737.
- Checkpoint marker: edge_dispatch_2737.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 39: edge-dispatch stage 39

The edge-dispatch stage 39 for MS-027 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 2738. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4777.
- Rehearsal buffer target: 2405 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-39:2738.
- Checkpoint marker: edge_dispatch_2738.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 40: edge-dispatch stage 40

The edge-dispatch stage 40 for MS-027 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 2739. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4794.
- Rehearsal buffer target: 2436 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-40:2739.
- Checkpoint marker: edge_dispatch_2739.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 41: edge-dispatch stage 41

The edge-dispatch stage 41 for MS-027 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 2740. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4111.
- Rehearsal buffer target: 2467 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-41:2740.
- Checkpoint marker: edge_dispatch_2740.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 42: edge-dispatch stage 42

The edge-dispatch stage 42 for MS-027 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 2741. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4128.
- Rehearsal buffer target: 2498 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-42:2741.
- Checkpoint marker: edge_dispatch_2741.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 43: edge-dispatch stage 43

The edge-dispatch stage 43 for MS-027 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 2742. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4145.
- Rehearsal buffer target: 2529 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-43:2742.
- Checkpoint marker: edge_dispatch_2742.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.

## Detail 44: edge-dispatch stage 44

The edge-dispatch stage 44 for MS-027 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 2743. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-027 test double: 4162.
- Rehearsal buffer target: 2560 bytes; this is not a production limit.
- Retry ledger key: MS-027:stage-44:2743.
- Checkpoint marker: edge_dispatch_2743.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-027.
