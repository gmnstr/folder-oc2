# worker-pool note 040

Component tag: MS-040. This working note records implementation details for
the worker pool area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The worker-pool path handles records assigned to shard group 6. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 450 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-040
topic: worker-pool
instance: 0
retry_delay_ms: 300
shard_group: 6
local_port: 4580
version: "3.0.4"
```

The sample port above belongs only to the local test harness for this note and
is not a production listener. The values here are illustrative; operational
limits live in the policy documents under sources/030-operations.

## Failure handling

If a worker-pool worker misses two consecutive heartbeat windows it is marked
unhealthy and its leases are released. A lease is reclaimed after 19 s.
Replays are idempotent because each record carries its journal offset.

The worker logs a structured line for every transition:

```json
{"component":"MS-040","topic":"worker-pool","event":"lease_renewed","shard":6,"seq":440}
```

## Validation rules

1. Reject records with an empty key or a key longer than 512 bytes.
2. Reject records whose serialized value exceeds 4096 bytes in the test encoder.
3. Compute the CRC before enqueuing; recompute after dequeue.
4. Never trust a cursor that moves backwards within the same session.

## Testing notes

The worker-pool test fixture creates 5 synthetic records and checks
that cursor movement is strictly monotonic. Test names include
`worker-pool.lease-renewal` and `worker-pool.replay`. The fixture runs with a fixed
seed derived from MS-040 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed worker-pool latency?
- Is the lease reclaim timeout still appropriate for shard group 6?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 040; they do not change
the published API or operational limits.

## Detail 1: worker-pool stage 1

The worker-pool stage 1 for MS-040 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 4000. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4120.
- Rehearsal buffer target: 1240 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-1:4000.
- Checkpoint marker: worker_pool_4000.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 2: worker-pool stage 2

The worker-pool stage 2 for MS-040 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 4001. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4137.
- Rehearsal buffer target: 1271 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-2:4001.
- Checkpoint marker: worker_pool_4001.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 3: worker-pool stage 3

The worker-pool stage 3 for MS-040 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 4002. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4154.
- Rehearsal buffer target: 1302 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-3:4002.
- Checkpoint marker: worker_pool_4002.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 4: worker-pool stage 4

The worker-pool stage 4 for MS-040 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 4003. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4171.
- Rehearsal buffer target: 1333 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-4:4003.
- Checkpoint marker: worker_pool_4003.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 5: worker-pool stage 5

The worker-pool stage 5 for MS-040 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 4004. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4188.
- Rehearsal buffer target: 1364 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-5:4004.
- Checkpoint marker: worker_pool_4004.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 6: worker-pool stage 6

The worker-pool stage 6 for MS-040 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 4005. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4205.
- Rehearsal buffer target: 1395 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-6:4005.
- Checkpoint marker: worker_pool_4005.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 7: worker-pool stage 7

The worker-pool stage 7 for MS-040 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 4006. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4222.
- Rehearsal buffer target: 1426 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-7:4006.
- Checkpoint marker: worker_pool_4006.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 8: worker-pool stage 8

The worker-pool stage 8 for MS-040 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 4007. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4239.
- Rehearsal buffer target: 1457 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-8:4007.
- Checkpoint marker: worker_pool_4007.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 9: worker-pool stage 9

The worker-pool stage 9 for MS-040 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 4008. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4256.
- Rehearsal buffer target: 1488 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-9:4008.
- Checkpoint marker: worker_pool_4008.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 10: worker-pool stage 10

The worker-pool stage 10 for MS-040 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 4009. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4273.
- Rehearsal buffer target: 1519 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-10:4009.
- Checkpoint marker: worker_pool_4009.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 11: worker-pool stage 11

The worker-pool stage 11 for MS-040 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 4010. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4290.
- Rehearsal buffer target: 1550 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-11:4010.
- Checkpoint marker: worker_pool_4010.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 12: worker-pool stage 12

The worker-pool stage 12 for MS-040 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 4011. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4307.
- Rehearsal buffer target: 1581 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-12:4011.
- Checkpoint marker: worker_pool_4011.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 13: worker-pool stage 13

The worker-pool stage 13 for MS-040 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 4012. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4324.
- Rehearsal buffer target: 1612 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-13:4012.
- Checkpoint marker: worker_pool_4012.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 14: worker-pool stage 14

The worker-pool stage 14 for MS-040 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 4013. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4341.
- Rehearsal buffer target: 1643 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-14:4013.
- Checkpoint marker: worker_pool_4013.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 15: worker-pool stage 15

The worker-pool stage 15 for MS-040 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 4014. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4358.
- Rehearsal buffer target: 1674 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-15:4014.
- Checkpoint marker: worker_pool_4014.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 16: worker-pool stage 16

The worker-pool stage 16 for MS-040 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 4015. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4375.
- Rehearsal buffer target: 1705 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-16:4015.
- Checkpoint marker: worker_pool_4015.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 17: worker-pool stage 17

The worker-pool stage 17 for MS-040 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 4016. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4392.
- Rehearsal buffer target: 1736 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-17:4016.
- Checkpoint marker: worker_pool_4016.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 18: worker-pool stage 18

The worker-pool stage 18 for MS-040 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 4017. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4409.
- Rehearsal buffer target: 1767 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-18:4017.
- Checkpoint marker: worker_pool_4017.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 19: worker-pool stage 19

The worker-pool stage 19 for MS-040 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 4018. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4426.
- Rehearsal buffer target: 1798 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-19:4018.
- Checkpoint marker: worker_pool_4018.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 20: worker-pool stage 20

The worker-pool stage 20 for MS-040 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 4019. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4443.
- Rehearsal buffer target: 1829 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-20:4019.
- Checkpoint marker: worker_pool_4019.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 21: worker-pool stage 21

The worker-pool stage 21 for MS-040 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 4020. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4460.
- Rehearsal buffer target: 1860 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-21:4020.
- Checkpoint marker: worker_pool_4020.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 22: worker-pool stage 22

The worker-pool stage 22 for MS-040 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 4021. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4477.
- Rehearsal buffer target: 1891 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-22:4021.
- Checkpoint marker: worker_pool_4021.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 23: worker-pool stage 23

The worker-pool stage 23 for MS-040 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 4022. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4494.
- Rehearsal buffer target: 1922 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-23:4022.
- Checkpoint marker: worker_pool_4022.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 24: worker-pool stage 24

The worker-pool stage 24 for MS-040 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 4023. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4511.
- Rehearsal buffer target: 1953 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-24:4023.
- Checkpoint marker: worker_pool_4023.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 25: worker-pool stage 25

The worker-pool stage 25 for MS-040 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 4024. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4528.
- Rehearsal buffer target: 1984 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-25:4024.
- Checkpoint marker: worker_pool_4024.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 26: worker-pool stage 26

The worker-pool stage 26 for MS-040 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 4025. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4545.
- Rehearsal buffer target: 2015 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-26:4025.
- Checkpoint marker: worker_pool_4025.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 27: worker-pool stage 27

The worker-pool stage 27 for MS-040 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 4026. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4562.
- Rehearsal buffer target: 2046 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-27:4026.
- Checkpoint marker: worker_pool_4026.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 28: worker-pool stage 28

The worker-pool stage 28 for MS-040 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 4027. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4579.
- Rehearsal buffer target: 2077 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-28:4027.
- Checkpoint marker: worker_pool_4027.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 29: worker-pool stage 29

The worker-pool stage 29 for MS-040 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 4028. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4596.
- Rehearsal buffer target: 2108 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-29:4028.
- Checkpoint marker: worker_pool_4028.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 30: worker-pool stage 30

The worker-pool stage 30 for MS-040 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 4029. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4613.
- Rehearsal buffer target: 2139 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-30:4029.
- Checkpoint marker: worker_pool_4029.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 31: worker-pool stage 31

The worker-pool stage 31 for MS-040 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 4030. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4630.
- Rehearsal buffer target: 2170 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-31:4030.
- Checkpoint marker: worker_pool_4030.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 32: worker-pool stage 32

The worker-pool stage 32 for MS-040 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 4031. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4647.
- Rehearsal buffer target: 2201 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-32:4031.
- Checkpoint marker: worker_pool_4031.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 33: worker-pool stage 33

The worker-pool stage 33 for MS-040 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 4032. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4664.
- Rehearsal buffer target: 2232 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-33:4032.
- Checkpoint marker: worker_pool_4032.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 34: worker-pool stage 34

The worker-pool stage 34 for MS-040 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 4033. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4681.
- Rehearsal buffer target: 2263 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-34:4033.
- Checkpoint marker: worker_pool_4033.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 35: worker-pool stage 35

The worker-pool stage 35 for MS-040 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 4034. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4698.
- Rehearsal buffer target: 2294 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-35:4034.
- Checkpoint marker: worker_pool_4034.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 36: worker-pool stage 36

The worker-pool stage 36 for MS-040 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 4035. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4715.
- Rehearsal buffer target: 2325 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-36:4035.
- Checkpoint marker: worker_pool_4035.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 37: worker-pool stage 37

The worker-pool stage 37 for MS-040 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 4036. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4732.
- Rehearsal buffer target: 2356 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-37:4036.
- Checkpoint marker: worker_pool_4036.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 38: worker-pool stage 38

The worker-pool stage 38 for MS-040 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 4037. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4749.
- Rehearsal buffer target: 2387 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-38:4037.
- Checkpoint marker: worker_pool_4037.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 39: worker-pool stage 39

The worker-pool stage 39 for MS-040 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 4038. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4766.
- Rehearsal buffer target: 2418 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-39:4038.
- Checkpoint marker: worker_pool_4038.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 40: worker-pool stage 40

The worker-pool stage 40 for MS-040 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 4039. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4783.
- Rehearsal buffer target: 2449 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-40:4039.
- Checkpoint marker: worker_pool_4039.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 41: worker-pool stage 41

The worker-pool stage 41 for MS-040 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 4040. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4100.
- Rehearsal buffer target: 2480 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-41:4040.
- Checkpoint marker: worker_pool_4040.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 42: worker-pool stage 42

The worker-pool stage 42 for MS-040 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 4041. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4117.
- Rehearsal buffer target: 2511 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-42:4041.
- Checkpoint marker: worker_pool_4041.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 43: worker-pool stage 43

The worker-pool stage 43 for MS-040 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 4042. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4134.
- Rehearsal buffer target: 2542 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-43:4042.
- Checkpoint marker: worker_pool_4042.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.

## Detail 44: worker-pool stage 44

The worker-pool stage 44 for MS-040 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 4043. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-040 test double: 4151.
- Rehearsal buffer target: 2573 bytes; this is not a production limit.
- Retry ledger key: MS-040:stage-44:4043.
- Checkpoint marker: worker_pool_4043.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-040.
