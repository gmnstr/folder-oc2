# replay-guard note 094

Component tag: MS-094. This working note records implementation details for
the replay guard area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The replay-guard path handles records assigned to shard group 9. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 350 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-094
topic: replay-guard
instance: 4
retry_delay_ms: 300
shard_group: 9
local_port: 4778
version: "3.2.4"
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
{"component":"MS-094","topic":"replay-guard","event":"lease_renewed","shard":9,"seq":1034}
```

## Validation rules

1. Reject records with an empty key or a key longer than 512 bytes.
2. Reject records whose serialized value exceeds 6144 bytes in the test encoder.
3. Compute the CRC before enqueuing; recompute after dequeue.
4. Never trust a cursor that moves backwards within the same session.

## Testing notes

The replay-guard test fixture creates 7 synthetic records and checks
that cursor movement is strictly monotonic. Test names include
`replay-guard.lease-renewal` and `replay-guard.replay`. The fixture runs with a fixed
seed derived from MS-094 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed replay-guard latency?
- Is the lease reclaim timeout still appropriate for shard group 9?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 094; they do not change
the published API or operational limits.

## Detail 1: replay-guard stage 1

The replay-guard stage 1 for MS-094 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 9400. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4182.
- Rehearsal buffer target: 1294 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-1:9400.
- Checkpoint marker: replay_guard_9400.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 2: replay-guard stage 2

The replay-guard stage 2 for MS-094 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 9401. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4199.
- Rehearsal buffer target: 1325 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-2:9401.
- Checkpoint marker: replay_guard_9401.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 3: replay-guard stage 3

The replay-guard stage 3 for MS-094 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 9402. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4216.
- Rehearsal buffer target: 1356 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-3:9402.
- Checkpoint marker: replay_guard_9402.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 4: replay-guard stage 4

The replay-guard stage 4 for MS-094 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 9403. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4233.
- Rehearsal buffer target: 1387 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-4:9403.
- Checkpoint marker: replay_guard_9403.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 5: replay-guard stage 5

The replay-guard stage 5 for MS-094 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 9404. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4250.
- Rehearsal buffer target: 1418 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-5:9404.
- Checkpoint marker: replay_guard_9404.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 6: replay-guard stage 6

The replay-guard stage 6 for MS-094 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 9405. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4267.
- Rehearsal buffer target: 1449 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-6:9405.
- Checkpoint marker: replay_guard_9405.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 7: replay-guard stage 7

The replay-guard stage 7 for MS-094 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 9406. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4284.
- Rehearsal buffer target: 1480 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-7:9406.
- Checkpoint marker: replay_guard_9406.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 8: replay-guard stage 8

The replay-guard stage 8 for MS-094 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 9407. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4301.
- Rehearsal buffer target: 1511 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-8:9407.
- Checkpoint marker: replay_guard_9407.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 9: replay-guard stage 9

The replay-guard stage 9 for MS-094 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 9408. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4318.
- Rehearsal buffer target: 1542 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-9:9408.
- Checkpoint marker: replay_guard_9408.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 10: replay-guard stage 10

The replay-guard stage 10 for MS-094 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 9409. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4335.
- Rehearsal buffer target: 1573 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-10:9409.
- Checkpoint marker: replay_guard_9409.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 11: replay-guard stage 11

The replay-guard stage 11 for MS-094 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 9410. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4352.
- Rehearsal buffer target: 1604 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-11:9410.
- Checkpoint marker: replay_guard_9410.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 12: replay-guard stage 12

The replay-guard stage 12 for MS-094 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 9411. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4369.
- Rehearsal buffer target: 1635 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-12:9411.
- Checkpoint marker: replay_guard_9411.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 13: replay-guard stage 13

The replay-guard stage 13 for MS-094 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 9412. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4386.
- Rehearsal buffer target: 1666 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-13:9412.
- Checkpoint marker: replay_guard_9412.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 14: replay-guard stage 14

The replay-guard stage 14 for MS-094 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 9413. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4403.
- Rehearsal buffer target: 1697 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-14:9413.
- Checkpoint marker: replay_guard_9413.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 15: replay-guard stage 15

The replay-guard stage 15 for MS-094 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 9414. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4420.
- Rehearsal buffer target: 1728 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-15:9414.
- Checkpoint marker: replay_guard_9414.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 16: replay-guard stage 16

The replay-guard stage 16 for MS-094 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 9415. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4437.
- Rehearsal buffer target: 1759 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-16:9415.
- Checkpoint marker: replay_guard_9415.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 17: replay-guard stage 17

The replay-guard stage 17 for MS-094 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 9416. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4454.
- Rehearsal buffer target: 1790 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-17:9416.
- Checkpoint marker: replay_guard_9416.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 18: replay-guard stage 18

The replay-guard stage 18 for MS-094 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 9417. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4471.
- Rehearsal buffer target: 1821 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-18:9417.
- Checkpoint marker: replay_guard_9417.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 19: replay-guard stage 19

The replay-guard stage 19 for MS-094 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 9418. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4488.
- Rehearsal buffer target: 1852 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-19:9418.
- Checkpoint marker: replay_guard_9418.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 20: replay-guard stage 20

The replay-guard stage 20 for MS-094 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 9419. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4505.
- Rehearsal buffer target: 1883 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-20:9419.
- Checkpoint marker: replay_guard_9419.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 21: replay-guard stage 21

The replay-guard stage 21 for MS-094 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 9420. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4522.
- Rehearsal buffer target: 1914 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-21:9420.
- Checkpoint marker: replay_guard_9420.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 22: replay-guard stage 22

The replay-guard stage 22 for MS-094 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 9421. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4539.
- Rehearsal buffer target: 1945 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-22:9421.
- Checkpoint marker: replay_guard_9421.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 23: replay-guard stage 23

The replay-guard stage 23 for MS-094 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 9422. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4556.
- Rehearsal buffer target: 1976 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-23:9422.
- Checkpoint marker: replay_guard_9422.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 24: replay-guard stage 24

The replay-guard stage 24 for MS-094 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 9423. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4573.
- Rehearsal buffer target: 2007 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-24:9423.
- Checkpoint marker: replay_guard_9423.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 25: replay-guard stage 25

The replay-guard stage 25 for MS-094 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 9424. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4590.
- Rehearsal buffer target: 2038 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-25:9424.
- Checkpoint marker: replay_guard_9424.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 26: replay-guard stage 26

The replay-guard stage 26 for MS-094 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 9425. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4607.
- Rehearsal buffer target: 2069 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-26:9425.
- Checkpoint marker: replay_guard_9425.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 27: replay-guard stage 27

The replay-guard stage 27 for MS-094 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 9426. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4624.
- Rehearsal buffer target: 2100 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-27:9426.
- Checkpoint marker: replay_guard_9426.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 28: replay-guard stage 28

The replay-guard stage 28 for MS-094 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 9427. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4641.
- Rehearsal buffer target: 2131 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-28:9427.
- Checkpoint marker: replay_guard_9427.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 29: replay-guard stage 29

The replay-guard stage 29 for MS-094 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 9428. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4658.
- Rehearsal buffer target: 2162 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-29:9428.
- Checkpoint marker: replay_guard_9428.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 30: replay-guard stage 30

The replay-guard stage 30 for MS-094 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 9429. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4675.
- Rehearsal buffer target: 2193 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-30:9429.
- Checkpoint marker: replay_guard_9429.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 31: replay-guard stage 31

The replay-guard stage 31 for MS-094 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 9430. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4692.
- Rehearsal buffer target: 2224 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-31:9430.
- Checkpoint marker: replay_guard_9430.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 32: replay-guard stage 32

The replay-guard stage 32 for MS-094 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 9431. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4709.
- Rehearsal buffer target: 2255 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-32:9431.
- Checkpoint marker: replay_guard_9431.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 33: replay-guard stage 33

The replay-guard stage 33 for MS-094 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 9432. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4726.
- Rehearsal buffer target: 2286 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-33:9432.
- Checkpoint marker: replay_guard_9432.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 34: replay-guard stage 34

The replay-guard stage 34 for MS-094 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 9433. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4743.
- Rehearsal buffer target: 2317 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-34:9433.
- Checkpoint marker: replay_guard_9433.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 35: replay-guard stage 35

The replay-guard stage 35 for MS-094 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 9434. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4760.
- Rehearsal buffer target: 2348 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-35:9434.
- Checkpoint marker: replay_guard_9434.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 36: replay-guard stage 36

The replay-guard stage 36 for MS-094 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 9435. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4777.
- Rehearsal buffer target: 2379 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-36:9435.
- Checkpoint marker: replay_guard_9435.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 37: replay-guard stage 37

The replay-guard stage 37 for MS-094 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 9436. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4794.
- Rehearsal buffer target: 2410 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-37:9436.
- Checkpoint marker: replay_guard_9436.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 38: replay-guard stage 38

The replay-guard stage 38 for MS-094 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 9437. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4111.
- Rehearsal buffer target: 2441 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-38:9437.
- Checkpoint marker: replay_guard_9437.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 39: replay-guard stage 39

The replay-guard stage 39 for MS-094 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 9438. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4128.
- Rehearsal buffer target: 2472 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-39:9438.
- Checkpoint marker: replay_guard_9438.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 40: replay-guard stage 40

The replay-guard stage 40 for MS-094 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 9439. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4145.
- Rehearsal buffer target: 2503 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-40:9439.
- Checkpoint marker: replay_guard_9439.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 41: replay-guard stage 41

The replay-guard stage 41 for MS-094 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 9440. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4162.
- Rehearsal buffer target: 2534 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-41:9440.
- Checkpoint marker: replay_guard_9440.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 42: replay-guard stage 42

The replay-guard stage 42 for MS-094 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 9441. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4179.
- Rehearsal buffer target: 2565 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-42:9441.
- Checkpoint marker: replay_guard_9441.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 43: replay-guard stage 43

The replay-guard stage 43 for MS-094 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 9442. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4196.
- Rehearsal buffer target: 2596 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-43:9442.
- Checkpoint marker: replay_guard_9442.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.

## Detail 44: replay-guard stage 44

The replay-guard stage 44 for MS-094 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 9443. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-094 test double: 4213.
- Rehearsal buffer target: 2627 bytes; this is not a production limit.
- Retry ledger key: MS-094:stage-44:9443.
- Checkpoint marker: replay_guard_9443.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-094.
