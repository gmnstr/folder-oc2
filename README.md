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
plugin/         index.ts — the OC2 plugin shim (no dependencies)
checks/         smoke, budget, limits, restart — drive the daemon over its real wire
```

## Build and check

```sh
cd project && cargo build --offline          # needs the acp-rust checkout beside this one
cd .. && for f in smoke budget limits restart; do bun checks/$f.ts; done
```

Every check speaks NDJSON to `project/target/debug/acp-oc2d` exactly as the plugin does;
none of them import TypeScript internals.

## Wire protocol

One JSON object per line in, one per line out, in order. `sync` carries the current
projection and returns what to fold; `commit` carries the model-written summary and
applies it; `status` reads state without proposing.

```jsonc
{"op":"sync","session":"ses_…","limit":1500,"messages":[{"id":"msg_…","text":"…"}]}
{"ok":true,"tokens":724,"budget":{…},"fold":{"id":1,"first_n":3,"parent":false,"messages":[…]}}
{"op":"commit","session":"ses_…","id":1,"summary":"…"}
{"ok":true,"tokens":2898,"summary_gain":534,"drop":["…"],"keep":["…"]}
```

`budget.dispatch` is the honest part of the reply: `safe` (within the working ceiling),
`soft` (over the ceiling, still inside the provider window), `unsafe` (over the window —
the provider will refuse, because OC2's own overflow recovery is disabled alongside its
compaction).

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

## What the checks pin

| check | pins |
|---|---|
| `smoke` | refusal, duplicate, budget, fold apply, `{oc2id}\u{1f}{text}` content encoding |
| `budget` | first fold at n=9, parent fold at n=14, peak 694 under the 836 bound |
| `limits` | one message over the window → no fold, `unsafe`; non-reducing summary → `declined`, then retried |
| `restart` | a daemon restart resumes the proposal counter, so no `TokenReused` |

Live evidence (10 OC2 turns, `contextLimit` 1500): 9 folds — one initial plus eight
consecutive parent folds — 10/10 answers, zero `TokenReused`, projection oscillating
918–1010 after each fold and ~1700 before the next.

## Known limits

- A single message larger than the window cannot be folded; the request is reported
  `unsafe` rather than silently dispatched.
- One writer per state directory. The kernel models fsync/rename ordering, not
  cross-process fencing.
- OC2 revert hard-deletes rows; the reconcile path handles drift but has no live test yet.
- A fold boundary is not yet guarded against splitting an assistant tool call from its
  result.
