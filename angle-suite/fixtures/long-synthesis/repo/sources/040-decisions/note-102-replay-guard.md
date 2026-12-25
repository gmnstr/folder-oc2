# replay-guard note 102

Component tag: MS-102. This working note records implementation details for
the replay guard area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The replay-guard path handles records assigned to shard group 0. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 400 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-102
topic: replay-guard
instance: 2
retry_delay_ms: 250
shard_group: 0
local_port: 4174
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
{"component":"MS-102","topic":"replay-guard","event":"lease_renewed","shard":0,"seq":1122}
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
seed derived from MS-102 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed replay-guard latency?
- Is the lease reclaim timeout still appropriate for shard group 0?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 102; they do not change
the published API or operational limits.

## Detail 1: replay-guard stage 1

The replay-guard stage 1 for MS-102 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 10200. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4606.
- Rehearsal buffer target: 1302 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-1:10200.
- Checkpoint marker: replay_guard_10200.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 2: replay-guard stage 2

The replay-guard stage 2 for MS-102 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 10201. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4623.
- Rehearsal buffer target: 1333 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-2:10201.
- Checkpoint marker: replay_guard_10201.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 3: replay-guard stage 3

The replay-guard stage 3 for MS-102 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 10202. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4640.
- Rehearsal buffer target: 1364 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-3:10202.
- Checkpoint marker: replay_guard_10202.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 4: replay-guard stage 4

The replay-guard stage 4 for MS-102 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 10203. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4657.
- Rehearsal buffer target: 1395 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-4:10203.
- Checkpoint marker: replay_guard_10203.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 5: replay-guard stage 5

The replay-guard stage 5 for MS-102 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 10204. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4674.
- Rehearsal buffer target: 1426 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-5:10204.
- Checkpoint marker: replay_guard_10204.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 6: replay-guard stage 6

The replay-guard stage 6 for MS-102 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 10205. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4691.
- Rehearsal buffer target: 1457 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-6:10205.
- Checkpoint marker: replay_guard_10205.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 7: replay-guard stage 7

The replay-guard stage 7 for MS-102 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 10206. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4708.
- Rehearsal buffer target: 1488 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-7:10206.
- Checkpoint marker: replay_guard_10206.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 8: replay-guard stage 8

The replay-guard stage 8 for MS-102 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 10207. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4725.
- Rehearsal buffer target: 1519 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-8:10207.
- Checkpoint marker: replay_guard_10207.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 9: replay-guard stage 9

The replay-guard stage 9 for MS-102 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 10208. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4742.
- Rehearsal buffer target: 1550 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-9:10208.
- Checkpoint marker: replay_guard_10208.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 10: replay-guard stage 10

The replay-guard stage 10 for MS-102 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 10209. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4759.
- Rehearsal buffer target: 1581 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-10:10209.
- Checkpoint marker: replay_guard_10209.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 11: replay-guard stage 11

The replay-guard stage 11 for MS-102 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 10210. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4776.
- Rehearsal buffer target: 1612 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-11:10210.
- Checkpoint marker: replay_guard_10210.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 12: replay-guard stage 12

The replay-guard stage 12 for MS-102 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 10211. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4793.
- Rehearsal buffer target: 1643 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-12:10211.
- Checkpoint marker: replay_guard_10211.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 13: replay-guard stage 13

The replay-guard stage 13 for MS-102 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 10212. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4110.
- Rehearsal buffer target: 1674 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-13:10212.
- Checkpoint marker: replay_guard_10212.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 14: replay-guard stage 14

The replay-guard stage 14 for MS-102 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 10213. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4127.
- Rehearsal buffer target: 1705 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-14:10213.
- Checkpoint marker: replay_guard_10213.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 15: replay-guard stage 15

The replay-guard stage 15 for MS-102 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 10214. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4144.
- Rehearsal buffer target: 1736 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-15:10214.
- Checkpoint marker: replay_guard_10214.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 16: replay-guard stage 16

The replay-guard stage 16 for MS-102 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 10215. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4161.
- Rehearsal buffer target: 1767 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-16:10215.
- Checkpoint marker: replay_guard_10215.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 17: replay-guard stage 17

The replay-guard stage 17 for MS-102 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 10216. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4178.
- Rehearsal buffer target: 1798 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-17:10216.
- Checkpoint marker: replay_guard_10216.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 18: replay-guard stage 18

The replay-guard stage 18 for MS-102 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 10217. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4195.
- Rehearsal buffer target: 1829 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-18:10217.
- Checkpoint marker: replay_guard_10217.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 19: replay-guard stage 19

The replay-guard stage 19 for MS-102 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 10218. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4212.
- Rehearsal buffer target: 1860 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-19:10218.
- Checkpoint marker: replay_guard_10218.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 20: replay-guard stage 20

The replay-guard stage 20 for MS-102 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 10219. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4229.
- Rehearsal buffer target: 1891 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-20:10219.
- Checkpoint marker: replay_guard_10219.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 21: replay-guard stage 21

The replay-guard stage 21 for MS-102 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 10220. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4246.
- Rehearsal buffer target: 1922 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-21:10220.
- Checkpoint marker: replay_guard_10220.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 22: replay-guard stage 22

The replay-guard stage 22 for MS-102 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 10221. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4263.
- Rehearsal buffer target: 1953 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-22:10221.
- Checkpoint marker: replay_guard_10221.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 23: replay-guard stage 23

The replay-guard stage 23 for MS-102 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 10222. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4280.
- Rehearsal buffer target: 1984 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-23:10222.
- Checkpoint marker: replay_guard_10222.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 24: replay-guard stage 24

The replay-guard stage 24 for MS-102 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 10223. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4297.
- Rehearsal buffer target: 2015 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-24:10223.
- Checkpoint marker: replay_guard_10223.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 25: replay-guard stage 25

The replay-guard stage 25 for MS-102 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 10224. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4314.
- Rehearsal buffer target: 2046 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-25:10224.
- Checkpoint marker: replay_guard_10224.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 26: replay-guard stage 26

The replay-guard stage 26 for MS-102 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 10225. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4331.
- Rehearsal buffer target: 2077 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-26:10225.
- Checkpoint marker: replay_guard_10225.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 27: replay-guard stage 27

The replay-guard stage 27 for MS-102 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 10226. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4348.
- Rehearsal buffer target: 2108 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-27:10226.
- Checkpoint marker: replay_guard_10226.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 28: replay-guard stage 28

The replay-guard stage 28 for MS-102 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 10227. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4365.
- Rehearsal buffer target: 2139 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-28:10227.
- Checkpoint marker: replay_guard_10227.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 29: replay-guard stage 29

The replay-guard stage 29 for MS-102 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 10228. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4382.
- Rehearsal buffer target: 2170 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-29:10228.
- Checkpoint marker: replay_guard_10228.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 30: replay-guard stage 30

The replay-guard stage 30 for MS-102 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 10229. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4399.
- Rehearsal buffer target: 2201 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-30:10229.
- Checkpoint marker: replay_guard_10229.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 31: replay-guard stage 31

The replay-guard stage 31 for MS-102 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 10230. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4416.
- Rehearsal buffer target: 2232 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-31:10230.
- Checkpoint marker: replay_guard_10230.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 32: replay-guard stage 32

The replay-guard stage 32 for MS-102 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 10231. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4433.
- Rehearsal buffer target: 2263 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-32:10231.
- Checkpoint marker: replay_guard_10231.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 33: replay-guard stage 33

The replay-guard stage 33 for MS-102 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 10232. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4450.
- Rehearsal buffer target: 2294 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-33:10232.
- Checkpoint marker: replay_guard_10232.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 34: replay-guard stage 34

The replay-guard stage 34 for MS-102 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 10233. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4467.
- Rehearsal buffer target: 2325 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-34:10233.
- Checkpoint marker: replay_guard_10233.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 35: replay-guard stage 35

The replay-guard stage 35 for MS-102 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 10234. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4484.
- Rehearsal buffer target: 2356 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-35:10234.
- Checkpoint marker: replay_guard_10234.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 36: replay-guard stage 36

The replay-guard stage 36 for MS-102 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 10235. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4501.
- Rehearsal buffer target: 2387 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-36:10235.
- Checkpoint marker: replay_guard_10235.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 37: replay-guard stage 37

The replay-guard stage 37 for MS-102 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 10236. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4518.
- Rehearsal buffer target: 2418 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-37:10236.
- Checkpoint marker: replay_guard_10236.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 38: replay-guard stage 38

The replay-guard stage 38 for MS-102 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 10237. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4535.
- Rehearsal buffer target: 2449 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-38:10237.
- Checkpoint marker: replay_guard_10237.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 39: replay-guard stage 39

The replay-guard stage 39 for MS-102 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 10238. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4552.
- Rehearsal buffer target: 2480 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-39:10238.
- Checkpoint marker: replay_guard_10238.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 40: replay-guard stage 40

The replay-guard stage 40 for MS-102 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 10239. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4569.
- Rehearsal buffer target: 2511 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-40:10239.
- Checkpoint marker: replay_guard_10239.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 41: replay-guard stage 41

The replay-guard stage 41 for MS-102 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 10240. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4586.
- Rehearsal buffer target: 2542 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-41:10240.
- Checkpoint marker: replay_guard_10240.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 42: replay-guard stage 42

The replay-guard stage 42 for MS-102 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 10241. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4603.
- Rehearsal buffer target: 2573 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-42:10241.
- Checkpoint marker: replay_guard_10241.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 43: replay-guard stage 43

The replay-guard stage 43 for MS-102 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 10242. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4620.
- Rehearsal buffer target: 2604 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-43:10242.
- Checkpoint marker: replay_guard_10242.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.

## Detail 44: replay-guard stage 44

The replay-guard stage 44 for MS-102 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 10243. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-102 test double: 4637.
- Rehearsal buffer target: 2635 bytes; this is not a production limit.
- Retry ledger key: MS-102:stage-44:10243.
- Checkpoint marker: replay_guard_10243.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-102.
