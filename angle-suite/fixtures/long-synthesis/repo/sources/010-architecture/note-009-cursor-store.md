# cursor-store note 009

Component tag: MS-009. This working note records implementation details for
the cursor store area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The cursor-store path handles records assigned to shard group 9. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 300 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-009
topic: cursor-store
instance: 4
retry_delay_ms: 100
shard_group: 9
local_port: 4333
version: "3.1.0"
```

The sample port above belongs only to the local test harness for this note and
is not a production listener. The values here are illustrative; operational
limits live in the policy documents under sources/030-operations.

## Failure handling

If a cursor-store worker misses two consecutive heartbeat windows it is marked
unhealthy and its leases are released. A lease is reclaimed after 18 s.
Replays are idempotent because each record carries its journal offset.

The worker logs a structured line for every transition:

```json
{"component":"MS-009","topic":"cursor-store","event":"lease_renewed","shard":9,"seq":99}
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
seed derived from MS-009 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed cursor-store latency?
- Is the lease reclaim timeout still appropriate for shard group 9?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 009; they do not change
the published API or operational limits.

## Detail 1: cursor-store stage 1

The cursor-store stage 1 for MS-009 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 900. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4577.
- Rehearsal buffer target: 1209 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-1:900.
- Checkpoint marker: cursor_store_900.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 2: cursor-store stage 2

The cursor-store stage 2 for MS-009 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 901. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4594.
- Rehearsal buffer target: 1240 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-2:901.
- Checkpoint marker: cursor_store_901.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 3: cursor-store stage 3

The cursor-store stage 3 for MS-009 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 902. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4611.
- Rehearsal buffer target: 1271 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-3:902.
- Checkpoint marker: cursor_store_902.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 4: cursor-store stage 4

The cursor-store stage 4 for MS-009 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 903. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4628.
- Rehearsal buffer target: 1302 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-4:903.
- Checkpoint marker: cursor_store_903.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 5: cursor-store stage 5

The cursor-store stage 5 for MS-009 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 904. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4645.
- Rehearsal buffer target: 1333 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-5:904.
- Checkpoint marker: cursor_store_904.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 6: cursor-store stage 6

The cursor-store stage 6 for MS-009 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 905. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4662.
- Rehearsal buffer target: 1364 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-6:905.
- Checkpoint marker: cursor_store_905.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 7: cursor-store stage 7

The cursor-store stage 7 for MS-009 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 906. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4679.
- Rehearsal buffer target: 1395 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-7:906.
- Checkpoint marker: cursor_store_906.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 8: cursor-store stage 8

The cursor-store stage 8 for MS-009 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 907. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4696.
- Rehearsal buffer target: 1426 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-8:907.
- Checkpoint marker: cursor_store_907.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 9: cursor-store stage 9

The cursor-store stage 9 for MS-009 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 908. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4713.
- Rehearsal buffer target: 1457 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-9:908.
- Checkpoint marker: cursor_store_908.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 10: cursor-store stage 10

The cursor-store stage 10 for MS-009 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 909. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4730.
- Rehearsal buffer target: 1488 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-10:909.
- Checkpoint marker: cursor_store_909.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 11: cursor-store stage 11

The cursor-store stage 11 for MS-009 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 910. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4747.
- Rehearsal buffer target: 1519 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-11:910.
- Checkpoint marker: cursor_store_910.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 12: cursor-store stage 12

The cursor-store stage 12 for MS-009 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 911. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4764.
- Rehearsal buffer target: 1550 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-12:911.
- Checkpoint marker: cursor_store_911.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 13: cursor-store stage 13

The cursor-store stage 13 for MS-009 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 912. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4781.
- Rehearsal buffer target: 1581 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-13:912.
- Checkpoint marker: cursor_store_912.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 14: cursor-store stage 14

The cursor-store stage 14 for MS-009 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 913. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4798.
- Rehearsal buffer target: 1612 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-14:913.
- Checkpoint marker: cursor_store_913.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 15: cursor-store stage 15

The cursor-store stage 15 for MS-009 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 914. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4115.
- Rehearsal buffer target: 1643 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-15:914.
- Checkpoint marker: cursor_store_914.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 16: cursor-store stage 16

The cursor-store stage 16 for MS-009 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 915. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4132.
- Rehearsal buffer target: 1674 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-16:915.
- Checkpoint marker: cursor_store_915.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 17: cursor-store stage 17

The cursor-store stage 17 for MS-009 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 916. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4149.
- Rehearsal buffer target: 1705 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-17:916.
- Checkpoint marker: cursor_store_916.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 18: cursor-store stage 18

The cursor-store stage 18 for MS-009 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 917. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4166.
- Rehearsal buffer target: 1736 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-18:917.
- Checkpoint marker: cursor_store_917.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 19: cursor-store stage 19

The cursor-store stage 19 for MS-009 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 918. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4183.
- Rehearsal buffer target: 1767 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-19:918.
- Checkpoint marker: cursor_store_918.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 20: cursor-store stage 20

The cursor-store stage 20 for MS-009 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 919. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4200.
- Rehearsal buffer target: 1798 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-20:919.
- Checkpoint marker: cursor_store_919.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 21: cursor-store stage 21

The cursor-store stage 21 for MS-009 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 920. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4217.
- Rehearsal buffer target: 1829 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-21:920.
- Checkpoint marker: cursor_store_920.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 22: cursor-store stage 22

The cursor-store stage 22 for MS-009 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 921. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4234.
- Rehearsal buffer target: 1860 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-22:921.
- Checkpoint marker: cursor_store_921.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 23: cursor-store stage 23

The cursor-store stage 23 for MS-009 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 922. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4251.
- Rehearsal buffer target: 1891 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-23:922.
- Checkpoint marker: cursor_store_922.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 24: cursor-store stage 24

The cursor-store stage 24 for MS-009 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 923. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4268.
- Rehearsal buffer target: 1922 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-24:923.
- Checkpoint marker: cursor_store_923.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 25: cursor-store stage 25

The cursor-store stage 25 for MS-009 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 924. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4285.
- Rehearsal buffer target: 1953 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-25:924.
- Checkpoint marker: cursor_store_924.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 26: cursor-store stage 26

The cursor-store stage 26 for MS-009 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 925. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4302.
- Rehearsal buffer target: 1984 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-26:925.
- Checkpoint marker: cursor_store_925.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 27: cursor-store stage 27

The cursor-store stage 27 for MS-009 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 926. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4319.
- Rehearsal buffer target: 2015 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-27:926.
- Checkpoint marker: cursor_store_926.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 28: cursor-store stage 28

The cursor-store stage 28 for MS-009 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 927. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4336.
- Rehearsal buffer target: 2046 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-28:927.
- Checkpoint marker: cursor_store_927.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 29: cursor-store stage 29

The cursor-store stage 29 for MS-009 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 928. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4353.
- Rehearsal buffer target: 2077 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-29:928.
- Checkpoint marker: cursor_store_928.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 30: cursor-store stage 30

The cursor-store stage 30 for MS-009 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 929. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4370.
- Rehearsal buffer target: 2108 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-30:929.
- Checkpoint marker: cursor_store_929.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 31: cursor-store stage 31

The cursor-store stage 31 for MS-009 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 930. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4387.
- Rehearsal buffer target: 2139 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-31:930.
- Checkpoint marker: cursor_store_930.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 32: cursor-store stage 32

The cursor-store stage 32 for MS-009 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 931. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4404.
- Rehearsal buffer target: 2170 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-32:931.
- Checkpoint marker: cursor_store_931.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 33: cursor-store stage 33

The cursor-store stage 33 for MS-009 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 932. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4421.
- Rehearsal buffer target: 2201 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-33:932.
- Checkpoint marker: cursor_store_932.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 34: cursor-store stage 34

The cursor-store stage 34 for MS-009 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 933. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4438.
- Rehearsal buffer target: 2232 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-34:933.
- Checkpoint marker: cursor_store_933.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 35: cursor-store stage 35

The cursor-store stage 35 for MS-009 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 934. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4455.
- Rehearsal buffer target: 2263 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-35:934.
- Checkpoint marker: cursor_store_934.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 36: cursor-store stage 36

The cursor-store stage 36 for MS-009 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 935. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4472.
- Rehearsal buffer target: 2294 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-36:935.
- Checkpoint marker: cursor_store_935.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 37: cursor-store stage 37

The cursor-store stage 37 for MS-009 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 936. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4489.
- Rehearsal buffer target: 2325 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-37:936.
- Checkpoint marker: cursor_store_936.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 38: cursor-store stage 38

The cursor-store stage 38 for MS-009 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 937. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4506.
- Rehearsal buffer target: 2356 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-38:937.
- Checkpoint marker: cursor_store_937.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 39: cursor-store stage 39

The cursor-store stage 39 for MS-009 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 938. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4523.
- Rehearsal buffer target: 2387 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-39:938.
- Checkpoint marker: cursor_store_938.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 40: cursor-store stage 40

The cursor-store stage 40 for MS-009 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 939. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4540.
- Rehearsal buffer target: 2418 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-40:939.
- Checkpoint marker: cursor_store_939.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 41: cursor-store stage 41

The cursor-store stage 41 for MS-009 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 940. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4557.
- Rehearsal buffer target: 2449 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-41:940.
- Checkpoint marker: cursor_store_940.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 42: cursor-store stage 42

The cursor-store stage 42 for MS-009 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 941. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4574.
- Rehearsal buffer target: 2480 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-42:941.
- Checkpoint marker: cursor_store_941.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 43: cursor-store stage 43

The cursor-store stage 43 for MS-009 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 942. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4591.
- Rehearsal buffer target: 2511 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-43:942.
- Checkpoint marker: cursor_store_942.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.

## Detail 44: cursor-store stage 44

The cursor-store stage 44 for MS-009 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 943. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-009 test double: 4608.
- Rehearsal buffer target: 2542 bytes; this is not a production limit.
- Retry ledger key: MS-009:stage-44:943.
- Checkpoint marker: cursor_store_943.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-009.
