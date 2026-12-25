# edge-dispatch note 059

Component tag: MS-059. This working note records implementation details for
the edge dispatch area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The edge-dispatch path handles records assigned to shard group 8. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 350 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-059
topic: edge-dispatch
instance: 4
retry_delay_ms: 350
shard_group: 8
local_port: 4383
version: "3.3.5"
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
{"component":"MS-059","topic":"edge-dispatch","event":"lease_renewed","shard":8,"seq":649}
```

## Validation rules

1. Reject records with an empty key or a key longer than 512 bytes.
2. Reject records whose serialized value exceeds 6144 bytes in the test encoder.
3. Compute the CRC before enqueuing; recompute after dequeue.
4. Never trust a cursor that moves backwards within the same session.

## Testing notes

The edge-dispatch test fixture creates 8 synthetic records and checks
that cursor movement is strictly monotonic. Test names include
`edge-dispatch.lease-renewal` and `edge-dispatch.replay`. The fixture runs with a fixed
seed derived from MS-059 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed edge-dispatch latency?
- Is the lease reclaim timeout still appropriate for shard group 8?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 059; they do not change
the published API or operational limits.

## Detail 1: edge-dispatch stage 1

The edge-dispatch stage 1 for MS-059 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 5900. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4427.
- Rehearsal buffer target: 1259 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-1:5900.
- Checkpoint marker: edge_dispatch_5900.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 2: edge-dispatch stage 2

The edge-dispatch stage 2 for MS-059 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 5901. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4444.
- Rehearsal buffer target: 1290 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-2:5901.
- Checkpoint marker: edge_dispatch_5901.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 3: edge-dispatch stage 3

The edge-dispatch stage 3 for MS-059 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 5902. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4461.
- Rehearsal buffer target: 1321 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-3:5902.
- Checkpoint marker: edge_dispatch_5902.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 4: edge-dispatch stage 4

The edge-dispatch stage 4 for MS-059 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 5903. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4478.
- Rehearsal buffer target: 1352 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-4:5903.
- Checkpoint marker: edge_dispatch_5903.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 5: edge-dispatch stage 5

The edge-dispatch stage 5 for MS-059 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 5904. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4495.
- Rehearsal buffer target: 1383 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-5:5904.
- Checkpoint marker: edge_dispatch_5904.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 6: edge-dispatch stage 6

The edge-dispatch stage 6 for MS-059 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 5905. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4512.
- Rehearsal buffer target: 1414 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-6:5905.
- Checkpoint marker: edge_dispatch_5905.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 7: edge-dispatch stage 7

The edge-dispatch stage 7 for MS-059 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 5906. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4529.
- Rehearsal buffer target: 1445 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-7:5906.
- Checkpoint marker: edge_dispatch_5906.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 8: edge-dispatch stage 8

The edge-dispatch stage 8 for MS-059 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 5907. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4546.
- Rehearsal buffer target: 1476 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-8:5907.
- Checkpoint marker: edge_dispatch_5907.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 9: edge-dispatch stage 9

The edge-dispatch stage 9 for MS-059 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 5908. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4563.
- Rehearsal buffer target: 1507 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-9:5908.
- Checkpoint marker: edge_dispatch_5908.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 10: edge-dispatch stage 10

The edge-dispatch stage 10 for MS-059 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 5909. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4580.
- Rehearsal buffer target: 1538 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-10:5909.
- Checkpoint marker: edge_dispatch_5909.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 11: edge-dispatch stage 11

The edge-dispatch stage 11 for MS-059 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 5910. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4597.
- Rehearsal buffer target: 1569 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-11:5910.
- Checkpoint marker: edge_dispatch_5910.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 12: edge-dispatch stage 12

The edge-dispatch stage 12 for MS-059 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 5911. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4614.
- Rehearsal buffer target: 1600 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-12:5911.
- Checkpoint marker: edge_dispatch_5911.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 13: edge-dispatch stage 13

The edge-dispatch stage 13 for MS-059 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 5912. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4631.
- Rehearsal buffer target: 1631 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-13:5912.
- Checkpoint marker: edge_dispatch_5912.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 14: edge-dispatch stage 14

The edge-dispatch stage 14 for MS-059 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 5913. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4648.
- Rehearsal buffer target: 1662 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-14:5913.
- Checkpoint marker: edge_dispatch_5913.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 15: edge-dispatch stage 15

The edge-dispatch stage 15 for MS-059 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 5914. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4665.
- Rehearsal buffer target: 1693 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-15:5914.
- Checkpoint marker: edge_dispatch_5914.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 16: edge-dispatch stage 16

The edge-dispatch stage 16 for MS-059 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 5915. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4682.
- Rehearsal buffer target: 1724 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-16:5915.
- Checkpoint marker: edge_dispatch_5915.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 17: edge-dispatch stage 17

The edge-dispatch stage 17 for MS-059 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 5916. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4699.
- Rehearsal buffer target: 1755 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-17:5916.
- Checkpoint marker: edge_dispatch_5916.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 18: edge-dispatch stage 18

The edge-dispatch stage 18 for MS-059 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 5917. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4716.
- Rehearsal buffer target: 1786 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-18:5917.
- Checkpoint marker: edge_dispatch_5917.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 19: edge-dispatch stage 19

The edge-dispatch stage 19 for MS-059 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 5918. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4733.
- Rehearsal buffer target: 1817 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-19:5918.
- Checkpoint marker: edge_dispatch_5918.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 20: edge-dispatch stage 20

The edge-dispatch stage 20 for MS-059 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 5919. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4750.
- Rehearsal buffer target: 1848 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-20:5919.
- Checkpoint marker: edge_dispatch_5919.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 21: edge-dispatch stage 21

The edge-dispatch stage 21 for MS-059 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 5920. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4767.
- Rehearsal buffer target: 1879 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-21:5920.
- Checkpoint marker: edge_dispatch_5920.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 22: edge-dispatch stage 22

The edge-dispatch stage 22 for MS-059 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 5921. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4784.
- Rehearsal buffer target: 1910 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-22:5921.
- Checkpoint marker: edge_dispatch_5921.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 23: edge-dispatch stage 23

The edge-dispatch stage 23 for MS-059 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 5922. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4101.
- Rehearsal buffer target: 1941 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-23:5922.
- Checkpoint marker: edge_dispatch_5922.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 24: edge-dispatch stage 24

The edge-dispatch stage 24 for MS-059 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 5923. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4118.
- Rehearsal buffer target: 1972 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-24:5923.
- Checkpoint marker: edge_dispatch_5923.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 25: edge-dispatch stage 25

The edge-dispatch stage 25 for MS-059 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 5924. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4135.
- Rehearsal buffer target: 2003 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-25:5924.
- Checkpoint marker: edge_dispatch_5924.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 26: edge-dispatch stage 26

The edge-dispatch stage 26 for MS-059 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 5925. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4152.
- Rehearsal buffer target: 2034 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-26:5925.
- Checkpoint marker: edge_dispatch_5925.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 27: edge-dispatch stage 27

The edge-dispatch stage 27 for MS-059 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 5926. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4169.
- Rehearsal buffer target: 2065 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-27:5926.
- Checkpoint marker: edge_dispatch_5926.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 28: edge-dispatch stage 28

The edge-dispatch stage 28 for MS-059 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 5927. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4186.
- Rehearsal buffer target: 2096 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-28:5927.
- Checkpoint marker: edge_dispatch_5927.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 29: edge-dispatch stage 29

The edge-dispatch stage 29 for MS-059 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 5928. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4203.
- Rehearsal buffer target: 2127 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-29:5928.
- Checkpoint marker: edge_dispatch_5928.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 30: edge-dispatch stage 30

The edge-dispatch stage 30 for MS-059 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 5929. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4220.
- Rehearsal buffer target: 2158 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-30:5929.
- Checkpoint marker: edge_dispatch_5929.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 31: edge-dispatch stage 31

The edge-dispatch stage 31 for MS-059 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 5930. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4237.
- Rehearsal buffer target: 2189 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-31:5930.
- Checkpoint marker: edge_dispatch_5930.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 32: edge-dispatch stage 32

The edge-dispatch stage 32 for MS-059 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 5931. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4254.
- Rehearsal buffer target: 2220 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-32:5931.
- Checkpoint marker: edge_dispatch_5931.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 33: edge-dispatch stage 33

The edge-dispatch stage 33 for MS-059 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 5932. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4271.
- Rehearsal buffer target: 2251 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-33:5932.
- Checkpoint marker: edge_dispatch_5932.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 34: edge-dispatch stage 34

The edge-dispatch stage 34 for MS-059 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 5933. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4288.
- Rehearsal buffer target: 2282 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-34:5933.
- Checkpoint marker: edge_dispatch_5933.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 35: edge-dispatch stage 35

The edge-dispatch stage 35 for MS-059 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 5934. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4305.
- Rehearsal buffer target: 2313 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-35:5934.
- Checkpoint marker: edge_dispatch_5934.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 36: edge-dispatch stage 36

The edge-dispatch stage 36 for MS-059 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 5935. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4322.
- Rehearsal buffer target: 2344 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-36:5935.
- Checkpoint marker: edge_dispatch_5935.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 37: edge-dispatch stage 37

The edge-dispatch stage 37 for MS-059 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 5936. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4339.
- Rehearsal buffer target: 2375 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-37:5936.
- Checkpoint marker: edge_dispatch_5936.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 38: edge-dispatch stage 38

The edge-dispatch stage 38 for MS-059 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 5937. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4356.
- Rehearsal buffer target: 2406 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-38:5937.
- Checkpoint marker: edge_dispatch_5937.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 39: edge-dispatch stage 39

The edge-dispatch stage 39 for MS-059 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 5938. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4373.
- Rehearsal buffer target: 2437 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-39:5938.
- Checkpoint marker: edge_dispatch_5938.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 40: edge-dispatch stage 40

The edge-dispatch stage 40 for MS-059 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 5939. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4390.
- Rehearsal buffer target: 2468 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-40:5939.
- Checkpoint marker: edge_dispatch_5939.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 41: edge-dispatch stage 41

The edge-dispatch stage 41 for MS-059 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 5940. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4407.
- Rehearsal buffer target: 2499 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-41:5940.
- Checkpoint marker: edge_dispatch_5940.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 42: edge-dispatch stage 42

The edge-dispatch stage 42 for MS-059 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 5941. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4424.
- Rehearsal buffer target: 2530 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-42:5941.
- Checkpoint marker: edge_dispatch_5941.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 43: edge-dispatch stage 43

The edge-dispatch stage 43 for MS-059 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 5942. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4441.
- Rehearsal buffer target: 2561 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-43:5942.
- Checkpoint marker: edge_dispatch_5942.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.

## Detail 44: edge-dispatch stage 44

The edge-dispatch stage 44 for MS-059 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 5943. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-059 test double: 4458.
- Rehearsal buffer target: 2592 bytes; this is not a production limit.
- Retry ledger key: MS-059:stage-44:5943.
- Checkpoint marker: edge_dispatch_5943.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-059.
