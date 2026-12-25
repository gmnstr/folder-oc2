# edge-dispatch note 115

Component tag: MS-115. This working note records implementation details for
the edge dispatch area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The edge-dispatch path handles records assigned to shard group 13. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 350 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-115
topic: edge-dispatch
instance: 0
retry_delay_ms: 450
shard_group: 13
local_port: 4655
version: "3.3.7"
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
{"component":"MS-115","topic":"edge-dispatch","event":"lease_renewed","shard":13,"seq":1265}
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
seed derived from MS-115 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed edge-dispatch latency?
- Is the lease reclaim timeout still appropriate for shard group 13?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 115; they do not change
the published API or operational limits.

## Detail 1: edge-dispatch stage 1

The edge-dispatch stage 1 for MS-115 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 11500. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4595.
- Rehearsal buffer target: 1315 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-1:11500.
- Checkpoint marker: edge_dispatch_11500.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 2: edge-dispatch stage 2

The edge-dispatch stage 2 for MS-115 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 11501. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4612.
- Rehearsal buffer target: 1346 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-2:11501.
- Checkpoint marker: edge_dispatch_11501.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 3: edge-dispatch stage 3

The edge-dispatch stage 3 for MS-115 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 11502. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4629.
- Rehearsal buffer target: 1377 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-3:11502.
- Checkpoint marker: edge_dispatch_11502.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 4: edge-dispatch stage 4

The edge-dispatch stage 4 for MS-115 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 11503. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4646.
- Rehearsal buffer target: 1408 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-4:11503.
- Checkpoint marker: edge_dispatch_11503.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 5: edge-dispatch stage 5

The edge-dispatch stage 5 for MS-115 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 11504. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4663.
- Rehearsal buffer target: 1439 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-5:11504.
- Checkpoint marker: edge_dispatch_11504.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 6: edge-dispatch stage 6

The edge-dispatch stage 6 for MS-115 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 11505. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4680.
- Rehearsal buffer target: 1470 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-6:11505.
- Checkpoint marker: edge_dispatch_11505.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 7: edge-dispatch stage 7

The edge-dispatch stage 7 for MS-115 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 11506. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4697.
- Rehearsal buffer target: 1501 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-7:11506.
- Checkpoint marker: edge_dispatch_11506.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 8: edge-dispatch stage 8

The edge-dispatch stage 8 for MS-115 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 11507. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4714.
- Rehearsal buffer target: 1532 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-8:11507.
- Checkpoint marker: edge_dispatch_11507.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 9: edge-dispatch stage 9

The edge-dispatch stage 9 for MS-115 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 11508. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4731.
- Rehearsal buffer target: 1563 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-9:11508.
- Checkpoint marker: edge_dispatch_11508.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 10: edge-dispatch stage 10

The edge-dispatch stage 10 for MS-115 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 11509. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4748.
- Rehearsal buffer target: 1594 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-10:11509.
- Checkpoint marker: edge_dispatch_11509.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 11: edge-dispatch stage 11

The edge-dispatch stage 11 for MS-115 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 11510. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4765.
- Rehearsal buffer target: 1625 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-11:11510.
- Checkpoint marker: edge_dispatch_11510.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 12: edge-dispatch stage 12

The edge-dispatch stage 12 for MS-115 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 11511. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4782.
- Rehearsal buffer target: 1656 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-12:11511.
- Checkpoint marker: edge_dispatch_11511.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 13: edge-dispatch stage 13

The edge-dispatch stage 13 for MS-115 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 11512. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4799.
- Rehearsal buffer target: 1687 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-13:11512.
- Checkpoint marker: edge_dispatch_11512.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 14: edge-dispatch stage 14

The edge-dispatch stage 14 for MS-115 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 11513. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4116.
- Rehearsal buffer target: 1718 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-14:11513.
- Checkpoint marker: edge_dispatch_11513.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 15: edge-dispatch stage 15

The edge-dispatch stage 15 for MS-115 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 11514. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4133.
- Rehearsal buffer target: 1749 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-15:11514.
- Checkpoint marker: edge_dispatch_11514.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 16: edge-dispatch stage 16

The edge-dispatch stage 16 for MS-115 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 11515. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4150.
- Rehearsal buffer target: 1780 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-16:11515.
- Checkpoint marker: edge_dispatch_11515.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 17: edge-dispatch stage 17

The edge-dispatch stage 17 for MS-115 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 11516. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4167.
- Rehearsal buffer target: 1811 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-17:11516.
- Checkpoint marker: edge_dispatch_11516.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 18: edge-dispatch stage 18

The edge-dispatch stage 18 for MS-115 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 11517. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4184.
- Rehearsal buffer target: 1842 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-18:11517.
- Checkpoint marker: edge_dispatch_11517.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 19: edge-dispatch stage 19

The edge-dispatch stage 19 for MS-115 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 11518. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4201.
- Rehearsal buffer target: 1873 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-19:11518.
- Checkpoint marker: edge_dispatch_11518.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 20: edge-dispatch stage 20

The edge-dispatch stage 20 for MS-115 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 11519. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4218.
- Rehearsal buffer target: 1904 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-20:11519.
- Checkpoint marker: edge_dispatch_11519.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 21: edge-dispatch stage 21

The edge-dispatch stage 21 for MS-115 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 11520. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4235.
- Rehearsal buffer target: 1935 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-21:11520.
- Checkpoint marker: edge_dispatch_11520.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 22: edge-dispatch stage 22

The edge-dispatch stage 22 for MS-115 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 11521. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4252.
- Rehearsal buffer target: 1966 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-22:11521.
- Checkpoint marker: edge_dispatch_11521.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 23: edge-dispatch stage 23

The edge-dispatch stage 23 for MS-115 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 11522. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4269.
- Rehearsal buffer target: 1997 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-23:11522.
- Checkpoint marker: edge_dispatch_11522.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 24: edge-dispatch stage 24

The edge-dispatch stage 24 for MS-115 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 11523. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4286.
- Rehearsal buffer target: 2028 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-24:11523.
- Checkpoint marker: edge_dispatch_11523.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 25: edge-dispatch stage 25

The edge-dispatch stage 25 for MS-115 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 11524. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4303.
- Rehearsal buffer target: 2059 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-25:11524.
- Checkpoint marker: edge_dispatch_11524.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 26: edge-dispatch stage 26

The edge-dispatch stage 26 for MS-115 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 11525. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4320.
- Rehearsal buffer target: 2090 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-26:11525.
- Checkpoint marker: edge_dispatch_11525.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 27: edge-dispatch stage 27

The edge-dispatch stage 27 for MS-115 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 11526. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4337.
- Rehearsal buffer target: 2121 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-27:11526.
- Checkpoint marker: edge_dispatch_11526.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 28: edge-dispatch stage 28

The edge-dispatch stage 28 for MS-115 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 11527. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4354.
- Rehearsal buffer target: 2152 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-28:11527.
- Checkpoint marker: edge_dispatch_11527.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 29: edge-dispatch stage 29

The edge-dispatch stage 29 for MS-115 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 11528. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4371.
- Rehearsal buffer target: 2183 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-29:11528.
- Checkpoint marker: edge_dispatch_11528.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 30: edge-dispatch stage 30

The edge-dispatch stage 30 for MS-115 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 11529. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4388.
- Rehearsal buffer target: 2214 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-30:11529.
- Checkpoint marker: edge_dispatch_11529.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 31: edge-dispatch stage 31

The edge-dispatch stage 31 for MS-115 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 11530. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4405.
- Rehearsal buffer target: 2245 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-31:11530.
- Checkpoint marker: edge_dispatch_11530.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 32: edge-dispatch stage 32

The edge-dispatch stage 32 for MS-115 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 11531. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4422.
- Rehearsal buffer target: 2276 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-32:11531.
- Checkpoint marker: edge_dispatch_11531.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 33: edge-dispatch stage 33

The edge-dispatch stage 33 for MS-115 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 11532. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4439.
- Rehearsal buffer target: 2307 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-33:11532.
- Checkpoint marker: edge_dispatch_11532.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 34: edge-dispatch stage 34

The edge-dispatch stage 34 for MS-115 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 11533. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4456.
- Rehearsal buffer target: 2338 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-34:11533.
- Checkpoint marker: edge_dispatch_11533.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 35: edge-dispatch stage 35

The edge-dispatch stage 35 for MS-115 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 11534. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4473.
- Rehearsal buffer target: 2369 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-35:11534.
- Checkpoint marker: edge_dispatch_11534.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 36: edge-dispatch stage 36

The edge-dispatch stage 36 for MS-115 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 11535. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4490.
- Rehearsal buffer target: 2400 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-36:11535.
- Checkpoint marker: edge_dispatch_11535.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 37: edge-dispatch stage 37

The edge-dispatch stage 37 for MS-115 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 11536. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4507.
- Rehearsal buffer target: 2431 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-37:11536.
- Checkpoint marker: edge_dispatch_11536.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 38: edge-dispatch stage 38

The edge-dispatch stage 38 for MS-115 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 11537. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4524.
- Rehearsal buffer target: 2462 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-38:11537.
- Checkpoint marker: edge_dispatch_11537.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 39: edge-dispatch stage 39

The edge-dispatch stage 39 for MS-115 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 11538. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4541.
- Rehearsal buffer target: 2493 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-39:11538.
- Checkpoint marker: edge_dispatch_11538.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 40: edge-dispatch stage 40

The edge-dispatch stage 40 for MS-115 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 11539. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4558.
- Rehearsal buffer target: 2524 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-40:11539.
- Checkpoint marker: edge_dispatch_11539.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 41: edge-dispatch stage 41

The edge-dispatch stage 41 for MS-115 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 11540. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4575.
- Rehearsal buffer target: 2555 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-41:11540.
- Checkpoint marker: edge_dispatch_11540.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 42: edge-dispatch stage 42

The edge-dispatch stage 42 for MS-115 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 11541. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4592.
- Rehearsal buffer target: 2586 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-42:11541.
- Checkpoint marker: edge_dispatch_11541.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 43: edge-dispatch stage 43

The edge-dispatch stage 43 for MS-115 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 11542. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4609.
- Rehearsal buffer target: 2617 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-43:11542.
- Checkpoint marker: edge_dispatch_11542.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.

## Detail 44: edge-dispatch stage 44

The edge-dispatch stage 44 for MS-115 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 11543. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-115 test double: 4626.
- Rehearsal buffer target: 2648 bytes; this is not a production limit.
- Retry ledger key: MS-115:stage-44:11543.
- Checkpoint marker: edge_dispatch_11543.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-115.
