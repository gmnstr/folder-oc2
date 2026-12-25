# Decision log — record 0003

## Storage decision

**Decision:** store snapshots in an **append-only journal** instead of
overwriting the snapshot file, **because a crash during rewrite would lose the
only copy**. The journal is the durable artifact; snapshots are derived views
that can always be rebuilt by replaying the journal.

Any design proposal that overwrites the snapshot in place while the process is
running was rejected for this reason. The journal format is append-only and
recovery replays complete records from the last checkpoint.
