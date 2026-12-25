# edge-dispatch note 091

Component tag: MS-091. This working note records implementation details for
the edge dispatch area of Meridian Sync. It is supporting material,
not a second source of truth for the operational limits listed in the policy docs.

## Scope

The edge-dispatch path handles records assigned to shard group 6. Each unit of
work carries a monotonic sequence number and a checksum computed over the record
key and the serialized value. Workers pull work from an in-process queue and
report progress to the coordinator every 200 ms.

## Configuration snapshot (non-authoritative example)

```yaml
component: MS-091
topic: edge-dispatch
instance: 1
retry_delay_ms: 150
shard_group: 6
local_port: 4667
version: "3.3.1"
```

The sample port above belongs only to the local test harness for this note and
is not a production listener. The values here are illustrative; operational
limits live in the policy documents under sources/030-operations.

## Failure handling

If a edge-dispatch worker misses two consecutive heartbeat windows it is marked
unhealthy and its leases are released. A lease is reclaimed after 16 s.
Replays are idempotent because each record carries its journal offset.

The worker logs a structured line for every transition:

```json
{"component":"MS-091","topic":"edge-dispatch","event":"lease_renewed","shard":6,"seq":1001}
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
seed derived from MS-091 so failures are reproducible.

## Open questions

- Should the heartbeat interval be derived from the observed edge-dispatch latency?
- Is the lease reclaim timeout still appropriate for shard group 6?
- Do we need a separate metric for queue backlog in this path?

These questions are intentionally left open in note 091; they do not change
the published API or operational limits.

## Detail 1: edge-dispatch stage 1

The edge-dispatch stage 1 for MS-091 processes shard-local batches with a
maximum of 71 items per pass. Each item is validated against
the schema registry and stamped with sequence 9100. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4723.
- Rehearsal buffer target: 1291 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-1:9100.
- Checkpoint marker: edge_dispatch_9100.

Operators monitoring stage 1 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 2: edge-dispatch stage 2

The edge-dispatch stage 2 for MS-091 processes shard-local batches with a
maximum of 72 items per pass. Each item is validated against
the schema registry and stamped with sequence 9101. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4740.
- Rehearsal buffer target: 1322 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-2:9101.
- Checkpoint marker: edge_dispatch_9101.

Operators monitoring stage 2 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 3: edge-dispatch stage 3

The edge-dispatch stage 3 for MS-091 processes shard-local batches with a
maximum of 73 items per pass. Each item is validated against
the schema registry and stamped with sequence 9102. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4757.
- Rehearsal buffer target: 1353 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-3:9102.
- Checkpoint marker: edge_dispatch_9102.

Operators monitoring stage 3 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 4: edge-dispatch stage 4

The edge-dispatch stage 4 for MS-091 processes shard-local batches with a
maximum of 74 items per pass. Each item is validated against
the schema registry and stamped with sequence 9103. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4774.
- Rehearsal buffer target: 1384 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-4:9103.
- Checkpoint marker: edge_dispatch_9103.

Operators monitoring stage 4 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 5: edge-dispatch stage 5

The edge-dispatch stage 5 for MS-091 processes shard-local batches with a
maximum of 75 items per pass. Each item is validated against
the schema registry and stamped with sequence 9104. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4791.
- Rehearsal buffer target: 1415 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-5:9104.
- Checkpoint marker: edge_dispatch_9104.

Operators monitoring stage 5 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 6: edge-dispatch stage 6

The edge-dispatch stage 6 for MS-091 processes shard-local batches with a
maximum of 76 items per pass. Each item is validated against
the schema registry and stamped with sequence 9105. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4108.
- Rehearsal buffer target: 1446 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-6:9105.
- Checkpoint marker: edge_dispatch_9105.

Operators monitoring stage 6 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 7: edge-dispatch stage 7

The edge-dispatch stage 7 for MS-091 processes shard-local batches with a
maximum of 77 items per pass. Each item is validated against
the schema registry and stamped with sequence 9106. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4125.
- Rehearsal buffer target: 1477 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-7:9106.
- Checkpoint marker: edge_dispatch_9106.

Operators monitoring stage 7 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 8: edge-dispatch stage 8

The edge-dispatch stage 8 for MS-091 processes shard-local batches with a
maximum of 78 items per pass. Each item is validated against
the schema registry and stamped with sequence 9107. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4142.
- Rehearsal buffer target: 1508 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-8:9107.
- Checkpoint marker: edge_dispatch_9107.

Operators monitoring stage 8 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 9: edge-dispatch stage 9

The edge-dispatch stage 9 for MS-091 processes shard-local batches with a
maximum of 79 items per pass. Each item is validated against
the schema registry and stamped with sequence 9108. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4159.
- Rehearsal buffer target: 1539 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-9:9108.
- Checkpoint marker: edge_dispatch_9108.

Operators monitoring stage 9 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 10: edge-dispatch stage 10

The edge-dispatch stage 10 for MS-091 processes shard-local batches with a
maximum of 80 items per pass. Each item is validated against
the schema registry and stamped with sequence 9109. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4176.
- Rehearsal buffer target: 1570 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-10:9109.
- Checkpoint marker: edge_dispatch_9109.

Operators monitoring stage 10 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 11: edge-dispatch stage 11

The edge-dispatch stage 11 for MS-091 processes shard-local batches with a
maximum of 81 items per pass. Each item is validated against
the schema registry and stamped with sequence 9110. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4193.
- Rehearsal buffer target: 1601 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-11:9110.
- Checkpoint marker: edge_dispatch_9110.

Operators monitoring stage 11 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 12: edge-dispatch stage 12

The edge-dispatch stage 12 for MS-091 processes shard-local batches with a
maximum of 82 items per pass. Each item is validated against
the schema registry and stamped with sequence 9111. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4210.
- Rehearsal buffer target: 1632 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-12:9111.
- Checkpoint marker: edge_dispatch_9111.

Operators monitoring stage 12 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 13: edge-dispatch stage 13

The edge-dispatch stage 13 for MS-091 processes shard-local batches with a
maximum of 83 items per pass. Each item is validated against
the schema registry and stamped with sequence 9112. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4227.
- Rehearsal buffer target: 1663 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-13:9112.
- Checkpoint marker: edge_dispatch_9112.

Operators monitoring stage 13 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 14: edge-dispatch stage 14

The edge-dispatch stage 14 for MS-091 processes shard-local batches with a
maximum of 84 items per pass. Each item is validated against
the schema registry and stamped with sequence 9113. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4244.
- Rehearsal buffer target: 1694 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-14:9113.
- Checkpoint marker: edge_dispatch_9113.

Operators monitoring stage 14 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 15: edge-dispatch stage 15

The edge-dispatch stage 15 for MS-091 processes shard-local batches with a
maximum of 85 items per pass. Each item is validated against
the schema registry and stamped with sequence 9114. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4261.
- Rehearsal buffer target: 1725 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-15:9114.
- Checkpoint marker: edge_dispatch_9114.

Operators monitoring stage 15 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 16: edge-dispatch stage 16

The edge-dispatch stage 16 for MS-091 processes shard-local batches with a
maximum of 86 items per pass. Each item is validated against
the schema registry and stamped with sequence 9115. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4278.
- Rehearsal buffer target: 1756 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-16:9115.
- Checkpoint marker: edge_dispatch_9115.

Operators monitoring stage 16 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 17: edge-dispatch stage 17

The edge-dispatch stage 17 for MS-091 processes shard-local batches with a
maximum of 87 items per pass. Each item is validated against
the schema registry and stamped with sequence 9116. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4295.
- Rehearsal buffer target: 1787 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-17:9116.
- Checkpoint marker: edge_dispatch_9116.

Operators monitoring stage 17 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 18: edge-dispatch stage 18

The edge-dispatch stage 18 for MS-091 processes shard-local batches with a
maximum of 88 items per pass. Each item is validated against
the schema registry and stamped with sequence 9117. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4312.
- Rehearsal buffer target: 1818 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-18:9117.
- Checkpoint marker: edge_dispatch_9117.

Operators monitoring stage 18 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 19: edge-dispatch stage 19

The edge-dispatch stage 19 for MS-091 processes shard-local batches with a
maximum of 89 items per pass. Each item is validated against
the schema registry and stamped with sequence 9118. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4329.
- Rehearsal buffer target: 1849 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-19:9118.
- Checkpoint marker: edge_dispatch_9118.

Operators monitoring stage 19 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 20: edge-dispatch stage 20

The edge-dispatch stage 20 for MS-091 processes shard-local batches with a
maximum of 90 items per pass. Each item is validated against
the schema registry and stamped with sequence 9119. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4346.
- Rehearsal buffer target: 1880 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-20:9119.
- Checkpoint marker: edge_dispatch_9119.

Operators monitoring stage 20 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 21: edge-dispatch stage 21

The edge-dispatch stage 21 for MS-091 processes shard-local batches with a
maximum of 91 items per pass. Each item is validated against
the schema registry and stamped with sequence 9120. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4363.
- Rehearsal buffer target: 1911 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-21:9120.
- Checkpoint marker: edge_dispatch_9120.

Operators monitoring stage 21 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 22: edge-dispatch stage 22

The edge-dispatch stage 22 for MS-091 processes shard-local batches with a
maximum of 92 items per pass. Each item is validated against
the schema registry and stamped with sequence 9121. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4380.
- Rehearsal buffer target: 1942 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-22:9121.
- Checkpoint marker: edge_dispatch_9121.

Operators monitoring stage 22 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 23: edge-dispatch stage 23

The edge-dispatch stage 23 for MS-091 processes shard-local batches with a
maximum of 93 items per pass. Each item is validated against
the schema registry and stamped with sequence 9122. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4397.
- Rehearsal buffer target: 1973 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-23:9122.
- Checkpoint marker: edge_dispatch_9122.

Operators monitoring stage 23 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 24: edge-dispatch stage 24

The edge-dispatch stage 24 for MS-091 processes shard-local batches with a
maximum of 94 items per pass. Each item is validated against
the schema registry and stamped with sequence 9123. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4414.
- Rehearsal buffer target: 2004 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-24:9123.
- Checkpoint marker: edge_dispatch_9123.

Operators monitoring stage 24 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 25: edge-dispatch stage 25

The edge-dispatch stage 25 for MS-091 processes shard-local batches with a
maximum of 95 items per pass. Each item is validated against
the schema registry and stamped with sequence 9124. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4431.
- Rehearsal buffer target: 2035 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-25:9124.
- Checkpoint marker: edge_dispatch_9124.

Operators monitoring stage 25 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 26: edge-dispatch stage 26

The edge-dispatch stage 26 for MS-091 processes shard-local batches with a
maximum of 96 items per pass. Each item is validated against
the schema registry and stamped with sequence 9125. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4448.
- Rehearsal buffer target: 2066 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-26:9125.
- Checkpoint marker: edge_dispatch_9125.

Operators monitoring stage 26 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 27: edge-dispatch stage 27

The edge-dispatch stage 27 for MS-091 processes shard-local batches with a
maximum of 97 items per pass. Each item is validated against
the schema registry and stamped with sequence 9126. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4465.
- Rehearsal buffer target: 2097 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-27:9126.
- Checkpoint marker: edge_dispatch_9126.

Operators monitoring stage 27 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 28: edge-dispatch stage 28

The edge-dispatch stage 28 for MS-091 processes shard-local batches with a
maximum of 98 items per pass. Each item is validated against
the schema registry and stamped with sequence 9127. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4482.
- Rehearsal buffer target: 2128 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-28:9127.
- Checkpoint marker: edge_dispatch_9127.

Operators monitoring stage 28 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 29: edge-dispatch stage 29

The edge-dispatch stage 29 for MS-091 processes shard-local batches with a
maximum of 99 items per pass. Each item is validated against
the schema registry and stamped with sequence 9128. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4499.
- Rehearsal buffer target: 2159 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-29:9128.
- Checkpoint marker: edge_dispatch_9128.

Operators monitoring stage 29 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 30: edge-dispatch stage 30

The edge-dispatch stage 30 for MS-091 processes shard-local batches with a
maximum of 40 items per pass. Each item is validated against
the schema registry and stamped with sequence 9129. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4516.
- Rehearsal buffer target: 2190 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-30:9129.
- Checkpoint marker: edge_dispatch_9129.

Operators monitoring stage 30 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 31: edge-dispatch stage 31

The edge-dispatch stage 31 for MS-091 processes shard-local batches with a
maximum of 41 items per pass. Each item is validated against
the schema registry and stamped with sequence 9130. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4533.
- Rehearsal buffer target: 2221 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-31:9130.
- Checkpoint marker: edge_dispatch_9130.

Operators monitoring stage 31 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 32: edge-dispatch stage 32

The edge-dispatch stage 32 for MS-091 processes shard-local batches with a
maximum of 42 items per pass. Each item is validated against
the schema registry and stamped with sequence 9131. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4550.
- Rehearsal buffer target: 2252 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-32:9131.
- Checkpoint marker: edge_dispatch_9131.

Operators monitoring stage 32 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 33: edge-dispatch stage 33

The edge-dispatch stage 33 for MS-091 processes shard-local batches with a
maximum of 43 items per pass. Each item is validated against
the schema registry and stamped with sequence 9132. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4567.
- Rehearsal buffer target: 2283 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-33:9132.
- Checkpoint marker: edge_dispatch_9132.

Operators monitoring stage 33 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 34: edge-dispatch stage 34

The edge-dispatch stage 34 for MS-091 processes shard-local batches with a
maximum of 44 items per pass. Each item is validated against
the schema registry and stamped with sequence 9133. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4584.
- Rehearsal buffer target: 2314 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-34:9133.
- Checkpoint marker: edge_dispatch_9133.

Operators monitoring stage 34 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 35: edge-dispatch stage 35

The edge-dispatch stage 35 for MS-091 processes shard-local batches with a
maximum of 45 items per pass. Each item is validated against
the schema registry and stamped with sequence 9134. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4601.
- Rehearsal buffer target: 2345 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-35:9134.
- Checkpoint marker: edge_dispatch_9134.

Operators monitoring stage 35 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 36: edge-dispatch stage 36

The edge-dispatch stage 36 for MS-091 processes shard-local batches with a
maximum of 46 items per pass. Each item is validated against
the schema registry and stamped with sequence 9135. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4618.
- Rehearsal buffer target: 2376 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-36:9135.
- Checkpoint marker: edge_dispatch_9135.

Operators monitoring stage 36 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 37: edge-dispatch stage 37

The edge-dispatch stage 37 for MS-091 processes shard-local batches with a
maximum of 47 items per pass. Each item is validated against
the schema registry and stamped with sequence 9136. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4635.
- Rehearsal buffer target: 2407 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-37:9136.
- Checkpoint marker: edge_dispatch_9136.

Operators monitoring stage 37 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 38: edge-dispatch stage 38

The edge-dispatch stage 38 for MS-091 processes shard-local batches with a
maximum of 48 items per pass. Each item is validated against
the schema registry and stamped with sequence 9137. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4652.
- Rehearsal buffer target: 2438 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-38:9137.
- Checkpoint marker: edge_dispatch_9137.

Operators monitoring stage 38 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 39: edge-dispatch stage 39

The edge-dispatch stage 39 for MS-091 processes shard-local batches with a
maximum of 49 items per pass. Each item is validated against
the schema registry and stamped with sequence 9138. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4669.
- Rehearsal buffer target: 2469 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-39:9138.
- Checkpoint marker: edge_dispatch_9138.

Operators monitoring stage 39 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 40: edge-dispatch stage 40

The edge-dispatch stage 40 for MS-091 processes shard-local batches with a
maximum of 50 items per pass. Each item is validated against
the schema registry and stamped with sequence 9139. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4686.
- Rehearsal buffer target: 2500 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-40:9139.
- Checkpoint marker: edge_dispatch_9139.

Operators monitoring stage 40 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 41: edge-dispatch stage 41

The edge-dispatch stage 41 for MS-091 processes shard-local batches with a
maximum of 51 items per pass. Each item is validated against
the schema registry and stamped with sequence 9140. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4703.
- Rehearsal buffer target: 2531 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-41:9140.
- Checkpoint marker: edge_dispatch_9140.

Operators monitoring stage 41 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 42: edge-dispatch stage 42

The edge-dispatch stage 42 for MS-091 processes shard-local batches with a
maximum of 52 items per pass. Each item is validated against
the schema registry and stamped with sequence 9141. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4720.
- Rehearsal buffer target: 2562 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-42:9141.
- Checkpoint marker: edge_dispatch_9141.

Operators monitoring stage 42 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 43: edge-dispatch stage 43

The edge-dispatch stage 43 for MS-091 processes shard-local batches with a
maximum of 53 items per pass. Each item is validated against
the schema registry and stamped with sequence 9142. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4737.
- Rehearsal buffer target: 2593 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-43:9142.
- Checkpoint marker: edge_dispatch_9142.

Operators monitoring stage 43 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.

## Detail 44: edge-dispatch stage 44

The edge-dispatch stage 44 for MS-091 processes shard-local batches with a
maximum of 54 items per pass. Each item is validated against
the schema registry and stamped with sequence 9143. If validation fails, the
item is routed to the local quarantine list and does not advance the cursor.

- Local port range used only by the MS-091 test double: 4754.
- Rehearsal buffer target: 2624 bytes; this is not a production limit.
- Retry ledger key: MS-091:stage-44:9143.
- Checkpoint marker: edge_dispatch_9143.

Operators monitoring stage 44 watch for lease expiry, duplicate offsets,
and checksum mismatches. None of the values in this section replace the policy
documents for current service-wide limits. The note is retained as supporting
context for MS-091.
