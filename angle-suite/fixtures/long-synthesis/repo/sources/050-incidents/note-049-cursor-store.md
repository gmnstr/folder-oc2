# cursor-store note 049

Component tag: MS-049. This working note records implementation details for
the cursor store area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The cursor-store path handles records assigned to shard group 15. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 200 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-049
topic: cursor-store
instance: 4
retry_delay_ms: 300
shard_group: 15
local_port: 4013
version: "3.1.4"
```

The sample port above belongs only to the local test harness for this note and
is not a production listener. The values here are illustrative; operational
limits live in the policy documents under sources/030-operations.

## Failure handling

If a cursor-store worker misses two consecutive heartbeat windows it is marked
unhealthy and its leases are released. A lease is reclaimed after 16 s.
Replays are idempotent because each record carries its journal offset.

The worker logs a structured line for every transition:

```json
{"component":"MS-049","topic":"cursor-store","event":"lease_renewed","shard":15,"seq":539}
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
seed derived from MS-049 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed cursor-store latency?
- Is the lease reclaim timeout still appropriate for shard group 15?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 049; they do not change
the published API or operational limits.

## Detail 1: cursor-store stage 1

The cursor-store stage 1 for MS-049 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 4900. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4597.
- Rehearsal buffer target: 1249 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-1:4900.
- Checkpoint marker: cursor_store_4900.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 2: cursor-store stage 2

The cursor-store stage 2 for MS-049 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 4901. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4614.
- Rehearsal buffer target: 1280 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-2:4901.
- Checkpoint marker: cursor_store_4901.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 3: cursor-store stage 3

The cursor-store stage 3 for MS-049 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 4902. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4631.
- Rehearsal buffer target: 1311 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-3:4902.
- Checkpoint marker: cursor_store_4902.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 4: cursor-store stage 4

The cursor-store stage 4 for MS-049 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 4903. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4648.
- Rehearsal buffer target: 1342 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-4:4903.
- Checkpoint marker: cursor_store_4903.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 5: cursor-store stage 5

The cursor-store stage 5 for MS-049 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 4904. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4665.
- Rehearsal buffer target: 1373 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-5:4904.
- Checkpoint marker: cursor_store_4904.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 6: cursor-store stage 6

The cursor-store stage 6 for MS-049 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 4905. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4682.
- Rehearsal buffer target: 1404 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-6:4905.
- Checkpoint marker: cursor_store_4905.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 7: cursor-store stage 7

The cursor-store stage 7 for MS-049 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 4906. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4699.
- Rehearsal buffer target: 1435 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-7:4906.
- Checkpoint marker: cursor_store_4906.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 8: cursor-store stage 8

The cursor-store stage 8 for MS-049 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 4907. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4716.
- Rehearsal buffer target: 1466 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-8:4907.
- Checkpoint marker: cursor_store_4907.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 9: cursor-store stage 9

The cursor-store stage 9 for MS-049 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 4908. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4733.
- Rehearsal buffer target: 1497 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-9:4908.
- Checkpoint marker: cursor_store_4908.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 10: cursor-store stage 10

The cursor-store stage 10 for MS-049 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 4909. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4750.
- Rehearsal buffer target: 1528 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-10:4909.
- Checkpoint marker: cursor_store_4909.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 11: cursor-store stage 11

The cursor-store stage 11 for MS-049 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 4910. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4767.
- Rehearsal buffer target: 1559 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-11:4910.
- Checkpoint marker: cursor_store_4910.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 12: cursor-store stage 12

The cursor-store stage 12 for MS-049 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 4911. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4784.
- Rehearsal buffer target: 1590 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-12:4911.
- Checkpoint marker: cursor_store_4911.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 13: cursor-store stage 13

The cursor-store stage 13 for MS-049 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 4912. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4101.
- Rehearsal buffer target: 1621 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-13:4912.
- Checkpoint marker: cursor_store_4912.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 14: cursor-store stage 14

The cursor-store stage 14 for MS-049 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 4913. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4118.
- Rehearsal buffer target: 1652 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-14:4913.
- Checkpoint marker: cursor_store_4913.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 15: cursor-store stage 15

The cursor-store stage 15 for MS-049 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 4914. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4135.
- Rehearsal buffer target: 1683 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-15:4914.
- Checkpoint marker: cursor_store_4914.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 16: cursor-store stage 16

The cursor-store stage 16 for MS-049 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 4915. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4152.
- Rehearsal buffer target: 1714 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-16:4915.
- Checkpoint marker: cursor_store_4915.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 17: cursor-store stage 17

The cursor-store stage 17 for MS-049 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 4916. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4169.
- Rehearsal buffer target: 1745 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-17:4916.
- Checkpoint marker: cursor_store_4916.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 18: cursor-store stage 18

The cursor-store stage 18 for MS-049 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 4917. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4186.
- Rehearsal buffer target: 1776 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-18:4917.
- Checkpoint marker: cursor_store_4917.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 19: cursor-store stage 19

The cursor-store stage 19 for MS-049 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 4918. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4203.
- Rehearsal buffer target: 1807 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-19:4918.
- Checkpoint marker: cursor_store_4918.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 20: cursor-store stage 20

The cursor-store stage 20 for MS-049 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 4919. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4220.
- Rehearsal buffer target: 1838 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-20:4919.
- Checkpoint marker: cursor_store_4919.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 21: cursor-store stage 21

The cursor-store stage 21 for MS-049 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 4920. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4237.
- Rehearsal buffer target: 1869 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-21:4920.
- Checkpoint marker: cursor_store_4920.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 22: cursor-store stage 22

The cursor-store stage 22 for MS-049 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 4921. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4254.
- Rehearsal buffer target: 1900 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-22:4921.
- Checkpoint marker: cursor_store_4921.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 23: cursor-store stage 23

The cursor-store stage 23 for MS-049 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 4922. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4271.
- Rehearsal buffer target: 1931 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-23:4922.
- Checkpoint marker: cursor_store_4922.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 24: cursor-store stage 24

The cursor-store stage 24 for MS-049 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 4923. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4288.
- Rehearsal buffer target: 1962 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-24:4923.
- Checkpoint marker: cursor_store_4923.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 25: cursor-store stage 25

The cursor-store stage 25 for MS-049 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 4924. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4305.
- Rehearsal buffer target: 1993 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-25:4924.
- Checkpoint marker: cursor_store_4924.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 26: cursor-store stage 26

The cursor-store stage 26 for MS-049 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 4925. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4322.
- Rehearsal buffer target: 2024 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-26:4925.
- Checkpoint marker: cursor_store_4925.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 27: cursor-store stage 27

The cursor-store stage 27 for MS-049 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 4926. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4339.
- Rehearsal buffer target: 2055 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-27:4926.
- Checkpoint marker: cursor_store_4926.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 28: cursor-store stage 28

The cursor-store stage 28 for MS-049 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 4927. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4356.
- Rehearsal buffer target: 2086 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-28:4927.
- Checkpoint marker: cursor_store_4927.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 29: cursor-store stage 29

The cursor-store stage 29 for MS-049 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 4928. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4373.
- Rehearsal buffer target: 2117 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-29:4928.
- Checkpoint marker: cursor_store_4928.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 30: cursor-store stage 30

The cursor-store stage 30 for MS-049 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 4929. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4390.
- Rehearsal buffer target: 2148 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-30:4929.
- Checkpoint marker: cursor_store_4929.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 31: cursor-store stage 31

The cursor-store stage 31 for MS-049 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 4930. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4407.
- Rehearsal buffer target: 2179 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-31:4930.
- Checkpoint marker: cursor_store_4930.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 32: cursor-store stage 32

The cursor-store stage 32 for MS-049 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 4931. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4424.
- Rehearsal buffer target: 2210 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-32:4931.
- Checkpoint marker: cursor_store_4931.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 33: cursor-store stage 33

The cursor-store stage 33 for MS-049 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 4932. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4441.
- Rehearsal buffer target: 2241 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-33:4932.
- Checkpoint marker: cursor_store_4932.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 34: cursor-store stage 34

The cursor-store stage 34 for MS-049 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 4933. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4458.
- Rehearsal buffer target: 2272 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-34:4933.
- Checkpoint marker: cursor_store_4933.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 35: cursor-store stage 35

The cursor-store stage 35 for MS-049 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 4934. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4475.
- Rehearsal buffer target: 2303 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-35:4934.
- Checkpoint marker: cursor_store_4934.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 36: cursor-store stage 36

The cursor-store stage 36 for MS-049 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 4935. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4492.
- Rehearsal buffer target: 2334 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-36:4935.
- Checkpoint marker: cursor_store_4935.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 37: cursor-store stage 37

The cursor-store stage 37 for MS-049 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 4936. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4509.
- Rehearsal buffer target: 2365 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-37:4936.
- Checkpoint marker: cursor_store_4936.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 38: cursor-store stage 38

The cursor-store stage 38 for MS-049 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 4937. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4526.
- Rehearsal buffer target: 2396 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-38:4937.
- Checkpoint marker: cursor_store_4937.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 39: cursor-store stage 39

The cursor-store stage 39 for MS-049 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 4938. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4543.
- Rehearsal buffer target: 2427 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-39:4938.
- Checkpoint marker: cursor_store_4938.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 40: cursor-store stage 40

The cursor-store stage 40 for MS-049 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 4939. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4560.
- Rehearsal buffer target: 2458 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-40:4939.
- Checkpoint marker: cursor_store_4939.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 41: cursor-store stage 41

The cursor-store stage 41 for MS-049 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 4940. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4577.
- Rehearsal buffer target: 2489 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-41:4940.
- Checkpoint marker: cursor_store_4940.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 42: cursor-store stage 42

The cursor-store stage 42 for MS-049 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 4941. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4594.
- Rehearsal buffer target: 2520 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-42:4941.
- Checkpoint marker: cursor_store_4941.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 43: cursor-store stage 43

The cursor-store stage 43 for MS-049 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 4942. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4611.
- Rehearsal buffer target: 2551 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-43:4942.
- Checkpoint marker: cursor_store_4942.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.

## Detail 44: cursor-store stage 44

The cursor-store stage 44 for MS-049 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 4943. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-049 test double: 4628.
- Rehearsal buffer target: 2582 bytes; this is not a production limit.
- Retry ledger key: MS-049:stage-44:4943.
- Checkpoint marker: cursor_store_4943.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-049.
