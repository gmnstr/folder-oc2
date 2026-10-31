# acp-oc2 — ACP kernel behind an OC2 plugin

Persistent Rust daemon that owns agent-context state, plus a thin TypeScript shim that
lets OpenCode v2 call it. Splitting this way keeps the decision-making in one place: the
shim never decides what to fold, what to keep or what a summary means — it only forwards
the request, applies the answer and steps out of the way when the daemon is unavailable.

The context kernel is [`acp-rust`](../acp-rust) (`acp_txn`), consumed as a path dependency.
It is not vendored, patched or reimplemented here.

## Layout

```
project/        acp-oc2d — the daemon (Rust, one dependency: serde_json)
project/build.rs  refuses to build against another kernel revision
project/acp-rust.rev  the kernel revision the checks were verified against
plugin/         index.ts — the OC2 plugin shim (no dependencies)
checks/         smoke, budget, limits, restart, recovery, drift, transport, preserve, hook, floor, pin
```

## Build and check

```sh
cd project && cargo build --offline          # needs the acp-rust checkout beside this one
cd .. && for f in smoke budget limits restart recovery drift transport preserve hook floor pin; do bun checks/$f.ts; done
```

Every check speaks NDJSON to `project/target/debug/acp-oc2d` exactly as the plugin does,
except `transport`, `preserve` and `hook`, which drive the shim against a stub backend and
the drop list directly; `pin` only runs `git rev-parse`.

The kernel is a path dependency, so a build compiles whatever checkout sits beside this
repository and the checks only mean what they say at one revision. `project/acp-rust.rev`
records that revision, `project/build.rs` refuses to build when the sibling checkout is at
another commit, and `checks/pin.ts` reports the same comparison from the check side:

```sh
git -C ../acp-rust checkout $(cat project/acp-rust.rev)
```

A consumer without the sibling checkout beside it still builds: `build.rs` warns instead of
failing when there is nothing to compare against.

## Wire protocol

One JSON object per line in, one per line out, in order. `sync` carries the current
projection and returns what to fold; `commit` carries the model-written summary and
applies it; `status` reads state without proposing; `reset` retires a damaged store and
starts again.

```jsonc
{"op":"sync","session":"ses_…","limit":1500,"rows":[{"id":"msg_…","text":"…"}]}
{"op":"ok","tokens":724,"budget":{…},"fold":{"id":1,"first_n":3,"parent":false,"prompt":"…"}}
{"op":"commit","session":"ses_…","fold":1,"summary":"…"}
{"op":"ok","tokens":2898,"summary_gain":534,"drop":["…"],"keep":["…"],"accept":"committed"}
{"op":"reset","session":"ses_…","rows":[…]}
{"op":"ok","ok":true,"stale":"<state>/ses_….stale-1793…","messages":4}
```

`budget.dispatch` is the honest part of the reply: `safe` (within the working ceiling),
`soft` (over the ceiling, still inside the provider window), `unsafe` (over the window —
the provider will refuse, because OC2's own overflow recovery is disabled alongside its
compaction).

Rows are compared on `(id, text)` pairs, not ids alone. An unchanged prefix plus new
trailing rows is a plain append; anything else — rewritten text under the same id,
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
consumption edge (`acp-rust` `8c1187d`), so a rewrite that drops a block also drops the
retired children naming it; that is why no retained mode is needed.

`commit` reports the kernel's verdict as `accept`: `committed` for a new block,
`duplicate` for a proposal the kernel already holds, `noop` when the accounting was
already what the proposal asked for. The shim logs the last two at info level and applies
the reply either way.

## Recovery and reset

A state directory with no journal bootstraps on its own. Anything else must recover, and
recovery **fails closed**: a corrupt journal, a journal without its `.store` identity, a
binding mismatch against the rows the host reports, an unreadable floor or a refused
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

The rollback floor is written only after the state it describes is durable. If that write
fails, the call returns `{"op":"error","kind":"floor",…}` that says which state was already
applied, and the repair a rewrite needs still runs first — returning early would leave the
kernel unaccounted and every later `sync` unable to render. The floor value is derived from
the journal, so the next successful write catches the lagging file up.

## Wiring it into OC2

```jsonc
{
  "compaction": { "auto": false },
  "plugins": [
    { "package": "/path/to/acp-oc2/plugin",
      "options": { "backend": "/path/to/acp-oc2/project/target/debug/acp-oc2d",
                   "stateDir": "/path/to/state", "contextLimit": 1500 } }
  ]
}
```

`compaction.auto: false` is required: the kernel and OC2's native compaction would
otherwise both fold the same transcript and disagree about the result. The shim must not
be added to a shared config while other sessions are running — it takes over the
context of every session it loads into.

The shim speaks one request at a time and calls are serialised, so replies can never be
matched to the wrong request. A call that times out is fatal to the transport: every
pending waiter is rejected, the child is killed, and the next call spawns a fresh daemon.
An unexpected exit, a line that is not JSON, or a reply the daemon marked as an error all
surface as a thrown error rather than a hung turn; the next call respawns.

The model call that writes a summary is bounded separately (`SUMMARY_TIMEOUT_MS`): if it
rejects or runs long, the request is forwarded untouched, which is the same fail-open
behaviour as a daemon that is not installed.

## What the checks pin

| check | pins |
|---|---|
| `smoke` | refusal, duplicate, budget, fold apply, `{oc2id}\u{1f}{text}` content encoding |
| `budget` | first fold at n=9, parent fold at n=14, peak 694 under the 836 bound |
| `limits` | one message over the window → no fold, `unsafe`; non-reducing summary → `declined`, then retried |
| `restart` | a daemon restart resumes the proposal counter, so no `TokenReused` |
| `recovery` | a corrupt journal and a missing identity fail closed with `kind:"recovery"` and leave the files alone; only `reset` retires a journal; the session works after it |
| `drift` | same-id text change → rewrite + re-projection, the covering block and its consumed child drop, the new bytes reach the summary; an append reports no rewrite; the nested-retirement rewrite commits, survives a daemon restart and folding resumes |
| `transport` | a timed-out call fails loudly and the next call gets its own reply; an exit and a non-JSON line fail the call and the following call respawns |
| `preserve` | an id-less checkpoint, notice or unknown tool result survives a drop; only rows the daemon names and their tool results are dropped |
| `hook` | the summary path: a fold reply plus a model answer mutates the request and commits the fold id; a rejecting or silent model leaves the request untouched; `unsafe` still applies its drop list |
| `pin` | the sibling `acp-rust` checkout is at `project/acp-rust.rev` (also enforced at build time by `project/build.rs`) |
| `floor` | a floor that cannot be written fails the call with `kind:"floor"`, says the commit or rewrite was applied, and leaves a session the next `sync` can still repair |

Live evidence (10 OC2 turns, `contextLimit` 1500): 9 folds — one initial plus eight
consecutive parent folds — 10/10 answers, zero `TokenReused`, projection oscillating
918–1010 after each fold and ~1700 before the next.

## Known limits

- A single message larger than the window cannot be folded; the request is reported
  `unsafe` rather than silently dispatched.
- One writer per state directory. The kernel models fsync/rename ordering, not
  cross-process fencing.
- The kernel is a moving dependency resolved by path. The checks are meaningful at the
  revision in `project/acp-rust.rev`; bumping it is deliberate, not automatic.
- A rewrite that drops a parent block also drops the retired children naming it as
  consumed (`acp-rust` `8c1187d`), so a nested-retirement rewrite reconciles like any
  other: the survivors are re-projected, the projection renders, and folding resumes
  without a `reset`.
- Recovery rebuilds the lineage from the rows the host reports and advances it to the
  epoch the kernel bound, which is what lets a session that drifted reopen. Identities
  are minted in order, so a rewrite that *dropped* rows (leaving gaps in the kernel's
  message ids) would not rebuild exactly; the drift path drops blocks, not rows, and a
  host that removed rows before reconnecting should be `reset`.
- Fold boundaries are not yet guarded against splitting an assistant tool call from its
  result; a tool result whose call id is unknown is kept rather than dropped.
