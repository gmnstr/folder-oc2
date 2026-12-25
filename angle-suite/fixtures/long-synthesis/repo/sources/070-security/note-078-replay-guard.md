# replay-guard note 078

Component tag: MS-078. This working note records implementation details for
the replay guard area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The replay-guard path handles records assigned to shard group 10. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 250 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-078
topic: replay-guard
instance: 3
retry_delay_ms: 400
shard_group: 10
local_port: 4186
version: "3.2.6"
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
{"component":"MS-078","topic":"replay-guard","event":"lease_renewed","shard":10,"seq":858}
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
seed derived from MS-078 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed replay-guard latency?
- Is the lease reclaim timeout still appropriate for shard group 10?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 078; they do not change
the published API or operational limits.

## Detail 1: replay-guard stage 1

The replay-guard stage 1 for MS-078 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 7800. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4734.
- Rehearsal buffer target: 1278 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-1:7800.
- Checkpoint marker: replay_guard_7800.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 2: replay-guard stage 2

The replay-guard stage 2 for MS-078 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 7801. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4751.
- Rehearsal buffer target: 1309 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-2:7801.
- Checkpoint marker: replay_guard_7801.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 3: replay-guard stage 3

The replay-guard stage 3 for MS-078 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 7802. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4768.
- Rehearsal buffer target: 1340 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-3:7802.
- Checkpoint marker: replay_guard_7802.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 4: replay-guard stage 4

The replay-guard stage 4 for MS-078 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 7803. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4785.
- Rehearsal buffer target: 1371 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-4:7803.
- Checkpoint marker: replay_guard_7803.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 5: replay-guard stage 5

The replay-guard stage 5 for MS-078 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 7804. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4102.
- Rehearsal buffer target: 1402 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-5:7804.
- Checkpoint marker: replay_guard_7804.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 6: replay-guard stage 6

The replay-guard stage 6 for MS-078 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 7805. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4119.
- Rehearsal buffer target: 1433 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-6:7805.
- Checkpoint marker: replay_guard_7805.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 7: replay-guard stage 7

The replay-guard stage 7 for MS-078 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 7806. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4136.
- Rehearsal buffer target: 1464 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-7:7806.
- Checkpoint marker: replay_guard_7806.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 8: replay-guard stage 8

The replay-guard stage 8 for MS-078 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 7807. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4153.
- Rehearsal buffer target: 1495 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-8:7807.
- Checkpoint marker: replay_guard_7807.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 9: replay-guard stage 9

The replay-guard stage 9 for MS-078 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 7808. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4170.
- Rehearsal buffer target: 1526 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-9:7808.
- Checkpoint marker: replay_guard_7808.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 10: replay-guard stage 10

The replay-guard stage 10 for MS-078 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 7809. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4187.
- Rehearsal buffer target: 1557 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-10:7809.
- Checkpoint marker: replay_guard_7809.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 11: replay-guard stage 11

The replay-guard stage 11 for MS-078 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 7810. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4204.
- Rehearsal buffer target: 1588 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-11:7810.
- Checkpoint marker: replay_guard_7810.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 12: replay-guard stage 12

The replay-guard stage 12 for MS-078 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 7811. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4221.
- Rehearsal buffer target: 1619 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-12:7811.
- Checkpoint marker: replay_guard_7811.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 13: replay-guard stage 13

The replay-guard stage 13 for MS-078 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 7812. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4238.
- Rehearsal buffer target: 1650 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-13:7812.
- Checkpoint marker: replay_guard_7812.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 14: replay-guard stage 14

The replay-guard stage 14 for MS-078 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 7813. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4255.
- Rehearsal buffer target: 1681 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-14:7813.
- Checkpoint marker: replay_guard_7813.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 15: replay-guard stage 15

The replay-guard stage 15 for MS-078 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 7814. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4272.
- Rehearsal buffer target: 1712 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-15:7814.
- Checkpoint marker: replay_guard_7814.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 16: replay-guard stage 16

The replay-guard stage 16 for MS-078 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 7815. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4289.
- Rehearsal buffer target: 1743 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-16:7815.
- Checkpoint marker: replay_guard_7815.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 17: replay-guard stage 17

The replay-guard stage 17 for MS-078 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 7816. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4306.
- Rehearsal buffer target: 1774 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-17:7816.
- Checkpoint marker: replay_guard_7816.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 18: replay-guard stage 18

The replay-guard stage 18 for MS-078 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 7817. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4323.
- Rehearsal buffer target: 1805 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-18:7817.
- Checkpoint marker: replay_guard_7817.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 19: replay-guard stage 19

The replay-guard stage 19 for MS-078 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 7818. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4340.
- Rehearsal buffer target: 1836 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-19:7818.
- Checkpoint marker: replay_guard_7818.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 20: replay-guard stage 20

The replay-guard stage 20 for MS-078 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 7819. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4357.
- Rehearsal buffer target: 1867 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-20:7819.
- Checkpoint marker: replay_guard_7819.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 21: replay-guard stage 21

The replay-guard stage 21 for MS-078 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 7820. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4374.
- Rehearsal buffer target: 1898 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-21:7820.
- Checkpoint marker: replay_guard_7820.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 22: replay-guard stage 22

The replay-guard stage 22 for MS-078 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 7821. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4391.
- Rehearsal buffer target: 1929 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-22:7821.
- Checkpoint marker: replay_guard_7821.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 23: replay-guard stage 23

The replay-guard stage 23 for MS-078 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 7822. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4408.
- Rehearsal buffer target: 1960 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-23:7822.
- Checkpoint marker: replay_guard_7822.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 24: replay-guard stage 24

The replay-guard stage 24 for MS-078 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 7823. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4425.
- Rehearsal buffer target: 1991 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-24:7823.
- Checkpoint marker: replay_guard_7823.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 25: replay-guard stage 25

The replay-guard stage 25 for MS-078 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 7824. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4442.
- Rehearsal buffer target: 2022 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-25:7824.
- Checkpoint marker: replay_guard_7824.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 26: replay-guard stage 26

The replay-guard stage 26 for MS-078 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 7825. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4459.
- Rehearsal buffer target: 2053 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-26:7825.
- Checkpoint marker: replay_guard_7825.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 27: replay-guard stage 27

The replay-guard stage 27 for MS-078 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 7826. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4476.
- Rehearsal buffer target: 2084 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-27:7826.
- Checkpoint marker: replay_guard_7826.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 28: replay-guard stage 28

The replay-guard stage 28 for MS-078 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 7827. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4493.
- Rehearsal buffer target: 2115 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-28:7827.
- Checkpoint marker: replay_guard_7827.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 29: replay-guard stage 29

The replay-guard stage 29 for MS-078 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 7828. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4510.
- Rehearsal buffer target: 2146 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-29:7828.
- Checkpoint marker: replay_guard_7828.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 30: replay-guard stage 30

The replay-guard stage 30 for MS-078 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 7829. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4527.
- Rehearsal buffer target: 2177 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-30:7829.
- Checkpoint marker: replay_guard_7829.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 31: replay-guard stage 31

The replay-guard stage 31 for MS-078 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 7830. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4544.
- Rehearsal buffer target: 2208 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-31:7830.
- Checkpoint marker: replay_guard_7830.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 32: replay-guard stage 32

The replay-guard stage 32 for MS-078 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 7831. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4561.
- Rehearsal buffer target: 2239 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-32:7831.
- Checkpoint marker: replay_guard_7831.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 33: replay-guard stage 33

The replay-guard stage 33 for MS-078 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 7832. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4578.
- Rehearsal buffer target: 2270 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-33:7832.
- Checkpoint marker: replay_guard_7832.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 34: replay-guard stage 34

The replay-guard stage 34 for MS-078 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 7833. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4595.
- Rehearsal buffer target: 2301 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-34:7833.
- Checkpoint marker: replay_guard_7833.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 35: replay-guard stage 35

The replay-guard stage 35 for MS-078 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 7834. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4612.
- Rehearsal buffer target: 2332 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-35:7834.
- Checkpoint marker: replay_guard_7834.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 36: replay-guard stage 36

The replay-guard stage 36 for MS-078 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 7835. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4629.
- Rehearsal buffer target: 2363 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-36:7835.
- Checkpoint marker: replay_guard_7835.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 37: replay-guard stage 37

The replay-guard stage 37 for MS-078 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 7836. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4646.
- Rehearsal buffer target: 2394 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-37:7836.
- Checkpoint marker: replay_guard_7836.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 38: replay-guard stage 38

The replay-guard stage 38 for MS-078 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 7837. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4663.
- Rehearsal buffer target: 2425 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-38:7837.
- Checkpoint marker: replay_guard_7837.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 39: replay-guard stage 39

The replay-guard stage 39 for MS-078 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 7838. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4680.
- Rehearsal buffer target: 2456 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-39:7838.
- Checkpoint marker: replay_guard_7838.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 40: replay-guard stage 40

The replay-guard stage 40 for MS-078 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 7839. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4697.
- Rehearsal buffer target: 2487 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-40:7839.
- Checkpoint marker: replay_guard_7839.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 41: replay-guard stage 41

The replay-guard stage 41 for MS-078 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 7840. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4714.
- Rehearsal buffer target: 2518 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-41:7840.
- Checkpoint marker: replay_guard_7840.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 42: replay-guard stage 42

The replay-guard stage 42 for MS-078 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 7841. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4731.
- Rehearsal buffer target: 2549 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-42:7841.
- Checkpoint marker: replay_guard_7841.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 43: replay-guard stage 43

The replay-guard stage 43 for MS-078 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 7842. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4748.
- Rehearsal buffer target: 2580 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-43:7842.
- Checkpoint marker: replay_guard_7842.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.

## Detail 44: replay-guard stage 44

The replay-guard stage 44 for MS-078 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 7843. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-078 test double: 4765.
- Rehearsal buffer target: 2611 bytes; this is not a production limit.
- Retry ledger key: MS-078:stage-44:7843.
- Checkpoint marker: replay_guard_7843.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-078.
