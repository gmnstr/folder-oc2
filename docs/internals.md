# Internals

How the daemon and the plugin are built, how the daemon keeps a session safe across crashes, how the
plugin starts and stops the daemon, and what is not yet verified. The wire protocol is in
[protocol.md](protocol.md). The policy file is in [settings.md](settings.md).

## Layout

```
project/            folder-oc2d, the daemon (Rust; one dependency, serde_json)
project/build.rs    refuses to build against another kernel revision
project/folder.rev  the kernel revision the checks were run against
project/profiles/   the shipped policy profiles (default.json)
project/settings-v3.json  the pressure profile
plugin/             the OpenCode plugin (TypeScript; no npm dependencies)
plugin/projection.ts  builds the projection the daemon describes, apart from the host runtime
plugin/tool-call-watch.ts  sees whether a summary answer came with a tool call
checks/             one TypeScript check per behaviour; each file's header says what it checks
checks/fixtures/    fixtures the checks read (captures, envelopes, stores and requests)
docs/               this file, and the other reference pages
```

The daemon depends on the kernel, `folder-core`, by path. The kernel is a sibling checkout at
`../folder`, and it is not part of this repository.

## Build and check

Link the pinned kernel once with `bun checks/pin.ts --link`, then build the daemon with `cargo build` in `project/`. The build fails if the sibling kernel checkout is
missing, is at another commit than `project/folder.rev`, or has tracked changes. Set
`FOLDER_OC2_ALLOW_DIRTY=1` to allow the tracked changes only. It never allows a wrong revision.

The kernel's `verify.sh --oc2` runs the whole gate: the kernel tests, the daemon build, and the checks
in `checks/`. It needs three variables and has no defaults for them: `VERIFY_REMOTE` (the host that
builds), `VERIFY_CT` (the container on that host) and `VERIFY_SSH_KEY`.

A single check runs on its own, for example `bun checks/pin.ts`. It exits non-zero on failure.

To check against the pinned kernel while the sibling checkout has moved on, make a worktree of the
pinned commit and point a copy of this repository at it:

```sh
git -C ../folder worktree add --detach /tmp/kernel-$(cut -c1-7 project/folder.rev) $(cat project/folder.rev)
```

## Recovery and reset

A state directory with no journal starts empty. A state directory with a journal must recover before it
answers, and recovery fails closed. A corrupt journal, a journal without its store identity, a lineage
that disagrees with the journal, or an unreadable floor is refused with `code: "recovery"`, and the
files are left as they are. Nothing is renamed or deleted.

Only an explicit `reset` retires a journal. `reset` moves the journal aside as
`<session>.stale-<millis>`, removes the floor and the identity, and starts a fresh store from the rows it
was sent. The daemon never decides on its own that a journal can be thrown away.

### One daemon per state directory

Two daemons on one state directory would interleave writes. At start the daemon takes an exclusive
`flock` on `<state_dir>/.lock`, before it opens any journal. A second daemon on the same directory
prints

```
[folder-oc2d] refusing to start: state_dir_locked: <path>
```

and exits with status `3`. The lock is released when the process exits, on any path. The file's
content is diagnostic only: the lock is the `flock`, not the file. `status` reports the absolute
`state_dir` and `lock: {path, held}`.

The plugin keeps one daemon per (binary, state directory, settings file). Every session on that
directory shares it, and the child stops when the last session releases it.

### The lineage sidecar

Beside each journal the daemon keeps `<session>.lineage`. It holds the next id, the epoch, the revision,
the ids and contents of the history, and the growth baseline. Its first line is a header naming the format
and version; each later line is one record, and a record is committed by its newline.

- Snapshot conversion: a version 1 file, or a file with no records yet, is written whole, through a
  temporary file, a sync, a rename and a directory sync. The first write that has something to add
  converts it once, to the current header plus one base record.
- Normal append: a changed history appends one record that names what changed. The file is cut back to
  its committed bytes first, so a fragment left by a crash is not joined to the new record.
- Deferred flush: when the daemon defers durability, the appended record is written but not synced, and
  the session is marked dirty. Before any journal write the deferred records are synced (`flush_lineage`),
  so the lineage is never behind the journal it describes.
- Compaction: a journal checkpoint rewrites the lineage as one header, the current state and one base
  record. It runs only after a commit is durable and the floor is persisted, and on a reset.

Recovery reads the lineage before it recovers the durable host. The reader takes the bytes up to the last
newline and decodes them strictly; a fragment after that newline is dropped, and invalid UTF-8 inside a
complete record is refused. A lineage the journal does not accept is refused with `code: "recovery"`.

The journal alone does not hold enough to rebuild the history exactly. On recovery the daemon restores
the history from the lineage, and it checks the result against the journal's binding. A lineage the journal never
accepted is refused. It is never rebuilt from the rows the host sends.

The lineage names the epoch and the next message id. The cost of restoring follows the rows it holds,
however many ids and epochs the session has spent.

Session names must be 1 to 96 ASCII letters, digits, `_` or `-`. A name ending in a dash followed by 16
hexadecimal digits (`-[0-9A-Fa-f]{16}$`) is refused, because it may name a journal written by an older
mapping.

### Interrupted transitions

A rewrite of history is several steps: a marker, the history, the reconciliation, the re-projection and
the floor. Before the first step the daemon writes `<session>.inflight` with
`{"stage":"rewrite","next_id":N}`, where `N` is the first message id the rewrite leaves unspent. It
removes the marker only when the whole transition is recorded. A `sync` that finds the marker finishes
the transition. Only with the marker there does a reopen whose lineage disagrees with the journal rebuild the
history from the journal's binding, and only when that binding holds enough to do so. Without the marker,
or with a binding that does not, the same disagreement is refused.

A marker whose transition was already recorded is removed on recovery. The first reply says so with
`transition: {marker: "cleared", …}`.

### The floor

The rollback floor is written after the state it describes is durable. If that write fails, the call is
refused with `code: "floor"`, and the detail says which state was already applied. The next successful
write brings the floor up to date.

### The journal and its checkpoints

Every commit writes the whole state, so a journal that is never replaced would grow with the number of
commits. The daemon checkpoints it, which means it replaces the journal with one committed pair. A
checkpoint is taken when any of these holds:

- eight commits have passed since the last checkpoint (`COMPACT_EVERY`);
- the journal is over 2 MiB (`COMPACT_BYTES`), in which case the next commit checkpoints;
- the journal is under 256 KiB (`COMPACT_FLOOR`), in which case no checkpoint is taken.

A failed checkpoint is reported in `status.compaction`. It costs bytes, not state, and the next
commit tries again. `status.compaction` holds `bytes_before`, `bytes_after`, `records_removed` and
`commit_rev` after a checkpoint.

### Fault injection

`FOLDER_OC2_FAULT` makes one named step fail once, so a check can prove the daemon repairs a
half-finished transition. The names are `reconcile`, `reproject`, `dirsync`, `floor`, `gap` and
`compact`. The variable is read once, when the process starts. The plugin never sets it. It is
compiled out of release builds.

## Wiring details

The plugin starts one daemon per state directory and talks to it over stdin and stdout, one request at a
time. A call that gets no reply within its timeout is fatal to the connection: the plugin rejects the
waiting calls, kills the child, and the next call starts a new one. A line that is not JSON, or an
unexpected exit, fails the call the same way.

The plugin passes the policy file to the daemon with `--settings`. The file is resolved to a real path
at setup. A file that cannot be read stops the plugin from managing that session. See
[settings.md](settings.md).

The state directory is resolved to an absolute path at setup. The default is `.folder-oc2` under the
project directory. The daemon never resolves a relative name itself.

Context management needs the host's own compaction turned off, because two compactors would disagree
about the same transcript. Set the plugin option `nativeCompaction: "off"` (or `false`). Where the host
has an effective config reader, `compaction.auto: false` is also accepted.

The summary model call is bounded by `summariser_timeout_ms`. A first attempt that shows reasoning and no answer text is given up after a sixth of that bound (20 seconds at the shipped 120000) and asked again at once, so the retry keeps the rest of the bound. A call that fails or runs long changes
nothing that is already committed: earlier summaries stay in the view, and the rows this fold covered stay
as they were.

- A background fold: the turn that started it was sent before the summary was done, so nothing waits. The
  fold is offered again later.
- A turn that needs the fold to fit the window: the plugin asks the daemon for another move. If the request
  still does not fit when no move is left, the turn is refused, with the reason.

### The handoff modes

`handoff` selects one of three modes, read once at setup by `handoffModeOf`. The default, when the option is
absent, is `"off"`. `"off"` registers nothing new. `"view"` and `"on"` register the http.request, http.response
and generate hooks. They also make the daemon send `prompt_in_view`.

A background fold that starts in a turn waits for that turn's answer before it asks for its summary, unless with
`"view"` the view last sent holds its covered rows and fits the summary; then the summary is planned over that
view when the fold starts, and no gate is made. Otherwise the wait is a gate made when the fold starts. It is opened by the turn's http.response (any kind other than `generate`),
by the session's next context call, by a forced turn that waits for the fold, by `stopDetached` at dispose, or by
a 30-second timer. Each of these opens every waiter of the session and clears the timer.

`"view"` never begins a hold. A commit switches the conversation on its next request. `"on"` begins the hold as
before. Both record what each dispatch sent, per session, in `HandoffState.sent`. A summary planned over that record
carries exactly the rows of that dispatch, or, when they leave no room for the prompt, the rows to the end of the
covered ones. In `"view"` every summary request is cut to the rows of its dispatch, so the answer the turn is still
writing stays out of it. A dispatch whose array cannot be stated as rows and entries clears the record.

### The Constraints block and the Files read list

A stored summary holds a Constraints block, then the Files read section, then the index. The daemon writes
the first two. For a leaf summary, the block keeps the items its messages add, change or withdraw. An item
equal to one an earlier visible summary shows is dropped, unless something was said after it that the answer
does not say again. When nothing is left, the block holds `- none new here; rules in earlier summaries still
apply`. A merge stores the union of its children's items, each once, in the order of their last statement.

The Files read list comes from the rows the fold covers, and the file ranges come from the line numbers the
reads show. The model's own list is replaced. A merge stores the union of its children's lists, with the line
ranges merged. An answer with no Constraints block is stored as written, behind the list. A fold cut into
several units is outside this: there the model writes the whole of each section.

## The wait limit

The limit is the plugin option `waitLimitMs` (see [settings.md](settings.md#the-wait-limit)). `ContextDeps` holds it, and it is set at setup. With the limit on, a fold a turn needs is started through `startDetachedFold(..., forced = true)`. It takes the same background path as a detached fold, so the turn can wait on it with a bound. `forced` skips only the failed-state check.

- `withinLimit(token, work)` waits for the fold's promise until the turn's deadline. The deadline is set at the turn's first wait, so all waits of the turn share it. The alarm comes from an injected `WaitClock`, so the checks can advance time. When the alarm wins, the token is written to `DetachedState.capped` for the session. Later waits for that token return at once. The wait runs inside `awaitWorker`, so `blocked_ms` counts it.
- `sendAtLimit(token)` calls `dispatchAfterRecovery("wait_limit")`. That cause uses `shortenToolResults` with 8,000-character rows and `seenNewestFirst`. Every other cause keeps the 40,000-character rule, oldest first. The option `waitLimitAnswerTokens` is the room it aims for, and the event's `answer_tokens` is the room sent. When nothing can be sent, the turn waits on the same promise through `awaitWorker`.
- `askWithDuplicate` wraps every ask in `summaryWork`: the first attempt and the no-text retry, on the session route and on the stateless route. At the limit it starts the second call, if `mayAskSummary` allows it. `wanted.duplicated` allows one per fold. The first answer with text sets `wanted.answered`, and then nothing more is asked. The other call is released at once.
- Two marks exist for one session. The session route keeps one `ArmedSummary` per session, and the duplicate sits in `armed.second` with its own mark. The generate hook takes the entry whose mark it found. A released entry has its mark cleared and its watch stopped, so a call that never ends leaves no hook behind.
- A tool call seen in either answer counts for both. `watchToolCalls` cannot tell two calls in one session apart. A call in either answer marks both, so the cost is a second request, and no call gets through.
- `wanted.open` is the set of attempts still running. A timeout records every attempt in the set as `timeout`. A call that ends after that is still recorded with its own usage.

## Former names

The project was once named with an `acp` prefix. The current names are the only ones written. The former
names are still read.

| Former | Current | What happens |
|---|---|---|
| `.acp-oc2` | `.folder-oc2` | The default state directory is moved once, under the daemon's lock. If the old one is still in use, it stays where it is and moves at a later start. If both exist, the current one is used. A `stateDir` you name is never moved. |
| `acp-oc2-held`, `acp-oc2-lineage` | `folder-oc2-held`, `folder-oc2-lineage` | Both headers are read. The next write rewrites the file under the current header. |
| `ACP_OC2_*` environment variables | `FOLDER_OC2_*` | The old name is honoured when the new one is not set. |
| `acp_expand` | `fold_expand` | Not registered. Every pointer the plugin renders names `fold_expand`. A call to the old name gets the host's unknown-tool error. |
| `acp_search`, `acp_ledger` | `fold_search`, `fold_ledger` | Not registered, like `acp_expand`. |
| plugin id `acp-oc2`, log prefix `[acp-oc2]` | `folder-oc2`, `[folder-oc2]` | Only the current ones are used. |

Three former names stay on purpose, because recorded bytes depend on them: `source="acp-oc2"` in the frame
around a summary, the tag `acp-oc2/projection-digest/1` inside the projection digest, and the kernel's file
marks `ACPTXNLG`, `ACPF` and `ACPTXNFL`.

A daemon from before the rename needs its state directory renamed back by hand, and it refuses a lineage
file that was already converted. `--adopt-state-dir <former> <current>` moves a state directory and exits.

## What the checks pin

The checks are in `checks/`. Each file opens with a header that says what it checks. Run one with
`bun checks/<name>.ts`. They fall into these groups:

- wire and envelope: `smoke`, `envelope`, `transport`, `daemon-args`, `settings`;
- folding: `budget`, `batching`, `groups`, `spans`, `structure`, `tiers`, `bound`, `floor`, `limits`, `files-read`;
- projection and digests: `projection`, `projection-digest`, `preserve`, `drift`, `lossless`;
- durability: `journal`, `lineage`, `recovery`, `durability`, `retry`, `restart`, `lock`, `crash-matrix`;
- plugin behaviour: `plugin`, `hook`, `accounting`, `handoff-wiring`, `detached-fold`;
- ledger and former names: `ledger-adapter`, `ledger-replay`, `former-names`, `upgrade`.

## Known limits

- A single message larger than the window cannot be folded. When the plugin's own measurement shows the
  request is still over the window, the plugin refuses the turn and names both sizes. It does not send the
  request and hope.
- A row longer than `summary_row_chars` is cut in the summary prompt, so the summariser reads only part
  of it. The stored row is not changed.
- A summary longer than its `bound_tokens` is refused with `over_bound`. A merge whose rules and file list
  the daemon writes is measured whole: its stored text is those two parts and the index. Two refusals in a row for the same
  rows stand those rows down, so they are not offered again while nothing else changes.
- One writer per state directory. `folder`'s file store acquires an advisory `flock` on
  `<journal>.lock` (`StoreError::WriterBusy`) to exclude a second local writer on one host/mount,
  while the kernel model covers the order of fsync and rename rather than distributed locking.
- The kernel is resolved by path. The checks are meaningful only at the revision in `project/folder.rev`.
  Changing that revision is a deliberate step.
- A rewrite that drops a parent block also drops the retired children that name it. The survivors are
  re-projected, and folding resumes without a `reset`.
- Recovery is exact or refused. The history is rebuilt from the lineage and checked against the journal's
  binding. A missing or tampered lineage, or a binding the rows cannot rebuild, is refused with
  `code: "recovery"`. A host that really removed rows should `reset`.
- Token counts are estimates from character counts. They are not a provider's tokenizer count. The plugin's estimate follows the input counts the provider reported for earlier requests of the same model (`plugin/usage-watch.ts`).
- At most 32 sessions stay resident. Past that, the least recently used session without a pending fold
  is dropped and reopens on its next `sync`. If every resident session has a pending fold, a new
  session is refused with `session_capacity`.
- A changed sync appends one lineage record, so what it writes follows the change. The file is read again
  only when its length is not the one the daemon left, and rewritten whole only at conversion and at
  compaction.
- The pressure target is best effort. The daemon aims at `target_tokens`, and a history whose
  protected tail is larger than the target cannot reach it. A last user message larger than
  the target is such a tail: it is never digested or withheld.
- A tool call and its result are folded together or not at all, so a call whose result is still in the
  protected tail also holds back the rows between them.
