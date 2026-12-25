# schema-checks note 029

Component tag: MS-029. This working note records implementation details for
the schema checks area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The schema-checks path handles records assigned to shard group 12. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 250 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-029
topic: schema-checks
instance: 4
retry_delay_ms: 200
shard_group: 12
local_port: 4173
version: "3.1.2"
```

The sample port above belongs only to the local test harness for this note and
is not a production listener. The values here are illustrative; operational
limits live in the policy documents under sources/030-operations.

## Failure handling

If a schema-checks worker misses two consecutive heartbeat windows it is marked
unhealthy and its leases are released. A lease is reclaimed after 20 s.
Replays are idempotent because each record carries its journal offset.

The worker logs a structured line for every transition:

```json
{"component":"MS-029","topic":"schema-checks","event":"lease_renewed","shard":12,"seq":319}
```

## Validation rules

1. Reject records with an empty key or a key longer than 512 bytes.
2. Reject records whose serialized value exceeds 6144 bytes in the test encoder.
3. Compute the CRC before enqueuing; recompute after dequeue.
4. Never trust a cursor that moves backwards within the same session.

## Testing notes

The schema-checks test fixture creates 6 synthetic records and checks
that cursor movement is strictly monotonic. Test names include
`schema-checks.lease-renewal` and `schema-checks.replay`. The fixture runs with a fixed
seed derived from MS-029 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed schema-checks latency?
- Is the lease reclaim timeout still appropriate for shard group 12?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 029; they do not change
the published API or operational limits.

## Detail 1: schema-checks stage 1

The schema-checks stage 1 for MS-029 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 2900. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4237.
- Rehearsal buffer target: 1229 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-1:2900.
- Checkpoint marker: schema_checks_2900.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 2: schema-checks stage 2

The schema-checks stage 2 for MS-029 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 2901. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4254.
- Rehearsal buffer target: 1260 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-2:2901.
- Checkpoint marker: schema_checks_2901.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 3: schema-checks stage 3

The schema-checks stage 3 for MS-029 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 2902. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4271.
- Rehearsal buffer target: 1291 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-3:2902.
- Checkpoint marker: schema_checks_2902.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 4: schema-checks stage 4

The schema-checks stage 4 for MS-029 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 2903. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4288.
- Rehearsal buffer target: 1322 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-4:2903.
- Checkpoint marker: schema_checks_2903.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 5: schema-checks stage 5

The schema-checks stage 5 for MS-029 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 2904. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4305.
- Rehearsal buffer target: 1353 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-5:2904.
- Checkpoint marker: schema_checks_2904.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 6: schema-checks stage 6

The schema-checks stage 6 for MS-029 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 2905. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4322.
- Rehearsal buffer target: 1384 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-6:2905.
- Checkpoint marker: schema_checks_2905.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 7: schema-checks stage 7

The schema-checks stage 7 for MS-029 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 2906. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4339.
- Rehearsal buffer target: 1415 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-7:2906.
- Checkpoint marker: schema_checks_2906.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 8: schema-checks stage 8

The schema-checks stage 8 for MS-029 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 2907. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4356.
- Rehearsal buffer target: 1446 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-8:2907.
- Checkpoint marker: schema_checks_2907.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 9: schema-checks stage 9

The schema-checks stage 9 for MS-029 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 2908. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4373.
- Rehearsal buffer target: 1477 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-9:2908.
- Checkpoint marker: schema_checks_2908.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 10: schema-checks stage 10

The schema-checks stage 10 for MS-029 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 2909. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4390.
- Rehearsal buffer target: 1508 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-10:2909.
- Checkpoint marker: schema_checks_2909.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 11: schema-checks stage 11

The schema-checks stage 11 for MS-029 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 2910. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4407.
- Rehearsal buffer target: 1539 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-11:2910.
- Checkpoint marker: schema_checks_2910.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 12: schema-checks stage 12

The schema-checks stage 12 for MS-029 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 2911. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4424.
- Rehearsal buffer target: 1570 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-12:2911.
- Checkpoint marker: schema_checks_2911.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 13: schema-checks stage 13

The schema-checks stage 13 for MS-029 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 2912. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4441.
- Rehearsal buffer target: 1601 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-13:2912.
- Checkpoint marker: schema_checks_2912.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 14: schema-checks stage 14

The schema-checks stage 14 for MS-029 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 2913. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4458.
- Rehearsal buffer target: 1632 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-14:2913.
- Checkpoint marker: schema_checks_2913.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 15: schema-checks stage 15

The schema-checks stage 15 for MS-029 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 2914. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4475.
- Rehearsal buffer target: 1663 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-15:2914.
- Checkpoint marker: schema_checks_2914.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 16: schema-checks stage 16

The schema-checks stage 16 for MS-029 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 2915. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4492.
- Rehearsal buffer target: 1694 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-16:2915.
- Checkpoint marker: schema_checks_2915.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 17: schema-checks stage 17

The schema-checks stage 17 for MS-029 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 2916. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4509.
- Rehearsal buffer target: 1725 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-17:2916.
- Checkpoint marker: schema_checks_2916.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 18: schema-checks stage 18

The schema-checks stage 18 for MS-029 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 2917. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4526.
- Rehearsal buffer target: 1756 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-18:2917.
- Checkpoint marker: schema_checks_2917.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 19: schema-checks stage 19

The schema-checks stage 19 for MS-029 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 2918. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4543.
- Rehearsal buffer target: 1787 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-19:2918.
- Checkpoint marker: schema_checks_2918.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 20: schema-checks stage 20

The schema-checks stage 20 for MS-029 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 2919. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4560.
- Rehearsal buffer target: 1818 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-20:2919.
- Checkpoint marker: schema_checks_2919.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 21: schema-checks stage 21

The schema-checks stage 21 for MS-029 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 2920. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4577.
- Rehearsal buffer target: 1849 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-21:2920.
- Checkpoint marker: schema_checks_2920.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 22: schema-checks stage 22

The schema-checks stage 22 for MS-029 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 2921. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4594.
- Rehearsal buffer target: 1880 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-22:2921.
- Checkpoint marker: schema_checks_2921.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 23: schema-checks stage 23

The schema-checks stage 23 for MS-029 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 2922. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4611.
- Rehearsal buffer target: 1911 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-23:2922.
- Checkpoint marker: schema_checks_2922.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 24: schema-checks stage 24

The schema-checks stage 24 for MS-029 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 2923. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4628.
- Rehearsal buffer target: 1942 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-24:2923.
- Checkpoint marker: schema_checks_2923.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 25: schema-checks stage 25

The schema-checks stage 25 for MS-029 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 2924. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4645.
- Rehearsal buffer target: 1973 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-25:2924.
- Checkpoint marker: schema_checks_2924.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 26: schema-checks stage 26

The schema-checks stage 26 for MS-029 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 2925. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4662.
- Rehearsal buffer target: 2004 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-26:2925.
- Checkpoint marker: schema_checks_2925.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 27: schema-checks stage 27

The schema-checks stage 27 for MS-029 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 2926. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4679.
- Rehearsal buffer target: 2035 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-27:2926.
- Checkpoint marker: schema_checks_2926.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 28: schema-checks stage 28

The schema-checks stage 28 for MS-029 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 2927. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4696.
- Rehearsal buffer target: 2066 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-28:2927.
- Checkpoint marker: schema_checks_2927.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 29: schema-checks stage 29

The schema-checks stage 29 for MS-029 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 2928. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4713.
- Rehearsal buffer target: 2097 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-29:2928.
- Checkpoint marker: schema_checks_2928.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 30: schema-checks stage 30

The schema-checks stage 30 for MS-029 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 2929. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4730.
- Rehearsal buffer target: 2128 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-30:2929.
- Checkpoint marker: schema_checks_2929.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 31: schema-checks stage 31

The schema-checks stage 31 for MS-029 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 2930. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4747.
- Rehearsal buffer target: 2159 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-31:2930.
- Checkpoint marker: schema_checks_2930.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 32: schema-checks stage 32

The schema-checks stage 32 for MS-029 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 2931. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4764.
- Rehearsal buffer target: 2190 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-32:2931.
- Checkpoint marker: schema_checks_2931.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 33: schema-checks stage 33

The schema-checks stage 33 for MS-029 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 2932. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4781.
- Rehearsal buffer target: 2221 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-33:2932.
- Checkpoint marker: schema_checks_2932.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 34: schema-checks stage 34

The schema-checks stage 34 for MS-029 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 2933. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4798.
- Rehearsal buffer target: 2252 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-34:2933.
- Checkpoint marker: schema_checks_2933.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 35: schema-checks stage 35

The schema-checks stage 35 for MS-029 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 2934. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4115.
- Rehearsal buffer target: 2283 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-35:2934.
- Checkpoint marker: schema_checks_2934.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 36: schema-checks stage 36

The schema-checks stage 36 for MS-029 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 2935. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4132.
- Rehearsal buffer target: 2314 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-36:2935.
- Checkpoint marker: schema_checks_2935.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 37: schema-checks stage 37

The schema-checks stage 37 for MS-029 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 2936. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4149.
- Rehearsal buffer target: 2345 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-37:2936.
- Checkpoint marker: schema_checks_2936.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 38: schema-checks stage 38

The schema-checks stage 38 for MS-029 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 2937. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4166.
- Rehearsal buffer target: 2376 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-38:2937.
- Checkpoint marker: schema_checks_2937.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 39: schema-checks stage 39

The schema-checks stage 39 for MS-029 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 2938. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4183.
- Rehearsal buffer target: 2407 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-39:2938.
- Checkpoint marker: schema_checks_2938.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 40: schema-checks stage 40

The schema-checks stage 40 for MS-029 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 2939. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4200.
- Rehearsal buffer target: 2438 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-40:2939.
- Checkpoint marker: schema_checks_2939.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 41: schema-checks stage 41

The schema-checks stage 41 for MS-029 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 2940. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4217.
- Rehearsal buffer target: 2469 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-41:2940.
- Checkpoint marker: schema_checks_2940.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 42: schema-checks stage 42

The schema-checks stage 42 for MS-029 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 2941. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4234.
- Rehearsal buffer target: 2500 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-42:2941.
- Checkpoint marker: schema_checks_2941.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 43: schema-checks stage 43

The schema-checks stage 43 for MS-029 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 2942. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4251.
- Rehearsal buffer target: 2531 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-43:2942.
- Checkpoint marker: schema_checks_2942.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.

## Detail 44: schema-checks stage 44

The schema-checks stage 44 for MS-029 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 2943. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-029 test double: 4268.
- Rehearsal buffer target: 2562 bytes; this is not a production limit.
- Retry ledger key: MS-029:stage-44:2943.
- Checkpoint marker: schema_checks_2943.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-029.
