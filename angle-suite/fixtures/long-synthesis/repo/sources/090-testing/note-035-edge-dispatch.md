# edge-dispatch note 035

Component tag: MS-035. This working note records implementation details for
the edge dispatch area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The edge-dispatch path handles records assigned to shard group 1. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 200 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-035
topic: edge-dispatch
instance: 0
retry_delay_ms: 500
shard_group: 1
local_port: 4395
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
{"component":"MS-035","topic":"edge-dispatch","event":"lease_renewed","shard":1,"seq":385}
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
seed derived from MS-035 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed edge-dispatch latency?
- Is the lease reclaim timeout still appropriate for shard group 1?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 035; they do not change
the published API or operational limits.

## Detail 1: edge-dispatch stage 1

The edge-dispatch stage 1 for MS-035 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 3500. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4555.
- Rehearsal buffer target: 1235 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-1:3500.
- Checkpoint marker: edge_dispatch_3500.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 2: edge-dispatch stage 2

The edge-dispatch stage 2 for MS-035 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 3501. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4572.
- Rehearsal buffer target: 1266 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-2:3501.
- Checkpoint marker: edge_dispatch_3501.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 3: edge-dispatch stage 3

The edge-dispatch stage 3 for MS-035 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 3502. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4589.
- Rehearsal buffer target: 1297 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-3:3502.
- Checkpoint marker: edge_dispatch_3502.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 4: edge-dispatch stage 4

The edge-dispatch stage 4 for MS-035 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 3503. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4606.
- Rehearsal buffer target: 1328 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-4:3503.
- Checkpoint marker: edge_dispatch_3503.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 5: edge-dispatch stage 5

The edge-dispatch stage 5 for MS-035 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 3504. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4623.
- Rehearsal buffer target: 1359 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-5:3504.
- Checkpoint marker: edge_dispatch_3504.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 6: edge-dispatch stage 6

The edge-dispatch stage 6 for MS-035 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 3505. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4640.
- Rehearsal buffer target: 1390 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-6:3505.
- Checkpoint marker: edge_dispatch_3505.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 7: edge-dispatch stage 7

The edge-dispatch stage 7 for MS-035 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 3506. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4657.
- Rehearsal buffer target: 1421 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-7:3506.
- Checkpoint marker: edge_dispatch_3506.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 8: edge-dispatch stage 8

The edge-dispatch stage 8 for MS-035 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 3507. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4674.
- Rehearsal buffer target: 1452 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-8:3507.
- Checkpoint marker: edge_dispatch_3507.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 9: edge-dispatch stage 9

The edge-dispatch stage 9 for MS-035 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 3508. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4691.
- Rehearsal buffer target: 1483 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-9:3508.
- Checkpoint marker: edge_dispatch_3508.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 10: edge-dispatch stage 10

The edge-dispatch stage 10 for MS-035 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 3509. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4708.
- Rehearsal buffer target: 1514 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-10:3509.
- Checkpoint marker: edge_dispatch_3509.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 11: edge-dispatch stage 11

The edge-dispatch stage 11 for MS-035 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 3510. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4725.
- Rehearsal buffer target: 1545 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-11:3510.
- Checkpoint marker: edge_dispatch_3510.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 12: edge-dispatch stage 12

The edge-dispatch stage 12 for MS-035 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 3511. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4742.
- Rehearsal buffer target: 1576 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-12:3511.
- Checkpoint marker: edge_dispatch_3511.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 13: edge-dispatch stage 13

The edge-dispatch stage 13 for MS-035 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 3512. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4759.
- Rehearsal buffer target: 1607 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-13:3512.
- Checkpoint marker: edge_dispatch_3512.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 14: edge-dispatch stage 14

The edge-dispatch stage 14 for MS-035 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 3513. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4776.
- Rehearsal buffer target: 1638 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-14:3513.
- Checkpoint marker: edge_dispatch_3513.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 15: edge-dispatch stage 15

The edge-dispatch stage 15 for MS-035 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 3514. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4793.
- Rehearsal buffer target: 1669 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-15:3514.
- Checkpoint marker: edge_dispatch_3514.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 16: edge-dispatch stage 16

The edge-dispatch stage 16 for MS-035 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 3515. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4110.
- Rehearsal buffer target: 1700 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-16:3515.
- Checkpoint marker: edge_dispatch_3515.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 17: edge-dispatch stage 17

The edge-dispatch stage 17 for MS-035 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 3516. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4127.
- Rehearsal buffer target: 1731 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-17:3516.
- Checkpoint marker: edge_dispatch_3516.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 18: edge-dispatch stage 18

The edge-dispatch stage 18 for MS-035 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 3517. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4144.
- Rehearsal buffer target: 1762 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-18:3517.
- Checkpoint marker: edge_dispatch_3517.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 19: edge-dispatch stage 19

The edge-dispatch stage 19 for MS-035 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 3518. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4161.
- Rehearsal buffer target: 1793 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-19:3518.
- Checkpoint marker: edge_dispatch_3518.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 20: edge-dispatch stage 20

The edge-dispatch stage 20 for MS-035 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 3519. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4178.
- Rehearsal buffer target: 1824 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-20:3519.
- Checkpoint marker: edge_dispatch_3519.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 21: edge-dispatch stage 21

The edge-dispatch stage 21 for MS-035 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 3520. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4195.
- Rehearsal buffer target: 1855 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-21:3520.
- Checkpoint marker: edge_dispatch_3520.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 22: edge-dispatch stage 22

The edge-dispatch stage 22 for MS-035 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 3521. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4212.
- Rehearsal buffer target: 1886 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-22:3521.
- Checkpoint marker: edge_dispatch_3521.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 23: edge-dispatch stage 23

The edge-dispatch stage 23 for MS-035 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 3522. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4229.
- Rehearsal buffer target: 1917 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-23:3522.
- Checkpoint marker: edge_dispatch_3522.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 24: edge-dispatch stage 24

The edge-dispatch stage 24 for MS-035 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 3523. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4246.
- Rehearsal buffer target: 1948 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-24:3523.
- Checkpoint marker: edge_dispatch_3523.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 25: edge-dispatch stage 25

The edge-dispatch stage 25 for MS-035 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 3524. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4263.
- Rehearsal buffer target: 1979 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-25:3524.
- Checkpoint marker: edge_dispatch_3524.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 26: edge-dispatch stage 26

The edge-dispatch stage 26 for MS-035 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 3525. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4280.
- Rehearsal buffer target: 2010 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-26:3525.
- Checkpoint marker: edge_dispatch_3525.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 27: edge-dispatch stage 27

The edge-dispatch stage 27 for MS-035 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 3526. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4297.
- Rehearsal buffer target: 2041 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-27:3526.
- Checkpoint marker: edge_dispatch_3526.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 28: edge-dispatch stage 28

The edge-dispatch stage 28 for MS-035 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 3527. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4314.
- Rehearsal buffer target: 2072 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-28:3527.
- Checkpoint marker: edge_dispatch_3527.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 29: edge-dispatch stage 29

The edge-dispatch stage 29 for MS-035 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 3528. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4331.
- Rehearsal buffer target: 2103 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-29:3528.
- Checkpoint marker: edge_dispatch_3528.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 30: edge-dispatch stage 30

The edge-dispatch stage 30 for MS-035 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 3529. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4348.
- Rehearsal buffer target: 2134 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-30:3529.
- Checkpoint marker: edge_dispatch_3529.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 31: edge-dispatch stage 31

The edge-dispatch stage 31 for MS-035 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 3530. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4365.
- Rehearsal buffer target: 2165 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-31:3530.
- Checkpoint marker: edge_dispatch_3530.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 32: edge-dispatch stage 32

The edge-dispatch stage 32 for MS-035 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 3531. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4382.
- Rehearsal buffer target: 2196 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-32:3531.
- Checkpoint marker: edge_dispatch_3531.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 33: edge-dispatch stage 33

The edge-dispatch stage 33 for MS-035 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 3532. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4399.
- Rehearsal buffer target: 2227 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-33:3532.
- Checkpoint marker: edge_dispatch_3532.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 34: edge-dispatch stage 34

The edge-dispatch stage 34 for MS-035 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 3533. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4416.
- Rehearsal buffer target: 2258 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-34:3533.
- Checkpoint marker: edge_dispatch_3533.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 35: edge-dispatch stage 35

The edge-dispatch stage 35 for MS-035 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 3534. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4433.
- Rehearsal buffer target: 2289 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-35:3534.
- Checkpoint marker: edge_dispatch_3534.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 36: edge-dispatch stage 36

The edge-dispatch stage 36 for MS-035 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 3535. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4450.
- Rehearsal buffer target: 2320 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-36:3535.
- Checkpoint marker: edge_dispatch_3535.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 37: edge-dispatch stage 37

The edge-dispatch stage 37 for MS-035 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 3536. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4467.
- Rehearsal buffer target: 2351 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-37:3536.
- Checkpoint marker: edge_dispatch_3536.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 38: edge-dispatch stage 38

The edge-dispatch stage 38 for MS-035 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 3537. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4484.
- Rehearsal buffer target: 2382 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-38:3537.
- Checkpoint marker: edge_dispatch_3537.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 39: edge-dispatch stage 39

The edge-dispatch stage 39 for MS-035 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 3538. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4501.
- Rehearsal buffer target: 2413 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-39:3538.
- Checkpoint marker: edge_dispatch_3538.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 40: edge-dispatch stage 40

The edge-dispatch stage 40 for MS-035 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 3539. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4518.
- Rehearsal buffer target: 2444 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-40:3539.
- Checkpoint marker: edge_dispatch_3539.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 41: edge-dispatch stage 41

The edge-dispatch stage 41 for MS-035 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 3540. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4535.
- Rehearsal buffer target: 2475 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-41:3540.
- Checkpoint marker: edge_dispatch_3540.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 42: edge-dispatch stage 42

The edge-dispatch stage 42 for MS-035 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 3541. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4552.
- Rehearsal buffer target: 2506 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-42:3541.
- Checkpoint marker: edge_dispatch_3541.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 43: edge-dispatch stage 43

The edge-dispatch stage 43 for MS-035 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 3542. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4569.
- Rehearsal buffer target: 2537 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-43:3542.
- Checkpoint marker: edge_dispatch_3542.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.

## Detail 44: edge-dispatch stage 44

The edge-dispatch stage 44 for MS-035 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 3543. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-035 test double: 4586.
- Rehearsal buffer target: 2568 bytes; this is not a production limit.
- Retry ledger key: MS-035:stage-44:3543.
- Checkpoint marker: edge_dispatch_3543.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-035.
