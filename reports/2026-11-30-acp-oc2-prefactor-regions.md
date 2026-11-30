# acp-oc2 prefactor: six named regions

Ticket `prl-40c79d`, item `acp-oc2-t4-prefactor`, branch `feat/t4-prefactor-regions`, base
`master` @ `241d273`, head `da03b2d`. Pure refactor: zero behaviour change, no new
dependency, no new settings key, no renamed protocol field, no `acp-rust` change
(`project/acp-rust.rev` = `3e4b2cbf4c561b60b5d8416cc9040ff94948e21d`, `bun checks/pin.ts` PASS).

Purpose: Wave 2's three tickets edit overlapping surfaces from separate worktrees. Each now
owns exactly one named function per region, so a lane's diff is an edit to a function body
rather than a race over a shared block.

Commits:

| sha | region |
| --- | --- |
| `88bf305` | 1 daemon projection-entry assembly |
| `e4dff98` | 2 daemon token-billing aggregation |
| `5c40efb` | 3 daemon sync policy/event ingress |
| `7962bb0` | 4 projection materialiser entry dispatch |
| `98e3292` | 5 context-hook fold-account entry filtering |
| `3fd20a4` | 6 capacities/eligibility reading |
| `da03b2d` | region-4 follow-up: keep the ordering list a local |

`git diff --stat 241d273..da03b2d`: `plugin/index.ts | 50 ++`, `plugin/projection.ts | 296 ++`,
`project/src/main.rs | 334 ++`; 450 insertions, 230 deletions across 3 files.

Line numbers are at `da03b2d`. Every later ticket rebases onto this branch, so its own
region's line numbers move and everyone else's stay put.

## Region 1 — daemon projection-entry assembly

Owner: `Session::report` (project/src/main.rs:4184–4249) with the two functions it now calls:

- `fn projection_entries(&self, host: &DurableHost, rendered: &[Rendered], withheld: &BTreeSet<MsgId>) -> Result<(Vec<serde_json::Value>, HashSet<MsgId>), Failure>` — project/src/main.rs:4258–4424. Builds the withheld `marker` entries (N8) and one entry per `Rendered` row, and answers the set of rows the projection kept.
- `fn keep_drop(&self, host: &DurableHost, kept: &HashSet<MsgId>) -> Result<(Vec<String>, Vec<String>), Failure>` — project/src/main.rs:4430–4458. The `keep`/`drop` split over `acp-rust` history rows.

Wiring: `let (projection, kept) = self.projection_entries(host, &rendered, &withheld)?;` at
project/src/main.rs:4227, `let (keep, drop) = self.keep_drop(host, &kept)?;` at
project/src/main.rs:4228. `report` keeps the identity guards (id-map drift, duplicated
names), the `host.kernel.render` call, `self.obligations.rows`, the pricing call and the JSON
envelope with `"fold": null`.

Edited by **T5** (external augmentation): it adds augmentation entries to the projection and
must leave `keep`/`drop` strictly over `acp-rust` history rows (spec: "Keep `keep` and `drop`
lists strictly over `acp-rust` history rows, while adding the rendered token footprint of
external augmentation to the daemon's reported `tokens`").

## Region 2 — daemon token-billing aggregation

Owner: `fn reported_tokens(rendered: &[Rendered], withheld: &BTreeSet<MsgId>, shared: bool) -> u64`
— project/src/main.rs:7382–7384:

```rust
rendered_tokens(rendered, shared).saturating_sub(rendered_withheld_tokens(rendered, withheld))
```

Called from `Session::report` (project/src/main.rs:4233) and `Session::rendered_sent`
(project/src/main.rs:5871).

The primitives it composes are deliberately left un-restructured, because a second call path
pins each one: `fn rendered_tokens` (:7345), `fn rendered_withheld_tokens` (:7364),
`fn slot_tokens` (:7393), `fn summary_tokens` (:7332), `fn envelope_chars` (:7248),
`fn render_envelope` (:7262), `fn guidance_tokens` (:7237), `fn view_tokens` (:7168) and
`fn provenance_tokens` (:9859). `view_tokens` is the view-priced path
(`let tokens = view_tokens(&view, …)` at project/src/main.rs:4733) and the same helpers price
`plan_for`'s bounds; the tests at project/src/main.rs:12577–12643 assert on
`envelope_chars`/`summary_tokens`/`guidance_tokens` directly.

Edited by **T5**: augmentation's rendered footprint is added to the reported `tokens` here
(and only here), so budget checks and the admission gate see it through the one aggregation
function.

## Region 3 — daemon sync policy/event ingress

Owner: `Session::ingest_rows(&mut self, req: &serde_json::Value) -> Result<Ingress, Failure>`
— project/src/main.rs:2191–2270 — answering `enum Ingress { Rows(Vec<Row>), Resync(serde_json::Value) }`
(project/src/main.rs:1086).

`Daemon::sync` (project/src/main.rs:657–755) keeps only what is not ingress: the session,
the `limit` assignment, `want_base`, then

```rust
let rows = match session.ingest_rows(req)? {
    Ingress::Rows(rows) => rows,
    Ingress::Resync(reply) => return Ok(reply),
};
```

and the unchanged `fold_token` / `reconciliation` / `rows_base` tail.

`ingest_rows` owns the three ingress fields and their order (`base` then `held` then `rows`),
both resync replies, and the writes to `known_prefix` (project/src/main.rs:2200; read only at
project/src/main.rs:3809) and `rows_base` (taken at project/src/main.rs:2172; written by
`sync` at project/src/main.rs:752). The `Ingress` enum exists because a refused prefix is a
complete answer, not a failure: `Result<Vec<Row>, Failure>` would have made `resync` an error
the caller reconstructs, which is how a reply and an error come to differ in a field.

Edited by **T7** (event-driven eligibility): the optional ledger-state and work-seam fields
go here, beside `base`/`held`/`rows`, preserving the `want_base`, `base`, `held` and
`fold_token` contracts.

## Region 4 — projection materialiser entry dispatch

Owner: `placeEntry(walk, entry)` — plugin/projection.ts:364–375 — a `switch (entry.kind)`
with one arm per kind, each delegating to its own placement function:

| kind | function | lines |
| --- | --- | --- |
| `guidance` | `placeGuidance` | plugin/projection.ts:233–250 |
| `summary` | `placeSummary` | plugin/projection.ts:255–289 |
| `marker` | `placeMarker` | plugin/projection.ts:294–327 |
| `message` | `placeMessage` | plugin/projection.ts:332–348 |

Supporting pieces: `type Placed` (plugin/projection.ts:200), `type Walk`
(plugin/projection.ts:210, holding `byId`, `positions`, `out`, `pending`), `place`
(plugin/projection.ts:222, which flushes a pending guide onto the entry that follows it), and
`coversOf` (plugin/projection.ts:356, answering `"covers" in entry ? (entry.covers ?? []).map(String) : []`
so the orphaned-tool-result rule never enumerates kinds).

`applyProjection` (plugin/projection.ts:409–528) keeps the refusal contract, the monotonic
climb, the id-less splice and the orphan/emptying safety nets, all unchanged.

Step-3 criterion: `grep -n 'kind ===\|kind !==\|\.kind\b' plugin/projection.ts` returns only
the doc sentence at plugin/projection.ts:362 and `switch (entry.kind)` at
plugin/projection.ts:365. Adding a kind is one `place…` function plus one arm.

Edited by **T5**: the augmentation kind is one arm here, and `coversOf` already lets it stay
out of the orphan rule by not carrying `covers`.

`const out: Placed[] = []` stays a local of `applyProjection` rather than a field of `Walk`
because `checks/review_pinned_anchor.ts` mutates the literal `out[index].at < out[index - 1].at`
in a copy of this file and asserts the mutant then refuses; see `da03b2d`.

## Region 5 — context-hook fold-account entry filtering

Owner: `function removedRowsOf(projection, bare, messages, probe): number` —
plugin/index.ts:1452–1460:

```ts
const added = bare.length - projection.length
return coveredRowsOf(projection) || messages.length - probe.length + added
```

Called only from the `accounted` closure (plugin/index.ts:3001–3019), which now reads
`bare = enveloped(projection, undefined, shared)`, returns `bare` when `commits === 0`,
refuses to count when `applyProjection` refused, and otherwise takes `rows = removedRowsOf(...)`.
The doc on `removedRowsOf` is T5's instruction: the count is about rows the fold *replaced*,
so "an entry a later daemon emits beside the transcript instead of in place of it is not one
of them, and belongs in this function rather than in the caller".

The envelope pass is `enveloped` (plugin/index.ts:1401–1436) with its two predicates:
`wrapsInEnvelope` (plugin/index.ts:1379, the one kind an envelope wraps) and `isGuide`
(plugin/index.ts:1383). `coveredRowsOf` (plugin/index.ts:1468) now asks `wrapsInEnvelope` too.

Edited by **T5**: augmentation must be excluded from the fallback removed-row delta (in
`removedRowsOf`) and pass through envelope wrapping unchanged (in `enveloped`).

## Region 6 — capacities/eligibility reading

Owner: `fn pressure_reached(&self, tokens: u64) -> bool` — project/src/main.rs:2013–2015:

```rust
self.caller_evidence_reached() || self.over_capacity(tokens)
```

- `fn caller_evidence_reached(&self) -> bool` — project/src/main.rs:2031–2045. The caller's own statement of pressure: `deficit > 0`, then a `measured` above `self.limit`.
- `fn over_capacity(&self, tokens: u64) -> bool` — project/src/main.rs:2055–2090. The band, in its original order: `request > ceiling_tokens()` paired with `seen == Some(tokens)`, then `tokens > fold_start()`.

Unchanged neighbours, and the vocabulary a capacity decision is read from: `fn policy`
(project/src/main.rs:1955), `fn ceiling_tokens` (project/src/main.rs:1998),
`fn fold_start` (project/src/main.rs:2112), `fn state_of` (project/src/main.rs:2128). Call
sites: `self.pressure_reached(tokens)` at project/src/main.rs:5021; `self.state_of(tokens)`
at project/src/main.rs:2376 and project/src/main.rs:4744.

Edited by **T7**: event-driven eligibility is one more reading beside these two, not inside
either — a reason to reduce that is neither the caller's statement nor the band. The doc on
`pressure_reached` says so at the insertion point.

## What is not a region

- The protocol surface: `want_base`, `base`, `held`, `fold_token`, `resync` keep their exact
  names and shapes; no lane renames them.
- `acp-rust`: untouched, pinned at `3e4b2cbf4c561b60b5d8416cc9040ff94948e21d`.
- The `Rendered`/`RenderView` types and the kernel's rendering: no lane edits them.

## Verification

`cargo build --offline`: clean, no warnings.

`bun checks/pin.ts`: `pin: PASS 3e4b2cbf4c561b60b5d8416cc9040ff94948e21d`.

Full `checks/*.ts` sweep, 99 files: `pass=93 fail=4` — identical to the same sweep on
`241d273` before any change. The four are quarantined, each for a reason that predates this
branch:

- `checks/expand-merged-handle.ts` — `expand-merged-handle: 26 ok, 4 failed`, e.g.
  `FAIL a block one rung down that was itself merged away is answered by the standing block served=undefined rows=46`.
- `checks/mutants-rust.ts` — `rebuilt because project/src/main.rs is newer than the binary, so a verdict now would describe the previous tree`; a lane-staging mtime artifact, identical on the baseline.
- `checks/real-summary-fidelity.ts` — `usage: bun checks/real-summary-fidelity.ts <run-dir|artifact-prefix|capture-dir> [...]`; needs a capture argument.
- `checks/real-summary-retrieval.ts` — `usage: bun checks/real-summary-retrieval.ts <run-dir-or-capture> [...]`; needs a capture argument.

Targeted Rust tests after region 6: `cargo test --offline --bin acp-oc2d pressure` →
`test result: ok. 7 passed; 0 failed; 0 ignored; 0 measured; 210 filtered out`.

The sweep caught one regression while the refactor was in progress — `checks/review_pinned_anchor.ts`
went red because region 4 had moved the ordering list behind `walk.out` and the control mutates
that literal — fixed in `da03b2d` and re-verified green (18 claims) before the final tally above.
