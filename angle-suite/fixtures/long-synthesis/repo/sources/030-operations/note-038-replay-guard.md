# replay-guard note 038

Component tag: MS-038. This working note records implementation details for
the replay guard area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The replay-guard path handles records assigned to shard group 4. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 350 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-038
topic: replay-guard
instance: 3
retry_delay_ms: 200
shard_group: 4
local_port: 4506
version: "3.2.2"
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
{"component":"MS-038","topic":"replay-guard","event":"lease_renewed","shard":4,"seq":418}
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
seed derived from MS-038 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed replay-guard latency?
- Is the lease reclaim timeout still appropriate for shard group 4?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 038; they do not change
the published API or operational limits.

## Detail 1: replay-guard stage 1

The replay-guard stage 1 for MS-038 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 3800. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4714.
- Rehearsal buffer target: 1238 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-1:3800.
- Checkpoint marker: replay_guard_3800.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 2: replay-guard stage 2

The replay-guard stage 2 for MS-038 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 3801. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4731.
- Rehearsal buffer target: 1269 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-2:3801.
- Checkpoint marker: replay_guard_3801.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 3: replay-guard stage 3

The replay-guard stage 3 for MS-038 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 3802. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4748.
- Rehearsal buffer target: 1300 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-3:3802.
- Checkpoint marker: replay_guard_3802.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 4: replay-guard stage 4

The replay-guard stage 4 for MS-038 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 3803. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4765.
- Rehearsal buffer target: 1331 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-4:3803.
- Checkpoint marker: replay_guard_3803.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 5: replay-guard stage 5

The replay-guard stage 5 for MS-038 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 3804. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4782.
- Rehearsal buffer target: 1362 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-5:3804.
- Checkpoint marker: replay_guard_3804.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 6: replay-guard stage 6

The replay-guard stage 6 for MS-038 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 3805. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4799.
- Rehearsal buffer target: 1393 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-6:3805.
- Checkpoint marker: replay_guard_3805.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 7: replay-guard stage 7

The replay-guard stage 7 for MS-038 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 3806. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4116.
- Rehearsal buffer target: 1424 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-7:3806.
- Checkpoint marker: replay_guard_3806.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 8: replay-guard stage 8

The replay-guard stage 8 for MS-038 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 3807. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4133.
- Rehearsal buffer target: 1455 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-8:3807.
- Checkpoint marker: replay_guard_3807.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 9: replay-guard stage 9

The replay-guard stage 9 for MS-038 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 3808. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4150.
- Rehearsal buffer target: 1486 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-9:3808.
- Checkpoint marker: replay_guard_3808.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 10: replay-guard stage 10

The replay-guard stage 10 for MS-038 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 3809. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4167.
- Rehearsal buffer target: 1517 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-10:3809.
- Checkpoint marker: replay_guard_3809.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 11: replay-guard stage 11

The replay-guard stage 11 for MS-038 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 3810. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4184.
- Rehearsal buffer target: 1548 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-11:3810.
- Checkpoint marker: replay_guard_3810.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 12: replay-guard stage 12

The replay-guard stage 12 for MS-038 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 3811. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4201.
- Rehearsal buffer target: 1579 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-12:3811.
- Checkpoint marker: replay_guard_3811.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 13: replay-guard stage 13

The replay-guard stage 13 for MS-038 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 3812. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4218.
- Rehearsal buffer target: 1610 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-13:3812.
- Checkpoint marker: replay_guard_3812.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 14: replay-guard stage 14

The replay-guard stage 14 for MS-038 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 3813. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4235.
- Rehearsal buffer target: 1641 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-14:3813.
- Checkpoint marker: replay_guard_3813.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 15: replay-guard stage 15

The replay-guard stage 15 for MS-038 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 3814. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4252.
- Rehearsal buffer target: 1672 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-15:3814.
- Checkpoint marker: replay_guard_3814.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 16: replay-guard stage 16

The replay-guard stage 16 for MS-038 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 3815. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4269.
- Rehearsal buffer target: 1703 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-16:3815.
- Checkpoint marker: replay_guard_3815.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 17: replay-guard stage 17

The replay-guard stage 17 for MS-038 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 3816. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4286.
- Rehearsal buffer target: 1734 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-17:3816.
- Checkpoint marker: replay_guard_3816.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 18: replay-guard stage 18

The replay-guard stage 18 for MS-038 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 3817. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4303.
- Rehearsal buffer target: 1765 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-18:3817.
- Checkpoint marker: replay_guard_3817.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 19: replay-guard stage 19

The replay-guard stage 19 for MS-038 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 3818. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4320.
- Rehearsal buffer target: 1796 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-19:3818.
- Checkpoint marker: replay_guard_3818.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 20: replay-guard stage 20

The replay-guard stage 20 for MS-038 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 3819. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4337.
- Rehearsal buffer target: 1827 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-20:3819.
- Checkpoint marker: replay_guard_3819.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 21: replay-guard stage 21

The replay-guard stage 21 for MS-038 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 3820. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4354.
- Rehearsal buffer target: 1858 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-21:3820.
- Checkpoint marker: replay_guard_3820.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 22: replay-guard stage 22

The replay-guard stage 22 for MS-038 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 3821. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4371.
- Rehearsal buffer target: 1889 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-22:3821.
- Checkpoint marker: replay_guard_3821.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 23: replay-guard stage 23

The replay-guard stage 23 for MS-038 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 3822. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4388.
- Rehearsal buffer target: 1920 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-23:3822.
- Checkpoint marker: replay_guard_3822.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 24: replay-guard stage 24

The replay-guard stage 24 for MS-038 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 3823. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4405.
- Rehearsal buffer target: 1951 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-24:3823.
- Checkpoint marker: replay_guard_3823.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 25: replay-guard stage 25

The replay-guard stage 25 for MS-038 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 3824. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4422.
- Rehearsal buffer target: 1982 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-25:3824.
- Checkpoint marker: replay_guard_3824.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 26: replay-guard stage 26

The replay-guard stage 26 for MS-038 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 3825. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4439.
- Rehearsal buffer target: 2013 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-26:3825.
- Checkpoint marker: replay_guard_3825.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 27: replay-guard stage 27

The replay-guard stage 27 for MS-038 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 3826. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4456.
- Rehearsal buffer target: 2044 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-27:3826.
- Checkpoint marker: replay_guard_3826.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 28: replay-guard stage 28

The replay-guard stage 28 for MS-038 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 3827. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4473.
- Rehearsal buffer target: 2075 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-28:3827.
- Checkpoint marker: replay_guard_3827.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 29: replay-guard stage 29

The replay-guard stage 29 for MS-038 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 3828. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4490.
- Rehearsal buffer target: 2106 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-29:3828.
- Checkpoint marker: replay_guard_3828.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 30: replay-guard stage 30

The replay-guard stage 30 for MS-038 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 3829. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4507.
- Rehearsal buffer target: 2137 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-30:3829.
- Checkpoint marker: replay_guard_3829.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 31: replay-guard stage 31

The replay-guard stage 31 for MS-038 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 3830. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4524.
- Rehearsal buffer target: 2168 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-31:3830.
- Checkpoint marker: replay_guard_3830.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 32: replay-guard stage 32

The replay-guard stage 32 for MS-038 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 3831. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4541.
- Rehearsal buffer target: 2199 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-32:3831.
- Checkpoint marker: replay_guard_3831.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 33: replay-guard stage 33

The replay-guard stage 33 for MS-038 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 3832. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4558.
- Rehearsal buffer target: 2230 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-33:3832.
- Checkpoint marker: replay_guard_3832.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 34: replay-guard stage 34

The replay-guard stage 34 for MS-038 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 3833. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4575.
- Rehearsal buffer target: 2261 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-34:3833.
- Checkpoint marker: replay_guard_3833.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 35: replay-guard stage 35

The replay-guard stage 35 for MS-038 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 3834. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4592.
- Rehearsal buffer target: 2292 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-35:3834.
- Checkpoint marker: replay_guard_3834.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 36: replay-guard stage 36

The replay-guard stage 36 for MS-038 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 3835. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4609.
- Rehearsal buffer target: 2323 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-36:3835.
- Checkpoint marker: replay_guard_3835.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 37: replay-guard stage 37

The replay-guard stage 37 for MS-038 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 3836. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4626.
- Rehearsal buffer target: 2354 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-37:3836.
- Checkpoint marker: replay_guard_3836.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 38: replay-guard stage 38

The replay-guard stage 38 for MS-038 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 3837. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4643.
- Rehearsal buffer target: 2385 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-38:3837.
- Checkpoint marker: replay_guard_3837.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 39: replay-guard stage 39

The replay-guard stage 39 for MS-038 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 3838. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4660.
- Rehearsal buffer target: 2416 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-39:3838.
- Checkpoint marker: replay_guard_3838.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 40: replay-guard stage 40

The replay-guard stage 40 for MS-038 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 3839. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4677.
- Rehearsal buffer target: 2447 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-40:3839.
- Checkpoint marker: replay_guard_3839.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 41: replay-guard stage 41

The replay-guard stage 41 for MS-038 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 3840. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4694.
- Rehearsal buffer target: 2478 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-41:3840.
- Checkpoint marker: replay_guard_3840.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 42: replay-guard stage 42

The replay-guard stage 42 for MS-038 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 3841. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4711.
- Rehearsal buffer target: 2509 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-42:3841.
- Checkpoint marker: replay_guard_3841.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 43: replay-guard stage 43

The replay-guard stage 43 for MS-038 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 3842. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4728.
- Rehearsal buffer target: 2540 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-43:3842.
- Checkpoint marker: replay_guard_3842.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.

## Detail 44: replay-guard stage 44

The replay-guard stage 44 for MS-038 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 3843. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-038 test double: 4745.
- Rehearsal buffer target: 2571 bytes; this is not a production limit.
- Retry ledger key: MS-038:stage-44:3843.
- Checkpoint marker: replay_guard_3843.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-038.
