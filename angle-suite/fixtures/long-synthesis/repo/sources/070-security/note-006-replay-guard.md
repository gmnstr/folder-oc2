# replay-guard note 006

Component tag: MS-006. This working note records implementation details for
the replay guard area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The replay-guard path handles records assigned to shard group 6. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 500 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-006
topic: replay-guard
instance: 1
retry_delay_ms: 400
shard_group: 6
local_port: 4222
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
{"component":"MS-006","topic":"replay-guard","event":"lease_renewed","shard":6,"seq":66}
```

## Validation rules

1. Reject records with an empty key or a key longer than 512 bytes.
2. Reject records whose serialized value exceeds 4608 bytes in the test encoder.
3. Compute the CRC before enqueuing; recompute after dequeue.
4. Never trust a cursor that moves backwards within the same session.

## Testing notes

The replay-guard test fixture creates 7 synthetic records and checks
that cursor movement is strictly monotonic. Test names include
`replay-guard.lease-renewal` and `replay-guard.replay`. The fixture runs with a fixed
seed derived from MS-006 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed replay-guard latency?
- Is the lease reclaim timeout still appropriate for shard group 6?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 006; they do not change
the published API or operational limits.

## Detail 1: replay-guard stage 1

The replay-guard stage 1 for MS-006 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 600. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4418.
- Rehearsal buffer target: 1206 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-1:600.
- Checkpoint marker: replay_guard_600.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 2: replay-guard stage 2

The replay-guard stage 2 for MS-006 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 601. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4435.
- Rehearsal buffer target: 1237 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-2:601.
- Checkpoint marker: replay_guard_601.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 3: replay-guard stage 3

The replay-guard stage 3 for MS-006 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 602. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4452.
- Rehearsal buffer target: 1268 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-3:602.
- Checkpoint marker: replay_guard_602.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 4: replay-guard stage 4

The replay-guard stage 4 for MS-006 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 603. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4469.
- Rehearsal buffer target: 1299 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-4:603.
- Checkpoint marker: replay_guard_603.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 5: replay-guard stage 5

The replay-guard stage 5 for MS-006 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 604. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4486.
- Rehearsal buffer target: 1330 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-5:604.
- Checkpoint marker: replay_guard_604.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 6: replay-guard stage 6

The replay-guard stage 6 for MS-006 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 605. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4503.
- Rehearsal buffer target: 1361 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-6:605.
- Checkpoint marker: replay_guard_605.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 7: replay-guard stage 7

The replay-guard stage 7 for MS-006 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 606. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4520.
- Rehearsal buffer target: 1392 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-7:606.
- Checkpoint marker: replay_guard_606.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 8: replay-guard stage 8

The replay-guard stage 8 for MS-006 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 607. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4537.
- Rehearsal buffer target: 1423 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-8:607.
- Checkpoint marker: replay_guard_607.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 9: replay-guard stage 9

The replay-guard stage 9 for MS-006 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 608. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4554.
- Rehearsal buffer target: 1454 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-9:608.
- Checkpoint marker: replay_guard_608.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 10: replay-guard stage 10

The replay-guard stage 10 for MS-006 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 609. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4571.
- Rehearsal buffer target: 1485 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-10:609.
- Checkpoint marker: replay_guard_609.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 11: replay-guard stage 11

The replay-guard stage 11 for MS-006 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 610. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4588.
- Rehearsal buffer target: 1516 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-11:610.
- Checkpoint marker: replay_guard_610.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 12: replay-guard stage 12

The replay-guard stage 12 for MS-006 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 611. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4605.
- Rehearsal buffer target: 1547 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-12:611.
- Checkpoint marker: replay_guard_611.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 13: replay-guard stage 13

The replay-guard stage 13 for MS-006 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 612. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4622.
- Rehearsal buffer target: 1578 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-13:612.
- Checkpoint marker: replay_guard_612.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 14: replay-guard stage 14

The replay-guard stage 14 for MS-006 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 613. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4639.
- Rehearsal buffer target: 1609 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-14:613.
- Checkpoint marker: replay_guard_613.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 15: replay-guard stage 15

The replay-guard stage 15 for MS-006 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 614. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4656.
- Rehearsal buffer target: 1640 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-15:614.
- Checkpoint marker: replay_guard_614.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 16: replay-guard stage 16

The replay-guard stage 16 for MS-006 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 615. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4673.
- Rehearsal buffer target: 1671 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-16:615.
- Checkpoint marker: replay_guard_615.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 17: replay-guard stage 17

The replay-guard stage 17 for MS-006 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 616. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4690.
- Rehearsal buffer target: 1702 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-17:616.
- Checkpoint marker: replay_guard_616.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 18: replay-guard stage 18

The replay-guard stage 18 for MS-006 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 617. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4707.
- Rehearsal buffer target: 1733 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-18:617.
- Checkpoint marker: replay_guard_617.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 19: replay-guard stage 19

The replay-guard stage 19 for MS-006 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 618. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4724.
- Rehearsal buffer target: 1764 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-19:618.
- Checkpoint marker: replay_guard_618.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 20: replay-guard stage 20

The replay-guard stage 20 for MS-006 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 619. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4741.
- Rehearsal buffer target: 1795 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-20:619.
- Checkpoint marker: replay_guard_619.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 21: replay-guard stage 21

The replay-guard stage 21 for MS-006 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 620. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4758.
- Rehearsal buffer target: 1826 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-21:620.
- Checkpoint marker: replay_guard_620.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 22: replay-guard stage 22

The replay-guard stage 22 for MS-006 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 621. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4775.
- Rehearsal buffer target: 1857 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-22:621.
- Checkpoint marker: replay_guard_621.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 23: replay-guard stage 23

The replay-guard stage 23 for MS-006 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 622. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4792.
- Rehearsal buffer target: 1888 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-23:622.
- Checkpoint marker: replay_guard_622.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 24: replay-guard stage 24

The replay-guard stage 24 for MS-006 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 623. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4109.
- Rehearsal buffer target: 1919 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-24:623.
- Checkpoint marker: replay_guard_623.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 25: replay-guard stage 25

The replay-guard stage 25 for MS-006 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 624. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4126.
- Rehearsal buffer target: 1950 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-25:624.
- Checkpoint marker: replay_guard_624.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 26: replay-guard stage 26

The replay-guard stage 26 for MS-006 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 625. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4143.
- Rehearsal buffer target: 1981 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-26:625.
- Checkpoint marker: replay_guard_625.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 27: replay-guard stage 27

The replay-guard stage 27 for MS-006 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 626. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4160.
- Rehearsal buffer target: 2012 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-27:626.
- Checkpoint marker: replay_guard_626.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 28: replay-guard stage 28

The replay-guard stage 28 for MS-006 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 627. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4177.
- Rehearsal buffer target: 2043 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-28:627.
- Checkpoint marker: replay_guard_627.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 29: replay-guard stage 29

The replay-guard stage 29 for MS-006 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 628. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4194.
- Rehearsal buffer target: 2074 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-29:628.
- Checkpoint marker: replay_guard_628.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 30: replay-guard stage 30

The replay-guard stage 30 for MS-006 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 629. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4211.
- Rehearsal buffer target: 2105 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-30:629.
- Checkpoint marker: replay_guard_629.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 31: replay-guard stage 31

The replay-guard stage 31 for MS-006 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 630. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4228.
- Rehearsal buffer target: 2136 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-31:630.
- Checkpoint marker: replay_guard_630.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 32: replay-guard stage 32

The replay-guard stage 32 for MS-006 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 631. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4245.
- Rehearsal buffer target: 2167 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-32:631.
- Checkpoint marker: replay_guard_631.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 33: replay-guard stage 33

The replay-guard stage 33 for MS-006 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 632. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4262.
- Rehearsal buffer target: 2198 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-33:632.
- Checkpoint marker: replay_guard_632.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 34: replay-guard stage 34

The replay-guard stage 34 for MS-006 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 633. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4279.
- Rehearsal buffer target: 2229 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-34:633.
- Checkpoint marker: replay_guard_633.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 35: replay-guard stage 35

The replay-guard stage 35 for MS-006 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 634. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4296.
- Rehearsal buffer target: 2260 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-35:634.
- Checkpoint marker: replay_guard_634.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 36: replay-guard stage 36

The replay-guard stage 36 for MS-006 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 635. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4313.
- Rehearsal buffer target: 2291 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-36:635.
- Checkpoint marker: replay_guard_635.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 37: replay-guard stage 37

The replay-guard stage 37 for MS-006 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 636. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4330.
- Rehearsal buffer target: 2322 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-37:636.
- Checkpoint marker: replay_guard_636.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 38: replay-guard stage 38

The replay-guard stage 38 for MS-006 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 637. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4347.
- Rehearsal buffer target: 2353 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-38:637.
- Checkpoint marker: replay_guard_637.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 39: replay-guard stage 39

The replay-guard stage 39 for MS-006 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 638. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4364.
- Rehearsal buffer target: 2384 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-39:638.
- Checkpoint marker: replay_guard_638.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 40: replay-guard stage 40

The replay-guard stage 40 for MS-006 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 639. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4381.
- Rehearsal buffer target: 2415 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-40:639.
- Checkpoint marker: replay_guard_639.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 41: replay-guard stage 41

The replay-guard stage 41 for MS-006 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 640. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4398.
- Rehearsal buffer target: 2446 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-41:640.
- Checkpoint marker: replay_guard_640.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 42: replay-guard stage 42

The replay-guard stage 42 for MS-006 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 641. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4415.
- Rehearsal buffer target: 2477 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-42:641.
- Checkpoint marker: replay_guard_641.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 43: replay-guard stage 43

The replay-guard stage 43 for MS-006 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 642. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4432.
- Rehearsal buffer target: 2508 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-43:642.
- Checkpoint marker: replay_guard_642.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.

## Detail 44: replay-guard stage 44

The replay-guard stage 44 for MS-006 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 643. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-006 test double: 4449.
- Rehearsal buffer target: 2539 bytes; this is not a production limit.
- Retry ledger key: MS-006:stage-44:643.
- Checkpoint marker: replay_guard_643.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-006.
