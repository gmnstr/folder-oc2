# cursor-store note 089

Component tag: MS-089. This working note records implementation details for
the cursor store area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The cursor-store path handles records assigned to shard group 4. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 450 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-089
topic: cursor-store
instance: 4
retry_delay_ms: 500
shard_group: 4
local_port: 4593
version: "3.1.8"
```

The sample port above belongs only to the local test harness for this note and
is not a production listener. The values here are illustrative; operational
limits live in the policy documents under sources/030-operations.

## Failure handling

If a cursor-store worker misses two consecutive heartbeat windows it is marked
unhealthy and its leases are released. A lease is reclaimed after 20 s.
Replays are idempotent because each record carries its journal offset.

The worker logs a structured line for every transition:

```json
{"component":"MS-089","topic":"cursor-store","event":"lease_renewed","shard":4,"seq":979}
```

## Validation rules

1. Reject records with an empty key or a key longer than 512 bytes.
2. Reject records whose serialized value exceeds 6144 bytes in the test encoder.
3. Compute the CRC before enqueuing; recompute after dequeue.
4. Never trust a cursor that moves backwards within the same session.

## Testing notes

The cursor-store test fixture creates 6 synthetic records and checks
that cursor movement is strictly monotonic. Test names include
`cursor-store.lease-renewal` and `cursor-store.replay`. The fixture runs with a fixed
seed derived from MS-089 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed cursor-store latency?
- Is the lease reclaim timeout still appropriate for shard group 4?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 089; they do not change
the published API or operational limits.

## Detail 1: cursor-store stage 1

The cursor-store stage 1 for MS-089 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 8900. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4617.
- Rehearsal buffer target: 1289 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-1:8900.
- Checkpoint marker: cursor_store_8900.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 2: cursor-store stage 2

The cursor-store stage 2 for MS-089 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 8901. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4634.
- Rehearsal buffer target: 1320 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-2:8901.
- Checkpoint marker: cursor_store_8901.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 3: cursor-store stage 3

The cursor-store stage 3 for MS-089 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 8902. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4651.
- Rehearsal buffer target: 1351 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-3:8902.
- Checkpoint marker: cursor_store_8902.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 4: cursor-store stage 4

The cursor-store stage 4 for MS-089 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 8903. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4668.
- Rehearsal buffer target: 1382 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-4:8903.
- Checkpoint marker: cursor_store_8903.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 5: cursor-store stage 5

The cursor-store stage 5 for MS-089 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 8904. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4685.
- Rehearsal buffer target: 1413 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-5:8904.
- Checkpoint marker: cursor_store_8904.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 6: cursor-store stage 6

The cursor-store stage 6 for MS-089 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 8905. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4702.
- Rehearsal buffer target: 1444 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-6:8905.
- Checkpoint marker: cursor_store_8905.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 7: cursor-store stage 7

The cursor-store stage 7 for MS-089 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 8906. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4719.
- Rehearsal buffer target: 1475 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-7:8906.
- Checkpoint marker: cursor_store_8906.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 8: cursor-store stage 8

The cursor-store stage 8 for MS-089 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 8907. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4736.
- Rehearsal buffer target: 1506 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-8:8907.
- Checkpoint marker: cursor_store_8907.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 9: cursor-store stage 9

The cursor-store stage 9 for MS-089 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 8908. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4753.
- Rehearsal buffer target: 1537 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-9:8908.
- Checkpoint marker: cursor_store_8908.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 10: cursor-store stage 10

The cursor-store stage 10 for MS-089 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 8909. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4770.
- Rehearsal buffer target: 1568 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-10:8909.
- Checkpoint marker: cursor_store_8909.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 11: cursor-store stage 11

The cursor-store stage 11 for MS-089 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 8910. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4787.
- Rehearsal buffer target: 1599 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-11:8910.
- Checkpoint marker: cursor_store_8910.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 12: cursor-store stage 12

The cursor-store stage 12 for MS-089 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 8911. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4104.
- Rehearsal buffer target: 1630 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-12:8911.
- Checkpoint marker: cursor_store_8911.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 13: cursor-store stage 13

The cursor-store stage 13 for MS-089 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 8912. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4121.
- Rehearsal buffer target: 1661 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-13:8912.
- Checkpoint marker: cursor_store_8912.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 14: cursor-store stage 14

The cursor-store stage 14 for MS-089 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 8913. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4138.
- Rehearsal buffer target: 1692 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-14:8913.
- Checkpoint marker: cursor_store_8913.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 15: cursor-store stage 15

The cursor-store stage 15 for MS-089 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 8914. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4155.
- Rehearsal buffer target: 1723 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-15:8914.
- Checkpoint marker: cursor_store_8914.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 16: cursor-store stage 16

The cursor-store stage 16 for MS-089 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 8915. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4172.
- Rehearsal buffer target: 1754 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-16:8915.
- Checkpoint marker: cursor_store_8915.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 17: cursor-store stage 17

The cursor-store stage 17 for MS-089 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 8916. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4189.
- Rehearsal buffer target: 1785 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-17:8916.
- Checkpoint marker: cursor_store_8916.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 18: cursor-store stage 18

The cursor-store stage 18 for MS-089 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 8917. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4206.
- Rehearsal buffer target: 1816 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-18:8917.
- Checkpoint marker: cursor_store_8917.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 19: cursor-store stage 19

The cursor-store stage 19 for MS-089 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 8918. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4223.
- Rehearsal buffer target: 1847 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-19:8918.
- Checkpoint marker: cursor_store_8918.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 20: cursor-store stage 20

The cursor-store stage 20 for MS-089 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 8919. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4240.
- Rehearsal buffer target: 1878 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-20:8919.
- Checkpoint marker: cursor_store_8919.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 21: cursor-store stage 21

The cursor-store stage 21 for MS-089 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 8920. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4257.
- Rehearsal buffer target: 1909 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-21:8920.
- Checkpoint marker: cursor_store_8920.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 22: cursor-store stage 22

The cursor-store stage 22 for MS-089 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 8921. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4274.
- Rehearsal buffer target: 1940 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-22:8921.
- Checkpoint marker: cursor_store_8921.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 23: cursor-store stage 23

The cursor-store stage 23 for MS-089 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 8922. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4291.
- Rehearsal buffer target: 1971 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-23:8922.
- Checkpoint marker: cursor_store_8922.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 24: cursor-store stage 24

The cursor-store stage 24 for MS-089 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 8923. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4308.
- Rehearsal buffer target: 2002 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-24:8923.
- Checkpoint marker: cursor_store_8923.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 25: cursor-store stage 25

The cursor-store stage 25 for MS-089 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 8924. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4325.
- Rehearsal buffer target: 2033 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-25:8924.
- Checkpoint marker: cursor_store_8924.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 26: cursor-store stage 26

The cursor-store stage 26 for MS-089 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 8925. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4342.
- Rehearsal buffer target: 2064 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-26:8925.
- Checkpoint marker: cursor_store_8925.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 27: cursor-store stage 27

The cursor-store stage 27 for MS-089 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 8926. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4359.
- Rehearsal buffer target: 2095 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-27:8926.
- Checkpoint marker: cursor_store_8926.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 28: cursor-store stage 28

The cursor-store stage 28 for MS-089 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 8927. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4376.
- Rehearsal buffer target: 2126 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-28:8927.
- Checkpoint marker: cursor_store_8927.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 29: cursor-store stage 29

The cursor-store stage 29 for MS-089 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 8928. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4393.
- Rehearsal buffer target: 2157 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-29:8928.
- Checkpoint marker: cursor_store_8928.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 30: cursor-store stage 30

The cursor-store stage 30 for MS-089 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 8929. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4410.
- Rehearsal buffer target: 2188 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-30:8929.
- Checkpoint marker: cursor_store_8929.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 31: cursor-store stage 31

The cursor-store stage 31 for MS-089 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 8930. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4427.
- Rehearsal buffer target: 2219 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-31:8930.
- Checkpoint marker: cursor_store_8930.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 32: cursor-store stage 32

The cursor-store stage 32 for MS-089 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 8931. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4444.
- Rehearsal buffer target: 2250 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-32:8931.
- Checkpoint marker: cursor_store_8931.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 33: cursor-store stage 33

The cursor-store stage 33 for MS-089 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 8932. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4461.
- Rehearsal buffer target: 2281 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-33:8932.
- Checkpoint marker: cursor_store_8932.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 34: cursor-store stage 34

The cursor-store stage 34 for MS-089 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 8933. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4478.
- Rehearsal buffer target: 2312 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-34:8933.
- Checkpoint marker: cursor_store_8933.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 35: cursor-store stage 35

The cursor-store stage 35 for MS-089 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 8934. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4495.
- Rehearsal buffer target: 2343 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-35:8934.
- Checkpoint marker: cursor_store_8934.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 36: cursor-store stage 36

The cursor-store stage 36 for MS-089 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 8935. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4512.
- Rehearsal buffer target: 2374 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-36:8935.
- Checkpoint marker: cursor_store_8935.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 37: cursor-store stage 37

The cursor-store stage 37 for MS-089 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 8936. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4529.
- Rehearsal buffer target: 2405 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-37:8936.
- Checkpoint marker: cursor_store_8936.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 38: cursor-store stage 38

The cursor-store stage 38 for MS-089 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 8937. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4546.
- Rehearsal buffer target: 2436 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-38:8937.
- Checkpoint marker: cursor_store_8937.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 39: cursor-store stage 39

The cursor-store stage 39 for MS-089 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 8938. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4563.
- Rehearsal buffer target: 2467 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-39:8938.
- Checkpoint marker: cursor_store_8938.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 40: cursor-store stage 40

The cursor-store stage 40 for MS-089 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 8939. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4580.
- Rehearsal buffer target: 2498 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-40:8939.
- Checkpoint marker: cursor_store_8939.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 41: cursor-store stage 41

The cursor-store stage 41 for MS-089 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 8940. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4597.
- Rehearsal buffer target: 2529 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-41:8940.
- Checkpoint marker: cursor_store_8940.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 42: cursor-store stage 42

The cursor-store stage 42 for MS-089 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 8941. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4614.
- Rehearsal buffer target: 2560 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-42:8941.
- Checkpoint marker: cursor_store_8941.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 43: cursor-store stage 43

The cursor-store stage 43 for MS-089 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 8942. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4631.
- Rehearsal buffer target: 2591 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-43:8942.
- Checkpoint marker: cursor_store_8942.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.

## Detail 44: cursor-store stage 44

The cursor-store stage 44 for MS-089 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 8943. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-089 test double: 4648.
- Rehearsal buffer target: 2622 bytes; this is not a production limit.
- Retry ledger key: MS-089:stage-44:8943.
- Checkpoint marker: cursor_store_8943.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-089.
