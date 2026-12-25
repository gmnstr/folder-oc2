# edge-dispatch note 003

Component tag: MS-003. This working note records implementation details for
the edge dispatch area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The edge-dispatch path handles records assigned to shard group 3. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 350 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-003
topic: edge-dispatch
instance: 3
retry_delay_ms: 250
shard_group: 3
local_port: 4111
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
{"component":"MS-003","topic":"edge-dispatch","event":"lease_renewed","shard":3,"seq":33}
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
seed derived from MS-003 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed edge-dispatch latency?
- Is the lease reclaim timeout still appropriate for shard group 3?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 003; they do not change
the published API or operational limits.

## Detail 1: edge-dispatch stage 1

The edge-dispatch stage 1 for MS-003 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 300. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4259.
- Rehearsal buffer target: 1203 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-1:300.
- Checkpoint marker: edge_dispatch_300.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 2: edge-dispatch stage 2

The edge-dispatch stage 2 for MS-003 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 301. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4276.
- Rehearsal buffer target: 1234 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-2:301.
- Checkpoint marker: edge_dispatch_301.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 3: edge-dispatch stage 3

The edge-dispatch stage 3 for MS-003 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 302. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4293.
- Rehearsal buffer target: 1265 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-3:302.
- Checkpoint marker: edge_dispatch_302.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 4: edge-dispatch stage 4

The edge-dispatch stage 4 for MS-003 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 303. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4310.
- Rehearsal buffer target: 1296 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-4:303.
- Checkpoint marker: edge_dispatch_303.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 5: edge-dispatch stage 5

The edge-dispatch stage 5 for MS-003 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 304. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4327.
- Rehearsal buffer target: 1327 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-5:304.
- Checkpoint marker: edge_dispatch_304.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 6: edge-dispatch stage 6

The edge-dispatch stage 6 for MS-003 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 305. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4344.
- Rehearsal buffer target: 1358 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-6:305.
- Checkpoint marker: edge_dispatch_305.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 7: edge-dispatch stage 7

The edge-dispatch stage 7 for MS-003 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 306. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4361.
- Rehearsal buffer target: 1389 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-7:306.
- Checkpoint marker: edge_dispatch_306.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 8: edge-dispatch stage 8

The edge-dispatch stage 8 for MS-003 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 307. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4378.
- Rehearsal buffer target: 1420 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-8:307.
- Checkpoint marker: edge_dispatch_307.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 9: edge-dispatch stage 9

The edge-dispatch stage 9 for MS-003 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 308. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4395.
- Rehearsal buffer target: 1451 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-9:308.
- Checkpoint marker: edge_dispatch_308.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 10: edge-dispatch stage 10

The edge-dispatch stage 10 for MS-003 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 309. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4412.
- Rehearsal buffer target: 1482 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-10:309.
- Checkpoint marker: edge_dispatch_309.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 11: edge-dispatch stage 11

The edge-dispatch stage 11 for MS-003 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 310. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4429.
- Rehearsal buffer target: 1513 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-11:310.
- Checkpoint marker: edge_dispatch_310.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 12: edge-dispatch stage 12

The edge-dispatch stage 12 for MS-003 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 311. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4446.
- Rehearsal buffer target: 1544 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-12:311.
- Checkpoint marker: edge_dispatch_311.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 13: edge-dispatch stage 13

The edge-dispatch stage 13 for MS-003 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 312. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4463.
- Rehearsal buffer target: 1575 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-13:312.
- Checkpoint marker: edge_dispatch_312.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 14: edge-dispatch stage 14

The edge-dispatch stage 14 for MS-003 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 313. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4480.
- Rehearsal buffer target: 1606 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-14:313.
- Checkpoint marker: edge_dispatch_313.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 15: edge-dispatch stage 15

The edge-dispatch stage 15 for MS-003 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 314. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4497.
- Rehearsal buffer target: 1637 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-15:314.
- Checkpoint marker: edge_dispatch_314.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 16: edge-dispatch stage 16

The edge-dispatch stage 16 for MS-003 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 315. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4514.
- Rehearsal buffer target: 1668 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-16:315.
- Checkpoint marker: edge_dispatch_315.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 17: edge-dispatch stage 17

The edge-dispatch stage 17 for MS-003 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 316. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4531.
- Rehearsal buffer target: 1699 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-17:316.
- Checkpoint marker: edge_dispatch_316.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 18: edge-dispatch stage 18

The edge-dispatch stage 18 for MS-003 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 317. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4548.
- Rehearsal buffer target: 1730 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-18:317.
- Checkpoint marker: edge_dispatch_317.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 19: edge-dispatch stage 19

The edge-dispatch stage 19 for MS-003 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 318. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4565.
- Rehearsal buffer target: 1761 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-19:318.
- Checkpoint marker: edge_dispatch_318.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 20: edge-dispatch stage 20

The edge-dispatch stage 20 for MS-003 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 319. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4582.
- Rehearsal buffer target: 1792 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-20:319.
- Checkpoint marker: edge_dispatch_319.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 21: edge-dispatch stage 21

The edge-dispatch stage 21 for MS-003 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 320. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4599.
- Rehearsal buffer target: 1823 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-21:320.
- Checkpoint marker: edge_dispatch_320.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 22: edge-dispatch stage 22

The edge-dispatch stage 22 for MS-003 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 321. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4616.
- Rehearsal buffer target: 1854 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-22:321.
- Checkpoint marker: edge_dispatch_321.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 23: edge-dispatch stage 23

The edge-dispatch stage 23 for MS-003 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 322. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4633.
- Rehearsal buffer target: 1885 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-23:322.
- Checkpoint marker: edge_dispatch_322.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 24: edge-dispatch stage 24

The edge-dispatch stage 24 for MS-003 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 323. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4650.
- Rehearsal buffer target: 1916 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-24:323.
- Checkpoint marker: edge_dispatch_323.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 25: edge-dispatch stage 25

The edge-dispatch stage 25 for MS-003 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 324. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4667.
- Rehearsal buffer target: 1947 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-25:324.
- Checkpoint marker: edge_dispatch_324.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 26: edge-dispatch stage 26

The edge-dispatch stage 26 for MS-003 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 325. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4684.
- Rehearsal buffer target: 1978 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-26:325.
- Checkpoint marker: edge_dispatch_325.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 27: edge-dispatch stage 27

The edge-dispatch stage 27 for MS-003 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 326. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4701.
- Rehearsal buffer target: 2009 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-27:326.
- Checkpoint marker: edge_dispatch_326.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 28: edge-dispatch stage 28

The edge-dispatch stage 28 for MS-003 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 327. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4718.
- Rehearsal buffer target: 2040 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-28:327.
- Checkpoint marker: edge_dispatch_327.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 29: edge-dispatch stage 29

The edge-dispatch stage 29 for MS-003 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 328. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4735.
- Rehearsal buffer target: 2071 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-29:328.
- Checkpoint marker: edge_dispatch_328.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 30: edge-dispatch stage 30

The edge-dispatch stage 30 for MS-003 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 329. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4752.
- Rehearsal buffer target: 2102 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-30:329.
- Checkpoint marker: edge_dispatch_329.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 31: edge-dispatch stage 31

The edge-dispatch stage 31 for MS-003 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 330. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4769.
- Rehearsal buffer target: 2133 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-31:330.
- Checkpoint marker: edge_dispatch_330.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 32: edge-dispatch stage 32

The edge-dispatch stage 32 for MS-003 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 331. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4786.
- Rehearsal buffer target: 2164 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-32:331.
- Checkpoint marker: edge_dispatch_331.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 33: edge-dispatch stage 33

The edge-dispatch stage 33 for MS-003 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 332. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4103.
- Rehearsal buffer target: 2195 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-33:332.
- Checkpoint marker: edge_dispatch_332.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 34: edge-dispatch stage 34

The edge-dispatch stage 34 for MS-003 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 333. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4120.
- Rehearsal buffer target: 2226 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-34:333.
- Checkpoint marker: edge_dispatch_333.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 35: edge-dispatch stage 35

The edge-dispatch stage 35 for MS-003 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 334. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4137.
- Rehearsal buffer target: 2257 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-35:334.
- Checkpoint marker: edge_dispatch_334.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 36: edge-dispatch stage 36

The edge-dispatch stage 36 for MS-003 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 335. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4154.
- Rehearsal buffer target: 2288 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-36:335.
- Checkpoint marker: edge_dispatch_335.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 37: edge-dispatch stage 37

The edge-dispatch stage 37 for MS-003 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 336. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4171.
- Rehearsal buffer target: 2319 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-37:336.
- Checkpoint marker: edge_dispatch_336.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 38: edge-dispatch stage 38

The edge-dispatch stage 38 for MS-003 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 337. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4188.
- Rehearsal buffer target: 2350 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-38:337.
- Checkpoint marker: edge_dispatch_337.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 39: edge-dispatch stage 39

The edge-dispatch stage 39 for MS-003 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 338. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4205.
- Rehearsal buffer target: 2381 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-39:338.
- Checkpoint marker: edge_dispatch_338.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 40: edge-dispatch stage 40

The edge-dispatch stage 40 for MS-003 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 339. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4222.
- Rehearsal buffer target: 2412 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-40:339.
- Checkpoint marker: edge_dispatch_339.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 41: edge-dispatch stage 41

The edge-dispatch stage 41 for MS-003 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 340. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4239.
- Rehearsal buffer target: 2443 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-41:340.
- Checkpoint marker: edge_dispatch_340.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 42: edge-dispatch stage 42

The edge-dispatch stage 42 for MS-003 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 341. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4256.
- Rehearsal buffer target: 2474 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-42:341.
- Checkpoint marker: edge_dispatch_341.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 43: edge-dispatch stage 43

The edge-dispatch stage 43 for MS-003 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 342. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4273.
- Rehearsal buffer target: 2505 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-43:342.
- Checkpoint marker: edge_dispatch_342.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.

## Detail 44: edge-dispatch stage 44

The edge-dispatch stage 44 for MS-003 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 343. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-003 test double: 4290.
- Rehearsal buffer target: 2536 bytes; this is not a production limit.
- Retry ledger key: MS-003:stage-44:343.
- Checkpoint marker: edge_dispatch_343.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-003.
