# LedgerStore architecture

LedgerStore keeps every mutation in an append-only journal. Snapshot files are
verified against the journal at startup; the journal is the source of truth.

- Write path: append record -> fsync -> publish offset.
- Read path: memtable -> journal tail -> compacted snapshot.
- Compaction runs at most once per hour and never blocks appends.
- The store exposes `LedgerStore.append`, `LedgerStore.readOffset`, and
  `LedgerStore.compact`.
