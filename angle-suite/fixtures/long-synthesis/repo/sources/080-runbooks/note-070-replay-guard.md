# replay-guard note 070

Component tag: MS-070. This working note records implementation details for
the replay guard area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The replay-guard path handles records assigned to shard group 2. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 200 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-070
topic: replay-guard
instance: 0
retry_delay_ms: 450
shard_group: 2
local_port: 4790
version: "3.2.7"
```

The sample port above belongs only to the local test harness for this note and
is not a production listener. The values here are illustrative; operational
limits live in the policy documents under sources/030-operations.

## Failure handling

If a replay-guard worker misses two consecutive heartbeat windows it is marked
unhealthy and its leases are released. A lease is reclaimed after 19 s.
Replays are idempotent because each record carries its journal offset.

The worker logs a structured line for every transition:

```json
{"component":"MS-070","topic":"replay-guard","event":"lease_renewed","shard":2,"seq":770}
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
seed derived from MS-070 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed replay-guard latency?
- Is the lease reclaim timeout still appropriate for shard group 2?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 070; they do not change
the published API or operational limits.

## Detail 1: replay-guard stage 1

The replay-guard stage 1 for MS-070 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 7000. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4310.
- Rehearsal buffer target: 1270 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-1:7000.
- Checkpoint marker: replay_guard_7000.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 2: replay-guard stage 2

The replay-guard stage 2 for MS-070 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 7001. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4327.
- Rehearsal buffer target: 1301 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-2:7001.
- Checkpoint marker: replay_guard_7001.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 3: replay-guard stage 3

The replay-guard stage 3 for MS-070 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 7002. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4344.
- Rehearsal buffer target: 1332 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-3:7002.
- Checkpoint marker: replay_guard_7002.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 4: replay-guard stage 4

The replay-guard stage 4 for MS-070 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 7003. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4361.
- Rehearsal buffer target: 1363 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-4:7003.
- Checkpoint marker: replay_guard_7003.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 5: replay-guard stage 5

The replay-guard stage 5 for MS-070 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 7004. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4378.
- Rehearsal buffer target: 1394 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-5:7004.
- Checkpoint marker: replay_guard_7004.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 6: replay-guard stage 6

The replay-guard stage 6 for MS-070 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 7005. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4395.
- Rehearsal buffer target: 1425 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-6:7005.
- Checkpoint marker: replay_guard_7005.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 7: replay-guard stage 7

The replay-guard stage 7 for MS-070 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 7006. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4412.
- Rehearsal buffer target: 1456 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-7:7006.
- Checkpoint marker: replay_guard_7006.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 8: replay-guard stage 8

The replay-guard stage 8 for MS-070 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 7007. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4429.
- Rehearsal buffer target: 1487 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-8:7007.
- Checkpoint marker: replay_guard_7007.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 9: replay-guard stage 9

The replay-guard stage 9 for MS-070 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 7008. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4446.
- Rehearsal buffer target: 1518 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-9:7008.
- Checkpoint marker: replay_guard_7008.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 10: replay-guard stage 10

The replay-guard stage 10 for MS-070 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 7009. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4463.
- Rehearsal buffer target: 1549 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-10:7009.
- Checkpoint marker: replay_guard_7009.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 11: replay-guard stage 11

The replay-guard stage 11 for MS-070 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 7010. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4480.
- Rehearsal buffer target: 1580 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-11:7010.
- Checkpoint marker: replay_guard_7010.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 12: replay-guard stage 12

The replay-guard stage 12 for MS-070 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 7011. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4497.
- Rehearsal buffer target: 1611 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-12:7011.
- Checkpoint marker: replay_guard_7011.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 13: replay-guard stage 13

The replay-guard stage 13 for MS-070 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 7012. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4514.
- Rehearsal buffer target: 1642 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-13:7012.
- Checkpoint marker: replay_guard_7012.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 14: replay-guard stage 14

The replay-guard stage 14 for MS-070 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 7013. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4531.
- Rehearsal buffer target: 1673 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-14:7013.
- Checkpoint marker: replay_guard_7013.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 15: replay-guard stage 15

The replay-guard stage 15 for MS-070 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 7014. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4548.
- Rehearsal buffer target: 1704 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-15:7014.
- Checkpoint marker: replay_guard_7014.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 16: replay-guard stage 16

The replay-guard stage 16 for MS-070 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 7015. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4565.
- Rehearsal buffer target: 1735 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-16:7015.
- Checkpoint marker: replay_guard_7015.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 17: replay-guard stage 17

The replay-guard stage 17 for MS-070 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 7016. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4582.
- Rehearsal buffer target: 1766 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-17:7016.
- Checkpoint marker: replay_guard_7016.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 18: replay-guard stage 18

The replay-guard stage 18 for MS-070 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 7017. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4599.
- Rehearsal buffer target: 1797 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-18:7017.
- Checkpoint marker: replay_guard_7017.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 19: replay-guard stage 19

The replay-guard stage 19 for MS-070 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 7018. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4616.
- Rehearsal buffer target: 1828 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-19:7018.
- Checkpoint marker: replay_guard_7018.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 20: replay-guard stage 20

The replay-guard stage 20 for MS-070 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 7019. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4633.
- Rehearsal buffer target: 1859 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-20:7019.
- Checkpoint marker: replay_guard_7019.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 21: replay-guard stage 21

The replay-guard stage 21 for MS-070 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 7020. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4650.
- Rehearsal buffer target: 1890 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-21:7020.
- Checkpoint marker: replay_guard_7020.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 22: replay-guard stage 22

The replay-guard stage 22 for MS-070 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 7021. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4667.
- Rehearsal buffer target: 1921 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-22:7021.
- Checkpoint marker: replay_guard_7021.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 23: replay-guard stage 23

The replay-guard stage 23 for MS-070 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 7022. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4684.
- Rehearsal buffer target: 1952 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-23:7022.
- Checkpoint marker: replay_guard_7022.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 24: replay-guard stage 24

The replay-guard stage 24 for MS-070 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 7023. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4701.
- Rehearsal buffer target: 1983 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-24:7023.
- Checkpoint marker: replay_guard_7023.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 25: replay-guard stage 25

The replay-guard stage 25 for MS-070 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 7024. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4718.
- Rehearsal buffer target: 2014 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-25:7024.
- Checkpoint marker: replay_guard_7024.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 26: replay-guard stage 26

The replay-guard stage 26 for MS-070 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 7025. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4735.
- Rehearsal buffer target: 2045 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-26:7025.
- Checkpoint marker: replay_guard_7025.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 27: replay-guard stage 27

The replay-guard stage 27 for MS-070 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 7026. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4752.
- Rehearsal buffer target: 2076 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-27:7026.
- Checkpoint marker: replay_guard_7026.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 28: replay-guard stage 28

The replay-guard stage 28 for MS-070 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 7027. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4769.
- Rehearsal buffer target: 2107 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-28:7027.
- Checkpoint marker: replay_guard_7027.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 29: replay-guard stage 29

The replay-guard stage 29 for MS-070 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 7028. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4786.
- Rehearsal buffer target: 2138 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-29:7028.
- Checkpoint marker: replay_guard_7028.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 30: replay-guard stage 30

The replay-guard stage 30 for MS-070 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 7029. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4103.
- Rehearsal buffer target: 2169 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-30:7029.
- Checkpoint marker: replay_guard_7029.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 31: replay-guard stage 31

The replay-guard stage 31 for MS-070 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 7030. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4120.
- Rehearsal buffer target: 2200 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-31:7030.
- Checkpoint marker: replay_guard_7030.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 32: replay-guard stage 32

The replay-guard stage 32 for MS-070 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 7031. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4137.
- Rehearsal buffer target: 2231 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-32:7031.
- Checkpoint marker: replay_guard_7031.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 33: replay-guard stage 33

The replay-guard stage 33 for MS-070 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 7032. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4154.
- Rehearsal buffer target: 2262 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-33:7032.
- Checkpoint marker: replay_guard_7032.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 34: replay-guard stage 34

The replay-guard stage 34 for MS-070 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 7033. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4171.
- Rehearsal buffer target: 2293 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-34:7033.
- Checkpoint marker: replay_guard_7033.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 35: replay-guard stage 35

The replay-guard stage 35 for MS-070 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 7034. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4188.
- Rehearsal buffer target: 2324 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-35:7034.
- Checkpoint marker: replay_guard_7034.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 36: replay-guard stage 36

The replay-guard stage 36 for MS-070 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 7035. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4205.
- Rehearsal buffer target: 2355 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-36:7035.
- Checkpoint marker: replay_guard_7035.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 37: replay-guard stage 37

The replay-guard stage 37 for MS-070 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 7036. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4222.
- Rehearsal buffer target: 2386 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-37:7036.
- Checkpoint marker: replay_guard_7036.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 38: replay-guard stage 38

The replay-guard stage 38 for MS-070 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 7037. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4239.
- Rehearsal buffer target: 2417 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-38:7037.
- Checkpoint marker: replay_guard_7037.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 39: replay-guard stage 39

The replay-guard stage 39 for MS-070 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 7038. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4256.
- Rehearsal buffer target: 2448 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-39:7038.
- Checkpoint marker: replay_guard_7038.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 40: replay-guard stage 40

The replay-guard stage 40 for MS-070 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 7039. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4273.
- Rehearsal buffer target: 2479 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-40:7039.
- Checkpoint marker: replay_guard_7039.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 41: replay-guard stage 41

The replay-guard stage 41 for MS-070 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 7040. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4290.
- Rehearsal buffer target: 2510 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-41:7040.
- Checkpoint marker: replay_guard_7040.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 42: replay-guard stage 42

The replay-guard stage 42 for MS-070 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 7041. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4307.
- Rehearsal buffer target: 2541 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-42:7041.
- Checkpoint marker: replay_guard_7041.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 43: replay-guard stage 43

The replay-guard stage 43 for MS-070 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 7042. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4324.
- Rehearsal buffer target: 2572 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-43:7042.
- Checkpoint marker: replay_guard_7042.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.

## Detail 44: replay-guard stage 44

The replay-guard stage 44 for MS-070 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 7043. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-070 test double: 4341.
- Rehearsal buffer target: 2603 bytes; this is not a production limit.
- Retry ledger key: MS-070:stage-44:7043.
- Checkpoint marker: replay_guard_7043.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-070.
