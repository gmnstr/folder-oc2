# edge-dispatch note 083

Component tag: MS-083. This working note records implementation details for
the edge dispatch area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The edge-dispatch path handles records assigned to shard group 15. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 500 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-083
topic: edge-dispatch
instance: 3
retry_delay_ms: 200
shard_group: 15
local_port: 4371
version: "3.3.2"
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
{"component":"MS-083","topic":"edge-dispatch","event":"lease_renewed","shard":15,"seq":913}
```

## Validation rules

1. Reject records with an empty key or a key longer than 512 bytes.
2. Reject records whose serialized value exceeds 5632 bytes in the test encoder.
3. Compute the CRC before enqueuing; recompute after dequeue.
4. Never trust a cursor that moves backwards within the same session.

## Testing notes

The edge-dispatch test fixture creates 8 synthetic records and checks
that cursor movement is strictly monotonic. Test names include
`edge-dispatch.lease-renewal` and `edge-dispatch.replay`. The fixture runs with a fixed
seed derived from MS-083 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed edge-dispatch latency?
- Is the lease reclaim timeout still appropriate for shard group 15?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 083; they do not change
the published API or operational limits.

## Detail 1: edge-dispatch stage 1

The edge-dispatch stage 1 for MS-083 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 8300. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4299.
- Rehearsal buffer target: 1283 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-1:8300.
- Checkpoint marker: edge_dispatch_8300.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 2: edge-dispatch stage 2

The edge-dispatch stage 2 for MS-083 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 8301. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4316.
- Rehearsal buffer target: 1314 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-2:8301.
- Checkpoint marker: edge_dispatch_8301.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 3: edge-dispatch stage 3

The edge-dispatch stage 3 for MS-083 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 8302. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4333.
- Rehearsal buffer target: 1345 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-3:8302.
- Checkpoint marker: edge_dispatch_8302.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 4: edge-dispatch stage 4

The edge-dispatch stage 4 for MS-083 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 8303. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4350.
- Rehearsal buffer target: 1376 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-4:8303.
- Checkpoint marker: edge_dispatch_8303.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 5: edge-dispatch stage 5

The edge-dispatch stage 5 for MS-083 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 8304. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4367.
- Rehearsal buffer target: 1407 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-5:8304.
- Checkpoint marker: edge_dispatch_8304.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 6: edge-dispatch stage 6

The edge-dispatch stage 6 for MS-083 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 8305. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4384.
- Rehearsal buffer target: 1438 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-6:8305.
- Checkpoint marker: edge_dispatch_8305.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 7: edge-dispatch stage 7

The edge-dispatch stage 7 for MS-083 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 8306. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4401.
- Rehearsal buffer target: 1469 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-7:8306.
- Checkpoint marker: edge_dispatch_8306.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 8: edge-dispatch stage 8

The edge-dispatch stage 8 for MS-083 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 8307. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4418.
- Rehearsal buffer target: 1500 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-8:8307.
- Checkpoint marker: edge_dispatch_8307.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 9: edge-dispatch stage 9

The edge-dispatch stage 9 for MS-083 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 8308. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4435.
- Rehearsal buffer target: 1531 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-9:8308.
- Checkpoint marker: edge_dispatch_8308.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 10: edge-dispatch stage 10

The edge-dispatch stage 10 for MS-083 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 8309. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4452.
- Rehearsal buffer target: 1562 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-10:8309.
- Checkpoint marker: edge_dispatch_8309.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 11: edge-dispatch stage 11

The edge-dispatch stage 11 for MS-083 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 8310. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4469.
- Rehearsal buffer target: 1593 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-11:8310.
- Checkpoint marker: edge_dispatch_8310.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 12: edge-dispatch stage 12

The edge-dispatch stage 12 for MS-083 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 8311. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4486.
- Rehearsal buffer target: 1624 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-12:8311.
- Checkpoint marker: edge_dispatch_8311.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 13: edge-dispatch stage 13

The edge-dispatch stage 13 for MS-083 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 8312. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4503.
- Rehearsal buffer target: 1655 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-13:8312.
- Checkpoint marker: edge_dispatch_8312.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 14: edge-dispatch stage 14

The edge-dispatch stage 14 for MS-083 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 8313. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4520.
- Rehearsal buffer target: 1686 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-14:8313.
- Checkpoint marker: edge_dispatch_8313.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 15: edge-dispatch stage 15

The edge-dispatch stage 15 for MS-083 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 8314. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4537.
- Rehearsal buffer target: 1717 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-15:8314.
- Checkpoint marker: edge_dispatch_8314.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 16: edge-dispatch stage 16

The edge-dispatch stage 16 for MS-083 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 8315. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4554.
- Rehearsal buffer target: 1748 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-16:8315.
- Checkpoint marker: edge_dispatch_8315.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 17: edge-dispatch stage 17

The edge-dispatch stage 17 for MS-083 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 8316. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4571.
- Rehearsal buffer target: 1779 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-17:8316.
- Checkpoint marker: edge_dispatch_8316.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 18: edge-dispatch stage 18

The edge-dispatch stage 18 for MS-083 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 8317. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4588.
- Rehearsal buffer target: 1810 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-18:8317.
- Checkpoint marker: edge_dispatch_8317.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 19: edge-dispatch stage 19

The edge-dispatch stage 19 for MS-083 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 8318. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4605.
- Rehearsal buffer target: 1841 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-19:8318.
- Checkpoint marker: edge_dispatch_8318.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 20: edge-dispatch stage 20

The edge-dispatch stage 20 for MS-083 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 8319. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4622.
- Rehearsal buffer target: 1872 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-20:8319.
- Checkpoint marker: edge_dispatch_8319.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 21: edge-dispatch stage 21

The edge-dispatch stage 21 for MS-083 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 8320. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4639.
- Rehearsal buffer target: 1903 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-21:8320.
- Checkpoint marker: edge_dispatch_8320.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 22: edge-dispatch stage 22

The edge-dispatch stage 22 for MS-083 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 8321. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4656.
- Rehearsal buffer target: 1934 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-22:8321.
- Checkpoint marker: edge_dispatch_8321.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 23: edge-dispatch stage 23

The edge-dispatch stage 23 for MS-083 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 8322. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4673.
- Rehearsal buffer target: 1965 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-23:8322.
- Checkpoint marker: edge_dispatch_8322.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 24: edge-dispatch stage 24

The edge-dispatch stage 24 for MS-083 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 8323. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4690.
- Rehearsal buffer target: 1996 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-24:8323.
- Checkpoint marker: edge_dispatch_8323.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 25: edge-dispatch stage 25

The edge-dispatch stage 25 for MS-083 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 8324. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4707.
- Rehearsal buffer target: 2027 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-25:8324.
- Checkpoint marker: edge_dispatch_8324.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 26: edge-dispatch stage 26

The edge-dispatch stage 26 for MS-083 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 8325. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4724.
- Rehearsal buffer target: 2058 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-26:8325.
- Checkpoint marker: edge_dispatch_8325.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 27: edge-dispatch stage 27

The edge-dispatch stage 27 for MS-083 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 8326. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4741.
- Rehearsal buffer target: 2089 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-27:8326.
- Checkpoint marker: edge_dispatch_8326.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 28: edge-dispatch stage 28

The edge-dispatch stage 28 for MS-083 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 8327. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4758.
- Rehearsal buffer target: 2120 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-28:8327.
- Checkpoint marker: edge_dispatch_8327.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 29: edge-dispatch stage 29

The edge-dispatch stage 29 for MS-083 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 8328. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4775.
- Rehearsal buffer target: 2151 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-29:8328.
- Checkpoint marker: edge_dispatch_8328.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 30: edge-dispatch stage 30

The edge-dispatch stage 30 for MS-083 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 8329. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4792.
- Rehearsal buffer target: 2182 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-30:8329.
- Checkpoint marker: edge_dispatch_8329.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 31: edge-dispatch stage 31

The edge-dispatch stage 31 for MS-083 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 8330. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4109.
- Rehearsal buffer target: 2213 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-31:8330.
- Checkpoint marker: edge_dispatch_8330.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 32: edge-dispatch stage 32

The edge-dispatch stage 32 for MS-083 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 8331. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4126.
- Rehearsal buffer target: 2244 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-32:8331.
- Checkpoint marker: edge_dispatch_8331.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 33: edge-dispatch stage 33

The edge-dispatch stage 33 for MS-083 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 8332. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4143.
- Rehearsal buffer target: 2275 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-33:8332.
- Checkpoint marker: edge_dispatch_8332.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 34: edge-dispatch stage 34

The edge-dispatch stage 34 for MS-083 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 8333. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4160.
- Rehearsal buffer target: 2306 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-34:8333.
- Checkpoint marker: edge_dispatch_8333.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 35: edge-dispatch stage 35

The edge-dispatch stage 35 for MS-083 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 8334. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4177.
- Rehearsal buffer target: 2337 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-35:8334.
- Checkpoint marker: edge_dispatch_8334.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 36: edge-dispatch stage 36

The edge-dispatch stage 36 for MS-083 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 8335. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4194.
- Rehearsal buffer target: 2368 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-36:8335.
- Checkpoint marker: edge_dispatch_8335.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 37: edge-dispatch stage 37

The edge-dispatch stage 37 for MS-083 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 8336. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4211.
- Rehearsal buffer target: 2399 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-37:8336.
- Checkpoint marker: edge_dispatch_8336.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 38: edge-dispatch stage 38

The edge-dispatch stage 38 for MS-083 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 8337. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4228.
- Rehearsal buffer target: 2430 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-38:8337.
- Checkpoint marker: edge_dispatch_8337.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 39: edge-dispatch stage 39

The edge-dispatch stage 39 for MS-083 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 8338. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4245.
- Rehearsal buffer target: 2461 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-39:8338.
- Checkpoint marker: edge_dispatch_8338.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 40: edge-dispatch stage 40

The edge-dispatch stage 40 for MS-083 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 8339. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4262.
- Rehearsal buffer target: 2492 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-40:8339.
- Checkpoint marker: edge_dispatch_8339.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 41: edge-dispatch stage 41

The edge-dispatch stage 41 for MS-083 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 8340. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4279.
- Rehearsal buffer target: 2523 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-41:8340.
- Checkpoint marker: edge_dispatch_8340.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 42: edge-dispatch stage 42

The edge-dispatch stage 42 for MS-083 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 8341. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4296.
- Rehearsal buffer target: 2554 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-42:8341.
- Checkpoint marker: edge_dispatch_8341.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 43: edge-dispatch stage 43

The edge-dispatch stage 43 for MS-083 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 8342. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4313.
- Rehearsal buffer target: 2585 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-43:8342.
- Checkpoint marker: edge_dispatch_8342.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.

## Detail 44: edge-dispatch stage 44

The edge-dispatch stage 44 for MS-083 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 8343. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-083 test double: 4330.
- Rehearsal buffer target: 2616 bytes; this is not a production limit.
- Retry ledger key: MS-083:stage-44:8343.
- Checkpoint marker: edge_dispatch_8343.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-083.
