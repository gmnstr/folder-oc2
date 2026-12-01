# acp-oc2: auto-compression eligibility from the ledger alone

Ticket `prl-5b871f`, item `acp-oc2-a1-auto-compress-eligibility`, branch
`feat/a1-auto-compress-eligibility`, base `master` @ `8517756`, head is `a5d3f01` plus the
commit that carries this report. `project/acp-rust.rev` unchanged at
`3e4b2cbf4c561b60b5d8416cc9040ff94948e21d`; no `acp-rust` edit, no `project/` change
(`git diff --stat master -- project/` is empty), no new settings key.

Commits on the branch:

| sha | content |
| --- | --- |
| `a5d3f01` | Decide auto-compression eligibility from the ledger alone — the resolver, its check, the typecheck include entry, and the pre-existing `checks/ledger-checkpoint.ts` typecheck repair |
| (orchestrator-applied) | This report |

`git commit` is denied to the implementing agent (`system/opencode/config/cli/AGENTS.md` §4),
so both commits are applied by the orchestrator under the approved-action fallback; the work
was staged and the message texts prepared in `/tmp/work/opencode/a1/`.

## What was built

**The boundary.** `tools/auto-compress.ts` (389 lines) exports one entry point,
`resolveAutoCompress(facts: SpanFacts, records: readonly LedgerRecord[]): Verdict`. Its only
import is `tools/ledger-adapter.ts` — the module that reads and writes the ledger store,
`tools/ledger-store.ts`, is not imported, so the resolver cannot widen the adapter's
disk-I/O boundary and performs no I/O of its own: no file, no socket, no spawn, no clock, no
environment, no randomness. `Observation<T>` mirrors the daemon-facing `ActionSource` in
`checks/checkpoint-signal.ts` (`{kind: "observed", value}` | `{kind: "unobservable",
blocker}`), so a fact the caller could not observe cannot arrive reading as a clear one.

**The input.** `SpanFacts` carries the span's `id`, its `turns`, the `uncovered` rows that no
record covers, the `links` into the ledger, and two positions — `tail` (the protected recent
tail) and `floor` (the lifetime break-even floor, `L*`). Coverage, tail, floor and linkage are
each an `Observation`; the links are `SpanLink { item: string; seq: number; source:
"ledger-write" | "provenance-citation" }`.

**The verdict.**

```ts
type Verdict =
  | { kind: "auto-compress"; records: LinkedRecord[]; epistemic: LinkedEpistemic[] }
  | { kind: "fallback-to-llm"; reason: FallbackReason; detail: string };
```

`records[i]` is `{ ref, item, status, seq }` with `ref = item#readingSeq`, and
`epistemic[i]` is `{ ref, status, text, corrects, evidence }` — the adapter's own reading,
unchanged. The two arrays are index-aligned; the check asserts `epistemic[i].ref ===
records[i].ref` and cross-checks every ref against `materialise`'s own head for that item.

**Linkage is a citation, not a judgement.** There are exactly two observable mechanisms,
`LINK_SOURCES = ["ledger-write", "provenance-citation"]`: a ledger write event produced
within the span, or a record id the span's own turns cite. There is no similarity score, no
model judging overlap, and no threshold to tune — a link either names an item and a seq or it
does not exist. A source outside the closed list is `evidence-malformed`, not a new
mechanism; the check proves the list is closed and that every listed mechanism reaches the
same verdict shape.

**A superseded or invalidated citation is refused, not resolved to the head.** If the cited
record has since been corrected by a `decision` (`data.supersedes === seq`), rendering the
item's current head would silently change what the span said: the span's own text is stale,
and the honest answer is `fallback-to-llm` with `superseded-record`. Likewise a citation to a
seq the ledger does not carry, or one under an abandoned item, is `invalidated-record`. The
frozen-stale-claim problem belongs to the supersession renderer, which is the next ticket in
the serial order; this module's job is to refuse to paper over it.

**Honesty is carried, not inferred.** A link's status and text are `deriveEpistemicStatus`'s
own: a hedged note stays hedged and is never upgraded, an evidence pointer without a 64-hex
digest stays `asserted`, only a digested pointer reads `verified`, and a status the adapter
reports as `unknown` (or an item it never opened or closed) is a fallback rather than a
guess. The check compares each linked reading against a fresh `deriveEpistemicStatus` call on
the same record, so an upgrade in the resolver would fail the leg.

**Fold order and verdict order.** Records are sorted by `(seq, hash)` before `materialise`,
because `materialise` folds in the caller's array order: without the sort, permuting the
caller's array could move an item's reading. A seq carried twice with two different hashes is
ambiguous evidence and fails as `evidence-malformed`. Both verdict arrays are ordered by item
id (code-unit comparison, not `localeCompare`), so the same inputs always replay identically.
The check proves both by permuting the record array, the `data` key order and the link array.

## The economics, with the check's numbers

An auto-compressed step writes no summariser output, so its `C_step` is zero: the step pays
only the cached input it already pays. The alternative the ticket measures against is the
ledger-as-additive-layer work of `prl-c07250`, which paid for every fold and gained +0.15%
fidelity — on a cheap-cache route summariser output costs 30–50× cached input, so that trade
had the arithmetic backwards for any span whose findings were already recorded. Eligibility is
the gate that turns "already recorded" into "no output to buy".

The resolver itself costs nothing that bills: one pass over records sorted once, one
comparison per link. The check's 52 assertions over a 25-record ledger finish in 14 ms, and the
module holds no network client, so it cannot become a second billable surface. Everything that
can make it refuse — coverage, tail, floor, staleness, honesty — is data the caller already
has, not a second measurement.

## Fail closed, in a stated order

`FALLBACK_REASONS` is a closed, ordered list; the resolver returns the first that applies, so
a diagnostic always names the outermost blocker:

1. `evidence-malformed` — the caller's facts contradict the ledger or each other: a nameless
   span, zero turns, one seq under two hashes, a link naming a different item than the record
   it cites, a source outside `LINK_SOURCES`.
2. `uncovered-work-unobservable` — the caller could not report which rows no record covers.
   Unobserved is not the same as clean.
3. `uncovered-span` — a span with no linkage at all, or one whose rows no record covers; the
   detail names the uncovered rows in span order.
4. `tail-unobservable` — the protected-recent-tail position was not observable.
5. `protected-recent-tail` — the span sits inside the protected tail.
6. `floor-unobservable` — the `L*` floor position was not observable.
7. `below-break-even-floor` — the span is below the lifetime break-even floor.
8. `linkage-unobservable` — the write-event/citation evidence was not observable.
9. `invalidated-record` — a cited seq the ledger does not carry, or a record under an
   abandoned item.
10. `superseded-record` — a cited record a later decision corrects: the span's text is stale.
11. `unknown-epistemic-status` — the adapter reports the linked record's status as `unknown`;
    it is not upgraded to a claim.
12. `unknown-item-status` — the item was never opened or closed (findings without a claim,
    for instance), so its status is unknown.
13. `active-work-in-span` — the item is open or blocked; the detail names the blocker, because
    unresolved work must stay uncompressed or route to residual summarisation.

The check proves reachability in both directions: that every reason in the enum is produced by
at least one leg, that no leg produces a reason outside it, that the enum has no duplicates,
and that the precedence is real — coverage outranks the tail, the tail outranks the floor, the
floor outranks linkage.

## What the boundary proves, and what it does not

The check proves the resolver's behaviour and its shape: one entry point, one imported module,
no filesystem, process, network, clock or environment in the source, and no vestige of this
module inside the adapter. It does not prove purity by running the resolver in a sandbox — the
boundary leg is a source scan, so a transitive import could in principle reach I/O that this
scan does not see; the mitigation is that the only import is the adapter, which is itself
asserted to import no store and no `node:` module. It also does not prove that callers report
their links completely: an under-reporting caller gets `uncovered-span` and pays for the fold,
which is the safe direction.

## The check

`checks/auto-compress-eligibility.ts` (445 lines, 52 assertions), seven sections:

1. **Linkage** (8 legs) — sufficient evidence links; the canonical heads in item-id order; ref
   alignment; both mechanisms; the caller's span and turn count echoed; refs, seqs cross-checked
   against `materialise`.
2. **Refusal** (7 legs) — no linkage; uncovered rows named; a corrected record superseded by a
   specific decision seq; a citation the ledger does not carry; an abandoned item; an open item;
   a blocked item naming its blocker.
3. **Epistemic honesty** (7 legs) — hedged stays hedged; undigested evidence stays asserted;
   only a digest reads verified; the text is the adapter's; an unknown status falls back; an
   item never opened or closed falls back.
4. **Guards** (15 legs) — the five malformed shapes, four unobservables, the protected tail,
   the floor, and three precedence legs.
5. **Determinism** (6 legs) — twice, permuted records, permuted `data` keys, permuted links,
   fallback determinism, caller arrays unmutated.
6. **Reachability** (4 legs) — every reason produced, none extra, no duplicates, the link list
   closed.
7. **Boundary** (5 legs) — one imported module, no store, no filesystem/process/fetch, no
   clock/environment/randomness, one entry point, and the adapter never mentions this module.

## Verification

Every command ran in the lane (`bash /tmp/work/opencode/acp-oc2-lanes/lane-run.sh a1 '<cmd>'`,
LXC CT104, `/usr/bin/tsc` 7.0.2), because the vault host has no `tsc` on PATH and no
`package.json` to resolve one from; the lane is the runner every prior acp-oc2 report used.

| command | result |
| --- | --- |
| `bun checks/typecheck.ts` | PASS — `tsc exit 0, 0 diagnostic(s)`, compiler 7.0.2 at `/usr/bin/tsc`, 130 files |
| `bun checks/auto-compress-eligibility.ts` | PASS (52 checks), `rc=0`, 14 ms |
| `bun checks/pin.ts` | `pin: PASS 3e4b2cbf4c561b60b5d8416cc9040ff94948e21d` |
| `bun checks/ledger-checkpoint.ts` | 35 ok, 0 failed |
| all 107 `checks/*.ts` (240 s/check, 600 s for `tiers.ts`) | no new reds; five reds, all reproduced at `8517756` |
| `git diff --stat master -- project/` | empty |

The sweep's reds at head are `checks/expand-merged-handle.ts` (`26 ok, 4 failed`),
`checks/mutants-rust.ts` (`the staged daemon cannot be brought up to date: there is no daemon
binary to score against`), `checks/real-summary-fidelity.ts` and
`checks/real-summary-retrieval.ts` (both `rc=2` with their usage banner — they need a run
directory), plus `checks/retrieval-shim.ts` (`FAIL (1)`, its `L4: a settled registration is not
repeated a third time` row). All five reproduce on a pristine `8517756` export run through the
same lane: `BASE expand-merged-handle rc=1 :: expand-merged-handle: 26 ok, 4 failed`, `BASE
mutants-rust rc=1 :: ... no daemon binary to score against`, `BASE real-summary-fidelity rc=2`,
`BASE real-summary-retrieval rc=2`, `BASE retrieval-shim rc=1 :: FAIL (1)`. So this change adds
none, and the ticket's baseline list of four is incomplete by one: `checks/retrieval-shim.ts`
is red at master.

`checks/tiers.ts` is not red, only slow: with a 600 s budget it PASSES on head in 320 s and
passes on the base export once `project/target` is relinked to the lane's staged `acp-oc2d`;
the earlier `rc=124` was the sweep's 240 s per-check timeout, not a regression.

## AC → evidence

| criterion | evidence |
| --- | --- |
| AC1 — linkage mechanical and observable, no similarity or model judgement | `tools/auto-compress.ts` `LINK_SOURCES`, `SpanLink`, `resolveAutoCompress`; legs `a span whose evidence names surviving records is auto-compressible`, `both accepted mechanisms reach the same verdict shape`, `a link from an unlisted mechanism is malformed`, `the link-source list is closed to the two observable mechanisms` |
| AC2 — fail closed on any doubt, with a named closed reason | 13-member `FALLBACK_REASONS`, guard order in `resolveAutoCompress`; legs `every reason in the closed enum is produced by a leg`, `no leg produced a reason outside the closed enum`, `the reason enum has no duplicates` |
| AC3 — zero LLM calls, zero I/O, no widened adapter boundary | one import (`./ledger-adapter.ts`); legs `the resolver imports exactly one module, the ledger adapter`, `the resolver never imports the store`, `the resolver reaches no filesystem or process`, `the resolver reads no file, spawns nothing and fetches nothing`, `the resolver consults no clock, environment or randomness`, `the adapter did not learn about this module` |
| AC4 — covered spans link; uncovered, superseded, invalidated and unknown-status spans and unresolved work fall back; hedged stays hedged | sections 1–4 above: `a span whose evidence names surviving records is auto-compressible`, `a span with no linkage falls back as uncovered`, `a record corrected by a decision falls back as superseded`, `a record under an abandoned item is invalidated`, `an unknown epistemic status falls back instead of being upgraded`, `a hedged note stays hedged and is not upgraded`, `an open item in the span falls back as active work` |

## Deviations

1. **`checks/ledger-checkpoint.ts` repair.** At `8517756` the file's ids leg reads
   `first.delivery.signal` and `first.delivery.opportunity` in the message expression, while
   the `first.delivery !== null` narrowing lives only inside the preceding `check(...)`
   argument: four `TS18047: 'first.delivery' is possibly 'null'` diagnostics. Main authorised
   the repair and asked for the file's own idiom: the condition now extends
   `first.delivery !== null && first.delivery.signal.startsWith(...) && first.delivery.opportunity === ...`
   and the message uses `first.delivery?.`; nothing else in the file changed, and the check
   still reports `35 ok, 0 failed`. Before: `tsc exit 1, 4 diagnostic(s)`. After:
   `tsc exit 0, 0 diagnostic(s)` (`bun checks/typecheck.ts` in the lane).
2. **Commits.** Applied by the orchestrator, not by this agent, because `git commit` is denied
   to agents; the staging and the message texts are this lane's.

## Residual risks

Local risks: none outstanding — the guard order, the ordering rule and the boundary are each
covered by a leg, and the one leg that could rot silently (reason reachability) fails if a
reason loses its producer or gains a duplicate.

Pre-existing, inherited and reported rather than fixed: `checks/retrieval-shim.ts` is red at
`8517756` and the ticket baseline did not list it; `checks/tiers.ts` needs a ≥320 s budget, so a
tight sweep budget will report it as a false red; `checks/mutants-rust.ts` needs a staged
daemon binary and `checks/real-summary-*.ts` need a run directory, both of which the sweep
harness does not supply.

Out of authority: the daemon wiring (`C_step = 0` at the call site), the deterministic renderer
and its supersession marking, and the replay that measures the route — all later tickets in the
spec's serial order. This module decides eligibility; it saves nothing until the daemon asks it.

No test was skipped, filtered or allowed to fail; the only reds are the five above, each
reproduced at `8517756`.
