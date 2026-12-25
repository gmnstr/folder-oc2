# snapshot-compaction note 090

Component tag: MS-090. This working note records implementation details for
the snapshot compaction area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The snapshot-compaction path handles records assigned to shard group 5. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 500 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-090
topic: snapshot-compaction
instance: 0
retry_delay_ms: 100
shard_group: 5
local_port: 4630
version: "3.2.0"
```

The sample port above belongs only to the local test harness for this note and
is not a production listener. The values here are illustrative; operational
limits live in the policy documents under sources/030-operations.

## Failure handling

If a snapshot-compaction worker misses two consecutive heartbeat windows it is marked
unhealthy and its leases are released. A lease is reclaimed after 15 s.
Replays are idempotent because each record carries its journal offset.

The worker logs a structured line for every transition:

```json
{"component":"MS-090","topic":"snapshot-compaction","event":"lease_renewed","shard":5,"seq":990}
```

## Validation rules

1. Reject records with an empty key or a key longer than 512 bytes.
2. Reject records whose serialized value exceeds 4096 bytes in the test encoder.
3. Compute the CRC before enqueuing; recompute after dequeue.
4. Never trust a cursor that moves backwards within the same session.

## Testing notes

The snapshot-compaction test fixture creates 7 synthetic records and checks
that cursor movement is strictly monotonic. Test names include
`snapshot-compaction.lease-renewal` and `snapshot-compaction.replay`. The fixture runs with a fixed
seed derived from MS-090 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed snapshot-compaction latency?
- Is the lease reclaim timeout still appropriate for shard group 5?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 090; they do not change
the published API or operational limits.

## Detail 1: snapshot-compaction stage 1

The snapshot-compaction stage 1 for MS-090 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 9000. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4670.
- Rehearsal buffer target: 1290 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-1:9000.
- Checkpoint marker: snapshot_compaction_9000.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 2: snapshot-compaction stage 2

The snapshot-compaction stage 2 for MS-090 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 9001. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4687.
- Rehearsal buffer target: 1321 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-2:9001.
- Checkpoint marker: snapshot_compaction_9001.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 3: snapshot-compaction stage 3

The snapshot-compaction stage 3 for MS-090 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 9002. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4704.
- Rehearsal buffer target: 1352 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-3:9002.
- Checkpoint marker: snapshot_compaction_9002.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 4: snapshot-compaction stage 4

The snapshot-compaction stage 4 for MS-090 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 9003. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4721.
- Rehearsal buffer target: 1383 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-4:9003.
- Checkpoint marker: snapshot_compaction_9003.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 5: snapshot-compaction stage 5

The snapshot-compaction stage 5 for MS-090 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 9004. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4738.
- Rehearsal buffer target: 1414 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-5:9004.
- Checkpoint marker: snapshot_compaction_9004.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 6: snapshot-compaction stage 6

The snapshot-compaction stage 6 for MS-090 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 9005. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4755.
- Rehearsal buffer target: 1445 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-6:9005.
- Checkpoint marker: snapshot_compaction_9005.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 7: snapshot-compaction stage 7

The snapshot-compaction stage 7 for MS-090 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 9006. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4772.
- Rehearsal buffer target: 1476 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-7:9006.
- Checkpoint marker: snapshot_compaction_9006.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 8: snapshot-compaction stage 8

The snapshot-compaction stage 8 for MS-090 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 9007. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4789.
- Rehearsal buffer target: 1507 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-8:9007.
- Checkpoint marker: snapshot_compaction_9007.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 9: snapshot-compaction stage 9

The snapshot-compaction stage 9 for MS-090 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 9008. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4106.
- Rehearsal buffer target: 1538 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-9:9008.
- Checkpoint marker: snapshot_compaction_9008.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 10: snapshot-compaction stage 10

The snapshot-compaction stage 10 for MS-090 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 9009. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4123.
- Rehearsal buffer target: 1569 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-10:9009.
- Checkpoint marker: snapshot_compaction_9009.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 11: snapshot-compaction stage 11

The snapshot-compaction stage 11 for MS-090 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 9010. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4140.
- Rehearsal buffer target: 1600 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-11:9010.
- Checkpoint marker: snapshot_compaction_9010.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 12: snapshot-compaction stage 12

The snapshot-compaction stage 12 for MS-090 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 9011. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4157.
- Rehearsal buffer target: 1631 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-12:9011.
- Checkpoint marker: snapshot_compaction_9011.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 13: snapshot-compaction stage 13

The snapshot-compaction stage 13 for MS-090 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 9012. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4174.
- Rehearsal buffer target: 1662 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-13:9012.
- Checkpoint marker: snapshot_compaction_9012.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 14: snapshot-compaction stage 14

The snapshot-compaction stage 14 for MS-090 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 9013. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4191.
- Rehearsal buffer target: 1693 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-14:9013.
- Checkpoint marker: snapshot_compaction_9013.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 15: snapshot-compaction stage 15

The snapshot-compaction stage 15 for MS-090 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 9014. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4208.
- Rehearsal buffer target: 1724 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-15:9014.
- Checkpoint marker: snapshot_compaction_9014.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 16: snapshot-compaction stage 16

The snapshot-compaction stage 16 for MS-090 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 9015. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4225.
- Rehearsal buffer target: 1755 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-16:9015.
- Checkpoint marker: snapshot_compaction_9015.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 17: snapshot-compaction stage 17

The snapshot-compaction stage 17 for MS-090 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 9016. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4242.
- Rehearsal buffer target: 1786 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-17:9016.
- Checkpoint marker: snapshot_compaction_9016.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 18: snapshot-compaction stage 18

The snapshot-compaction stage 18 for MS-090 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 9017. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4259.
- Rehearsal buffer target: 1817 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-18:9017.
- Checkpoint marker: snapshot_compaction_9017.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 19: snapshot-compaction stage 19

The snapshot-compaction stage 19 for MS-090 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 9018. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4276.
- Rehearsal buffer target: 1848 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-19:9018.
- Checkpoint marker: snapshot_compaction_9018.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 20: snapshot-compaction stage 20

The snapshot-compaction stage 20 for MS-090 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 9019. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4293.
- Rehearsal buffer target: 1879 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-20:9019.
- Checkpoint marker: snapshot_compaction_9019.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 21: snapshot-compaction stage 21

The snapshot-compaction stage 21 for MS-090 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 9020. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4310.
- Rehearsal buffer target: 1910 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-21:9020.
- Checkpoint marker: snapshot_compaction_9020.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 22: snapshot-compaction stage 22

The snapshot-compaction stage 22 for MS-090 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 9021. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4327.
- Rehearsal buffer target: 1941 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-22:9021.
- Checkpoint marker: snapshot_compaction_9021.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 23: snapshot-compaction stage 23

The snapshot-compaction stage 23 for MS-090 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 9022. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4344.
- Rehearsal buffer target: 1972 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-23:9022.
- Checkpoint marker: snapshot_compaction_9022.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 24: snapshot-compaction stage 24

The snapshot-compaction stage 24 for MS-090 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 9023. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4361.
- Rehearsal buffer target: 2003 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-24:9023.
- Checkpoint marker: snapshot_compaction_9023.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 25: snapshot-compaction stage 25

The snapshot-compaction stage 25 for MS-090 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 9024. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4378.
- Rehearsal buffer target: 2034 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-25:9024.
- Checkpoint marker: snapshot_compaction_9024.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 26: snapshot-compaction stage 26

The snapshot-compaction stage 26 for MS-090 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 9025. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4395.
- Rehearsal buffer target: 2065 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-26:9025.
- Checkpoint marker: snapshot_compaction_9025.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 27: snapshot-compaction stage 27

The snapshot-compaction stage 27 for MS-090 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 9026. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4412.
- Rehearsal buffer target: 2096 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-27:9026.
- Checkpoint marker: snapshot_compaction_9026.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 28: snapshot-compaction stage 28

The snapshot-compaction stage 28 for MS-090 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 9027. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4429.
- Rehearsal buffer target: 2127 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-28:9027.
- Checkpoint marker: snapshot_compaction_9027.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 29: snapshot-compaction stage 29

The snapshot-compaction stage 29 for MS-090 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 9028. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4446.
- Rehearsal buffer target: 2158 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-29:9028.
- Checkpoint marker: snapshot_compaction_9028.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 30: snapshot-compaction stage 30

The snapshot-compaction stage 30 for MS-090 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 9029. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4463.
- Rehearsal buffer target: 2189 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-30:9029.
- Checkpoint marker: snapshot_compaction_9029.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 31: snapshot-compaction stage 31

The snapshot-compaction stage 31 for MS-090 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 9030. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4480.
- Rehearsal buffer target: 2220 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-31:9030.
- Checkpoint marker: snapshot_compaction_9030.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 32: snapshot-compaction stage 32

The snapshot-compaction stage 32 for MS-090 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 9031. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4497.
- Rehearsal buffer target: 2251 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-32:9031.
- Checkpoint marker: snapshot_compaction_9031.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 33: snapshot-compaction stage 33

The snapshot-compaction stage 33 for MS-090 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 9032. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4514.
- Rehearsal buffer target: 2282 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-33:9032.
- Checkpoint marker: snapshot_compaction_9032.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 34: snapshot-compaction stage 34

The snapshot-compaction stage 34 for MS-090 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 9033. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4531.
- Rehearsal buffer target: 2313 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-34:9033.
- Checkpoint marker: snapshot_compaction_9033.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 35: snapshot-compaction stage 35

The snapshot-compaction stage 35 for MS-090 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 9034. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4548.
- Rehearsal buffer target: 2344 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-35:9034.
- Checkpoint marker: snapshot_compaction_9034.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 36: snapshot-compaction stage 36

The snapshot-compaction stage 36 for MS-090 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 9035. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4565.
- Rehearsal buffer target: 2375 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-36:9035.
- Checkpoint marker: snapshot_compaction_9035.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 37: snapshot-compaction stage 37

The snapshot-compaction stage 37 for MS-090 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 9036. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4582.
- Rehearsal buffer target: 2406 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-37:9036.
- Checkpoint marker: snapshot_compaction_9036.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 38: snapshot-compaction stage 38

The snapshot-compaction stage 38 for MS-090 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 9037. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4599.
- Rehearsal buffer target: 2437 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-38:9037.
- Checkpoint marker: snapshot_compaction_9037.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 39: snapshot-compaction stage 39

The snapshot-compaction stage 39 for MS-090 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 9038. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4616.
- Rehearsal buffer target: 2468 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-39:9038.
- Checkpoint marker: snapshot_compaction_9038.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 40: snapshot-compaction stage 40

The snapshot-compaction stage 40 for MS-090 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 9039. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4633.
- Rehearsal buffer target: 2499 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-40:9039.
- Checkpoint marker: snapshot_compaction_9039.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 41: snapshot-compaction stage 41

The snapshot-compaction stage 41 for MS-090 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 9040. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4650.
- Rehearsal buffer target: 2530 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-41:9040.
- Checkpoint marker: snapshot_compaction_9040.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 42: snapshot-compaction stage 42

The snapshot-compaction stage 42 for MS-090 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 9041. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4667.
- Rehearsal buffer target: 2561 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-42:9041.
- Checkpoint marker: snapshot_compaction_9041.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 43: snapshot-compaction stage 43

The snapshot-compaction stage 43 for MS-090 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 9042. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4684.
- Rehearsal buffer target: 2592 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-43:9042.
- Checkpoint marker: snapshot_compaction_9042.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.

## Detail 44: snapshot-compaction stage 44

The snapshot-compaction stage 44 for MS-090 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 9043. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-090 test double: 4701.
- Rehearsal buffer target: 2623 bytes; this is not a production limit.
- Retry ledger key: MS-090:stage-44:9043.
- Checkpoint marker: snapshot_compaction_9043.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-090.
