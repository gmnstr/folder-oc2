# edge-dispatch note 075

Component tag: MS-075. This working note records implementation details for
the edge dispatch area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The edge-dispatch path handles records assigned to shard group 7. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 450 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-075
topic: edge-dispatch
instance: 0
retry_delay_ms: 250
shard_group: 7
local_port: 4075
version: "3.3.3"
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
{"component":"MS-075","topic":"edge-dispatch","event":"lease_renewed","shard":7,"seq":825}
```

## Validation rules

1. Reject records with an empty key or a key longer than 512 bytes.
2. Reject records whose serialized value exceeds 4096 bytes in the test encoder.
3. Compute the CRC before enqueuing; recompute after dequeue.
4. Never trust a cursor that moves backwards within the same session.

## Testing notes

The edge-dispatch test fixture creates 8 synthetic records and checks
that cursor movement is strictly monotonic. Test names include
`edge-dispatch.lease-renewal` and `edge-dispatch.replay`. The fixture runs with a fixed
seed derived from MS-075 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed edge-dispatch latency?
- Is the lease reclaim timeout still appropriate for shard group 7?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 075; they do not change
the published API or operational limits.

## Detail 1: edge-dispatch stage 1

The edge-dispatch stage 1 for MS-075 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 7500. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4575.
- Rehearsal buffer target: 1275 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-1:7500.
- Checkpoint marker: edge_dispatch_7500.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 2: edge-dispatch stage 2

The edge-dispatch stage 2 for MS-075 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 7501. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4592.
- Rehearsal buffer target: 1306 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-2:7501.
- Checkpoint marker: edge_dispatch_7501.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 3: edge-dispatch stage 3

The edge-dispatch stage 3 for MS-075 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 7502. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4609.
- Rehearsal buffer target: 1337 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-3:7502.
- Checkpoint marker: edge_dispatch_7502.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 4: edge-dispatch stage 4

The edge-dispatch stage 4 for MS-075 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 7503. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4626.
- Rehearsal buffer target: 1368 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-4:7503.
- Checkpoint marker: edge_dispatch_7503.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 5: edge-dispatch stage 5

The edge-dispatch stage 5 for MS-075 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 7504. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4643.
- Rehearsal buffer target: 1399 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-5:7504.
- Checkpoint marker: edge_dispatch_7504.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 6: edge-dispatch stage 6

The edge-dispatch stage 6 for MS-075 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 7505. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4660.
- Rehearsal buffer target: 1430 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-6:7505.
- Checkpoint marker: edge_dispatch_7505.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 7: edge-dispatch stage 7

The edge-dispatch stage 7 for MS-075 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 7506. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4677.
- Rehearsal buffer target: 1461 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-7:7506.
- Checkpoint marker: edge_dispatch_7506.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 8: edge-dispatch stage 8

The edge-dispatch stage 8 for MS-075 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 7507. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4694.
- Rehearsal buffer target: 1492 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-8:7507.
- Checkpoint marker: edge_dispatch_7507.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 9: edge-dispatch stage 9

The edge-dispatch stage 9 for MS-075 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 7508. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4711.
- Rehearsal buffer target: 1523 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-9:7508.
- Checkpoint marker: edge_dispatch_7508.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 10: edge-dispatch stage 10

The edge-dispatch stage 10 for MS-075 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 7509. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4728.
- Rehearsal buffer target: 1554 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-10:7509.
- Checkpoint marker: edge_dispatch_7509.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 11: edge-dispatch stage 11

The edge-dispatch stage 11 for MS-075 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 7510. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4745.
- Rehearsal buffer target: 1585 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-11:7510.
- Checkpoint marker: edge_dispatch_7510.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 12: edge-dispatch stage 12

The edge-dispatch stage 12 for MS-075 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 7511. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4762.
- Rehearsal buffer target: 1616 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-12:7511.
- Checkpoint marker: edge_dispatch_7511.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 13: edge-dispatch stage 13

The edge-dispatch stage 13 for MS-075 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 7512. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4779.
- Rehearsal buffer target: 1647 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-13:7512.
- Checkpoint marker: edge_dispatch_7512.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 14: edge-dispatch stage 14

The edge-dispatch stage 14 for MS-075 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 7513. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4796.
- Rehearsal buffer target: 1678 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-14:7513.
- Checkpoint marker: edge_dispatch_7513.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 15: edge-dispatch stage 15

The edge-dispatch stage 15 for MS-075 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 7514. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4113.
- Rehearsal buffer target: 1709 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-15:7514.
- Checkpoint marker: edge_dispatch_7514.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 16: edge-dispatch stage 16

The edge-dispatch stage 16 for MS-075 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 7515. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4130.
- Rehearsal buffer target: 1740 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-16:7515.
- Checkpoint marker: edge_dispatch_7515.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 17: edge-dispatch stage 17

The edge-dispatch stage 17 for MS-075 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 7516. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4147.
- Rehearsal buffer target: 1771 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-17:7516.
- Checkpoint marker: edge_dispatch_7516.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 18: edge-dispatch stage 18

The edge-dispatch stage 18 for MS-075 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 7517. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4164.
- Rehearsal buffer target: 1802 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-18:7517.
- Checkpoint marker: edge_dispatch_7517.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 19: edge-dispatch stage 19

The edge-dispatch stage 19 for MS-075 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 7518. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4181.
- Rehearsal buffer target: 1833 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-19:7518.
- Checkpoint marker: edge_dispatch_7518.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 20: edge-dispatch stage 20

The edge-dispatch stage 20 for MS-075 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 7519. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4198.
- Rehearsal buffer target: 1864 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-20:7519.
- Checkpoint marker: edge_dispatch_7519.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 21: edge-dispatch stage 21

The edge-dispatch stage 21 for MS-075 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 7520. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4215.
- Rehearsal buffer target: 1895 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-21:7520.
- Checkpoint marker: edge_dispatch_7520.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 22: edge-dispatch stage 22

The edge-dispatch stage 22 for MS-075 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 7521. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4232.
- Rehearsal buffer target: 1926 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-22:7521.
- Checkpoint marker: edge_dispatch_7521.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 23: edge-dispatch stage 23

The edge-dispatch stage 23 for MS-075 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 7522. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4249.
- Rehearsal buffer target: 1957 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-23:7522.
- Checkpoint marker: edge_dispatch_7522.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 24: edge-dispatch stage 24

The edge-dispatch stage 24 for MS-075 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 7523. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4266.
- Rehearsal buffer target: 1988 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-24:7523.
- Checkpoint marker: edge_dispatch_7523.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 25: edge-dispatch stage 25

The edge-dispatch stage 25 for MS-075 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 7524. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4283.
- Rehearsal buffer target: 2019 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-25:7524.
- Checkpoint marker: edge_dispatch_7524.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 26: edge-dispatch stage 26

The edge-dispatch stage 26 for MS-075 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 7525. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4300.
- Rehearsal buffer target: 2050 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-26:7525.
- Checkpoint marker: edge_dispatch_7525.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 27: edge-dispatch stage 27

The edge-dispatch stage 27 for MS-075 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 7526. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4317.
- Rehearsal buffer target: 2081 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-27:7526.
- Checkpoint marker: edge_dispatch_7526.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 28: edge-dispatch stage 28

The edge-dispatch stage 28 for MS-075 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 7527. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4334.
- Rehearsal buffer target: 2112 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-28:7527.
- Checkpoint marker: edge_dispatch_7527.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 29: edge-dispatch stage 29

The edge-dispatch stage 29 for MS-075 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 7528. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4351.
- Rehearsal buffer target: 2143 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-29:7528.
- Checkpoint marker: edge_dispatch_7528.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 30: edge-dispatch stage 30

The edge-dispatch stage 30 for MS-075 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 7529. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4368.
- Rehearsal buffer target: 2174 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-30:7529.
- Checkpoint marker: edge_dispatch_7529.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 31: edge-dispatch stage 31

The edge-dispatch stage 31 for MS-075 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 7530. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4385.
- Rehearsal buffer target: 2205 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-31:7530.
- Checkpoint marker: edge_dispatch_7530.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 32: edge-dispatch stage 32

The edge-dispatch stage 32 for MS-075 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 7531. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4402.
- Rehearsal buffer target: 2236 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-32:7531.
- Checkpoint marker: edge_dispatch_7531.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 33: edge-dispatch stage 33

The edge-dispatch stage 33 for MS-075 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 7532. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4419.
- Rehearsal buffer target: 2267 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-33:7532.
- Checkpoint marker: edge_dispatch_7532.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 34: edge-dispatch stage 34

The edge-dispatch stage 34 for MS-075 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 7533. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4436.
- Rehearsal buffer target: 2298 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-34:7533.
- Checkpoint marker: edge_dispatch_7533.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 35: edge-dispatch stage 35

The edge-dispatch stage 35 for MS-075 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 7534. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4453.
- Rehearsal buffer target: 2329 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-35:7534.
- Checkpoint marker: edge_dispatch_7534.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 36: edge-dispatch stage 36

The edge-dispatch stage 36 for MS-075 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 7535. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4470.
- Rehearsal buffer target: 2360 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-36:7535.
- Checkpoint marker: edge_dispatch_7535.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 37: edge-dispatch stage 37

The edge-dispatch stage 37 for MS-075 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 7536. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4487.
- Rehearsal buffer target: 2391 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-37:7536.
- Checkpoint marker: edge_dispatch_7536.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 38: edge-dispatch stage 38

The edge-dispatch stage 38 for MS-075 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 7537. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4504.
- Rehearsal buffer target: 2422 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-38:7537.
- Checkpoint marker: edge_dispatch_7537.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 39: edge-dispatch stage 39

The edge-dispatch stage 39 for MS-075 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 7538. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4521.
- Rehearsal buffer target: 2453 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-39:7538.
- Checkpoint marker: edge_dispatch_7538.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 40: edge-dispatch stage 40

The edge-dispatch stage 40 for MS-075 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 7539. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4538.
- Rehearsal buffer target: 2484 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-40:7539.
- Checkpoint marker: edge_dispatch_7539.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 41: edge-dispatch stage 41

The edge-dispatch stage 41 for MS-075 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 7540. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4555.
- Rehearsal buffer target: 2515 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-41:7540.
- Checkpoint marker: edge_dispatch_7540.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 42: edge-dispatch stage 42

The edge-dispatch stage 42 for MS-075 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 7541. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4572.
- Rehearsal buffer target: 2546 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-42:7541.
- Checkpoint marker: edge_dispatch_7541.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 43: edge-dispatch stage 43

The edge-dispatch stage 43 for MS-075 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 7542. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4589.
- Rehearsal buffer target: 2577 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-43:7542.
- Checkpoint marker: edge_dispatch_7542.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.

## Detail 44: edge-dispatch stage 44

The edge-dispatch stage 44 for MS-075 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 7543. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-075 test double: 4606.
- Rehearsal buffer target: 2608 bytes; this is not a production limit.
- Retry ledger key: MS-075:stage-44:7543.
- Checkpoint marker: edge_dispatch_7543.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-075.
