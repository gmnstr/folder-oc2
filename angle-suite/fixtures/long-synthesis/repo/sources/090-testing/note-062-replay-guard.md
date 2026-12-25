# replay-guard note 062

Component tag: MS-062. This working note records implementation details for
the replay guard area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The replay-guard path handles records assigned to shard group 11. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 500 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-062
topic: replay-guard
instance: 2
retry_delay_ms: 500
shard_group: 11
local_port: 4494
version: "3.2.8"
```

The sample port above belongs only to the local test harness for this note and
is not a production listener. The values here are illustrative; operational
limits live in the policy documents under sources/030-operations.

## Failure handling

If a replay-guard worker misses two consecutive heartbeat windows it is marked
unhealthy and its leases are released. A lease is reclaimed after 17 s.
Replays are idempotent because each record carries its journal offset.

The worker logs a structured line for every transition:

```json
{"component":"MS-062","topic":"replay-guard","event":"lease_renewed","shard":11,"seq":682}
```

## Validation rules

1. Reject records with an empty key or a key longer than 512 bytes.
2. Reject records whose serialized value exceeds 5120 bytes in the test encoder.
3. Compute the CRC before enqueuing; recompute after dequeue.
4. Never trust a cursor that moves backwards within the same session.

## Testing notes

The replay-guard test fixture creates 7 synthetic records and checks
that cursor movement is strictly monotonic. Test names include
`replay-guard.lease-renewal` and `replay-guard.replay`. The fixture runs with a fixed
seed derived from MS-062 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed replay-guard latency?
- Is the lease reclaim timeout still appropriate for shard group 11?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 062; they do not change
the published API or operational limits.

## Detail 1: replay-guard stage 1

The replay-guard stage 1 for MS-062 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 6200. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4586.
- Rehearsal buffer target: 1262 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-1:6200.
- Checkpoint marker: replay_guard_6200.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 2: replay-guard stage 2

The replay-guard stage 2 for MS-062 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 6201. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4603.
- Rehearsal buffer target: 1293 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-2:6201.
- Checkpoint marker: replay_guard_6201.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 3: replay-guard stage 3

The replay-guard stage 3 for MS-062 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 6202. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4620.
- Rehearsal buffer target: 1324 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-3:6202.
- Checkpoint marker: replay_guard_6202.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 4: replay-guard stage 4

The replay-guard stage 4 for MS-062 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 6203. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4637.
- Rehearsal buffer target: 1355 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-4:6203.
- Checkpoint marker: replay_guard_6203.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 5: replay-guard stage 5

The replay-guard stage 5 for MS-062 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 6204. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4654.
- Rehearsal buffer target: 1386 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-5:6204.
- Checkpoint marker: replay_guard_6204.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 6: replay-guard stage 6

The replay-guard stage 6 for MS-062 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 6205. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4671.
- Rehearsal buffer target: 1417 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-6:6205.
- Checkpoint marker: replay_guard_6205.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 7: replay-guard stage 7

The replay-guard stage 7 for MS-062 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 6206. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4688.
- Rehearsal buffer target: 1448 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-7:6206.
- Checkpoint marker: replay_guard_6206.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 8: replay-guard stage 8

The replay-guard stage 8 for MS-062 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 6207. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4705.
- Rehearsal buffer target: 1479 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-8:6207.
- Checkpoint marker: replay_guard_6207.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 9: replay-guard stage 9

The replay-guard stage 9 for MS-062 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 6208. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4722.
- Rehearsal buffer target: 1510 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-9:6208.
- Checkpoint marker: replay_guard_6208.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 10: replay-guard stage 10

The replay-guard stage 10 for MS-062 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 6209. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4739.
- Rehearsal buffer target: 1541 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-10:6209.
- Checkpoint marker: replay_guard_6209.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 11: replay-guard stage 11

The replay-guard stage 11 for MS-062 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 6210. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4756.
- Rehearsal buffer target: 1572 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-11:6210.
- Checkpoint marker: replay_guard_6210.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 12: replay-guard stage 12

The replay-guard stage 12 for MS-062 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 6211. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4773.
- Rehearsal buffer target: 1603 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-12:6211.
- Checkpoint marker: replay_guard_6211.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 13: replay-guard stage 13

The replay-guard stage 13 for MS-062 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 6212. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4790.
- Rehearsal buffer target: 1634 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-13:6212.
- Checkpoint marker: replay_guard_6212.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 14: replay-guard stage 14

The replay-guard stage 14 for MS-062 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 6213. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4107.
- Rehearsal buffer target: 1665 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-14:6213.
- Checkpoint marker: replay_guard_6213.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 15: replay-guard stage 15

The replay-guard stage 15 for MS-062 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 6214. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4124.
- Rehearsal buffer target: 1696 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-15:6214.
- Checkpoint marker: replay_guard_6214.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 16: replay-guard stage 16

The replay-guard stage 16 for MS-062 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 6215. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4141.
- Rehearsal buffer target: 1727 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-16:6215.
- Checkpoint marker: replay_guard_6215.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 17: replay-guard stage 17

The replay-guard stage 17 for MS-062 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 6216. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4158.
- Rehearsal buffer target: 1758 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-17:6216.
- Checkpoint marker: replay_guard_6216.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 18: replay-guard stage 18

The replay-guard stage 18 for MS-062 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 6217. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4175.
- Rehearsal buffer target: 1789 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-18:6217.
- Checkpoint marker: replay_guard_6217.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 19: replay-guard stage 19

The replay-guard stage 19 for MS-062 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 6218. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4192.
- Rehearsal buffer target: 1820 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-19:6218.
- Checkpoint marker: replay_guard_6218.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 20: replay-guard stage 20

The replay-guard stage 20 for MS-062 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 6219. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4209.
- Rehearsal buffer target: 1851 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-20:6219.
- Checkpoint marker: replay_guard_6219.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 21: replay-guard stage 21

The replay-guard stage 21 for MS-062 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 6220. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4226.
- Rehearsal buffer target: 1882 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-21:6220.
- Checkpoint marker: replay_guard_6220.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 22: replay-guard stage 22

The replay-guard stage 22 for MS-062 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 6221. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4243.
- Rehearsal buffer target: 1913 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-22:6221.
- Checkpoint marker: replay_guard_6221.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 23: replay-guard stage 23

The replay-guard stage 23 for MS-062 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 6222. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4260.
- Rehearsal buffer target: 1944 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-23:6222.
- Checkpoint marker: replay_guard_6222.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 24: replay-guard stage 24

The replay-guard stage 24 for MS-062 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 6223. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4277.
- Rehearsal buffer target: 1975 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-24:6223.
- Checkpoint marker: replay_guard_6223.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 25: replay-guard stage 25

The replay-guard stage 25 for MS-062 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 6224. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4294.
- Rehearsal buffer target: 2006 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-25:6224.
- Checkpoint marker: replay_guard_6224.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 26: replay-guard stage 26

The replay-guard stage 26 for MS-062 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 6225. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4311.
- Rehearsal buffer target: 2037 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-26:6225.
- Checkpoint marker: replay_guard_6225.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 27: replay-guard stage 27

The replay-guard stage 27 for MS-062 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 6226. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4328.
- Rehearsal buffer target: 2068 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-27:6226.
- Checkpoint marker: replay_guard_6226.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 28: replay-guard stage 28

The replay-guard stage 28 for MS-062 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 6227. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4345.
- Rehearsal buffer target: 2099 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-28:6227.
- Checkpoint marker: replay_guard_6227.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 29: replay-guard stage 29

The replay-guard stage 29 for MS-062 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 6228. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4362.
- Rehearsal buffer target: 2130 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-29:6228.
- Checkpoint marker: replay_guard_6228.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 30: replay-guard stage 30

The replay-guard stage 30 for MS-062 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 6229. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4379.
- Rehearsal buffer target: 2161 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-30:6229.
- Checkpoint marker: replay_guard_6229.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 31: replay-guard stage 31

The replay-guard stage 31 for MS-062 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 6230. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4396.
- Rehearsal buffer target: 2192 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-31:6230.
- Checkpoint marker: replay_guard_6230.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 32: replay-guard stage 32

The replay-guard stage 32 for MS-062 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 6231. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4413.
- Rehearsal buffer target: 2223 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-32:6231.
- Checkpoint marker: replay_guard_6231.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 33: replay-guard stage 33

The replay-guard stage 33 for MS-062 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 6232. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4430.
- Rehearsal buffer target: 2254 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-33:6232.
- Checkpoint marker: replay_guard_6232.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 34: replay-guard stage 34

The replay-guard stage 34 for MS-062 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 6233. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4447.
- Rehearsal buffer target: 2285 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-34:6233.
- Checkpoint marker: replay_guard_6233.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 35: replay-guard stage 35

The replay-guard stage 35 for MS-062 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 6234. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4464.
- Rehearsal buffer target: 2316 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-35:6234.
- Checkpoint marker: replay_guard_6234.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 36: replay-guard stage 36

The replay-guard stage 36 for MS-062 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 6235. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4481.
- Rehearsal buffer target: 2347 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-36:6235.
- Checkpoint marker: replay_guard_6235.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 37: replay-guard stage 37

The replay-guard stage 37 for MS-062 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 6236. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4498.
- Rehearsal buffer target: 2378 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-37:6236.
- Checkpoint marker: replay_guard_6236.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 38: replay-guard stage 38

The replay-guard stage 38 for MS-062 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 6237. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4515.
- Rehearsal buffer target: 2409 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-38:6237.
- Checkpoint marker: replay_guard_6237.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 39: replay-guard stage 39

The replay-guard stage 39 for MS-062 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 6238. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4532.
- Rehearsal buffer target: 2440 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-39:6238.
- Checkpoint marker: replay_guard_6238.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 40: replay-guard stage 40

The replay-guard stage 40 for MS-062 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 6239. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4549.
- Rehearsal buffer target: 2471 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-40:6239.
- Checkpoint marker: replay_guard_6239.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 41: replay-guard stage 41

The replay-guard stage 41 for MS-062 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 6240. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4566.
- Rehearsal buffer target: 2502 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-41:6240.
- Checkpoint marker: replay_guard_6240.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 42: replay-guard stage 42

The replay-guard stage 42 for MS-062 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 6241. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4583.
- Rehearsal buffer target: 2533 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-42:6241.
- Checkpoint marker: replay_guard_6241.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 43: replay-guard stage 43

The replay-guard stage 43 for MS-062 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 6242. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4600.
- Rehearsal buffer target: 2564 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-43:6242.
- Checkpoint marker: replay_guard_6242.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.

## Detail 44: replay-guard stage 44

The replay-guard stage 44 for MS-062 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 6243. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-062 test double: 4617.
- Rehearsal buffer target: 2595 bytes; this is not a production limit.
- Retry ledger key: MS-062:stage-44:6243.
- Checkpoint marker: replay_guard_6243.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-062.
