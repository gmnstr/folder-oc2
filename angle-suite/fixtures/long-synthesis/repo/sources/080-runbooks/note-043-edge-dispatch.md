# edge-dispatch note 043

Component tag: MS-043. This working note records implementation details for
the edge dispatch area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The edge-dispatch path handles records assigned to shard group 9. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 250 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-043
topic: edge-dispatch
instance: 3
retry_delay_ms: 450
shard_group: 9
local_port: 4691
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
{"component":"MS-043","topic":"edge-dispatch","event":"lease_renewed","shard":9,"seq":473}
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
seed derived from MS-043 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed edge-dispatch latency?
- Is the lease reclaim timeout still appropriate for shard group 9?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 043; they do not change
the published API or operational limits.

## Detail 1: edge-dispatch stage 1

The edge-dispatch stage 1 for MS-043 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 4300. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4279.
- Rehearsal buffer target: 1243 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-1:4300.
- Checkpoint marker: edge_dispatch_4300.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 2: edge-dispatch stage 2

The edge-dispatch stage 2 for MS-043 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 4301. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4296.
- Rehearsal buffer target: 1274 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-2:4301.
- Checkpoint marker: edge_dispatch_4301.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 3: edge-dispatch stage 3

The edge-dispatch stage 3 for MS-043 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 4302. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4313.
- Rehearsal buffer target: 1305 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-3:4302.
- Checkpoint marker: edge_dispatch_4302.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 4: edge-dispatch stage 4

The edge-dispatch stage 4 for MS-043 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 4303. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4330.
- Rehearsal buffer target: 1336 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-4:4303.
- Checkpoint marker: edge_dispatch_4303.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 5: edge-dispatch stage 5

The edge-dispatch stage 5 for MS-043 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 4304. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4347.
- Rehearsal buffer target: 1367 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-5:4304.
- Checkpoint marker: edge_dispatch_4304.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 6: edge-dispatch stage 6

The edge-dispatch stage 6 for MS-043 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 4305. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4364.
- Rehearsal buffer target: 1398 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-6:4305.
- Checkpoint marker: edge_dispatch_4305.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 7: edge-dispatch stage 7

The edge-dispatch stage 7 for MS-043 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 4306. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4381.
- Rehearsal buffer target: 1429 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-7:4306.
- Checkpoint marker: edge_dispatch_4306.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 8: edge-dispatch stage 8

The edge-dispatch stage 8 for MS-043 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 4307. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4398.
- Rehearsal buffer target: 1460 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-8:4307.
- Checkpoint marker: edge_dispatch_4307.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 9: edge-dispatch stage 9

The edge-dispatch stage 9 for MS-043 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 4308. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4415.
- Rehearsal buffer target: 1491 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-9:4308.
- Checkpoint marker: edge_dispatch_4308.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 10: edge-dispatch stage 10

The edge-dispatch stage 10 for MS-043 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 4309. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4432.
- Rehearsal buffer target: 1522 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-10:4309.
- Checkpoint marker: edge_dispatch_4309.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 11: edge-dispatch stage 11

The edge-dispatch stage 11 for MS-043 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 4310. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4449.
- Rehearsal buffer target: 1553 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-11:4310.
- Checkpoint marker: edge_dispatch_4310.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 12: edge-dispatch stage 12

The edge-dispatch stage 12 for MS-043 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 4311. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4466.
- Rehearsal buffer target: 1584 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-12:4311.
- Checkpoint marker: edge_dispatch_4311.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 13: edge-dispatch stage 13

The edge-dispatch stage 13 for MS-043 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 4312. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4483.
- Rehearsal buffer target: 1615 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-13:4312.
- Checkpoint marker: edge_dispatch_4312.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 14: edge-dispatch stage 14

The edge-dispatch stage 14 for MS-043 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 4313. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4500.
- Rehearsal buffer target: 1646 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-14:4313.
- Checkpoint marker: edge_dispatch_4313.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 15: edge-dispatch stage 15

The edge-dispatch stage 15 for MS-043 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 4314. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4517.
- Rehearsal buffer target: 1677 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-15:4314.
- Checkpoint marker: edge_dispatch_4314.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 16: edge-dispatch stage 16

The edge-dispatch stage 16 for MS-043 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 4315. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4534.
- Rehearsal buffer target: 1708 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-16:4315.
- Checkpoint marker: edge_dispatch_4315.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 17: edge-dispatch stage 17

The edge-dispatch stage 17 for MS-043 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 4316. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4551.
- Rehearsal buffer target: 1739 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-17:4316.
- Checkpoint marker: edge_dispatch_4316.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 18: edge-dispatch stage 18

The edge-dispatch stage 18 for MS-043 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 4317. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4568.
- Rehearsal buffer target: 1770 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-18:4317.
- Checkpoint marker: edge_dispatch_4317.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 19: edge-dispatch stage 19

The edge-dispatch stage 19 for MS-043 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 4318. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4585.
- Rehearsal buffer target: 1801 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-19:4318.
- Checkpoint marker: edge_dispatch_4318.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 20: edge-dispatch stage 20

The edge-dispatch stage 20 for MS-043 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 4319. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4602.
- Rehearsal buffer target: 1832 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-20:4319.
- Checkpoint marker: edge_dispatch_4319.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 21: edge-dispatch stage 21

The edge-dispatch stage 21 for MS-043 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 4320. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4619.
- Rehearsal buffer target: 1863 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-21:4320.
- Checkpoint marker: edge_dispatch_4320.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 22: edge-dispatch stage 22

The edge-dispatch stage 22 for MS-043 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 4321. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4636.
- Rehearsal buffer target: 1894 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-22:4321.
- Checkpoint marker: edge_dispatch_4321.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 23: edge-dispatch stage 23

The edge-dispatch stage 23 for MS-043 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 4322. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4653.
- Rehearsal buffer target: 1925 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-23:4322.
- Checkpoint marker: edge_dispatch_4322.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 24: edge-dispatch stage 24

The edge-dispatch stage 24 for MS-043 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 4323. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4670.
- Rehearsal buffer target: 1956 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-24:4323.
- Checkpoint marker: edge_dispatch_4323.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 25: edge-dispatch stage 25

The edge-dispatch stage 25 for MS-043 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 4324. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4687.
- Rehearsal buffer target: 1987 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-25:4324.
- Checkpoint marker: edge_dispatch_4324.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 26: edge-dispatch stage 26

The edge-dispatch stage 26 for MS-043 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 4325. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4704.
- Rehearsal buffer target: 2018 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-26:4325.
- Checkpoint marker: edge_dispatch_4325.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 27: edge-dispatch stage 27

The edge-dispatch stage 27 for MS-043 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 4326. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4721.
- Rehearsal buffer target: 2049 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-27:4326.
- Checkpoint marker: edge_dispatch_4326.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 28: edge-dispatch stage 28

The edge-dispatch stage 28 for MS-043 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 4327. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4738.
- Rehearsal buffer target: 2080 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-28:4327.
- Checkpoint marker: edge_dispatch_4327.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 29: edge-dispatch stage 29

The edge-dispatch stage 29 for MS-043 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 4328. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4755.
- Rehearsal buffer target: 2111 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-29:4328.
- Checkpoint marker: edge_dispatch_4328.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 30: edge-dispatch stage 30

The edge-dispatch stage 30 for MS-043 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 4329. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4772.
- Rehearsal buffer target: 2142 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-30:4329.
- Checkpoint marker: edge_dispatch_4329.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 31: edge-dispatch stage 31

The edge-dispatch stage 31 for MS-043 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 4330. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4789.
- Rehearsal buffer target: 2173 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-31:4330.
- Checkpoint marker: edge_dispatch_4330.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 32: edge-dispatch stage 32

The edge-dispatch stage 32 for MS-043 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 4331. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4106.
- Rehearsal buffer target: 2204 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-32:4331.
- Checkpoint marker: edge_dispatch_4331.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 33: edge-dispatch stage 33

The edge-dispatch stage 33 for MS-043 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 4332. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4123.
- Rehearsal buffer target: 2235 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-33:4332.
- Checkpoint marker: edge_dispatch_4332.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 34: edge-dispatch stage 34

The edge-dispatch stage 34 for MS-043 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 4333. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4140.
- Rehearsal buffer target: 2266 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-34:4333.
- Checkpoint marker: edge_dispatch_4333.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 35: edge-dispatch stage 35

The edge-dispatch stage 35 for MS-043 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 4334. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4157.
- Rehearsal buffer target: 2297 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-35:4334.
- Checkpoint marker: edge_dispatch_4334.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 36: edge-dispatch stage 36

The edge-dispatch stage 36 for MS-043 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 4335. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4174.
- Rehearsal buffer target: 2328 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-36:4335.
- Checkpoint marker: edge_dispatch_4335.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 37: edge-dispatch stage 37

The edge-dispatch stage 37 for MS-043 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 4336. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4191.
- Rehearsal buffer target: 2359 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-37:4336.
- Checkpoint marker: edge_dispatch_4336.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 38: edge-dispatch stage 38

The edge-dispatch stage 38 for MS-043 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 4337. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4208.
- Rehearsal buffer target: 2390 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-38:4337.
- Checkpoint marker: edge_dispatch_4337.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 39: edge-dispatch stage 39

The edge-dispatch stage 39 for MS-043 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 4338. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4225.
- Rehearsal buffer target: 2421 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-39:4338.
- Checkpoint marker: edge_dispatch_4338.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 40: edge-dispatch stage 40

The edge-dispatch stage 40 for MS-043 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 4339. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4242.
- Rehearsal buffer target: 2452 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-40:4339.
- Checkpoint marker: edge_dispatch_4339.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 41: edge-dispatch stage 41

The edge-dispatch stage 41 for MS-043 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 4340. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4259.
- Rehearsal buffer target: 2483 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-41:4340.
- Checkpoint marker: edge_dispatch_4340.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 42: edge-dispatch stage 42

The edge-dispatch stage 42 for MS-043 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 4341. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4276.
- Rehearsal buffer target: 2514 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-42:4341.
- Checkpoint marker: edge_dispatch_4341.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 43: edge-dispatch stage 43

The edge-dispatch stage 43 for MS-043 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 4342. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4293.
- Rehearsal buffer target: 2545 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-43:4342.
- Checkpoint marker: edge_dispatch_4342.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.

## Detail 44: edge-dispatch stage 44

The edge-dispatch stage 44 for MS-043 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 4343. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-043 test double: 4310.
- Rehearsal buffer target: 2576 bytes; this is not a production limit.
- Retry ledger key: MS-043:stage-44:4343.
- Checkpoint marker: edge_dispatch_4343.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-043.
