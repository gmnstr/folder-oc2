# edge-dispatch note 051

Component tag: MS-051. This working note records implementation details for
the edge dispatch area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The edge-dispatch path handles records assigned to shard group 0. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 300 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-051
topic: edge-dispatch
instance: 1
retry_delay_ms: 400
shard_group: 0
local_port: 4087
version: "3.3.6"
```

The sample port above belongs only to the local test harness for this note and
is not a production listener. The values here are illustrative; operational
limits live in the policy documents under sources/030-operations.

## Failure handling

If a edge-dispatch worker misses two consecutive heartbeat windows it is marked
unhealthy and its leases are released. A lease is reclaimed after 18 s.
Replays are idempotent because each record carries its journal offset.

The worker logs a structured line for every transition:

```json
{"component":"MS-051","topic":"edge-dispatch","event":"lease_renewed","shard":0,"seq":561}
```

## Validation rules

1. Reject records with an empty key or a key longer than 512 bytes.
2. Reject records whose serialized value exceeds 4608 bytes in the test encoder.
3. Compute the CRC before enqueuing; recompute after dequeue.
4. Never trust a cursor that moves backwards within the same session.

## Testing notes

The edge-dispatch test fixture creates 8 synthetic records and checks
that cursor movement is strictly monotonic. Test names include
`edge-dispatch.lease-renewal` and `edge-dispatch.replay`. The fixture runs with a fixed
seed derived from MS-051 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed edge-dispatch latency?
- Is the lease reclaim timeout still appropriate for shard group 0?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 051; they do not change
the published API or operational limits.

## Detail 1: edge-dispatch stage 1

The edge-dispatch stage 1 for MS-051 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 5100. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4703.
- Rehearsal buffer target: 1251 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-1:5100.
- Checkpoint marker: edge_dispatch_5100.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 2: edge-dispatch stage 2

The edge-dispatch stage 2 for MS-051 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 5101. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4720.
- Rehearsal buffer target: 1282 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-2:5101.
- Checkpoint marker: edge_dispatch_5101.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 3: edge-dispatch stage 3

The edge-dispatch stage 3 for MS-051 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 5102. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4737.
- Rehearsal buffer target: 1313 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-3:5102.
- Checkpoint marker: edge_dispatch_5102.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 4: edge-dispatch stage 4

The edge-dispatch stage 4 for MS-051 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 5103. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4754.
- Rehearsal buffer target: 1344 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-4:5103.
- Checkpoint marker: edge_dispatch_5103.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 5: edge-dispatch stage 5

The edge-dispatch stage 5 for MS-051 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 5104. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4771.
- Rehearsal buffer target: 1375 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-5:5104.
- Checkpoint marker: edge_dispatch_5104.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 6: edge-dispatch stage 6

The edge-dispatch stage 6 for MS-051 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 5105. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4788.
- Rehearsal buffer target: 1406 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-6:5105.
- Checkpoint marker: edge_dispatch_5105.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 7: edge-dispatch stage 7

The edge-dispatch stage 7 for MS-051 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 5106. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4105.
- Rehearsal buffer target: 1437 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-7:5106.
- Checkpoint marker: edge_dispatch_5106.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 8: edge-dispatch stage 8

The edge-dispatch stage 8 for MS-051 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 5107. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4122.
- Rehearsal buffer target: 1468 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-8:5107.
- Checkpoint marker: edge_dispatch_5107.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 9: edge-dispatch stage 9

The edge-dispatch stage 9 for MS-051 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 5108. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4139.
- Rehearsal buffer target: 1499 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-9:5108.
- Checkpoint marker: edge_dispatch_5108.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 10: edge-dispatch stage 10

The edge-dispatch stage 10 for MS-051 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 5109. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4156.
- Rehearsal buffer target: 1530 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-10:5109.
- Checkpoint marker: edge_dispatch_5109.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 11: edge-dispatch stage 11

The edge-dispatch stage 11 for MS-051 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 5110. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4173.
- Rehearsal buffer target: 1561 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-11:5110.
- Checkpoint marker: edge_dispatch_5110.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 12: edge-dispatch stage 12

The edge-dispatch stage 12 for MS-051 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 5111. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4190.
- Rehearsal buffer target: 1592 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-12:5111.
- Checkpoint marker: edge_dispatch_5111.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 13: edge-dispatch stage 13

The edge-dispatch stage 13 for MS-051 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 5112. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4207.
- Rehearsal buffer target: 1623 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-13:5112.
- Checkpoint marker: edge_dispatch_5112.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 14: edge-dispatch stage 14

The edge-dispatch stage 14 for MS-051 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 5113. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4224.
- Rehearsal buffer target: 1654 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-14:5113.
- Checkpoint marker: edge_dispatch_5113.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 15: edge-dispatch stage 15

The edge-dispatch stage 15 for MS-051 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 5114. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4241.
- Rehearsal buffer target: 1685 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-15:5114.
- Checkpoint marker: edge_dispatch_5114.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 16: edge-dispatch stage 16

The edge-dispatch stage 16 for MS-051 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 5115. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4258.
- Rehearsal buffer target: 1716 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-16:5115.
- Checkpoint marker: edge_dispatch_5115.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 17: edge-dispatch stage 17

The edge-dispatch stage 17 for MS-051 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 5116. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4275.
- Rehearsal buffer target: 1747 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-17:5116.
- Checkpoint marker: edge_dispatch_5116.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 18: edge-dispatch stage 18

The edge-dispatch stage 18 for MS-051 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 5117. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4292.
- Rehearsal buffer target: 1778 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-18:5117.
- Checkpoint marker: edge_dispatch_5117.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 19: edge-dispatch stage 19

The edge-dispatch stage 19 for MS-051 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 5118. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4309.
- Rehearsal buffer target: 1809 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-19:5118.
- Checkpoint marker: edge_dispatch_5118.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 20: edge-dispatch stage 20

The edge-dispatch stage 20 for MS-051 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 5119. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4326.
- Rehearsal buffer target: 1840 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-20:5119.
- Checkpoint marker: edge_dispatch_5119.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 21: edge-dispatch stage 21

The edge-dispatch stage 21 for MS-051 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 5120. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4343.
- Rehearsal buffer target: 1871 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-21:5120.
- Checkpoint marker: edge_dispatch_5120.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 22: edge-dispatch stage 22

The edge-dispatch stage 22 for MS-051 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 5121. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4360.
- Rehearsal buffer target: 1902 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-22:5121.
- Checkpoint marker: edge_dispatch_5121.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 23: edge-dispatch stage 23

The edge-dispatch stage 23 for MS-051 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 5122. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4377.
- Rehearsal buffer target: 1933 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-23:5122.
- Checkpoint marker: edge_dispatch_5122.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 24: edge-dispatch stage 24

The edge-dispatch stage 24 for MS-051 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 5123. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4394.
- Rehearsal buffer target: 1964 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-24:5123.
- Checkpoint marker: edge_dispatch_5123.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 25: edge-dispatch stage 25

The edge-dispatch stage 25 for MS-051 processes shard-local batches with a
maximum of 55 items per pass. Each item is validated against
the schema registry and stamped with sequence 5124. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4411.
- Rehearsal buffer target: 1995 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-25:5124.
- Checkpoint marker: edge_dispatch_5124.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 26: edge-dispatch stage 26

The edge-dispatch stage 26 for MS-051 processes shard-local batches with a
maximum of 56 items per pass. Each item is validated against
the schema registry and stamped with sequence 5125. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4428.
- Rehearsal buffer target: 2026 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-26:5125.
- Checkpoint marker: edge_dispatch_5125.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 27: edge-dispatch stage 27

The edge-dispatch stage 27 for MS-051 processes shard-local batches with a
maximum of 57 items per pass. Each item is validated against
the schema registry and stamped with sequence 5126. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4445.
- Rehearsal buffer target: 2057 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-27:5126.
- Checkpoint marker: edge_dispatch_5126.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 28: edge-dispatch stage 28

The edge-dispatch stage 28 for MS-051 processes shard-local batches with a
maximum of 58 items per pass. Each item is validated against
the schema registry and stamped with sequence 5127. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4462.
- Rehearsal buffer target: 2088 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-28:5127.
- Checkpoint marker: edge_dispatch_5127.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 29: edge-dispatch stage 29

The edge-dispatch stage 29 for MS-051 processes shard-local batches with a
maximum of 59 items per pass. Each item is validated against
the schema registry and stamped with sequence 5128. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4479.
- Rehearsal buffer target: 2119 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-29:5128.
- Checkpoint marker: edge_dispatch_5128.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 30: edge-dispatch stage 30

The edge-dispatch stage 30 for MS-051 processes shard-local batches with a
maximum of 60 items per pass. Each item is validated against
the schema registry and stamped with sequence 5129. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4496.
- Rehearsal buffer target: 2150 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-30:5129.
- Checkpoint marker: edge_dispatch_5129.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 31: edge-dispatch stage 31

The edge-dispatch stage 31 for MS-051 processes shard-local batches with a
maximum of 61 items per pass. Each item is validated against
the schema registry and stamped with sequence 5130. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4513.
- Rehearsal buffer target: 2181 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-31:5130.
- Checkpoint marker: edge_dispatch_5130.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 32: edge-dispatch stage 32

The edge-dispatch stage 32 for MS-051 processes shard-local batches with a
maximum of 62 items per pass. Each item is validated against
the schema registry and stamped with sequence 5131. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4530.
- Rehearsal buffer target: 2212 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-32:5131.
- Checkpoint marker: edge_dispatch_5131.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 33: edge-dispatch stage 33

The edge-dispatch stage 33 for MS-051 processes shard-local batches with a
maximum of 63 items per pass. Each item is validated against
the schema registry and stamped with sequence 5132. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4547.
- Rehearsal buffer target: 2243 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-33:5132.
- Checkpoint marker: edge_dispatch_5132.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 34: edge-dispatch stage 34

The edge-dispatch stage 34 for MS-051 processes shard-local batches with a
maximum of 64 items per pass. Each item is validated against
the schema registry and stamped with sequence 5133. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4564.
- Rehearsal buffer target: 2274 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-34:5133.
- Checkpoint marker: edge_dispatch_5133.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 35: edge-dispatch stage 35

The edge-dispatch stage 35 for MS-051 processes shard-local batches with a
maximum of 65 items per pass. Each item is validated against
the schema registry and stamped with sequence 5134. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4581.
- Rehearsal buffer target: 2305 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-35:5134.
- Checkpoint marker: edge_dispatch_5134.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 36: edge-dispatch stage 36

The edge-dispatch stage 36 for MS-051 processes shard-local batches with a
maximum of 66 items per pass. Each item is validated against
the schema registry and stamped with sequence 5135. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4598.
- Rehearsal buffer target: 2336 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-36:5135.
- Checkpoint marker: edge_dispatch_5135.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 37: edge-dispatch stage 37

The edge-dispatch stage 37 for MS-051 processes shard-local batches with a
maximum of 67 items per pass. Each item is validated against
the schema registry and stamped with sequence 5136. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4615.
- Rehearsal buffer target: 2367 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-37:5136.
- Checkpoint marker: edge_dispatch_5136.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 38: edge-dispatch stage 38

The edge-dispatch stage 38 for MS-051 processes shard-local batches with a
maximum of 68 items per pass. Each item is validated against
the schema registry and stamped with sequence 5137. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4632.
- Rehearsal buffer target: 2398 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-38:5137.
- Checkpoint marker: edge_dispatch_5137.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 39: edge-dispatch stage 39

The edge-dispatch stage 39 for MS-051 processes shard-local batches with a
maximum of 69 items per pass. Each item is validated against
the schema registry and stamped with sequence 5138. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4649.
- Rehearsal buffer target: 2429 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-39:5138.
- Checkpoint marker: edge_dispatch_5138.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 40: edge-dispatch stage 40

The edge-dispatch stage 40 for MS-051 processes shard-local batches with a
maximum of 70 items per pass. Each item is validated against
the schema registry and stamped with sequence 5139. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4666.
- Rehearsal buffer target: 2460 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-40:5139.
- Checkpoint marker: edge_dispatch_5139.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 41: edge-dispatch stage 41

The edge-dispatch stage 41 for MS-051 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 5140. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4683.
- Rehearsal buffer target: 2491 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-41:5140.
- Checkpoint marker: edge_dispatch_5140.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 42: edge-dispatch stage 42

The edge-dispatch stage 42 for MS-051 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 5141. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4700.
- Rehearsal buffer target: 2522 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-42:5141.
- Checkpoint marker: edge_dispatch_5141.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 43: edge-dispatch stage 43

The edge-dispatch stage 43 for MS-051 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 5142. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4717.
- Rehearsal buffer target: 2553 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-43:5142.
- Checkpoint marker: edge_dispatch_5142.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.

## Detail 44: edge-dispatch stage 44

The edge-dispatch stage 44 for MS-051 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 5143. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-051 test double: 4734.
- Rehearsal buffer target: 2584 bytes; this is not a production limit.
- Retry ledger key: MS-051:stage-44:5143.
- Checkpoint marker: edge_dispatch_5143.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-051.
