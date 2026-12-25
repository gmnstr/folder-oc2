# snapshot-compaction note 002

Component tag: MS-002. This working note records implementation details for
the snapshot compaction area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The snapshot-compaction path handles records assigned to shard group 2. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 300 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-002
topic: snapshot-compaction
instance: 2
retry_delay_ms: 200
shard_group: 2
local_port: 4074
version: "3.2.2"
```

The sample port above belongs only to the local test harness for this note and
is not a production listener. The values here are illustrative; operational
limits live in the policy documents under sources/030-operations.

## Failure handling

If a snapshot-compaction worker misses two consecutive heartbeat windows it is marked
unhealthy and its leases are released. A lease is reclaimed after 17 s.
Replays are idempotent because each record carries its journal offset.

The worker logs a structured line for every transition:

```json
{"component":"MS-002","topic":"snapshot-compaction","event":"lease_renewed","shard":2,"seq":22}
```

## Validation rules

1. Reject records with an empty key or a key longer than 512 bytes.
2. Reject records whose serialized value exceeds 5120 bytes in the test encoder.
3. Compute the CRC before enqueuing; recompute after dequeue.
4. Never trust a cursor that moves backwards within the same session.

## Testing notes

The snapshot-compaction test fixture creates 7 synthetic records and checks
that cursor movement is strictly monotonic. Test names include
`snapshot-compaction.lease-renewal` and `snapshot-compaction.replay`. The fixture runs with a fixed
seed derived from MS-002 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed snapshot-compaction latency?
- Is the lease reclaim timeout still appropriate for shard group 2?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 002; they do not change
the published API or operational limits.

## Detail 1: snapshot-compaction stage 1

The snapshot-compaction stage 1 for MS-002 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 200. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4206.
- Rehearsal buffer target: 1202 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-1:200.
- Checkpoint marker: snapshot_compaction_200.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 2: snapshot-compaction stage 2

The snapshot-compaction stage 2 for MS-002 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 201. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4223.
- Rehearsal buffer target: 1233 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-2:201.
- Checkpoint marker: snapshot_compaction_201.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 3: snapshot-compaction stage 3

The snapshot-compaction stage 3 for MS-002 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 202. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4240.
- Rehearsal buffer target: 1264 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-3:202.
- Checkpoint marker: snapshot_compaction_202.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 4: snapshot-compaction stage 4

The snapshot-compaction stage 4 for MS-002 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 203. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4257.
- Rehearsal buffer target: 1295 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-4:203.
- Checkpoint marker: snapshot_compaction_203.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 5: snapshot-compaction stage 5

The snapshot-compaction stage 5 for MS-002 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 204. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4274.
- Rehearsal buffer target: 1326 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-5:204.
- Checkpoint marker: snapshot_compaction_204.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 6: snapshot-compaction stage 6

The snapshot-compaction stage 6 for MS-002 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 205. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4291.
- Rehearsal buffer target: 1357 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-6:205.
- Checkpoint marker: snapshot_compaction_205.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 7: snapshot-compaction stage 7

The snapshot-compaction stage 7 for MS-002 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 206. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4308.
- Rehearsal buffer target: 1388 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-7:206.
- Checkpoint marker: snapshot_compaction_206.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 8: snapshot-compaction stage 8

The snapshot-compaction stage 8 for MS-002 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 207. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4325.
- Rehearsal buffer target: 1419 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-8:207.
- Checkpoint marker: snapshot_compaction_207.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 9: snapshot-compaction stage 9

The snapshot-compaction stage 9 for MS-002 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 208. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4342.
- Rehearsal buffer target: 1450 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-9:208.
- Checkpoint marker: snapshot_compaction_208.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 10: snapshot-compaction stage 10

The snapshot-compaction stage 10 for MS-002 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 209. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4359.
- Rehearsal buffer target: 1481 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-10:209.
- Checkpoint marker: snapshot_compaction_209.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 11: snapshot-compaction stage 11

The snapshot-compaction stage 11 for MS-002 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 210. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4376.
- Rehearsal buffer target: 1512 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-11:210.
- Checkpoint marker: snapshot_compaction_210.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 12: snapshot-compaction stage 12

The snapshot-compaction stage 12 for MS-002 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 211. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4393.
- Rehearsal buffer target: 1543 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-12:211.
- Checkpoint marker: snapshot_compaction_211.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 13: snapshot-compaction stage 13

The snapshot-compaction stage 13 for MS-002 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 212. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4410.
- Rehearsal buffer target: 1574 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-13:212.
- Checkpoint marker: snapshot_compaction_212.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 14: snapshot-compaction stage 14

The snapshot-compaction stage 14 for MS-002 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 213. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4427.
- Rehearsal buffer target: 1605 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-14:213.
- Checkpoint marker: snapshot_compaction_213.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 15: snapshot-compaction stage 15

The snapshot-compaction stage 15 for MS-002 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 214. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4444.
- Rehearsal buffer target: 1636 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-15:214.
- Checkpoint marker: snapshot_compaction_214.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 16: snapshot-compaction stage 16

The snapshot-compaction stage 16 for MS-002 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 215. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4461.
- Rehearsal buffer target: 1667 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-16:215.
- Checkpoint marker: snapshot_compaction_215.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 17: snapshot-compaction stage 17

The snapshot-compaction stage 17 for MS-002 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 216. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4478.
- Rehearsal buffer target: 1698 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-17:216.
- Checkpoint marker: snapshot_compaction_216.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 18: snapshot-compaction stage 18

The snapshot-compaction stage 18 for MS-002 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 217. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4495.
- Rehearsal buffer target: 1729 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-18:217.
- Checkpoint marker: snapshot_compaction_217.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 19: snapshot-compaction stage 19

The snapshot-compaction stage 19 for MS-002 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 218. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4512.
- Rehearsal buffer target: 1760 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-19:218.
- Checkpoint marker: snapshot_compaction_218.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 20: snapshot-compaction stage 20

The snapshot-compaction stage 20 for MS-002 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 219. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4529.
- Rehearsal buffer target: 1791 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-20:219.
- Checkpoint marker: snapshot_compaction_219.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 21: snapshot-compaction stage 21

The snapshot-compaction stage 21 for MS-002 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 220. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4546.
- Rehearsal buffer target: 1822 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-21:220.
- Checkpoint marker: snapshot_compaction_220.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 22: snapshot-compaction stage 22

The snapshot-compaction stage 22 for MS-002 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 221. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4563.
- Rehearsal buffer target: 1853 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-22:221.
- Checkpoint marker: snapshot_compaction_221.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 23: snapshot-compaction stage 23

The snapshot-compaction stage 23 for MS-002 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 222. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4580.
- Rehearsal buffer target: 1884 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-23:222.
- Checkpoint marker: snapshot_compaction_222.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 24: snapshot-compaction stage 24

The snapshot-compaction stage 24 for MS-002 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 223. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4597.
- Rehearsal buffer target: 1915 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-24:223.
- Checkpoint marker: snapshot_compaction_223.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 25: snapshot-compaction stage 25

The snapshot-compaction stage 25 for MS-002 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 224. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4614.
- Rehearsal buffer target: 1946 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-25:224.
- Checkpoint marker: snapshot_compaction_224.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 26: snapshot-compaction stage 26

The snapshot-compaction stage 26 for MS-002 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 225. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4631.
- Rehearsal buffer target: 1977 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-26:225.
- Checkpoint marker: snapshot_compaction_225.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 27: snapshot-compaction stage 27

The snapshot-compaction stage 27 for MS-002 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 226. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4648.
- Rehearsal buffer target: 2008 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-27:226.
- Checkpoint marker: snapshot_compaction_226.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 28: snapshot-compaction stage 28

The snapshot-compaction stage 28 for MS-002 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 227. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4665.
- Rehearsal buffer target: 2039 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-28:227.
- Checkpoint marker: snapshot_compaction_227.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 29: snapshot-compaction stage 29

The snapshot-compaction stage 29 for MS-002 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 228. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4682.
- Rehearsal buffer target: 2070 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-29:228.
- Checkpoint marker: snapshot_compaction_228.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 30: snapshot-compaction stage 30

The snapshot-compaction stage 30 for MS-002 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 229. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4699.
- Rehearsal buffer target: 2101 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-30:229.
- Checkpoint marker: snapshot_compaction_229.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 31: snapshot-compaction stage 31

The snapshot-compaction stage 31 for MS-002 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 230. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4716.
- Rehearsal buffer target: 2132 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-31:230.
- Checkpoint marker: snapshot_compaction_230.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 32: snapshot-compaction stage 32

The snapshot-compaction stage 32 for MS-002 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 231. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4733.
- Rehearsal buffer target: 2163 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-32:231.
- Checkpoint marker: snapshot_compaction_231.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 33: snapshot-compaction stage 33

The snapshot-compaction stage 33 for MS-002 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 232. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4750.
- Rehearsal buffer target: 2194 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-33:232.
- Checkpoint marker: snapshot_compaction_232.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 34: snapshot-compaction stage 34

The snapshot-compaction stage 34 for MS-002 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 233. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4767.
- Rehearsal buffer target: 2225 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-34:233.
- Checkpoint marker: snapshot_compaction_233.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 35: snapshot-compaction stage 35

The snapshot-compaction stage 35 for MS-002 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 234. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4784.
- Rehearsal buffer target: 2256 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-35:234.
- Checkpoint marker: snapshot_compaction_234.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 36: snapshot-compaction stage 36

The snapshot-compaction stage 36 for MS-002 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 235. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4101.
- Rehearsal buffer target: 2287 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-36:235.
- Checkpoint marker: snapshot_compaction_235.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 37: snapshot-compaction stage 37

The snapshot-compaction stage 37 for MS-002 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 236. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4118.
- Rehearsal buffer target: 2318 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-37:236.
- Checkpoint marker: snapshot_compaction_236.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 38: snapshot-compaction stage 38

The snapshot-compaction stage 38 for MS-002 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 237. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4135.
- Rehearsal buffer target: 2349 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-38:237.
- Checkpoint marker: snapshot_compaction_237.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 39: snapshot-compaction stage 39

The snapshot-compaction stage 39 for MS-002 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 238. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4152.
- Rehearsal buffer target: 2380 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-39:238.
- Checkpoint marker: snapshot_compaction_238.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 40: snapshot-compaction stage 40

The snapshot-compaction stage 40 for MS-002 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 239. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4169.
- Rehearsal buffer target: 2411 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-40:239.
- Checkpoint marker: snapshot_compaction_239.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 41: snapshot-compaction stage 41

The snapshot-compaction stage 41 for MS-002 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 240. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4186.
- Rehearsal buffer target: 2442 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-41:240.
- Checkpoint marker: snapshot_compaction_240.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 42: snapshot-compaction stage 42

The snapshot-compaction stage 42 for MS-002 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 241. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4203.
- Rehearsal buffer target: 2473 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-42:241.
- Checkpoint marker: snapshot_compaction_241.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 43: snapshot-compaction stage 43

The snapshot-compaction stage 43 for MS-002 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 242. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4220.
- Rehearsal buffer target: 2504 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-43:242.
- Checkpoint marker: snapshot_compaction_242.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.

## Detail 44: snapshot-compaction stage 44

The snapshot-compaction stage 44 for MS-002 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 243. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-002 test double: 4237.
- Rehearsal buffer target: 2535 bytes; this is not a production limit.
- Retry ledger key: MS-002:stage-44:243.
- Checkpoint marker: snapshot_compaction_243.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-002.
