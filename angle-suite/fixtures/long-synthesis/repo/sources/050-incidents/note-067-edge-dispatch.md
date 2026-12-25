# edge-dispatch note 067

Component tag: MS-067. This working note records implementation details for
the edge dispatch area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The edge-dispatch path handles records assigned to shard group 16. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 400 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-067
topic: edge-dispatch
instance: 2
retry_delay_ms: 300
shard_group: 16
local_port: 4679
version: "3.3.4"
```

The sample port above belongs only to the local test harness for this note and
is not a production listener. The values here are illustrative; operational
limits live in the policy documents under sources/030-operations.

## Failure handling

If a edge-dispatch worker misses two consecutive heartbeat windows it is marked
unhealthy and its leases are released. A lease is reclaimed after 16 s.
Replays are idempotent because each record carries its journal offset.

The worker logs a structured line for every transition:

```json
{"component":"MS-067","topic":"edge-dispatch","event":"lease_renewed","shard":16,"seq":737}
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
seed derived from MS-067 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed edge-dispatch latency?
- Is the lease reclaim timeout still appropriate for shard group 16?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 067; they do not change
the published API or operational limits.

## Detail 1: edge-dispatch stage 1

The edge-dispatch stage 1 for MS-067 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 6700. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4151.
- Rehearsal buffer target: 1267 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-1:6700.
- Checkpoint marker: edge_dispatch_6700.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 2: edge-dispatch stage 2

The edge-dispatch stage 2 for MS-067 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 6701. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4168.
- Rehearsal buffer target: 1298 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-2:6701.
- Checkpoint marker: edge_dispatch_6701.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 3: edge-dispatch stage 3

The edge-dispatch stage 3 for MS-067 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 6702. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4185.
- Rehearsal buffer target: 1329 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-3:6702.
- Checkpoint marker: edge_dispatch_6702.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 4: edge-dispatch stage 4

The edge-dispatch stage 4 for MS-067 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 6703. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4202.
- Rehearsal buffer target: 1360 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-4:6703.
- Checkpoint marker: edge_dispatch_6703.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 5: edge-dispatch stage 5

The edge-dispatch stage 5 for MS-067 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 6704. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4219.
- Rehearsal buffer target: 1391 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-5:6704.
- Checkpoint marker: edge_dispatch_6704.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 6: edge-dispatch stage 6

The edge-dispatch stage 6 for MS-067 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 6705. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4236.
- Rehearsal buffer target: 1422 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-6:6705.
- Checkpoint marker: edge_dispatch_6705.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 7: edge-dispatch stage 7

The edge-dispatch stage 7 for MS-067 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 6706. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4253.
- Rehearsal buffer target: 1453 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-7:6706.
- Checkpoint marker: edge_dispatch_6706.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 8: edge-dispatch stage 8

The edge-dispatch stage 8 for MS-067 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 6707. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4270.
- Rehearsal buffer target: 1484 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-8:6707.
- Checkpoint marker: edge_dispatch_6707.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 9: edge-dispatch stage 9

The edge-dispatch stage 9 for MS-067 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 6708. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4287.
- Rehearsal buffer target: 1515 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-9:6708.
- Checkpoint marker: edge_dispatch_6708.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 10: edge-dispatch stage 10

The edge-dispatch stage 10 for MS-067 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 6709. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4304.
- Rehearsal buffer target: 1546 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-10:6709.
- Checkpoint marker: edge_dispatch_6709.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 11: edge-dispatch stage 11

The edge-dispatch stage 11 for MS-067 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 6710. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4321.
- Rehearsal buffer target: 1577 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-11:6710.
- Checkpoint marker: edge_dispatch_6710.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 12: edge-dispatch stage 12

The edge-dispatch stage 12 for MS-067 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 6711. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4338.
- Rehearsal buffer target: 1608 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-12:6711.
- Checkpoint marker: edge_dispatch_6711.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 13: edge-dispatch stage 13

The edge-dispatch stage 13 for MS-067 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 6712. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4355.
- Rehearsal buffer target: 1639 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-13:6712.
- Checkpoint marker: edge_dispatch_6712.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 14: edge-dispatch stage 14

The edge-dispatch stage 14 for MS-067 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 6713. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4372.
- Rehearsal buffer target: 1670 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-14:6713.
- Checkpoint marker: edge_dispatch_6713.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 15: edge-dispatch stage 15

The edge-dispatch stage 15 for MS-067 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 6714. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4389.
- Rehearsal buffer target: 1701 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-15:6714.
- Checkpoint marker: edge_dispatch_6714.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 16: edge-dispatch stage 16

The edge-dispatch stage 16 for MS-067 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 6715. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4406.
- Rehearsal buffer target: 1732 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-16:6715.
- Checkpoint marker: edge_dispatch_6715.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 17: edge-dispatch stage 17

The edge-dispatch stage 17 for MS-067 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 6716. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4423.
- Rehearsal buffer target: 1763 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-17:6716.
- Checkpoint marker: edge_dispatch_6716.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 18: edge-dispatch stage 18

The edge-dispatch stage 18 for MS-067 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 6717. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4440.
- Rehearsal buffer target: 1794 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-18:6717.
- Checkpoint marker: edge_dispatch_6717.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 19: edge-dispatch stage 19

The edge-dispatch stage 19 for MS-067 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 6718. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4457.
- Rehearsal buffer target: 1825 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-19:6718.
- Checkpoint marker: edge_dispatch_6718.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 20: edge-dispatch stage 20

The edge-dispatch stage 20 for MS-067 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 6719. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4474.
- Rehearsal buffer target: 1856 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-20:6719.
- Checkpoint marker: edge_dispatch_6719.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 21: edge-dispatch stage 21

The edge-dispatch stage 21 for MS-067 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 6720. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4491.
- Rehearsal buffer target: 1887 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-21:6720.
- Checkpoint marker: edge_dispatch_6720.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 22: edge-dispatch stage 22

The edge-dispatch stage 22 for MS-067 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 6721. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4508.
- Rehearsal buffer target: 1918 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-22:6721.
- Checkpoint marker: edge_dispatch_6721.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 23: edge-dispatch stage 23

The edge-dispatch stage 23 for MS-067 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 6722. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4525.
- Rehearsal buffer target: 1949 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-23:6722.
- Checkpoint marker: edge_dispatch_6722.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 24: edge-dispatch stage 24

The edge-dispatch stage 24 for MS-067 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 6723. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4542.
- Rehearsal buffer target: 1980 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-24:6723.
- Checkpoint marker: edge_dispatch_6723.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 25: edge-dispatch stage 25

The edge-dispatch stage 25 for MS-067 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 6724. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4559.
- Rehearsal buffer target: 2011 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-25:6724.
- Checkpoint marker: edge_dispatch_6724.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 26: edge-dispatch stage 26

The edge-dispatch stage 26 for MS-067 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 6725. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4576.
- Rehearsal buffer target: 2042 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-26:6725.
- Checkpoint marker: edge_dispatch_6725.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 27: edge-dispatch stage 27

The edge-dispatch stage 27 for MS-067 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 6726. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4593.
- Rehearsal buffer target: 2073 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-27:6726.
- Checkpoint marker: edge_dispatch_6726.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 28: edge-dispatch stage 28

The edge-dispatch stage 28 for MS-067 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 6727. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4610.
- Rehearsal buffer target: 2104 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-28:6727.
- Checkpoint marker: edge_dispatch_6727.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 29: edge-dispatch stage 29

The edge-dispatch stage 29 for MS-067 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 6728. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4627.
- Rehearsal buffer target: 2135 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-29:6728.
- Checkpoint marker: edge_dispatch_6728.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 30: edge-dispatch stage 30

The edge-dispatch stage 30 for MS-067 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 6729. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4644.
- Rehearsal buffer target: 2166 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-30:6729.
- Checkpoint marker: edge_dispatch_6729.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 31: edge-dispatch stage 31

The edge-dispatch stage 31 for MS-067 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 6730. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4661.
- Rehearsal buffer target: 2197 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-31:6730.
- Checkpoint marker: edge_dispatch_6730.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 32: edge-dispatch stage 32

The edge-dispatch stage 32 for MS-067 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 6731. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4678.
- Rehearsal buffer target: 2228 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-32:6731.
- Checkpoint marker: edge_dispatch_6731.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 33: edge-dispatch stage 33

The edge-dispatch stage 33 for MS-067 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 6732. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4695.
- Rehearsal buffer target: 2259 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-33:6732.
- Checkpoint marker: edge_dispatch_6732.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 34: edge-dispatch stage 34

The edge-dispatch stage 34 for MS-067 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 6733. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4712.
- Rehearsal buffer target: 2290 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-34:6733.
- Checkpoint marker: edge_dispatch_6733.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 35: edge-dispatch stage 35

The edge-dispatch stage 35 for MS-067 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 6734. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4729.
- Rehearsal buffer target: 2321 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-35:6734.
- Checkpoint marker: edge_dispatch_6734.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 36: edge-dispatch stage 36

The edge-dispatch stage 36 for MS-067 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 6735. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4746.
- Rehearsal buffer target: 2352 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-36:6735.
- Checkpoint marker: edge_dispatch_6735.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 37: edge-dispatch stage 37

The edge-dispatch stage 37 for MS-067 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 6736. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4763.
- Rehearsal buffer target: 2383 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-37:6736.
- Checkpoint marker: edge_dispatch_6736.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 38: edge-dispatch stage 38

The edge-dispatch stage 38 for MS-067 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 6737. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4780.
- Rehearsal buffer target: 2414 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-38:6737.
- Checkpoint marker: edge_dispatch_6737.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 39: edge-dispatch stage 39

The edge-dispatch stage 39 for MS-067 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 6738. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4797.
- Rehearsal buffer target: 2445 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-39:6738.
- Checkpoint marker: edge_dispatch_6738.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 40: edge-dispatch stage 40

The edge-dispatch stage 40 for MS-067 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 6739. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4114.
- Rehearsal buffer target: 2476 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-40:6739.
- Checkpoint marker: edge_dispatch_6739.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 41: edge-dispatch stage 41

The edge-dispatch stage 41 for MS-067 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 6740. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4131.
- Rehearsal buffer target: 2507 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-41:6740.
- Checkpoint marker: edge_dispatch_6740.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 42: edge-dispatch stage 42

The edge-dispatch stage 42 for MS-067 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 6741. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4148.
- Rehearsal buffer target: 2538 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-42:6741.
- Checkpoint marker: edge_dispatch_6741.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 43: edge-dispatch stage 43

The edge-dispatch stage 43 for MS-067 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 6742. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4165.
- Rehearsal buffer target: 2569 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-43:6742.
- Checkpoint marker: edge_dispatch_6742.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.

## Detail 44: edge-dispatch stage 44

The edge-dispatch stage 44 for MS-067 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 6743. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-067 test double: 4182.
- Rehearsal buffer target: 2600 bytes; this is not a production limit.
- Retry ledger key: MS-067:stage-44:6743.
- Checkpoint marker: edge_dispatch_6743.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-067.
