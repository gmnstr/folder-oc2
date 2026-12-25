# edge-dispatch note 019

Component tag: MS-019. This working note records implementation details for
the edge dispatch area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The edge-dispatch path handles records assigned to shard group 2. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 450 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-019
topic: edge-dispatch
instance: 4
retry_delay_ms: 150
shard_group: 2
local_port: 4703
version: "3.3.1"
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
{"component":"MS-019","topic":"edge-dispatch","event":"lease_renewed","shard":2,"seq":209}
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
seed derived from MS-019 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed edge-dispatch latency?
- Is the lease reclaim timeout still appropriate for shard group 2?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 019; they do not change
the published API or operational limits.

## Detail 1: edge-dispatch stage 1

The edge-dispatch stage 1 for MS-019 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 1900. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4407.
- Rehearsal buffer target: 1219 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-1:1900.
- Checkpoint marker: edge_dispatch_1900.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 2: edge-dispatch stage 2

The edge-dispatch stage 2 for MS-019 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 1901. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4424.
- Rehearsal buffer target: 1250 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-2:1901.
- Checkpoint marker: edge_dispatch_1901.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 3: edge-dispatch stage 3

The edge-dispatch stage 3 for MS-019 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 1902. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4441.
- Rehearsal buffer target: 1281 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-3:1902.
- Checkpoint marker: edge_dispatch_1902.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 4: edge-dispatch stage 4

The edge-dispatch stage 4 for MS-019 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 1903. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4458.
- Rehearsal buffer target: 1312 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-4:1903.
- Checkpoint marker: edge_dispatch_1903.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 5: edge-dispatch stage 5

The edge-dispatch stage 5 for MS-019 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 1904. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4475.
- Rehearsal buffer target: 1343 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-5:1904.
- Checkpoint marker: edge_dispatch_1904.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 6: edge-dispatch stage 6

The edge-dispatch stage 6 for MS-019 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 1905. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4492.
- Rehearsal buffer target: 1374 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-6:1905.
- Checkpoint marker: edge_dispatch_1905.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 7: edge-dispatch stage 7

The edge-dispatch stage 7 for MS-019 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 1906. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4509.
- Rehearsal buffer target: 1405 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-7:1906.
- Checkpoint marker: edge_dispatch_1906.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 8: edge-dispatch stage 8

The edge-dispatch stage 8 for MS-019 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 1907. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4526.
- Rehearsal buffer target: 1436 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-8:1907.
- Checkpoint marker: edge_dispatch_1907.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 9: edge-dispatch stage 9

The edge-dispatch stage 9 for MS-019 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 1908. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4543.
- Rehearsal buffer target: 1467 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-9:1908.
- Checkpoint marker: edge_dispatch_1908.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 10: edge-dispatch stage 10

The edge-dispatch stage 10 for MS-019 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 1909. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4560.
- Rehearsal buffer target: 1498 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-10:1909.
- Checkpoint marker: edge_dispatch_1909.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 11: edge-dispatch stage 11

The edge-dispatch stage 11 for MS-019 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 1910. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4577.
- Rehearsal buffer target: 1529 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-11:1910.
- Checkpoint marker: edge_dispatch_1910.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 12: edge-dispatch stage 12

The edge-dispatch stage 12 for MS-019 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 1911. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4594.
- Rehearsal buffer target: 1560 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-12:1911.
- Checkpoint marker: edge_dispatch_1911.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 13: edge-dispatch stage 13

The edge-dispatch stage 13 for MS-019 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 1912. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4611.
- Rehearsal buffer target: 1591 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-13:1912.
- Checkpoint marker: edge_dispatch_1912.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 14: edge-dispatch stage 14

The edge-dispatch stage 14 for MS-019 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 1913. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4628.
- Rehearsal buffer target: 1622 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-14:1913.
- Checkpoint marker: edge_dispatch_1913.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 15: edge-dispatch stage 15

The edge-dispatch stage 15 for MS-019 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 1914. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4645.
- Rehearsal buffer target: 1653 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-15:1914.
- Checkpoint marker: edge_dispatch_1914.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 16: edge-dispatch stage 16

The edge-dispatch stage 16 for MS-019 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 1915. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4662.
- Rehearsal buffer target: 1684 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-16:1915.
- Checkpoint marker: edge_dispatch_1915.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 17: edge-dispatch stage 17

The edge-dispatch stage 17 for MS-019 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 1916. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4679.
- Rehearsal buffer target: 1715 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-17:1916.
- Checkpoint marker: edge_dispatch_1916.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 18: edge-dispatch stage 18

The edge-dispatch stage 18 for MS-019 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 1917. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4696.
- Rehearsal buffer target: 1746 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-18:1917.
- Checkpoint marker: edge_dispatch_1917.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 19: edge-dispatch stage 19

The edge-dispatch stage 19 for MS-019 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 1918. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4713.
- Rehearsal buffer target: 1777 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-19:1918.
- Checkpoint marker: edge_dispatch_1918.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 20: edge-dispatch stage 20

The edge-dispatch stage 20 for MS-019 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 1919. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4730.
- Rehearsal buffer target: 1808 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-20:1919.
- Checkpoint marker: edge_dispatch_1919.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 21: edge-dispatch stage 21

The edge-dispatch stage 21 for MS-019 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 1920. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4747.
- Rehearsal buffer target: 1839 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-21:1920.
- Checkpoint marker: edge_dispatch_1920.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 22: edge-dispatch stage 22

The edge-dispatch stage 22 for MS-019 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 1921. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4764.
- Rehearsal buffer target: 1870 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-22:1921.
- Checkpoint marker: edge_dispatch_1921.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 23: edge-dispatch stage 23

The edge-dispatch stage 23 for MS-019 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 1922. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4781.
- Rehearsal buffer target: 1901 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-23:1922.
- Checkpoint marker: edge_dispatch_1922.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 24: edge-dispatch stage 24

The edge-dispatch stage 24 for MS-019 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 1923. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4798.
- Rehearsal buffer target: 1932 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-24:1923.
- Checkpoint marker: edge_dispatch_1923.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 25: edge-dispatch stage 25

The edge-dispatch stage 25 for MS-019 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 1924. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4115.
- Rehearsal buffer target: 1963 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-25:1924.
- Checkpoint marker: edge_dispatch_1924.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 26: edge-dispatch stage 26

The edge-dispatch stage 26 for MS-019 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 1925. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4132.
- Rehearsal buffer target: 1994 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-26:1925.
- Checkpoint marker: edge_dispatch_1925.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 27: edge-dispatch stage 27

The edge-dispatch stage 27 for MS-019 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 1926. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4149.
- Rehearsal buffer target: 2025 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-27:1926.
- Checkpoint marker: edge_dispatch_1926.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 28: edge-dispatch stage 28

The edge-dispatch stage 28 for MS-019 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 1927. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4166.
- Rehearsal buffer target: 2056 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-28:1927.
- Checkpoint marker: edge_dispatch_1927.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 29: edge-dispatch stage 29

The edge-dispatch stage 29 for MS-019 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 1928. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4183.
- Rehearsal buffer target: 2087 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-29:1928.
- Checkpoint marker: edge_dispatch_1928.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 30: edge-dispatch stage 30

The edge-dispatch stage 30 for MS-019 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 1929. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4200.
- Rehearsal buffer target: 2118 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-30:1929.
- Checkpoint marker: edge_dispatch_1929.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 31: edge-dispatch stage 31

The edge-dispatch stage 31 for MS-019 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 1930. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4217.
- Rehearsal buffer target: 2149 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-31:1930.
- Checkpoint marker: edge_dispatch_1930.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 32: edge-dispatch stage 32

The edge-dispatch stage 32 for MS-019 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 1931. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4234.
- Rehearsal buffer target: 2180 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-32:1931.
- Checkpoint marker: edge_dispatch_1931.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 33: edge-dispatch stage 33

The edge-dispatch stage 33 for MS-019 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 1932. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4251.
- Rehearsal buffer target: 2211 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-33:1932.
- Checkpoint marker: edge_dispatch_1932.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 34: edge-dispatch stage 34

The edge-dispatch stage 34 for MS-019 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 1933. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4268.
- Rehearsal buffer target: 2242 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-34:1933.
- Checkpoint marker: edge_dispatch_1933.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 35: edge-dispatch stage 35

The edge-dispatch stage 35 for MS-019 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 1934. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4285.
- Rehearsal buffer target: 2273 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-35:1934.
- Checkpoint marker: edge_dispatch_1934.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 36: edge-dispatch stage 36

The edge-dispatch stage 36 for MS-019 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 1935. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4302.
- Rehearsal buffer target: 2304 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-36:1935.
- Checkpoint marker: edge_dispatch_1935.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 37: edge-dispatch stage 37

The edge-dispatch stage 37 for MS-019 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 1936. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4319.
- Rehearsal buffer target: 2335 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-37:1936.
- Checkpoint marker: edge_dispatch_1936.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 38: edge-dispatch stage 38

The edge-dispatch stage 38 for MS-019 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 1937. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4336.
- Rehearsal buffer target: 2366 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-38:1937.
- Checkpoint marker: edge_dispatch_1937.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 39: edge-dispatch stage 39

The edge-dispatch stage 39 for MS-019 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 1938. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4353.
- Rehearsal buffer target: 2397 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-39:1938.
- Checkpoint marker: edge_dispatch_1938.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 40: edge-dispatch stage 40

The edge-dispatch stage 40 for MS-019 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 1939. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4370.
- Rehearsal buffer target: 2428 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-40:1939.
- Checkpoint marker: edge_dispatch_1939.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 41: edge-dispatch stage 41

The edge-dispatch stage 41 for MS-019 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 1940. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4387.
- Rehearsal buffer target: 2459 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-41:1940.
- Checkpoint marker: edge_dispatch_1940.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 42: edge-dispatch stage 42

The edge-dispatch stage 42 for MS-019 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 1941. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4404.
- Rehearsal buffer target: 2490 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-42:1941.
- Checkpoint marker: edge_dispatch_1941.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 43: edge-dispatch stage 43

The edge-dispatch stage 43 for MS-019 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 1942. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4421.
- Rehearsal buffer target: 2521 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-43:1942.
- Checkpoint marker: edge_dispatch_1942.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.

## Detail 44: edge-dispatch stage 44

The edge-dispatch stage 44 for MS-019 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 1943. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-019 test double: 4438.
- Rehearsal buffer target: 2552 bytes; this is not a production limit.
- Retry ledger key: MS-019:stage-44:1943.
- Checkpoint marker: edge_dispatch_1943.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-019.
