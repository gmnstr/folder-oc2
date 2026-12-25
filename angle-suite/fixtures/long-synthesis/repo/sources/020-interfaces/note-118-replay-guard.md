# replay-guard note 118

Component tag: MS-118. This working note records implementation details for
the replay guard area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The replay-guard path handles records assigned to shard group 16. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 500 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-118
topic: replay-guard
instance: 3
retry_delay_ms: 150
shard_group: 16
local_port: 4766
version: "3.2.1"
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
{"component":"MS-118","topic":"replay-guard","event":"lease_renewed","shard":16,"seq":1298}
```

## Validation rules

1. Reject records with an empty key or a key longer than 512 bytes.
2. Reject records whose serialized value exceeds 5632 bytes in the test encoder.
3. Compute the CRC before enqueuing; recompute after dequeue.
4. Never trust a cursor that moves backwards within the same session.

## Testing notes

The replay-guard test fixture creates 7 synthetic records and checks
that cursor movement is strictly monotonic. Test names include
`replay-guard.lease-renewal` and `replay-guard.replay`. The fixture runs with a fixed
seed derived from MS-118 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed replay-guard latency?
- Is the lease reclaim timeout still appropriate for shard group 16?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 118; they do not change
the published API or operational limits.

## Detail 1: replay-guard stage 1

The replay-guard stage 1 for MS-118 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 11800. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4754.
- Rehearsal buffer target: 1318 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-1:11800.
- Checkpoint marker: replay_guard_11800.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 2: replay-guard stage 2

The replay-guard stage 2 for MS-118 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 11801. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4771.
- Rehearsal buffer target: 1349 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-2:11801.
- Checkpoint marker: replay_guard_11801.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 3: replay-guard stage 3

The replay-guard stage 3 for MS-118 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 11802. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4788.
- Rehearsal buffer target: 1380 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-3:11802.
- Checkpoint marker: replay_guard_11802.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 4: replay-guard stage 4

The replay-guard stage 4 for MS-118 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 11803. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4105.
- Rehearsal buffer target: 1411 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-4:11803.
- Checkpoint marker: replay_guard_11803.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 5: replay-guard stage 5

The replay-guard stage 5 for MS-118 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 11804. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4122.
- Rehearsal buffer target: 1442 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-5:11804.
- Checkpoint marker: replay_guard_11804.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 6: replay-guard stage 6

The replay-guard stage 6 for MS-118 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 11805. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4139.
- Rehearsal buffer target: 1473 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-6:11805.
- Checkpoint marker: replay_guard_11805.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 7: replay-guard stage 7

The replay-guard stage 7 for MS-118 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 11806. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4156.
- Rehearsal buffer target: 1504 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-7:11806.
- Checkpoint marker: replay_guard_11806.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 8: replay-guard stage 8

The replay-guard stage 8 for MS-118 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 11807. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4173.
- Rehearsal buffer target: 1535 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-8:11807.
- Checkpoint marker: replay_guard_11807.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 9: replay-guard stage 9

The replay-guard stage 9 for MS-118 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 11808. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4190.
- Rehearsal buffer target: 1566 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-9:11808.
- Checkpoint marker: replay_guard_11808.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 10: replay-guard stage 10

The replay-guard stage 10 for MS-118 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 11809. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4207.
- Rehearsal buffer target: 1597 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-10:11809.
- Checkpoint marker: replay_guard_11809.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 11: replay-guard stage 11

The replay-guard stage 11 for MS-118 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 11810. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4224.
- Rehearsal buffer target: 1628 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-11:11810.
- Checkpoint marker: replay_guard_11810.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 12: replay-guard stage 12

The replay-guard stage 12 for MS-118 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 11811. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4241.
- Rehearsal buffer target: 1659 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-12:11811.
- Checkpoint marker: replay_guard_11811.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 13: replay-guard stage 13

The replay-guard stage 13 for MS-118 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 11812. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4258.
- Rehearsal buffer target: 1690 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-13:11812.
- Checkpoint marker: replay_guard_11812.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 14: replay-guard stage 14

The replay-guard stage 14 for MS-118 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 11813. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4275.
- Rehearsal buffer target: 1721 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-14:11813.
- Checkpoint marker: replay_guard_11813.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 15: replay-guard stage 15

The replay-guard stage 15 for MS-118 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 11814. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4292.
- Rehearsal buffer target: 1752 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-15:11814.
- Checkpoint marker: replay_guard_11814.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 16: replay-guard stage 16

The replay-guard stage 16 for MS-118 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 11815. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4309.
- Rehearsal buffer target: 1783 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-16:11815.
- Checkpoint marker: replay_guard_11815.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 17: replay-guard stage 17

The replay-guard stage 17 for MS-118 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 11816. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4326.
- Rehearsal buffer target: 1814 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-17:11816.
- Checkpoint marker: replay_guard_11816.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 18: replay-guard stage 18

The replay-guard stage 18 for MS-118 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 11817. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4343.
- Rehearsal buffer target: 1845 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-18:11817.
- Checkpoint marker: replay_guard_11817.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 19: replay-guard stage 19

The replay-guard stage 19 for MS-118 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 11818. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4360.
- Rehearsal buffer target: 1876 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-19:11818.
- Checkpoint marker: replay_guard_11818.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 20: replay-guard stage 20

The replay-guard stage 20 for MS-118 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 11819. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4377.
- Rehearsal buffer target: 1907 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-20:11819.
- Checkpoint marker: replay_guard_11819.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 21: replay-guard stage 21

The replay-guard stage 21 for MS-118 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 11820. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4394.
- Rehearsal buffer target: 1938 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-21:11820.
- Checkpoint marker: replay_guard_11820.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 22: replay-guard stage 22

The replay-guard stage 22 for MS-118 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 11821. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4411.
- Rehearsal buffer target: 1969 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-22:11821.
- Checkpoint marker: replay_guard_11821.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 23: replay-guard stage 23

The replay-guard stage 23 for MS-118 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 11822. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4428.
- Rehearsal buffer target: 2000 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-23:11822.
- Checkpoint marker: replay_guard_11822.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 24: replay-guard stage 24

The replay-guard stage 24 for MS-118 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 11823. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4445.
- Rehearsal buffer target: 2031 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-24:11823.
- Checkpoint marker: replay_guard_11823.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 25: replay-guard stage 25

The replay-guard stage 25 for MS-118 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 11824. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4462.
- Rehearsal buffer target: 2062 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-25:11824.
- Checkpoint marker: replay_guard_11824.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 26: replay-guard stage 26

The replay-guard stage 26 for MS-118 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 11825. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4479.
- Rehearsal buffer target: 2093 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-26:11825.
- Checkpoint marker: replay_guard_11825.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 27: replay-guard stage 27

The replay-guard stage 27 for MS-118 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 11826. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4496.
- Rehearsal buffer target: 2124 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-27:11826.
- Checkpoint marker: replay_guard_11826.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 28: replay-guard stage 28

The replay-guard stage 28 for MS-118 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 11827. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4513.
- Rehearsal buffer target: 2155 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-28:11827.
- Checkpoint marker: replay_guard_11827.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 29: replay-guard stage 29

The replay-guard stage 29 for MS-118 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 11828. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4530.
- Rehearsal buffer target: 2186 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-29:11828.
- Checkpoint marker: replay_guard_11828.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 30: replay-guard stage 30

The replay-guard stage 30 for MS-118 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 11829. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4547.
- Rehearsal buffer target: 2217 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-30:11829.
- Checkpoint marker: replay_guard_11829.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 31: replay-guard stage 31

The replay-guard stage 31 for MS-118 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 11830. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4564.
- Rehearsal buffer target: 2248 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-31:11830.
- Checkpoint marker: replay_guard_11830.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 32: replay-guard stage 32

The replay-guard stage 32 for MS-118 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 11831. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4581.
- Rehearsal buffer target: 2279 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-32:11831.
- Checkpoint marker: replay_guard_11831.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 33: replay-guard stage 33

The replay-guard stage 33 for MS-118 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 11832. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4598.
- Rehearsal buffer target: 2310 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-33:11832.
- Checkpoint marker: replay_guard_11832.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 34: replay-guard stage 34

The replay-guard stage 34 for MS-118 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 11833. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4615.
- Rehearsal buffer target: 2341 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-34:11833.
- Checkpoint marker: replay_guard_11833.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 35: replay-guard stage 35

The replay-guard stage 35 for MS-118 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 11834. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4632.
- Rehearsal buffer target: 2372 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-35:11834.
- Checkpoint marker: replay_guard_11834.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 36: replay-guard stage 36

The replay-guard stage 36 for MS-118 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 11835. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4649.
- Rehearsal buffer target: 2403 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-36:11835.
- Checkpoint marker: replay_guard_11835.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 37: replay-guard stage 37

The replay-guard stage 37 for MS-118 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 11836. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4666.
- Rehearsal buffer target: 2434 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-37:11836.
- Checkpoint marker: replay_guard_11836.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 38: replay-guard stage 38

The replay-guard stage 38 for MS-118 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 11837. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4683.
- Rehearsal buffer target: 2465 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-38:11837.
- Checkpoint marker: replay_guard_11837.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 39: replay-guard stage 39

The replay-guard stage 39 for MS-118 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 11838. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4700.
- Rehearsal buffer target: 2496 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-39:11838.
- Checkpoint marker: replay_guard_11838.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 40: replay-guard stage 40

The replay-guard stage 40 for MS-118 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 11839. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4717.
- Rehearsal buffer target: 2527 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-40:11839.
- Checkpoint marker: replay_guard_11839.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 41: replay-guard stage 41

The replay-guard stage 41 for MS-118 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 11840. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4734.
- Rehearsal buffer target: 2558 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-41:11840.
- Checkpoint marker: replay_guard_11840.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 42: replay-guard stage 42

The replay-guard stage 42 for MS-118 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 11841. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4751.
- Rehearsal buffer target: 2589 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-42:11841.
- Checkpoint marker: replay_guard_11841.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 43: replay-guard stage 43

The replay-guard stage 43 for MS-118 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 11842. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4768.
- Rehearsal buffer target: 2620 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-43:11842.
- Checkpoint marker: replay_guard_11842.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.

## Detail 44: replay-guard stage 44

The replay-guard stage 44 for MS-118 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 11843. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-118 test double: 4785.
- Rehearsal buffer target: 2651 bytes; this is not a production limit.
- Retry ledger key: MS-118:stage-44:11843.
- Checkpoint marker: replay_guard_11843.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-118.
