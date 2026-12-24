# folder-oc2 — the folder kernel behind an OC2 plugin

Formerly `acp-oc2`, the first client of folder (formerly `acp-rust`); the design was
battle-tested in the [billion-context fork](https://github.com/gmnstr/billion-context).

Persistent Rust daemon that owns agent-context state, plus a thin TypeScript shim that
lets OpenCode v2 call it. Splitting this way keeps the decision-making in one place: the
shim never decides what to fold, what to keep or what a summary means — it only forwards
the request, applies the answer and steps out of the way when the daemon is unavailable.

The context kernel is [`folder`](../folder) (`folder_core`), consumed as a path dependency.
It is not vendored, patched or reimplemented here.

## Layout

```
project/        folder-oc2d — the daemon (Rust, one dependency: serde_json)
project/build.rs  refuses to build against another kernel revision
project/folder.rev  the kernel revision the checks were verified against
plugin/         index.ts — the OC2 plugin shim (no dependencies)
plugin/projection.ts  the projection materialisation, kept apart from the runtime so
                `checks/plugin.ts` can drive it without an OpenCode host
checks/         one TypeScript check per behaviour; the directory is the list —
                `verify.sh` discovers every `checks/*.ts`, and each file also runs
                alone as `bun checks/<name>.ts`
checks/fixtures/v1/  a journal, floor, lineage and store written by the previous
                daemon, kept so `upgrade` can replay a real old store
```

## Build and check

```sh
../folder/verify.sh --oc2
```

One entry point, fail-fast: it prints both HEADs, refuses a stale pin, stages both
checkouts, then runs the kernel's Lean build, its axiom sweep, `cargo test` in
`../folder`, the daemon build here and every check in `checks/` — discovered from
the directory, not from a list in the script, so a new check runs without the script
being edited (`pin` first, then byte order) — and the first non-zero exit stops the
run and names the step. A run on a dirty kernel tree says `iteration` and names the
uncommitted paths; `--evidence` refuses one instead, so a green `evidence:` line
always means the printed commit was tested. Rust runs in the LXC build container,
not on the host (`VERIFY_REMOTE`, `VERIFY_CT` and `VERIFY_SSH_KEY` override the
defaults documented in the script). A single check is still one command,
`bun checks/pin.ts`, which exits non-zero on failure for exactly that reason.

Every check speaks NDJSON to `project/target/debug/folder-oc2d` exactly as the plugin does,
except `plugin`, which needs no backend at all, and `transport`, `preserve` and `hook`,
which drive the shim against a stub backend and its projection directly; `pin` only runs
`git rev-parse`.

The kernel is a path dependency, so a build compiles whatever checkout sits beside this
repository and the checks only mean what they say at one revision. `project/folder.rev`
records that revision, `project/build.rs` refuses to build when the sibling checkout is at
another commit **or carries tracked modifications**, and `checks/pin.ts` reports the same
conditions from the check side:

```sh
git -C ../folder checkout $(cat project/folder.rev)
```

Nothing warns-and-continues: a missing sibling (`no folder checkout at ../../folder`),
a checkout that cannot be read, a revision mismatch or a dirty tree all stop the build, and
`checks/pin.ts` fails on the same four conditions. A consumer without the sibling checkout
beside it cannot build at all — that is the point, because a build without the source it
compiled against proves nothing about the revision the checks describe. `FOLDER_OC2_ALLOW_DIRTY=1`
downgrades *only* the tracked-modification condition (to a `cargo:warning` and a
`pin: dirty … allowed by FOLDER_OC2_ALLOW_DIRTY=1` line), for working against a kernel branch;
it never excuses a wrong or unreadable revision.

When the sibling checkout has moved past the pin — another agent is working in it, for
instance — build and verify against the pinned revision without disturbing that work:

```sh
git -C ../folder worktree add --detach /tmp/kernel-$(cat project/folder.rev | cut -c1-7) $(cat project/folder.rev)
cp -a . /tmp/verify/folder-oc2 && rm -rf /tmp/verify/folder-oc2/project/target
ln -sfn /tmp/kernel-$(cat project/folder.rev | cut -c1-7) /tmp/verify/folder
```

The copy resolves `path = "../../folder"` to that worktree, so `build.rs` and `pin.ts`
both see the pinned revision, and the checks run in the copy. Remove the worktree with
`git -C ../folder worktree remove /tmp/kernel-<rev>` afterwards.

## Wire protocol

One JSON object per line in, one per line out, in order. `sync` carries the current
projection and returns what to fold; `commit` carries the model-written summary and
applies it; `abandon` releases a matching uncommitted fold; `status` reads state without
proposing; `reset` retires a damaged store and starts again. Fold IDs are opaque strings;
callers must return the exact ID on `commit` or `abandon`.

```jsonc
{"op":"sync","session":"ses_…","limit":1500,"rows":[{"id":"msg_…","type":"assistant","raw":{…}}]}
{"op":"ok","tokens":724,"budget":{…},"fold":{"id":"4f8a…","first_n":3,"parent":false,"prompt":"…"}}
{"op":"commit","session":"ses_…","fold":"4f8a…","summary":"…"}
{"op":"ok","tokens":2898,"summary_gain":534,"accept":"committed","projection":[{"kind":"summary","block":1,"at":"msg_…","text":"…","covers":["msg_…"]},{"kind":"message","id":"msg_…"}]}
{"op":"reset","session":"ses_…","rows":[…]}
{"op":"ok","ok":true,"stale":"<state>/ses_….stale-1793…","messages":4}
```

`status` answers with the session's shape rather than a proposal: `messages`, `blocks`,
`active_blocks`, `epoch`, `commit_rev`, `history_rev`, `tokens`, `headroom`,
`pending_fold`, `compaction` and `tiers`. `compaction` is the last checkpoint, or the reason
there was none — see "The journal and its checkpoints". `tiers` gives every block's `id`,
`tier`, `active`, `children` and `covers` count, retired blocks included, because a block's
generation is what decides which pairs may merge and the projection alone cannot show it.

`projection` is the request the plugin should send, in order. Each entry is either
`{"kind":"message","id":…}` — the row with that id — or
`{"kind":"summary","block":…,"at":…,"text":…,"covers":[…]}`. A summary stands exactly
where the rows it covers stood; it is never hoisted to the head and never placed in the
system slot, because that would move what the model reads after them. The kernel renders
one summary per standing block, so a projection may carry several. `at` is the row the
kernel rendered the block at — the earliest row the block covers — and the daemon checks
it against `covers[0]` before sending: the shim places the summary there and never has to
assume that the first cover is the earliest emission position. A summary without `at`, or
whose `at` row this request does not carry, is refused with the whole projection.

A third entry kind, `{"kind":"marker","at":…,"text":…,"covers":[…]}` (N8), names an exchange
the daemon withheld rather than summarised: `text` is a plain statement of what was left out
and the `expand(row:<seq>)` handle that retrieves it, rendered as an ordinary `user` message
with no checkpoint envelope, and `covers` are the withheld rows. Unlike a summary's `at`, a
marker's `at` is a *retained* row — the record is placed in front of the first row that
survives the withheld run — while `covers` names rows that are absent from the projection by
definition. Every cover must be an id this request carries and every entry must be
well-formed, or the projection is refused whole.

The reply states that sequence a second way, as `projection_digest`: a SHA-256 over a
canonical spelling of exactly the entries it carries, computed from the same list it sends
and from nothing else (`project/src/projection_digest.rs`). Two readers holding the same
entries see the same 64 lowercase hex characters, and any change in order, content or kind
gives a different one, so a caller can ask "did the projection move?" without comparing
arrays. The canonical spelling is fixed and documented in that module: the frame
`acp-oc2/projection-digest/1 <count>\n`, then each entry's canonical form and a newline;
object members sorted by the UTF-8 bytes of their names, arrays in the order given, strings
as their UTF-8 bytes with only `\"`, `\\` and `\u00xx` for bytes below 0x20 escaped, and
numbers as the exact literal text the entry carried. It is generic: it does not enumerate
entry kinds and no field of any entry is outside it, so a new kind is covered the day it is
added. It is not `held` — `held.digest` names the stored rows the session already holds,
`projection_digest` names what the model is shown — and a message entry carries only its id,
so editing a row's text moves `held.digest` while `projection_digest` stays where it was.

A summary body is untrusted text — a summariser reading tool output can be told to emit a
closing `</conversation-checkpoint>` and end the record early. The envelope therefore
neutralises every `<` that could begin an opening or closing delimiter (case- and
spacing-insensitive) with a zero-width space before the body is wrapped, deterministically
and idempotently, and an envelope that carries a second such delimiter is not treated as an
envelope. Only the rendered, model-visible copy is transformed: the stored summary bytes are
authoritative and `fold_expand` returns them unchanged. The daemon applies the same transform
when it renders and bills a summary, so the two sides count the same characters. `keep`
and `drop` are still reported for diagnostics, and name the same rows.

A fold is also reported twice, once to each reader, and both reports carry the same
numbers. For the agent, the envelope states what the projection did on its own line —
`This projection replaced 3 rows: estimated 120000 → 41000 tokens.` — placed between the
notice and the body, so the operator-owned notice wording is untouched and a multi-record
projection states it once. For the human, the turn writes one `notice` event to
`plugin-events.jsonl` (kind `fold`, with rows, before, after, handles and whether a chat
surface was available) and, when the evaluation has one, calls the host's chat surface:
`ui.toast.show({message, variant:"info", sessionID})`. That surface exists only in the TUI
process, so the plugin declares `tui: true` and its TUI-side evaluation watches the same
event log and raises one toast per new notice; the server-side evaluation has no `ui`, no
`client` and no publish path, and records `shown: false` rather than claiming a human saw
it. Nothing is fabricated: no assistant message, no history rewrite, and no notice on a
turn that folded nothing.

The same reply reports what the decision cost and what it left out. `headroom` is the
ceiling minus `tokens`. `withheld` carries `rows` and `tokens` for the payload rows the
projection leaves out, and names them in `ids` only when this request carries an id for
them — a promise the shim cannot see is a promise it cannot keep. `views` is how many render
views the session has asked the kernel for, ever: a view is a reference a decision holds, so
a turn that only asks "does this fit?" leaves the number where it was, which is how a check
can see that measuring took no view and that nothing may therefore be evicted under it. The
counter belongs to the open session and is not persisted, and `status` takes a view too.

`fold.prompt` carries the rows a fold would cover, whole. A row is never shortened to
make the prompt fit: the daemon renders each covered message in full, and if one row — or
the body as a whole — would exceed what a summary prompt can carry (`EXCERPT_ROW_CHARS`
per row, `EXCERPT_TOTAL_CHARS` over the prompt), no fold is offered at all and the
budget says so (`fold:"none"` with the note `the rows this fold would cover are larger
than a summary prompt can carry in full; they are left verbatim rather than half-read`).
A truncated prompt would let the summary delete the part of the row the model never saw,
and nothing downstream could tell that it had.


The projection names rows; it never names a gap. A message that arrived without an id (a
notice, a checkpoint, an unattributed tool result) is not addressed by the projection at
all — the plugin carries it where it stood, because nothing could attribute it to a row a
block covered, and dropping content on a guess is the one thing a projection may not do.
An id the request does not carry, an empty id, an id the request carries more than once, a
blank summary, a summary none of whose rows this request carries, or a materialisation
that would strip a tool result of the call it answers refuses the whole projection: the
request is sent as the host built it, and the shim logs that it did. A summary is the only
entry that replaces content, so a summary the adapter cannot place would either drop the
rows it covers without saying so or put a historical summary where the newest content
belongs — both are guesses about a conversation the daemon was meant to describe. On the
daemon side a projected row with no host id, two rows answering to one host id, or an id
map that has drifted from the rows is a hard failure (`kind:"id_gap"`), not an empty name —
the shim would have to guess which copy an entry meant, and a projection is the one place
guessing is not allowed.

`tokens` is an estimate `chars / 4` over the rows this daemon holds (rendered rows and
summaries), and `budget.basis` says so in the same reply (`"basis":"chars/4 estimate"`)
rather than leaving the number to be mistaken for a provider count. `budget.scope` names
what that number covers: `"hook-visible messages"` — the rows and the summary, not the whole
request.

`safe` is scoped the same way. Every reply carries `budget.request_safety` beside a
`request_note`, because the host lowers the prompt and the tool schemas itself and the
hook's JSON is not the wire: in the turn tabulated in
`system/Meta/reports/acp-oc2-runtime-integration-20261031/evidence/EVIDENCE-frozen-k3732412.md`
the hook carried 8592 characters of `system` against 8497 on the wire, and 13117
characters of `tools` against 13813 (that file's prose quotes 8594 for the same turn — the
prompt moved between the probe and the rerun, so treat the `system` pair as one measurement,
not a constant). That is one measured turn, not a ratio. The two
encodings differ in both directions (the hook is larger for `system`, smaller for `tools`),
so neither bounds the other. `request_safety` is
therefore `unsafe` or `soft` when the estimate is already past the window or the ceiling,
`under` when it fits, and `unknown` when the turn reported no sizes — never `safe`.
`safe` about the messages is not a promise about the request, and the two are separate
fields so they cannot be read as one.

`budget.dispatch` is the verdict over the messages the daemon can see: `safe` (the
`chars/4` estimate is within the working ceiling — it is an estimate, so it is only as
safe as the estimate), `soft` (over the ceiling, still inside the provider window),
`unsafe` (over the window — the provider will refuse, because OC2's own overflow
recovery is disabled alongside its compaction), `unknown` (no limit was reported).

The verdicts are not the enforcement; the moves are. OC2 enforces a budget by acting
on it: while the projection is over its ceiling it takes legal, text-free moves —
exclude a tool payload outside the kept tail, split an oversized block back into its
children — and in one sync it keeps taking them. The loop is bounded by the state rather
than by a constant: every move that lets it continue either omits rows that can never
render again (an exclusion is permanent) or shrinks the projection, and the loop leaves
whenever a move does neither, so it runs at most once per rendered row plus once per
block. If that bound is reached with the projection still over, the reply carries
`exhausted: true` and the daemon stops there — it does not claim it had no moves left
when it merely ran out of bound. What it will not do is make a move that changes what
the user or the assistant wrote, drop a row a block did not cover, or split a tool
exchange: those would trade a size problem for a correctness one.
The verdicts describe what is left after that work — `safe`, `soft`, `unsafe` — and none
of them is a promise that the provider will accept the request, because the provider's
window and tokenizer cannot be measured from here. What the daemon reports, the shim acts
on: after applying the projection it measures the exact array it is about to dispatch, adds
the prompt and tool schemas it sized this turn, and if the sum is over the window it refuses
the turn with an error that carries both parts and the daemon's reason, instead of sending a
request the provider can only reject. The window is the one the daemon named; when the reply
names none — an error reply, or a projection reported without a budget — it falls back to
the number this hook itself handed the daemon at the top of the turn, which is a stated
window and not a guess at the provider's. It refuses only on that evidence, its own
measurement against a stated window, never on the daemon's estimate alone: with no window
from either side, a daemon that could not be reached, or a model that failed, the request is
left as the host built it and the turn keeps running. That is the budget enforcement, and it
is the one place this adapter is allowed to fail closed: a refusal the user sees costs one
turn, and a provider rejection after a full dispatch costs the same turn plus the round trip.

When the shim refuses, nothing else has happened: no projection is applied further, no
commit is made, and the size it measured is what the next turn reports as `observed`, so
the daemon sees the same number the provider would have. OC2 itself does not truncate a row,
drop a message's text, or cancel a turn to fit an estimate: a refusal with every in-scope
move taken and reported is recoverable, and a silently shortened conversation is not.


`budget.tokens` counts rows and `budget.dispatch_tokens` is what that verdict was
computed on. `budget.observed` is the shim's measurement of the request it dispatched on
the previous turn (`chars`, `tokens`, `messages`, `"taken":"previous turn"`) — the array
the provider actually received for the messages, including id-less messages that survive
a fold because they were never attributed to a dropped row. It is a floor, not a
description of the current turn: the next request may differ, and a commit moves the
history past it, so the observation is stamped with the commit revision and lapses when a
fold lands. A report that claims no messages, or fewer tokens than its own `chars / 4`
implies, is refused rather than believed, and a refused report leaves the previous
observation standing. The shim measures after it applies the projection and hands the
number back on the next `sync`; that direction is the only one available — a previous-turn
size can make a verdict more careful, never safer. The price is one turn: a fold that
preserves an id-less message is dispatched before the daemon holds a measurement of it, so
that turn's `dispatch` can still read `safe`; from the next turn the floor applies. And
content that never had a row cannot be folded away — no verdict here makes it smaller, it
only stops the reply from calling it small.

`budget.overhead` is this turn's other half: the sizes of the `system` parts and the
`tools` schemas the hook carried (`"taken":"this turn"`), counted by the shim and sent as
three numbers — no prompt text and no schema ever crosses the boundary. It is evidence,
not a constant: the host may hand a different tool set next turn, so an absent report
means `unknown`, never a remembered number and never zero. `budget.request_tokens` is the
`dispatch_tokens` floor plus `ceil(system/4)` plus `ceil(tools/4)`; that addition assumes
the hook's `messages` and these bytes do not overlap (the wire carries the messages plus a
separate system message built from `system`), so nothing is counted twice — an assumption
about the host's lowering, not something this plugin observes. A report whose parts do not
add up to its own total is refused like an unbelievable measurement.

Rows carry the OC2 message as it is (`raw`), not a rendering of it, and the daemon stores
`{oc2id}\u{1f}{raw json}` so it can render, classify and compare from one copy. A tool
result is forwarded whole — nothing is clipped at a field boundary — and reasoning parts
are kept, counted in the budget and rendered for the summary. That means a change anywhere
in a row, including past the fourth kilobyte of a tool result the shim used to cut at, is
visible as drift.

The budget bills what it can see: the display rendering lists attachments by count and
shortens no field, while the accounting renders the row whole, and any row or part whose
shape this daemon does not model
is billed from its raw JSON rather than as nothing, because a shape it cannot read is still
content the provider receives — billing it as zero is the one direction that would report
`safe` for a request the provider refuses. Content that never had a row is billed the same
way: the projection leaves an id-less message in place unless the summary that replaced its
owner is named in `covers`, and the shim's measurement is what tells the daemon how large that leaves the
request; the prompt and the tool schemas are billed from the shim's same-turn sizes for the
same reason.

An unnamed row is also a barrier for the daemon's own moves, not only for the projection. Because
the shim carries it verbatim and no entry can address it, covering it with a block would leave its
text in the request *and* inside a summary — content the kernel excluded reappearing through the
summary's own words — and an `Op::Exclude` naming it would remove nothing while the daemon believed
it gone. So such a row is never a fold member, never an exclusion candidate, and never named in
`projection`, `keep` or `drop`; a fold stops in front of it and starts again behind it. Diagnostics
that count a decision about a row the projection cannot address would be a claim the request does
not support.

Rows are compared on `(id, raw)` pairs, not ids alone. An unchanged prefix plus new
trailing rows is a plain append; anything else — a rewritten payload under the same id,
reordering, a shrink, a row that vanished — becomes a history rewrite:

```jsonc
{"op":"ok","tokens":1243,"rewrite":{"changed":1,"dropped":0,"blocks_dropped":2,"blocks_kept":0,
  "epoch":2,"reproject":{"messages":24,"commit_rev":4,"mode":"committed"}},"fold":{…}}
```

`changed` counts carried rows whose text moved, `dropped` the ids the host stopped
reporting. Blocks whose sources moved are dropped by the kernel and everything else
survives; `reproject` reports the follow-up commit that re-accounts the rows the
invalidation orphaned (`mode:"committed"`, with its `commit_rev`), or that the kernel
already matched what it would write (`mode:"unchanged"`, `commit_rev:null`). A re-projection
the kernel refuses while rows are still unaccounted fails the call (`kind:"reproject"`)
rather than serving a projection the kernel never accepted. Rows with no id are appended
fresh — an id-less row cannot be carried. The kernel closes invalidation over the
consumption edge (`folder` `8c1187d`), so a rewrite that drops a block also drops the
retired children naming it; that is why no retained mode is needed.

`commit` reports the kernel's verdict as `accept`: `committed` for a new block,
`duplicate` for a proposal the kernel already holds, `noop` when the accounting was
already what the proposal asked for. The shim logs the last two at info level and applies
the reply either way.

## Recovery and reset

A state directory with no journal bootstraps on its own. Anything else must recover, and
recovery **fails closed**: a corrupt journal, a journal without its `.store` identity, a
lineage that disagrees with the journal's binding, an unreadable floor or a refused
recover all return `{"op":"error","kind":"recovery","detail":…}` and touch nothing — the
journal is not renamed, the floor and identity are not deleted. The daemon never decides
on its own that a durable record is disposable; an operator who wants to start over says
so:

```
{"op":"reset","session":"ses_…","rows":[…]}
```

`reset` moves the journal aside to `<session>.stale-<millis>`, drops the floor and the
identity, bootstraps a fresh store from the supplied rows and reports the side file.
Nothing else retires a journal.

### One daemon per state directory

Two daemons on one state directory would interleave journal writes, and a journal two
processes append to is not a log. At start the daemon takes an exclusive advisory lock on
`<state_dir>/.lock` (`flock(LOCK_EX|LOCK_NB)`, the crate's only libc call) before it opens
any journal. A second daemon on the same directory prints one line —

```
[folder-oc2d] refusing to start: state_dir_locked: /home/op/.folder-oc2
```

— and exits `3` without answering a single request, so a caller sees a refusal rather than
a process that is running and silent. The lock is released when the process exits, on any
path including EOF and a signal; the file stays behind and carries `pid <n> started <unix
seconds>` for diagnosis only — its contents are never read to decide whether the lock is
held, because a file a crashed process left behind proves nothing. `status` reports the
absolute `state_dir` it opened and `lock:{"path":…,"held":true}`, so a caller that named a
relative directory can tell which one is in use. `checks/lock.ts` drives a real daemon:
second daemon exits `3` with the reason, the holder keeps answering, and the directory is
taken by a third daemon once the first exits.

That lock is per directory, not per session, and the shim has to live with it: the host
calls `setup` once per session, so a shim that built its backend inside `setup` asked one
directory for one daemon per session — and from the second session on, every turn died on
the shim's own lock (`state_dir_locked`, exit `3`, logged as `left the request untouched`).
`plugin/index.ts` therefore keeps a registry keyed by (binary, absolute state directory,
settings file): every session leases the same `Backend`, and the child is stopped when the
last lease is released. A successor acquired while that stop is still in flight inherits
the retirement promise and waits for the exit — the instant `flock` is released — before it
spawns, so a quick session handover cannot race the lock. Two cases stay separate on
purpose: a *different* settings file is a different daemon (policy is read once, at spawn),
and a second *process* on the same directory is still refused (the control in
`checks/session-sharing.ts`).

The shim also names that refusal instead of reporting a crash. The daemon's exit `3` is the
lock and nothing else (a settings file it cannot read exits `2`), so the transport raises
`DaemonError("state_dir_locked", "the state directory … is held by another daemon, so this
one refused to start")` and the turn records, in one line, which directory is contended.

A request the daemon never answered is recorded as `unmanaged`, never as `admission`: no
fold, no measurement and no reconciliation happened, so putting the turn in the admission
column would overstate what the daemon decided. The record carries `cause`
(`state_dir_locked` when the lock was named), `dispatch:"host"`, the estimate and the
budget, so the cost of the untended turn stays visible; a request that does not fit the
window is still refused, with the lock named in the refusal.

### The lineage sidecar

Beside the journal the daemon keeps `<session>.lineage`:
`{"next_id":N,"epoch":E,"rev":R,"items":[{"id":M,"content":"…"}]}`. It is written after every
accepted state change — temp file, `sync_all`, rename, directory `sync_all` — and it exists
because the kernel never exposes `next_id` and recovery needs the exact history the journal
bound, not a plausible one. Replay appends ids `1..next_id`, re-opens the recorded number of
epochs and rewrites the last one carrying the recorded ids, so the rebuilt history matches
the kernel's `Binding` item for item before `DurableHost::recover` ever sees it. A lineage
the journal never accepted is refused (`kind:"recovery"`, naming the mismatch and both
files) — it is never silently rebuilt from the rows the host happens to report.

The file's own counts drive that replay, so they are checked rather than trusted: the
revision has to be reachable from the ids and epochs it records (at most one per minted id
plus one per rewrite, at least one per rewrite), and the work it implies — an append per id
plus intermediate rewrites over all minted IDs — has to stay under `REPLAY_WORK_LIMIT`.
A lineage asking for four billion appends is refused from its numbers, without performing
any of them.

Session IDs must be 1–96 ASCII letters, digits, `_` or `-`; names ending in a dash and
16 hexadecimal digits are also refused because they may name a journal created by the
older lossy mapping. Such legacy IDs need operator-directed migration; they are not
silently mapped to a potentially different session's journal.

### Interrupted transitions

A rewrite is several recorded steps — marker, history, reconcile, re-projection, floor — and
a crash between two of them leaves a state that neither the rows nor the lineage alone
describes. Before the first step the daemon writes `<session>.inflight` (`{"stage":"rewrite"}`,
atomically) and clears it only once the whole transition has been recorded. A `sync` that
finds the marker skips the append-only fast path and finishes the transition; a reopen that
finds the lineage disagreeing with the journal rebuilds from the journal's own binding (the
journal is the newer record) and still holds the result to `Kernel::check_binding`. Either
way the next daemon repairs the session without a `reset`.

The marker's job ends with the transition, so a marker whose transition *is* recorded is not
replayed. Recovery removes it when the lineage and the journal agree, and says so in the
first reply (`{"transition":{"marker":"cleared",…}}`); a crash between the lineage write and
the marker removal is exactly that case. Left in place, the marker would force the same rows
through the rewrite path again — a new epoch and a journal commit for rows that are already
bound. A marker whose lineage never caught up with the journal is the other case, and it is
still replayed.

`FOLDER_OC2_FAULT` is a test hook: each of `reconcile`, `reproject`, `dirsync`, `floor`, `gap`
and `compact` fails exactly one step in one daemon process, so a check can drive a
half-recorded transition and prove the replay repairs it (`reconcile` and `reproject` in
`checks/retry.ts`, `dirsync` in `checks/durability.ts`, `floor` in `checks/faults.ts`, `gap`
inside the omission in `checks/obligations.ts`, `compact` after a checkpoint in
`checks/journal.ts`). The variable is read once per process; the plugin never sets it, and an
unset or empty value arms nothing. It is compiled out of a release build, which never reads
it, so it cannot arm anything in front of real traffic.

The rollback floor is written only after the state it describes is durable. If that write
fails, the call returns `{"op":"error","kind":"floor",…}` that says which state was already
applied, and the repair a rewrite needs still runs first — returning early would leave the
kernel unaccounted and every later `sync` unable to render. The floor value is derived from
the journal, so the next successful write catches the lagging file up.

### The journal and its checkpoints

`Journal::append` writes the whole state on every commit, so a journal that is never
replaced grows with the number of commits a session has ever made, not with the conversation
in play. The daemon bounds it by checkpointing — replacing the journal with one committed
pair — under three constants in `project/src/main.rs`: `COMPACT_EVERY` (8 commits since the
last checkpoint), `COMPACT_BYTES` (2 MiB, past which the next commit checkpoints whatever
the count says) and `COMPACT_FLOOR` (256 KiB, below which no checkpoint is taken at all).
This is the daemon's own store being rewritten; it is unrelated to folding the transcript,
which stays the kernel's job and why `compaction.auto: false` is required below. A commit
count is not a size bound — eight small commits do not pay for a rewrite of the state — so
the byte trigger overrides the cadence, and the floor keeps a fresh session from
checkpointing a journal it has only just created. When the cadence fires under the floor the
counter restarts, so the size is re-checked after another cadence of commits.

The 2 MiB figure is a decision point, not a size bound. The size is read after the commit
that just landed, so a single state can carry the journal past the threshold before any
checkpoint is taken, and a checkpoint that fails leaves the journal above it until a later
commit tries again. What the trigger buys is that the journal does not keep growing with the
commit count unattended: past the threshold, the next commit checkpoints whatever the count
says.

The checkpoint is taken after the commit is durable and its floor written, on the same
durable tip, and a session with no floor file still checkpoints: the checkpoint is about the
journal's size, not the floor's. `Duplicate` and `NoOp` commits never advance the counter,
because neither appended a state, and a session reopened while the plugin owns compaction
starts the counter one short of the cadence so its first commit checkpoints.

A failed checkpoint is reported, never raised: `status.compaction` carries either the
checkpoint (`bytes_before`, `bytes_after`, `records_removed`, `commit_rev`) or the error,
and the failure costs bytes, not state — the counter stays at the cadence, so the next
commit retries. `FOLDER_OC2_FAULT=compact` ends the process immediately after a checkpoint has
replaced the journal with one committed pair, and `checks/journal.ts` uses it to prove the
store still opens, still renders the same projection and still commits after a rewrite it
never got to report.

## Wiring it into OC2

```jsonc
{
  "compaction": { "auto": false },
  "plugins": [
    { "package": "/path/to/folder-oc2/plugin",
      "options": { "backend": "/path/to/folder-oc2/project/target/debug/folder-oc2d",
                   "stateDir": "/path/to/state", "contextLimit": 1500 } }
  ]
}
```

`compaction.auto: false` is required: the kernel and OC2's native compaction would
otherwise both fold the same transcript and disagree about the result. The shim must not
be added to a shared config while other sessions are running — it takes over the
context of every session it loads into.

`"settingsFile": "/path/to/settings.json"` in the options replaces the shipped policy file
with your own; the path is resolved to an absolute real path and passed to the daemon as
`--settings`, and a path that cannot be read or is not a regular file stops the shim by
name rather than starting anything. See [Policy settings](#policy-settings).

The shim speaks one request at a time and calls are serialised, so replies can never be
matched to the wrong request. A call that times out is fatal to the transport: every
pending waiter is rejected, the child is killed, and the next call spawns a fresh daemon.
An unexpected exit, a line that is not JSON, or a reply the daemon marked as an error all
surface as a thrown error rather than a hung turn; the next call respawns.

The model call that writes a summary is bounded separately (`SUMMARY_TIMEOUT_MS`): if it
rejects or runs long, the request is forwarded untouched, which is the same fail-open
behaviour as a daemon that is not installed.

## Names from before the rename

Until 2026-12-24 this project wrote some of its names with an `acp` stem. The current name is
the only one written; the former one is still read, apart from the tool (`project/src/former.rs`,
`checks/former-names.ts`).

| Former | Current | What happens to the former |
|---|---|---|
| `.acp-oc2` | `.folder-oc2` | The default state directory is moved, once, under the daemon's own lock. While a daemon still runs in it, or when the binary cannot do the move, the state is used where it is and moved at a later start. If both exist the current one is used and the former one is left alone, with a line in the log. A `stateDir` the operator names is never moved. |
| `acp-oc2-held`, `acp-oc2-lineage` | `folder-oc2-held`, `folder-oc2-lineage` | Both headers replay. The first write to a file rewrites it whole, atomically, under the current header. |
| `ACP_OC2_*` | `FOLDER_OC2_*` | Honoured when the current name is unset, with one line on the daemon's stderr per name. |
| `acp_expand` | `fold_expand` | Not registered any more. Every pointer the shim renders names `fold_expand`, also for folds made earlier; a call to the former name gets the host's unknown-tool error. |

Going back to a daemon from before the rename needs the state directory renamed back by hand,
and that daemon refuses a lineage file that was already converted.

## Policy settings

The daemon's policy is a versioned JSON file, and there is no compiled fallback: the daemon
refuses to start without `--settings <path>` and reads the file once, before it accepts a
request (N5/O1). The shim resolves that path — the plugin option `settingsFile`, or the
shipped `project/settings-v3.json` — to an absolute real path, fails visibly if it is
missing or is not a regular file, and passes the same path to the daemon, so both sides
always run one policy. The daemon's state directory is likewise resolved once at setup to an
absolute path under the host's project directory (`ctx.directory ?? process.cwd()` plus
`.folder-oc2`), never a bare name the child would resolve against its own working directory.

The file is version 3, flat, and states every field. There are no partial defaults and no
named profile: a policy that leaves a number out is refused rather than completed from
another policy's values, and `version` must be `3`. A missing field, an unknown field, a value of the wrong
shape, a non-finite number, a zero divisor or cap, a share outside `(0, 1]`, and a
`keep_recent` or `min_covered` below 2 all stop the daemon at startup with the field named
on stderr. The plugin logs `managing nothing: <detail>` at setup and leaves context
management off for that session — it never falls back to a policy the operator did not
choose.

Two loaders read the same file: `plugin/settings.ts` for the shim's budget arithmetic and
timeouts, and `project/src/config.rs` for the daemon's folding. `checks/settings.ts`
asserts that they accept and refuse the same documents, and — through the daemon's
`--print-settings` diagnostic — that they hold the same values, shares included.

**What the kernel owns.** These fields feed the kernel's `Settings`: `nudge_growth_tokens`, `min_growth_floor`,
`min_growth_ratio`, `tier_nudge_tokens`, `max_context_pressure`,
`min_pressure_benefit_tokens`, `min_pressure_benefit_ratio` and `selection`. Everything else
in the file is the daemon's own policy: it bounds what the daemon asks a model to write,
when it asks, how long it waits and what it reserves, and no kernel code reads it.

**Shares are decimals in the file, exact fractions in the daemon.** `0.45` is read as the
literal nine twentieths and held as `Ratio { 9, 20 }`, never as a binary float, because the
kernel decides a band boundary by exact comparison and the nearest double is not nine
twentieths. The file may state any decimal; `--print-settings` answers with each share as
`{ "numerator": 9, "denominator": 20 }`, which is the value the daemon actually compares.

The complete document this build ships is `project/settings-v3.json` — every field is
required. Copy it and change the numbers.

| field | decides |
|---|---|
| `leaf_bound_divisor`, `rollup_bound_divisor` | the share of a window a leaf fold, or a rollup of summaries, may spend on the material it replaces |
| `frontier_cap` | how many frontier blocks the projection keeps in view. This is a merge's whole eligibility rule: once that many blocks stand and two adjacent ones share a tier, the next proposal is a rollup of that pair, whatever the summaries and the leaf floor say |
| `max_context_pressure` | the share of the window at which a projection is over budget. The band fires *at* the share, where the shipped ceiling fires strictly over three quarters. The shim states `window × share` as the turn's `target_tokens` (never more than the admission budget), so above the band the daemon keeps being asked to fold — the shipped 0.75 on a 1,048,576 window is a 786,432-token target, and 0.1 is 104,858 |
| `nudge_growth_tokens`, `min_growth_floor`, `min_growth_ratio` | how much the projection must have grown since the last accepted fold before another is worth proposing: the floor is `max(min_growth_floor, ceil(min_growth_ratio × nudge_growth_tokens))` |
| `tier_nudge_tokens` | the pending mass at a rung that justifies distilling it; a merge is eligible on the frontier alone (see below) |
| `min_pressure_benefit_tokens`, `min_pressure_benefit_ratio` | the mass a plan must release inside the band before the model call is spent |
| `selection` | `keep_recent` tail slots never proposed, `min_covered` rows a span must replace, `min_release` gross tokens a span must release |
| `protected_recent_tokens`, `protected_min_rows` | the tail the planner never proposes, counted in estimated tokens and in rows |
| `summary_prompt_chars`, `summary_row_chars`, `summary_max_tokens`, `summary_input_share`, `summariser_input_tokens` | what a summariser is asked to read and write: the rendered prompt's bound, one row's bound, the answer's ask, the share of the input budget the material may take, and the input budget itself. `summary_max_tokens` caps the **ask** — the number the prompt tells the model to write to — while `bound_tokens` remains the number a longer answer is refused at, so the two are not the same number and the gap is headroom: an answer that overshoots its ask by a few percent still lands |
| `span_target_tokens` | the size one work unit aims at when the planner cuts the span it selected. `0` — the shipped value — is the frozen shape: one span, one summariser request, one checkpoint. Positive, the span is cut at deterministic points, derived from the rows alone and never stored, into consecutive units of about this many tokens; a unit runs on to the next turn or lifecycle row before it reaches twice the target, and a row larger than the target is its own unit. One request then asks for one summary per unit — `summary_max_tokens` is split across the units rather than asked once per unit — and the answer commits as one proposal carrying one fold per unit, or nothing at all: a missing, extra, unreadable or oversized section refuses the whole answer, the rows stay as they are, and the same rows are offered once more as a single summary before the session stands down. Units never change what a block stands for: each carries its own `bound_tokens` and its own share of the ask, and `covered`, `served` and expansion read the same either way |
| `wide_merge_width` | the most neighbouring blocks one merge proposal may consume. `1` — the shipped value — is the frozen pair rule run as its own search, not a narrow run of the wider one: the oldest adjacent pair of one tier in row order, two blocks, one rollup retires them, exactly as before this setting existed. Above one, a merge takes a run of up to this many equally-tiered blocks that stand contiguous in the rows and whose summaries together stay inside the rollup bound (`rollup_bound_divisor`) — the number `split_rollup` splits at, so a wider merge is never proposed above the size that would be taken apart again. That search is a different one: lowest tier first, then the oldest run, then the widest run at that run's left edge, so nothing reads a hash map unsorted and two processes over the same history propose the same merge. A refusal is remembered against the covered set and answered in two steps, the same record the pair rule uses: the first refusal offers the same run again at the smaller ask it implies, and the second stands that run down, so the next turn takes it one narrower from the same left edge — the narrower run is a prefix of the refused one, so a refusal never moves the search off that edge. The pair rule has no narrower prefix: its first refusal is the same pair at the smaller ask, its second stands the pair down. A width above one changes fold scheduling and not only merge width: it reinstates the eager merge under a positive `span_target_tokens`, where the cut otherwise keeps a merge to the last resort, so the merge moves ahead of the leaf fold and is taken whenever the frontier is at the cap. The merged block still stands one tier above its children's, so the tier algebra is unchanged. The selection and the bound are pinned by the daemon's tests |
| `digest_max_tokens`, `digest_text_chars`, `digest_reasoning_chars`, `digest_tool_input_chars`, `digest_tool_head_chars`, `digest_tool_tail_chars` | the digest's bound, and how much of each part of a row it may carry |
| `max_folds_per_turn`, `turn_work_budget_ms` | how many folds one turn may land, and how long the daemon may spend choosing them |
| `summariser_timeout_ms`, `daemon_request_timeout_ms` | the shim's bound on the summary model call and on a daemon request. The host has no timeout of its own, so these are the only ones. A fold is written at the cheapest **variant** of the conversation's own model: when the turn runs a `high` variant and the host's catalogue lists a `low` one for that provider and model, the summary is asked at `low` and the conversation keeps `high`. A model with no `low` variant, a reference already below `high`, and a host that cannot list variants all keep the reference they were given — the variant is never invented |
| `output_reserve_floor`, `output_floor_tokens`, `admission_margin` | the room a request leaves for the answer: the reserve floor, the smallest answer the adapter accepts, and the margin between an admitted estimate and the window |
| `estimator_prior_tokens_per_char`, `estimator_safety_factor`, `overflow_step`, `max_consecutive_overflows`, `size_gate` | how a request is measured and admitted: the prior tokens per character, the factor applied to it, the growth per overflow and how many are tolerated, and whether admission demands a provable upper bound or accepts the estimate |
| `expand_max_tokens` | the budget a retrieval expansion may spend |
| `models` | per model, keyed `<provider>/<model>`: `kind` (`bounded`, `validated` or `unbounded`), `framing_bytes` and a written `derivation`. A `bounded` model is refused without one, and the table may not be empty |

Tiers keep the numbers they are stored with: a leaf is tier `0`, and the policy's rungs
start above it — a stored tier `n` is judged at rung `n + 1`, so leaves are judged by `t1`
and a merge of leaves by `t2`. Rungs deeper than the policy names are judged by `t3`; the
stored ids never move.

The growth baseline lives in the `.lineage` sidecar as `growth`: the projection size the
last accepted fold left, written in the same step that records the fold. A restart measures
growth from that number rather than from zero, a sidecar written before the field existed
opens with no baseline and records one at the next fold, and `reset` retires it with the
rest of the session.

## What the checks pin

| check | pins |
|---|---|
| `plugin` | the shim lands a summary at the position its rows held (never the head, never the system slot), carries id-less rows in their place without being told to, sends nothing the projection does not name, refuses whole any projection naming a row the request does not carry, an empty id, an id the request carries more than once, a summary anchored outside its own covers or at a row the request carries twice, or anchors that do not climb in arrival order, refuses a materialisation that would leave a tool result without its call (named or lowered, any of its result parts), lets a covered owner take its result with it, keeps a result whose call the request never carried, and restores the request when a projection would send nothing |
| `smoke` | refusal, duplicate, budget, fold apply, `{oc2id}\u{1f}{raw json}` content encoding |
| `budget` | first fold at n=9, the leaves merged by a rollup by n=30, peak under the ceiling plus one row, frontier `active_blocks <= 2` |
| `batching` | with `span_target_tokens: 8000` the first fold carries several checkpoints in one request: the units name the span's rows once each and in order, the asks are a split of `summary_max_tokens` (4 000 in total, not 4 000 per unit), each unit's `bound_tokens` is wider than its share of the ask, and the prompt asks for exactly that many sections; the answer commits one block per unit and moves `commit_rev` once; a truncated answer is refused as `kind:"sections"` and commits nothing, the same rows are then offered once more as a single summary, and that summary is accepted; a section over its own bound refuses the whole batch; and no rollup is offered while rows remain to fold — `checks/budget.ts` is the same daemon in its frozen shape |
| `limits` | one message over the window → no fold, `unsafe`; a summary larger than its material is refused before dispatch (`over_bound`) and offered again; a summary exactly as large as its material is accepted, recorded as `summary_gain: 0`, and the daemon then stops asking (`fold:"declined"`) instead of looping until new material arrives; a row too large to hand to a summariser in full proposes no fold and the note says so, with the row left verbatim in the request |
| `projection` | the projection is every row in order when cold, a summary stands where its rows stood, message entries keep arrival order and identity, two blocks render two summaries in the order the kernel rendered them (with a materialised case where a row the host never named stands between them, and a shifted anchor that must move it), nothing is projected twice, a restart reproduces the same array, and a row the host never named is neither folded, excluded, nor named while the fold in front of it commits |
| `projection-digest` | the answer to "is this the same projection?" is one string: the same entries digest the same twice and to 64 lowercase hex, a projection with no entries still digests and differs from one with entries, reordering the entries or changing one character in a summary's or an augmentation's text changes it, the spelling order of an object's members does not, an added `augmentation` entry changes it, and a string's canonical form is its UTF-8 with only quote, backslash and control bytes escaped; against the daemon, a cold sync's digest is the one its own entries give and is not its `held` prefix digest, the same projection twice gives an equal digest, entry list and `held` digest, a commit states a digest that folding moved, a projection carrying no augmentation still digests and a second daemon process on the same state states the same digest, and a row's text is not in the projection so editing it leaves `projection_digest` where it was while `held.digest` moves |
| `groups` | a tool call and its result are folded together or not at all; a late result forces a rewrite instead of splitting the group; an oversized exchange is excluded whole (`rows: 2`) and not proposed twice; the exclusion floor is half the working window in both directions (`floor-2` tokens kept, `floor` and `floor+2` taken, with the same row shape and the same over-budget turn in all three); a request that is badly over gives up more than one exchange in the same sync (`moves: 2`), and six exchanges are all taken in the turn that needs them (`moves: 6`, no `exhausted`); an exchange spelled with `role` on one row and `type` on the other is still one exchange; a row naming two calls that other rows already own merges both exchanges into one (`rows: 5`); an exchange survives a daemon restart as one unit (no rewrite on the same rows, still excluded as a pair) |
| `spans` | a span never cuts an exchange whose members are not contiguous: a call inside the prefix with its result in the tail gives up rows from the end until the span is whole (`first_n: 2`, neither member summarised), the same shape with the result inside folds whole (the control), a block over a narrow window declines to take a call whose result stands outside the kept tail, and a run cut short by an id-less wall offers no span rather than folding half a call — every case over the window, so each refusal is a decision and not an under-budget pass |
| `abandoned` | a summary model that fails does not drop the turn: a valid pending proposal still commits while another is held, a late commit cannot consume the replacement proposal, and the replacement stays committable; driven through the real shim, the committed summary is what gets dispatched, the rows it did not cover are still in the request, and the summary it replaced still stands in front of it |
| `accounting` | the dispatch verdict is sized by the request, not by the projection: the first sync carries no measurement, a measured request inside the window is `safe` and one over it `unsafe`, a fold is due again once the window is tight, and an unchanged id-less lowered message is still counted — the shim measures the array it dispatches, because `applyProjection` keeps content the daemon cannot bill to a row |
| `floor-retry` | the floor failure and what survives it: a commit whose floor cannot be read or written fails as `kind:"floor"` saying the commit was applied, the spent fold token cannot be replayed (`kind:"no_fold"`), a retry does not roll the accepted commit back, and a daemon started while the floor still lags the journal recovers the accepted state instead of refusing to open, re-proposes no spent fold, and writes the floor on the next commit — the same sequence with a writable floor is the control |
| `review_copy_split` | a split is not taken apart twice: a part is a copy, a copy carries no children, and the splitter only picks a block that has some, so the same rows are not split again and the block count stays where the split left it; a parent is never larger than its children (`fold.bound <= fold.replaces`), the neutral split it permits is pinned, a part over its own share is left alone with the turn reported `unsafe` rather than split into nothing, and a restart finds the same partition |
| `former-names` | a store written by the last daemon before the rename answers the same held digest and the same projection after `.acp-oc2` became `.folder-oc2`, its headers are converted by the first write and its fold still expands; the shim moves the directory before its event log is opened; a directory a daemon still holds, a missing binary and an existing `.folder-oc2` each leave the state where it is; `ACP_OC2_TRACE` is honoured and names its replacement |
| `faults` | with `FOLDER_OC2_FAULT=floor` the exclusion lands but the floor does not, and the next exclusion still commits under a fresh proposal id; the same for a split; a proposal made before a structural move is not honoured afterwards |
| `structure` | two leaves are merged by a rollup (identity is `fold.sources`; v2 publishes no `parent` flag), shrinking the window splits an oversized rollup back into its children (`kind:"decompose"`, `parts: 2`), an over-bound merge is refused like any other plan and its spent proposal cannot be committed afterwards (the re-offer at a smaller ask and the second-refusal stand-down are pinned by the daemon's own tests, not by this check), and the largest legal merge is not split a second time |
| `bound` | a summary over the leaf bound is refused with `kind:"over_bound"`, the proposal is dropped, and the fold is offered again and accepted at a legal size (the smaller ask on that re-offer and the second-refusal stand-down are pinned by the daemon's own tests, not by this check); the ask in the prompt is always below `bound_tokens`, and the `summary_max_tokens` cap on that ask is pinned by a daemon test rather than by this check, and a summary above the ask but under the bound still lands; a single row larger than the window is reported `over` with an `irreducible` terminal and never excluded; with material several times the window the bound is the window's ceiling, not a quarter of the material |
| `upgrade` | a journal, floor, lineage and store written by the previous daemon still open; its summary renders where its rows stood; new rows append; a fold after the upgrade joins the old summary instead of replacing it |
| `restart` | a daemon restart resumes the proposal counter, so no `TokenReused` |
| `recovery` | a corrupt journal and a missing identity fail closed with `kind:"recovery"` and leave the files alone; only `reset` retires a journal; the session works after it |
| `drift` | same-id text change → rewrite + re-projection, the covering block and its consumed child drop, the new bytes reach the summary; an append reports no rewrite; the nested-retirement rewrite commits, survives a daemon restart and folding resumes |
| `transport` | a timed-out call fails loudly and the next call gets its own reply; an exit and a non-JSON line fail the call and the following call respawns |
| `preserve` | an id-less checkpoint, notice or unknown tool result keeps its position in the projection; a projection that would orphan a tool result is refused whole rather than guessed at |
| `hook` | the summary path: a fold reply plus a model answer mutates the request and commits the fold id; a rejecting or silent model leaves the request untouched; an abandon the daemon refuses is logged rather than thrown; `unsafe` still materialises the projection; a request the shim measures over the window is refused with both sizes and the daemon's reason (and makes no further backend call), while a projection that brings it under the window is dispatched; a reply that names no window still faces the one the hook told the daemon, the measured prompt and tool schemas are added to the messages before the comparison, and with no window from either side the request goes out while its size is still reported |
| `settings` | an empty `--settings` path stops the daemon with a message naming the empty `settingsFile` path, a missing value is still refused as `--settings needs a file path`, the shim passes an empty `settingsFile` through instead of dropping it, and with no option the spawned argv stays exactly the shipped one |
| `pin` | the sibling `folder` checkout is at `project/folder.rev` and carries no tracked modifications (also enforced at build time by `project/build.rs`, with `FOLDER_OC2_ALLOW_DIRTY=1` excusing only the dirty tree) |
| `ledger-adapter` | the ledger adapter behind a single interface: the renderer half imports no filesystem, no store reader and no plugin (asserted as source text), so a caller holding records renders with no store on disk; a store line that fails the writer's own shape is refused with a named diagnostic and a line number and becomes no item, a missing store is an empty store, and an interrupted final append is named `torn-tail` rather than corruption; every record type the adapter claims to know reads as a fixed epistemic status (a note stays hedged, a finding stays asserted even when it cites a digested artifact, a decision naming `supersedes` reads as a correction of that seq, an evidence pointer reads as verified only when it carries a digest, and a type the ledger does not have stays `unknown` with its literal tag); two runs over the same records are byte-equal, an unchanged store yields `delta head=N->N count=0`, and a changed fixture produces exactly the expected addition, supersession and invalidation lines one by one (a decision replacing one the checkpoint never showed is an addition, and so is a record rewritten under the same seq); provenance (`ref=<item>#<seq>`, `src=<actor>`, `at=<ts>`, `last=<item>#<seq>`) stays inline on one line per item in id order, and no bare checkpoint delimiter survives rendering — neutralisation inserts one zero-width space and leaves every other byte as the store wrote it |
| `floor` | a floor that cannot be written fails the call with `kind:"floor"`, says the commit or rewrite was applied, and leaves a session the next `sync` can still repair |
| `durability` | a write whose directory cannot be synced fails with `kind:"durability"` while a clean run still opens the directory; a marker left by a completed transition is cleared instead of replaying the rewrite, and a marker whose lineage never caught up is still replayed |
| `lossless` | a tool result changed past the old 4 000-character cap is drift, reasoning changed is drift and counts toward `tokens`, an equal-count attachment swap is drift, and settled rows are not |
| `lineage` | blocks, `commit_rev` and the active block survive a restart; folding resumes; shrink, reorder, replacement and append-after-deletion all reopen by replay and append after a deletion lands as appends, not a rewrite; a tampered lineage is refused as `kind:"recovery"` |
| `retry` | a failed reconcile and a failed re-projection (`FOLDER_OC2_FAULT`) are repaired by the next daemon without `reset`: the rewrite is replayed, the re-projection commits, folding resumes and nothing is applied twice |
| `hardening` | bounded intermediate replay work, legacy filename collisions refused, pending folds protected under eviction pressure, summary placement, and inactive session reopening |
| `journal` | the store stays bounded with the session, not with the commit count: 600 turns over an 8k window all commit and the whole directory's size stays bounded rather than growing with the number of commits, `status.compaction` names a checkpoint at a `commit_rev` that exists, a stale `<journal>.compact.tmp` is not one, and a process killed at `FOLDER_OC2_FAULT=compact` right after a checkpoint reopens to the same projection and still commits |
| `obligations` | a withheld row is a promise, not a discount: the record of what a projection leaves out is keyed by the rows it was made under and dropped when they change, it is durable across a restart (a lost one shows up as rows re-sent), a marker and daemon that disagree stop the shim checking instead of passing silently, and the daemon will not shrink a projection it already sized — driven straight against a stub `@opencode/plugin` |
| `review_pinned_anchor` | a summary's `at` is the arrival index of the first row it covers, so anchors may tie but never go backwards, with a control that mutates this tree's own comparison to `<=` and shows the same request then refused |
| `review_split_remerge` | a split is not undone by the merge that recreates it: across a restart and for a second block, a record already at its cap offers no merge, a record that cannot be written leaves the block whole and says so, and a record written just before the process died is honoured on recovery |
| `tiers` | a frontier is a binary counter: only same-tier blocks merge (the kernel would accept a mixed parent and label it a generation above the deeper child), a merge never cascades inside one proposal, and with blocks standing at `[1, 0, 0]` a tier-blind pick would merge leaf pairs early |
| `worktree-watch` | linked worktree branch refs are watched in Git's common directory (requires `rustc` and Git) |

Live evidence from the prefix-only projection, kept because it is what the checks replaced
(10 OC2 turns, `contextLimit` 1500): 9 folds — one initial plus eight consecutive parent
folds, because that projection could hold one summary and the only way to fold again was to
re-summarise it — 10/10 answers, zero `TokenReused`, projection oscillating 918–1010 after
each fold and ~1700 before the next. The ordered projection no longer builds that chain: a
leaf covers rows, a rollup merges leaves, and a parent fold is the last resort when a block
has too few rows behind it for a leaf of its own.

## Known limits

- A single message larger than the window cannot be folded; the request is reported
  `unsafe`, and the shim refuses the turn when its own measurement confirms the request
  is still over the window after every legal move — with both sizes in the error, never
  by sending it and hoping.
- A row too large to hand to a summariser in full (over `EXCERPT_ROW_CHARS`) is never
  half-read: the fold is not proposed and the note says why. The material stays verbatim,
  so the request stays large; folding cannot help that shape of conversation.
- One writer per state directory. The kernel models fsync/rename ordering, not
  cross-process fencing.
- The kernel is a moving dependency resolved by path. The checks are meaningful at the
  revision in `project/folder.rev`; bumping it is deliberate, not automatic.
- A rewrite that drops a parent block also drops the retired children naming it as
  consumed (`folder` `8c1187d`), so a nested-retirement rewrite reconciles like any
  other: the survivors are re-projected, the projection renders, and folding resumes
  without a `reset`.
- Recovery is exact or refused, never approximate: the history is rebuilt from the lineage
  (ids, epoch, revision, contents) and held to `Kernel::check_binding` against the journal's
  binding, so ids, order and content all have to agree. A missing or tampered lineage, or a
  binding the rows cannot rebuild, is `kind:"recovery"` with both files named — the daemon
  does not fall back to the rows the host reports. A host that genuinely removed rows before
  reconnecting should be `reset`.
- `tokens` is a `chars / 4` estimate over what the model will see (reported as
  `budget.basis`), not a provider tokenizer count; `dispatch:"safe"` is therefore a claim
  about the estimate, not about the provider's arithmetic.
- A projection carries one summary per standing block. Blocks are built as bounded leaves
  and merged by rollups, measured against the material they replace: the leaf bound is a
  quarter of it (a third for a rollup), and the prompt asks for *less* than that bound —
  a quarter of the bound is held back as headroom and `summary_max_tokens` caps the ask
  further — because a model told to write to a limit fills it, and an answer a few percent
  over its instruction was refused at the limit while the same answer lands inside the
  headroom (`summary_target_tokens` is the ask, `bound_tokens` the refusal point). The
  commit enforces three limits a
  summary cannot break (`kind:"over_bound"` otherwise) — it may not be larger than the
  material it replaces, may not exceed that quarter or third of the material, and may never
  exceed the window's own ceiling. The third limit is what keeps the bound absolute: a
  quarter of a hundred-thousand-token fold is twenty-five thousand tokens, a block no
  request in a thousand-token window could hold. A leaf's share is measured against whichever
  is larger, the window or the material, because a forty-token window with nine hundred tokens
  of history behind it still admits a useful summary, which a bare `limit / 4` did not. A
  rollup's share is a third of the window and nothing wider: the same number at which the
  splitter calls a block oversized, so an accepted merge is never taken apart on the next
  sync and offered again. Once
  two blocks stand, a merge is preferred over covering more rows: nothing else retires a
  block, and every block left standing is charged in full on every request. A refused merge
  is retried once at a smaller ask, exactly as a leaf is, and stood down after a second
  refusal: re-asking the same pair at the identical ask is a model call that cannot land.
- An oversized rollup is split back into its children instead of being unfolded into rows:
  the move is `Op::Decompose` over copy parts, each copying one child's provenance, summary
  and tier, so it costs no model call and invents no text. A part owns its source's
  provenance, so the walk behind "is this child small enough to be a leaf" follows the copy
  edge as well as sources and children: without that, a merge rebuilt from copies would own
  nothing, and a window that shrank afterwards could never split it again — the projection
  would sit over its ceiling with no move left to make. The rows behind that walk are priced
  once each: the walk carries a set of message ids, so a row reached twice is charged once.
  That is not bookkeeping. A split may leave two parts standing for the same row as long as
  only one of them takes it over — provenance may overlap freely, only the coverage handed to
  the frontier has to be disjoint — so a row behind both parts would be charged twice by a
  walk that adds each block's own rows, and the bound is measured from that number. Each row
  is read from the block that holds it rather than looked up in the message list, so a row the
  host has stopped sending cannot price at nothing: reconciliation drops every block whose
  material changed or went away, and drops its parents through the child and copy edges with
  it, so a block still standing always has its own rows to count. An
  exclusion that would land on one
  half of a tool exchange excludes the whole exchange in the same transaction, or does not
  happen at all.
- A fold that gains nothing is not retried in a loop. When a summary is exactly as large as
  the material it replaces (legal only while that material is small), the projection does not
  move; the daemon records the size it stalled at, reports `fold:"declined"` with the reason,
  and keeps reporting the request as it stands — `unsafe`, never a silent retry. The memory
  clears on the next turn that makes the projection larger, because that fold has rows the
  failed one never saw.
- Exclusion is for payload, not prose: only rows that carry tool output are candidates, only
  outside the kept tail and never in the last two rows. A large row the user or the assistant
  wrote is never removed — the projection is left intact and the budget reports
  `dispatch:"unsafe"` with the note that says why. That is the deliberate safe failure: a
  request that is too large is recoverable, a request that silently omits the turn which
  caused it is not.
- At most `SESSION_CAP` (32) sessions stay resident; past that the least recently used session
  without a pending fold is dropped and reopens on the next `sync`. If every resident session
  has a pending fold, a new session receives `session_capacity`. Failed, timed-out or empty
  generation explicitly abandons its fold. As a fallback for a lost client, an uncommitted
  fold expires after 180 seconds; late commits are rejected, and it can then be evicted.
  `status` reports the
  count as `open`, so the bound is observable rather than inferred.
- A summary is placed where the rows it replaced were, and never in `event.system`, which
  belongs to OC2 and would read as standing instruction on every later turn. When a fold
  covers the whole request the summary is the request rather than the original rows being
  restored — restoring them would undo the fold the daemon just committed.
- The lineage is O(history) per changed sync and is written atomically, so a session with
  large tool outputs pays a whole-file write per step: measured 40 rows of 50 KB each
  produce a 2.0 MB lineage and a 700 ms sync, and a repeated identical sync (the common
  case inside one turn) is skipped until the rows change. Budget accordingly; the journal
  itself stays at the last committed state, not at the row count.
- A tool call and its result are one exchange. The adapter declares the group: an assistant
  row carrying `tool-call` parts seeds a `GroupId` from a hash of its own row id, and the
  rows carrying the matching `tool-result` parts join it. When a row names two calls that
  two other rows already own, the whole connected set becomes one exchange — a bridge that
  only rebound the bridging row would leave the earlier owner in a group of its own and a
  fold could land between two halves of the same exchange. The id is derived, never stored,
  so a restart or a rewrite reproduces it, and the kernel then refuses any fold boundary
  that cuts the exchange (`RangeError::BoundarySplitsGroup`). A result that arrives after
  the group was appended forces the rewrite path, because `History::append_grouped` will
  not grow a group that already exists.
- Because an exchange is not necessarily contiguous, a span is checked against every
  member of every group it touches, not only against its last row: a call may sit well
  inside what looks like a prefix or a run of plain rows while its result stands beyond
  it. A span that would cut one gives up rows from the end until it is whole, and a span
  with nothing whole left in it is not proposed at all — proposing it would cost a model
  call to have the kernel refuse the same range. The cost of that rule is opportunity, not
  safety: a run that starts with a call whose result stands beyond the kept tail is given up
  as a whole, so the plain rows behind the call wait until the boundary has moved over the
  result (a later sync then offers them together). The turn is dispatched over its window
  until then, which is the same outcome as a fold the kernel would have refused. The kernel's
  own `policy::next_fold` applies the same test — a span that leaves a touched group outside
  it, or that steps over a message the projection omits (the range would cover material the
  proposal never dispositioned, `RangeError::NotContiguous`), is not offered at all — so the
  policy and the daemon agree on which spans exist. The daemon keeps its own check because
  it builds one kind of span the policy never sees: `run_span` takes the oldest run of plain
  rows that stands behind a block, which a policy working on the head never reaches, and it
  trims that run itself with `whole_run`.
- Grouping is derived from the rows the host forwards, not from a lifecycle event. A result
  whose call id is unknown, or whose call row is outside the window, keeps its own row and
  no group; the projection then refuses a materialisation that would orphan it rather than
  dropping it on a guess.
- Pressure is graded as a band, not as a single number, and the band is graded only when it
  can be met. The shim states `window × max_context_pressure` as the turn's `target_tokens`;
  the daemon's contract is the ceiling one benefit step above it
  (`target + min_pressure_benefit_tokens`). A request dispatched after a fold must not be
  above that ceiling, and must not be below the structural floor the daemon cannot go under
  (`protected_recent_tokens + min_covered × output_floor_tokens`, 16,799 daemon tokens at the
  shipped settings). Inside that band the target is best effort: a fold releases what the
  planner can prove, the request is re-measured, and landing above the target but under the
  ceiling is a pass — the target is what the daemon aims at, the ceiling is what it promises.
  When the ceiling sits below the floor no dispatch can satisfy both, and the check reports
  that shape as its own condition (`N10a`) instead of grading the daemon against an
  impossible band; the pressure assertions then say "not graded" and print both numbers
  rather than passing silently. A window too small for the share is an admission problem the
  pressure arm does not answer. Offline, the live 28-admission shape (1,048,576-token window,
  0.1 share → 104,858 target, 109,858 ceiling) dispatches nothing above the ceiling with a
  summariser that writes 97% of its ask and overshoots it every third call; that is a
  harness measurement of this build, not a live-run result.

## License

Apache License 2.0 — see `LICENSE` and `NOTICE`.
Copyright 2026 Daniel Lindqvist.

## Contributing

Issues are open to the public. Pull requests are accepted only from the
maintainer account (and future maintainers).
