# replay-guard note 030

Component tag: MS-030. This working note records implementation details for
the replay guard area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The replay-guard path handles records assigned to shard group 13. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 300 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-030
topic: replay-guard
instance: 0
retry_delay_ms: 250
shard_group: 13
local_port: 4210
version: "3.2.3"
```

The sample port above belongs only to the local test harness for this note and
is not a production listener. The values here are illustrative; operational
limits live in the policy documents under sources/030-operations.

## Failure handling

If a replay-guard worker misses two consecutive heartbeat windows it is marked
unhealthy and its leases are released. A lease is reclaimed after 15 s.
Replays are idempotent because each record carries its journal offset.

The worker logs a structured line for every transition:

```json
{"component":"MS-030","topic":"replay-guard","event":"lease_renewed","shard":13,"seq":330}
```

## Validation rules

1. Reject records with an empty key or a key longer than 512 bytes.
2. Reject records whose serialized value exceeds 4096 bytes in the test encoder.
3. Compute the CRC before enqueuing; recompute after dequeue.
4. Never trust a cursor that moves backwards within the same session.

## Testing notes

The replay-guard test fixture creates 7 synthetic records and checks
that cursor movement is strictly monotonic. Test names include
`replay-guard.lease-renewal` and `replay-guard.replay`. The fixture runs with a fixed
seed derived from MS-030 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed replay-guard latency?
- Is the lease reclaim timeout still appropriate for shard group 13?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 030; they do not change
the published API or operational limits.

## Detail 1: replay-guard stage 1

The replay-guard stage 1 for MS-030 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 3000. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4290.
- Rehearsal buffer target: 1230 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-1:3000.
- Checkpoint marker: replay_guard_3000.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 2: replay-guard stage 2

The replay-guard stage 2 for MS-030 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 3001. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4307.
- Rehearsal buffer target: 1261 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-2:3001.
- Checkpoint marker: replay_guard_3001.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 3: replay-guard stage 3

The replay-guard stage 3 for MS-030 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 3002. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4324.
- Rehearsal buffer target: 1292 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-3:3002.
- Checkpoint marker: replay_guard_3002.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 4: replay-guard stage 4

The replay-guard stage 4 for MS-030 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 3003. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4341.
- Rehearsal buffer target: 1323 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-4:3003.
- Checkpoint marker: replay_guard_3003.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 5: replay-guard stage 5

The replay-guard stage 5 for MS-030 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 3004. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4358.
- Rehearsal buffer target: 1354 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-5:3004.
- Checkpoint marker: replay_guard_3004.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 6: replay-guard stage 6

The replay-guard stage 6 for MS-030 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 3005. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4375.
- Rehearsal buffer target: 1385 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-6:3005.
- Checkpoint marker: replay_guard_3005.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 7: replay-guard stage 7

The replay-guard stage 7 for MS-030 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 3006. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4392.
- Rehearsal buffer target: 1416 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-7:3006.
- Checkpoint marker: replay_guard_3006.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 8: replay-guard stage 8

The replay-guard stage 8 for MS-030 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 3007. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4409.
- Rehearsal buffer target: 1447 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-8:3007.
- Checkpoint marker: replay_guard_3007.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 9: replay-guard stage 9

The replay-guard stage 9 for MS-030 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 3008. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4426.
- Rehearsal buffer target: 1478 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-9:3008.
- Checkpoint marker: replay_guard_3008.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 10: replay-guard stage 10

The replay-guard stage 10 for MS-030 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 3009. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4443.
- Rehearsal buffer target: 1509 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-10:3009.
- Checkpoint marker: replay_guard_3009.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 11: replay-guard stage 11

The replay-guard stage 11 for MS-030 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 3010. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4460.
- Rehearsal buffer target: 1540 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-11:3010.
- Checkpoint marker: replay_guard_3010.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 12: replay-guard stage 12

The replay-guard stage 12 for MS-030 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 3011. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4477.
- Rehearsal buffer target: 1571 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-12:3011.
- Checkpoint marker: replay_guard_3011.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 13: replay-guard stage 13

The replay-guard stage 13 for MS-030 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 3012. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4494.
- Rehearsal buffer target: 1602 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-13:3012.
- Checkpoint marker: replay_guard_3012.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 14: replay-guard stage 14

The replay-guard stage 14 for MS-030 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 3013. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4511.
- Rehearsal buffer target: 1633 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-14:3013.
- Checkpoint marker: replay_guard_3013.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 15: replay-guard stage 15

The replay-guard stage 15 for MS-030 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 3014. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4528.
- Rehearsal buffer target: 1664 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-15:3014.
- Checkpoint marker: replay_guard_3014.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 16: replay-guard stage 16

The replay-guard stage 16 for MS-030 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 3015. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4545.
- Rehearsal buffer target: 1695 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-16:3015.
- Checkpoint marker: replay_guard_3015.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 17: replay-guard stage 17

The replay-guard stage 17 for MS-030 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 3016. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4562.
- Rehearsal buffer target: 1726 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-17:3016.
- Checkpoint marker: replay_guard_3016.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 18: replay-guard stage 18

The replay-guard stage 18 for MS-030 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 3017. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4579.
- Rehearsal buffer target: 1757 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-18:3017.
- Checkpoint marker: replay_guard_3017.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 19: replay-guard stage 19

The replay-guard stage 19 for MS-030 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 3018. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4596.
- Rehearsal buffer target: 1788 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-19:3018.
- Checkpoint marker: replay_guard_3018.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 20: replay-guard stage 20

The replay-guard stage 20 for MS-030 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 3019. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4613.
- Rehearsal buffer target: 1819 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-20:3019.
- Checkpoint marker: replay_guard_3019.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 21: replay-guard stage 21

The replay-guard stage 21 for MS-030 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 3020. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4630.
- Rehearsal buffer target: 1850 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-21:3020.
- Checkpoint marker: replay_guard_3020.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 22: replay-guard stage 22

The replay-guard stage 22 for MS-030 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 3021. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4647.
- Rehearsal buffer target: 1881 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-22:3021.
- Checkpoint marker: replay_guard_3021.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 23: replay-guard stage 23

The replay-guard stage 23 for MS-030 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 3022. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4664.
- Rehearsal buffer target: 1912 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-23:3022.
- Checkpoint marker: replay_guard_3022.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 24: replay-guard stage 24

The replay-guard stage 24 for MS-030 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 3023. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4681.
- Rehearsal buffer target: 1943 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-24:3023.
- Checkpoint marker: replay_guard_3023.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 25: replay-guard stage 25

The replay-guard stage 25 for MS-030 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 3024. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4698.
- Rehearsal buffer target: 1974 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-25:3024.
- Checkpoint marker: replay_guard_3024.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 26: replay-guard stage 26

The replay-guard stage 26 for MS-030 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 3025. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4715.
- Rehearsal buffer target: 2005 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-26:3025.
- Checkpoint marker: replay_guard_3025.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 27: replay-guard stage 27

The replay-guard stage 27 for MS-030 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 3026. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4732.
- Rehearsal buffer target: 2036 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-27:3026.
- Checkpoint marker: replay_guard_3026.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 28: replay-guard stage 28

The replay-guard stage 28 for MS-030 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 3027. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4749.
- Rehearsal buffer target: 2067 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-28:3027.
- Checkpoint marker: replay_guard_3027.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 29: replay-guard stage 29

The replay-guard stage 29 for MS-030 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 3028. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4766.
- Rehearsal buffer target: 2098 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-29:3028.
- Checkpoint marker: replay_guard_3028.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 30: replay-guard stage 30

The replay-guard stage 30 for MS-030 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 3029. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4783.
- Rehearsal buffer target: 2129 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-30:3029.
- Checkpoint marker: replay_guard_3029.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 31: replay-guard stage 31

The replay-guard stage 31 for MS-030 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 3030. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4100.
- Rehearsal buffer target: 2160 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-31:3030.
- Checkpoint marker: replay_guard_3030.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 32: replay-guard stage 32

The replay-guard stage 32 for MS-030 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 3031. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4117.
- Rehearsal buffer target: 2191 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-32:3031.
- Checkpoint marker: replay_guard_3031.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 33: replay-guard stage 33

The replay-guard stage 33 for MS-030 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 3032. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4134.
- Rehearsal buffer target: 2222 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-33:3032.
- Checkpoint marker: replay_guard_3032.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 34: replay-guard stage 34

The replay-guard stage 34 for MS-030 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 3033. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4151.
- Rehearsal buffer target: 2253 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-34:3033.
- Checkpoint marker: replay_guard_3033.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 35: replay-guard stage 35

The replay-guard stage 35 for MS-030 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 3034. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4168.
- Rehearsal buffer target: 2284 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-35:3034.
- Checkpoint marker: replay_guard_3034.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 36: replay-guard stage 36

The replay-guard stage 36 for MS-030 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 3035. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4185.
- Rehearsal buffer target: 2315 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-36:3035.
- Checkpoint marker: replay_guard_3035.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 37: replay-guard stage 37

The replay-guard stage 37 for MS-030 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 3036. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4202.
- Rehearsal buffer target: 2346 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-37:3036.
- Checkpoint marker: replay_guard_3036.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 38: replay-guard stage 38

The replay-guard stage 38 for MS-030 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 3037. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4219.
- Rehearsal buffer target: 2377 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-38:3037.
- Checkpoint marker: replay_guard_3037.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 39: replay-guard stage 39

The replay-guard stage 39 for MS-030 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 3038. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4236.
- Rehearsal buffer target: 2408 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-39:3038.
- Checkpoint marker: replay_guard_3038.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 40: replay-guard stage 40

The replay-guard stage 40 for MS-030 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 3039. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4253.
- Rehearsal buffer target: 2439 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-40:3039.
- Checkpoint marker: replay_guard_3039.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 41: replay-guard stage 41

The replay-guard stage 41 for MS-030 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 3040. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4270.
- Rehearsal buffer target: 2470 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-41:3040.
- Checkpoint marker: replay_guard_3040.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 42: replay-guard stage 42

The replay-guard stage 42 for MS-030 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 3041. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4287.
- Rehearsal buffer target: 2501 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-42:3041.
- Checkpoint marker: replay_guard_3041.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 43: replay-guard stage 43

The replay-guard stage 43 for MS-030 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 3042. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4304.
- Rehearsal buffer target: 2532 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-43:3042.
- Checkpoint marker: replay_guard_3042.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.

## Detail 44: replay-guard stage 44

The replay-guard stage 44 for MS-030 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 3043. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-030 test double: 4321.
- Rehearsal buffer target: 2563 bytes; this is not a production limit.
- Retry ledger key: MS-030:stage-44:3043.
- Checkpoint marker: replay_guard_3043.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-030.
