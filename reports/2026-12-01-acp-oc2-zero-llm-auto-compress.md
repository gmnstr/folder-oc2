# Zero-LLM auto-compression: the ledger-backed fold

Date: 2026-12-01
Lane: A4 (`prl-d93970`), worktree `/mnt/vault/workspaces/acp-oc2.worktrees/a4`,
branch `feat/a4-zero-llm-auto-compress`, based on `ad64771`.

The switch `settings.auto_compression` already existed and did nothing: its only
reader was a stub that returned `None`. This change makes it act. When the switch
is 1 and the canonical ledger already holds what a span's rows found, the host
renders a replacement from the ledger and commits it under the proposal the
daemon issued — no summariser call is made. When the span is not eligible, the
shipped summariser path runs exactly as before and the reason it fell back is
written to the event log.

## What ships

| file | change |
| --- | --- |
| `project/src/main.rs` | `plan_for` no longer consults the switch (the stub is gone); new `Session::span_facts` states, in the fold proposal and only when the switch is on, the facts a host needs to decide; two tests added/replaced |
| `plugin/ledger-fold.ts` (new) | the pure producer seam: `spanLinks`, `ledgerFold`, `HOST_REASONS` |
| `plugin/index.ts` | `autoFold` (switch, store read, resolver, renderer), `noteAutoFold` (telemetry), `commitFold` (the one commit call both producers use); `foldOnce` gained a `rows` parameter and tries the ledger first; `SyncReply["fold"]` gained the optional `span_facts` |
| `plugin/events.ts` | `auto_fold` added to `EventKind` |
| `checks/auto-compress-daemon.ts` (new) | drives the real `handleContext` with a counting summariser stub and a real ledger store |

## The seam

The daemon never reads the ledger store, and this change does not teach it to.
The ledger adapter, the store reader and the renderer are all host-side TS; the
daemon owns span choice, `keep`, the release floor, the whole-state accounting
and the `bound_tokens` a commit is judged against. So the split is:

* **the daemon states the facts it alone knows** — which rows the span covers,
  which of them have no host id, whether the span reaches into the protected
  recent tail, whether the fold clears the break-even floor it applied;
* **the host states the facts it alone knows** — which ledger records the span's
  own rows cite (`ref=<item>#<seq>` and `last=<item>#<seq>` in the row text),
  and what those records say;
* **the host decides and renders**; **the daemon commits**, through the same
  `commit` verb and the same bound check a model's answer passes.

`enum Plan` still has exactly two variants. A host-resolved fold is
`Plan::Fold { span }`.

### The wire: `fold.span_facts`

Added to the fold proposal (`project/src/main.rs:6054` `Session::span_facts`,
attached in `maybe_propose` just before the proposal is returned) **only when
`policy.auto_compression` is true**:

```json
"span_facts": {
  "span": "msg_000..msg_005",
  "turns": 6,
  "uncovered": { "observed": [] },
  "links": { "unobservable": "the daemon does not read the ledger store: which records these rows cite is the host's reading" },
  "tail": { "observed": "clear" },
  "floor": { "observed": "clear" }
}
```

* `span` is `sources[0]..sources[last]` — the same descriptor the proposal's
  `span` carries.
* `turns` is `span.covered.len()`.
* `uncovered.observed` lists covered rows the host cannot cite by id, as
  `row:<seq>`; the resolver refuses on any entry.
* `links` is always `{unobservable: …}` from the daemon, and the host replaces it
  with its own reading. It is on the wire so the resolver's input is one
  document a reader can look at, and so the two authorities are visibly split.
* `tail` is `"clear"` or `"protected"`; `floor` is `"clear"` or `"below"`.
* An unestablished state is emitted as `{"unobservable": <why>}` and never as a
  cleared one — the resolver's `Observation<T>` refuses to read an unobservable
  as clear.

**Producer distinction.** The host knows the daemon resolved nothing by the
presence of `span_facts`: with the switch off the key is absent and the proposal
is byte-for-byte what it was before this change. `ledgerFold` refuses a proposal
without it (`no-span-facts`), so the ledger path can never be entered on a
proposal the daemon did not opt into.

**Fallback entry.** `autoFold` returns `null`, `foldOnce` continues, and the
summariser runs unchanged. Nothing about the model path changed: the prompt, the
ask, the lease, the refusals and the `usage` line are the shipped ones.

### The host decision: `plugin/ledger-fold.ts`

`ledgerFold(fold, rows, records): LedgerFold` is pure and deterministic:

1. `parseFacts` — strict; a malformed field is `evidence-malformed` at the
   `span-facts` stage. `links` is always rebuilt as `{unobservable: "not read"}`
   because the host is the observer.
2. `bound_tokens` must be a positive integer; `sources` must be non-empty.
3. `spanLinks(sources, rows)` — scans only the rows the proposal names, for the
   adapter's own spellings `ref=<item>#<seq>` / `last=<item>#<seq>`
   (`plugin/ledger-fold.ts:91`). A second citation grammar would be a second
   authority on provenance, so there is one. More than 64 citations is
   unobservable rather than truncated (`MAX_LINKS`, :95).
4. `resolveAutoCompress({...facts, links}, records)` — the shipped resolver.
5. On `auto-compress`: `materialise(records)`, unique `itemIds` in resolver order,
   and `renderReplacement({mode: "summary", …, maxChars: 4 * bound_tokens})`.
   `4` is the kernel's own `CHARS_PER_TOKEN` (`acp-rust/src/budget.rs:34`), so the
   text is guaranteed to pass the daemon's bound check by the same arithmetic the
   daemon uses.
6. A renderer that fell back, or that names any unrecorded id, is
   `evidence-malformed` at the `renderer` stage. The refusal on unrecorded ids
   stays where it belongs: the resolver refuses before the renderer is called.

## Fallback table

Every reason is recorded in telemetry with the stage that produced it. Stages:
`span-facts` (the proposal), `store` (the read), `resolver`, `renderer`.

| token | stage | trigger |
| --- | --- | --- |
| `no-span-facts` | span-facts | switch is on but the proposal carries no `span_facts` (a daemon that predates the field) |
| `batched-fold` | span-facts | the proposal divides its answer into two or more units; one ledger replacement covers one span, so the model writes the sections |
| `store-unreadable` | store | the store read threw (defensive: see limitations) |
| `evidence-malformed` | span-facts / resolver / renderer | span unnamed; `turns < 1`; two records share a seq with different hashes; a link is malformed; a link's item disagrees with the record's item; the renderer fell back or named an unrecorded id |
| `uncovered-work-unobservable` | resolver | `uncovered` arrived `{unobservable}` |
| `uncovered-span` | resolver | covered rows are named in `uncovered`, or the span cites no ledger record |
| `tail-unobservable` | resolver | `tail` arrived `{unobservable}` |
| `protected-recent-tail` | resolver | the span reaches into the protected recent tail |
| `floor-unobservable` | resolver | `floor` arrived `{unobservable}` |
| `below-break-even-floor` | resolver | the fold does not clear the L* break-even floor |
| `linkage-unobservable` | resolver | `links` arrived `{unobservable}` |
| `invalidated-record` | resolver | a cited seq is not in the ledger; its item is gone; the item was abandoned |
| `superseded-record` | resolver | a `decision` record's `data.supersedes` points at a cited seq |
| `unknown-epistemic-status` | resolver | the item's reading is of a type the adapter cannot name |
| `unknown-item-status` | resolver | the item's status is `unknown` (no `claim` was ever written) |
| `active-work-in-span` | resolver | the item is `open` or `blocked` |

The first three are the host's (`HOST_REASONS`); the other thirteen are the
resolver's closed set, verbatim.

## Acceptance criteria → evidence

| AC | what it claims | evidence |
| --- | --- | --- |
| AC1 | switch on + eligible span commits ledger text with **no** summariser call | `bun checks/auto-compress-daemon.ts` arm A: pass. The summariser stub counts calls (`ctx.generate.text` and `ctx.experimental.generate.text`); `generateCalls === 0`, exactly one commit, its text is the rendered ledger (`ledger head=`, `item=task-x`, `ref=task-x#3`) |
| AC2 | an ineligible span falls back cleanly, reason recorded, nothing partial committed | same check, arm D: 15 scenarios covering all 13 resolver reasons plus `no-span-facts` and `batched-fold` (`store-unreadable` is not among them: it is unreachable with the shipped reader, see deviations). Each asserts `generateCalls === 1`, the model's text is what commits, the exact reason token is recorded, the stage is right, `saved: 0`, `outcome: null`, and the span/rows are still recorded |
| AC3 | billing identical, same path | structural: both producers call **one** function, `commitFold` (`plugin/index.ts:2100`) — the model at `:2081`, the ledger at `:1878`. The request body is identical (`{verb, session, fold, summary}`; asserted in arm C). The daemon has one counter and one bound check, `budget::estimate_tokens(text) > pending.bound` at `project/src/main.rs:6369-6388`, for every caller. The host re-runs the same admission gate on the commit's projection for both (`decideSize` + `setOutputLimit` + `validateStructure` at `plugin/index.ts:3514-3523`), because both return through the same `commits++` arm |
| AC4 | `expand` recovers the original rows verbatim | `cargo test --bin acp-oc2d auto_compression` → `a_ledger_replacement_expands_to_the_rows_it_stood_for` passes. Two identical sessions, one committing a ledger-shaped text and one a model summary under the same span; `expand({handle:"b1", depth:"full"})` is byte-equal between them, has one item per covered row, and each text equals that row's `raw["text"]` |
| AC5 | telemetry per attempt | `auto_fold` events, asserted by exact key set in arm A (see below) |
| AC6 | switch off is unchanged | `the_switch_decides_whether_span_facts_are_stated` (off ⇒ no `span_facts` key, identical `sources`); check arm B (off ⇒ one summariser call, model text committed, no `auto_fold` line); `cargo test --bin acp-oc2d` → 235 passed, 0 failed |
| AC7 | the pinned kernel and the adapter untouched | `git status --short` lists only the five files above plus the two new ones; `project/acp-rust.rev`, `/mnt/vault/workspaces/acp-rust` and `tools/ledger-adapter.ts` are unmodified; no settings key was added |

## Telemetry

Destination: `deps.events.append("auto_fold", sessionID, note)` — the same
`EventLog` sink `usage` and `checkpoint` already use. `plugin/events.ts`
`EventKind` gained `"auto_fold"`.

Shape, one entry per fold attempt with the switch on:

```json
{
  "fold": "<token>",
  "span": "msg_000..msg_005",
  "rows": 6,
  "sections": 1,
  "decision": "resolved" | "fallback",
  "stage": "span-facts" | "store" | "resolver" | "renderer" | null,
  "reason": null | "<one of the 16 tokens>",
  "detail": null | "<the sentence the stage wrote>",
  "items": 2, "head": 41, "chars": 1840, "tokens": 460, "bound": 500,
  "saved": 1 | 0,
  "outcome": "committed" | "abandoned" | "unresolved" | null,
  "ms": 3
}
```

* `reason` is the resolver's own token, never a paraphrase. On success it is
  `null` with `stage: null` and `decision: "resolved"`.
* A reason outside the sixteen is refused: it is recorded as
  `evidence-malformed` with the unknown token carried in `detail`. A typo can
  therefore never create an ungroupable column.
* `saved` is 1 only when a replacement was committed from the ledger — the one
  case where no `usage` line exists to say a call was made.
* The counts AC5 asks for are aggregations over this channel: spans eligible
  (`rows > 0` and `decision` present), auto-compressed (`decision:"resolved" &&
  saved===1`), fallen back (`decision:"fallback"`, grouped by `reason`), and
  summariser calls saved (`sum(saved)`).

The check asserts the key set exactly, so the shape is pinned rather than
described.

## Billing equality

Both producers end in the same function, and the only difference is the text:

| | model fold | ledger fold |
| --- | --- | --- |
| text from | `generateText(ctx, prompt, model)` | `renderReplacement(...)` over the ledger |
| commit call | `commitFold(...)` at `plugin/index.ts:2081` with `via: "model"` | `commitFold(...)` at `plugin/index.ts:1878` with `via: "ledger"` |
| request | `{verb:"commit", session, fold, summary}` | identical |
| daemon counter | `budget::estimate_tokens(text)` at `project/src/main.rs:6369` | identical |
| bound check | `size > pending.bound` → `over_bound` at `:6377` | identical |
| host admission | `decideSize`/`setOutputLimit`/`validateStructure` on the commit projection, `plugin/index.ts:3514-3523` | identical |
| accounting | projection replaces the rows; `tokens` drops by `replaced − tokens(text)` | identical |

There is no second branch that computes an equal number: there is one branch.
`via` changes one log line and nothing else.

## The batched/rollup limit — what A5 must measure

A proposal with two or more units (`fold.units.length >= 2`) always falls back,
and so does one with no `units` (a rollup, or a daemon that predates the field).
The reason is structural: the daemon splits a batched answer by
`=== section i of n ===` and refuses the whole answer if the split does not
match, so a single ledger replacement can never satisfy a batch — and collapsing
several units into one span would change what the daemon chose to fold.

Consequence: auto-compression can only ever fire on a **single-unit proposal**.
How often that happens is not knowable from the fixtures, so it must be measured
on a real history. A5 should record, per arm:

1. **the activation count** — `auto_fold` entries with `decision:"resolved"` per
   session (this is the numerator), and
2. **the share of proposals that were single-unit** — `sections <= 1` over all
   fold proposals offered in the same arm (this is the denominator that says
   whether the limit, rather than eligibility, is what suppresses activation).

`checks/auto-compress-daemon.ts` records both fields (`sections`, `decision`) for
that reason.

## Commands and results

All Rust runs through `bash /tmp/work/opencode/acp-oc2-lanes/lane-run.sh a4 '<cmd>'`
(LXC 104, mirror `/mnt/vgate-scratch/lanes/a4/acp-oc2`). Every invocation prints
`hostfile_replace_entries: mkstemp: Read-only file system`, which is the lane's
own harmless noise.

| command | result |
| --- | --- |
| `cd project && cargo build --offline` | `Finished dev profile … in 0.46s` |
| `cd project && cargo test --offline --bin acp-oc2d` | `235 passed; 0 failed; 0 ignored` (21.70s) |
| `bun checks/typecheck.ts` | `ok a TypeScript compiler is available /usr/bin/tsc`; `Version 7.0.2`; `134 file(s) scanned`; `ok the shim typechecks with no diagnostics tsc exit 0, 0 diagnostic(s)` |
| `bun checks/pin.ts` | PASS |
| `bun checks/settings.ts` | PASS (needs a fresh `target/debug/acp-oc2d`; a test-only build leaves it stale and the three `settings:daemon-*` arms pend) |
| `bun checks/auto-compress-eligibility.ts` | PASS |
| `bun checks/ledger-replacement.ts` | PASS |
| `bun checks/auto-compress-daemon.ts` | PASS (130 assertions) |
| `bun checks/fold-timing.ts` | PASS |
| `bun checks/ledger-adapter.ts` | PASS |
| all 109 `checks/*.ts` | 104 PASS; failures: `expand-merged-handle.ts`, `mutants-rust.ts`, `real-summary-fidelity.ts`, `real-summary-retrieval.ts` (the four quarantined base reds) and `retrieval-shim.ts` (see deviations) |

## Deviations

1. **`checks/retrieval-shim.ts` fails on the base too.** It reports
   `FAIL a second setup registers nothing twice 3 tools` (it expects 2). It is
   not in the quarantine list, but it is not mine: extracting `ad64771`
   (`git archive ad64771 | tar -x -C /tmp/work/opencode/a4/base`) and running the
   same script reproduces the identical single failure. Recorded here rather than
   fixed, because fixing another workstream's check is outside this task.
2. **`checks/typecheck.ts` cannot run on the vault host** — no `tsc` on PATH and
   no `node_modules` in the worktree. In the lane (which is the environment the
   gate is defined for) it passes with zero diagnostics. On the host, pointed at
   a1's TypeScript 5.9.3, both the base commit and this one produce the same six
   pre-existing diagnostics in files this change does not touch; the change adds
   none.
3. **`store-unreadable` is unreachable** with the shipped `tools/ledger-store.ts`:
   `readStore` returns empty records on `ENOENT` and a diagnostic on any other
   read error, and `resolveStoreDir` falls back to `<dir>/.ledger` when `git`
   fails. It is a defensive guard for a future reader and is listed as such, not
   credited as coverage.

## Limitations and residual risks

* **The tail and floor legs are proven at the resolver boundary only, not
  end-to-end.** `protected-recent-tail` and `below-break-even-floor` are asserted
  in `checks/auto-compress-daemon.ts` by handing the resolver a proposal that
  states those facts. They are never produced by a real proposal, because the
  daemon never proposes a span inside the protected tail or below the floor it
  applied — that is precisely what its planner guarantees. What the wire does
  prove is that the daemon states these facts honestly when the switch is on
  (`the_switch_decides_whether_span_facts_are_stated`).
* **Batched proposals never auto-compress**, by construction (above). This is a
  scope limit, not a defect, and it is the main thing A5's measurement must size.
* **The daemon states `links` as unobservable**, so a reader of the wire sees a
  field the daemon never fills. That is deliberate: it keeps the resolver's input
  one document while leaving the one authority for provenance on the host side.
* **No live-provider run.** Everything here is proven against stubs and the real
  daemon; no billed model call was made, and no claim is made about behaviour
  under a real summariser's latency or refusals.
* **`checks/auto-compress-daemon.ts` cannot assert that the turn completes.**
  Its stub daemon has no history and answers `within` while the plugin still
  measures 4,004 tokens, so the turn ends refused (`the request is 4004 tokens
  against a 2464-token message budget…`). The check therefore asserts what the
  fold path does — exactly one commit — not the terminal state of the turn.
* **The ledger store is resolved from `process.cwd()`.** `registerCheckpoint` is
  called without a `dir`, so `autoFold` reads the same store the `acp_ledger` tool
  reads. A host that runs the plugin from a directory outside the repository sees
  an empty store and falls back with `uncovered-span` — correct, but it means the
  feature depends on the plugin's working directory, as the shipped tool already
  does.
* **`node_modules` is a symlink into the a5 worktree** in this lane, used only to
  run `checks/typecheck.ts` on the host. It is untracked and must not be committed.
