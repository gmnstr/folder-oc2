# worker-pool note 056

Component tag: MS-056. This working note records implementation details for
the worker pool area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The worker-pool path handles records assigned to shard group 5. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 200 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-056
topic: worker-pool
instance: 1
retry_delay_ms: 200
shard_group: 5
local_port: 4272
version: "3.0.2"
```

The sample port above belongs only to the local test harness for this note and
is not a production listener. The values here are illustrative; operational
limits live in the policy documents under sources/030-operations.

## Failure handling

If a worker-pool worker misses two consecutive heartbeat windows it is marked
unhealthy and its leases are released. A lease is reclaimed after 17 s.
Replays are idempotent because each record carries its journal offset.

The worker logs a structured line for every transition:

```json
{"component":"MS-056","topic":"worker-pool","event":"lease_renewed","shard":5,"seq":616}
```

## Validation rules

1. Reject records with an empty key or a key longer than 512 bytes.
2. Reject records whose serialized value exceeds 4608 bytes in the test encoder.
3. Compute the CRC before enqueuing; recompute after dequeue.
4. Never trust a cursor that moves backwards within the same session.

## Testing notes

The worker-pool test fixture creates 5 synthetic records and checks
that cursor movement is strictly monotonic. Test names include
`worker-pool.lease-renewal` and `worker-pool.replay`. The fixture runs with a fixed
seed derived from MS-056 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed worker-pool latency?
- Is the lease reclaim timeout still appropriate for shard group 5?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 056; they do not change
the published API or operational limits.

## Detail 1: worker-pool stage 1

The worker-pool stage 1 for MS-056 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 5600. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4268.
- Rehearsal buffer target: 1256 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-1:5600.
- Checkpoint marker: worker_pool_5600.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 2: worker-pool stage 2

The worker-pool stage 2 for MS-056 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 5601. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4285.
- Rehearsal buffer target: 1287 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-2:5601.
- Checkpoint marker: worker_pool_5601.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 3: worker-pool stage 3

The worker-pool stage 3 for MS-056 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 5602. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4302.
- Rehearsal buffer target: 1318 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-3:5602.
- Checkpoint marker: worker_pool_5602.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 4: worker-pool stage 4

The worker-pool stage 4 for MS-056 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 5603. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4319.
- Rehearsal buffer target: 1349 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-4:5603.
- Checkpoint marker: worker_pool_5603.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 5: worker-pool stage 5

The worker-pool stage 5 for MS-056 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 5604. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4336.
- Rehearsal buffer target: 1380 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-5:5604.
- Checkpoint marker: worker_pool_5604.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 6: worker-pool stage 6

The worker-pool stage 6 for MS-056 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 5605. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4353.
- Rehearsal buffer target: 1411 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-6:5605.
- Checkpoint marker: worker_pool_5605.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 7: worker-pool stage 7

The worker-pool stage 7 for MS-056 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 5606. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4370.
- Rehearsal buffer target: 1442 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-7:5606.
- Checkpoint marker: worker_pool_5606.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 8: worker-pool stage 8

The worker-pool stage 8 for MS-056 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 5607. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4387.
- Rehearsal buffer target: 1473 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-8:5607.
- Checkpoint marker: worker_pool_5607.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 9: worker-pool stage 9

The worker-pool stage 9 for MS-056 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 5608. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4404.
- Rehearsal buffer target: 1504 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-9:5608.
- Checkpoint marker: worker_pool_5608.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 10: worker-pool stage 10

The worker-pool stage 10 for MS-056 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 5609. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4421.
- Rehearsal buffer target: 1535 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-10:5609.
- Checkpoint marker: worker_pool_5609.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 11: worker-pool stage 11

The worker-pool stage 11 for MS-056 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 5610. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4438.
- Rehearsal buffer target: 1566 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-11:5610.
- Checkpoint marker: worker_pool_5610.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 12: worker-pool stage 12

The worker-pool stage 12 for MS-056 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 5611. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4455.
- Rehearsal buffer target: 1597 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-12:5611.
- Checkpoint marker: worker_pool_5611.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 13: worker-pool stage 13

The worker-pool stage 13 for MS-056 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 5612. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4472.
- Rehearsal buffer target: 1628 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-13:5612.
- Checkpoint marker: worker_pool_5612.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 14: worker-pool stage 14

The worker-pool stage 14 for MS-056 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 5613. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4489.
- Rehearsal buffer target: 1659 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-14:5613.
- Checkpoint marker: worker_pool_5613.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 15: worker-pool stage 15

The worker-pool stage 15 for MS-056 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 5614. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4506.
- Rehearsal buffer target: 1690 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-15:5614.
- Checkpoint marker: worker_pool_5614.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 16: worker-pool stage 16

The worker-pool stage 16 for MS-056 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 5615. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4523.
- Rehearsal buffer target: 1721 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-16:5615.
- Checkpoint marker: worker_pool_5615.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 17: worker-pool stage 17

The worker-pool stage 17 for MS-056 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 5616. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4540.
- Rehearsal buffer target: 1752 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-17:5616.
- Checkpoint marker: worker_pool_5616.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 18: worker-pool stage 18

The worker-pool stage 18 for MS-056 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 5617. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4557.
- Rehearsal buffer target: 1783 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-18:5617.
- Checkpoint marker: worker_pool_5617.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 19: worker-pool stage 19

The worker-pool stage 19 for MS-056 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 5618. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4574.
- Rehearsal buffer target: 1814 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-19:5618.
- Checkpoint marker: worker_pool_5618.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 20: worker-pool stage 20

The worker-pool stage 20 for MS-056 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 5619. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4591.
- Rehearsal buffer target: 1845 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-20:5619.
- Checkpoint marker: worker_pool_5619.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 21: worker-pool stage 21

The worker-pool stage 21 for MS-056 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 5620. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4608.
- Rehearsal buffer target: 1876 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-21:5620.
- Checkpoint marker: worker_pool_5620.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 22: worker-pool stage 22

The worker-pool stage 22 for MS-056 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 5621. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4625.
- Rehearsal buffer target: 1907 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-22:5621.
- Checkpoint marker: worker_pool_5621.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 23: worker-pool stage 23

The worker-pool stage 23 for MS-056 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 5622. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4642.
- Rehearsal buffer target: 1938 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-23:5622.
- Checkpoint marker: worker_pool_5622.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 24: worker-pool stage 24

The worker-pool stage 24 for MS-056 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 5623. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4659.
- Rehearsal buffer target: 1969 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-24:5623.
- Checkpoint marker: worker_pool_5623.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 25: worker-pool stage 25

The worker-pool stage 25 for MS-056 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 5624. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4676.
- Rehearsal buffer target: 2000 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-25:5624.
- Checkpoint marker: worker_pool_5624.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 26: worker-pool stage 26

The worker-pool stage 26 for MS-056 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 5625. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4693.
- Rehearsal buffer target: 2031 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-26:5625.
- Checkpoint marker: worker_pool_5625.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 27: worker-pool stage 27

The worker-pool stage 27 for MS-056 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 5626. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4710.
- Rehearsal buffer target: 2062 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-27:5626.
- Checkpoint marker: worker_pool_5626.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 28: worker-pool stage 28

The worker-pool stage 28 for MS-056 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 5627. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4727.
- Rehearsal buffer target: 2093 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-28:5627.
- Checkpoint marker: worker_pool_5627.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 29: worker-pool stage 29

The worker-pool stage 29 for MS-056 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 5628. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4744.
- Rehearsal buffer target: 2124 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-29:5628.
- Checkpoint marker: worker_pool_5628.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 30: worker-pool stage 30

The worker-pool stage 30 for MS-056 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 5629. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4761.
- Rehearsal buffer target: 2155 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-30:5629.
- Checkpoint marker: worker_pool_5629.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 31: worker-pool stage 31

The worker-pool stage 31 for MS-056 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 5630. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4778.
- Rehearsal buffer target: 2186 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-31:5630.
- Checkpoint marker: worker_pool_5630.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 32: worker-pool stage 32

The worker-pool stage 32 for MS-056 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 5631. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4795.
- Rehearsal buffer target: 2217 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-32:5631.
- Checkpoint marker: worker_pool_5631.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 33: worker-pool stage 33

The worker-pool stage 33 for MS-056 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 5632. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4112.
- Rehearsal buffer target: 2248 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-33:5632.
- Checkpoint marker: worker_pool_5632.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 34: worker-pool stage 34

The worker-pool stage 34 for MS-056 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 5633. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4129.
- Rehearsal buffer target: 2279 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-34:5633.
- Checkpoint marker: worker_pool_5633.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 35: worker-pool stage 35

The worker-pool stage 35 for MS-056 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 5634. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4146.
- Rehearsal buffer target: 2310 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-35:5634.
- Checkpoint marker: worker_pool_5634.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 36: worker-pool stage 36

The worker-pool stage 36 for MS-056 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 5635. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4163.
- Rehearsal buffer target: 2341 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-36:5635.
- Checkpoint marker: worker_pool_5635.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 37: worker-pool stage 37

The worker-pool stage 37 for MS-056 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 5636. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4180.
- Rehearsal buffer target: 2372 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-37:5636.
- Checkpoint marker: worker_pool_5636.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 38: worker-pool stage 38

The worker-pool stage 38 for MS-056 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 5637. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4197.
- Rehearsal buffer target: 2403 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-38:5637.
- Checkpoint marker: worker_pool_5637.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 39: worker-pool stage 39

The worker-pool stage 39 for MS-056 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 5638. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4214.
- Rehearsal buffer target: 2434 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-39:5638.
- Checkpoint marker: worker_pool_5638.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 40: worker-pool stage 40

The worker-pool stage 40 for MS-056 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 5639. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4231.
- Rehearsal buffer target: 2465 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-40:5639.
- Checkpoint marker: worker_pool_5639.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 41: worker-pool stage 41

The worker-pool stage 41 for MS-056 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 5640. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4248.
- Rehearsal buffer target: 2496 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-41:5640.
- Checkpoint marker: worker_pool_5640.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 42: worker-pool stage 42

The worker-pool stage 42 for MS-056 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 5641. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4265.
- Rehearsal buffer target: 2527 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-42:5641.
- Checkpoint marker: worker_pool_5641.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 43: worker-pool stage 43

The worker-pool stage 43 for MS-056 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 5642. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4282.
- Rehearsal buffer target: 2558 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-43:5642.
- Checkpoint marker: worker_pool_5642.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.

## Detail 44: worker-pool stage 44

The worker-pool stage 44 for MS-056 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 5643. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-056 test double: 4299.
- Rehearsal buffer target: 2589 bytes; this is not a production limit.
- Retry ledger key: MS-056:stage-44:5643.
- Checkpoint marker: worker_pool_5643.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-056.
