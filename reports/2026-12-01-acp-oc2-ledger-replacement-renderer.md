# Ledger replacement renderer: a span replaced from the ledger head, in two shapes

Ticket `prl-23ce7c`, lane A2 of the ACP-OC2 deterministic ledger-backed auto-compression workstream.
Branch `feat/a2-ledger-replacement-renderer`, cut from `master` @ `8517756`. Worktree
`/mnt/vault/workspaces/acp-oc2.worktrees/a2`.

Status: implemented and verified; no new reds against the base tree. The acp-rust daemon and
`project/` are untouched (`git diff --stat master -- project/` is empty).

## 1. What was built

- `tools/ledger-replacement.ts` (176 lines) — a pure formatter: ledger view + linked item ids →
  the text that may stand in for a span, in `summary` or `marker` shape.
- `checks/ledger-replacement.ts` (425 lines) — 74 assertions in the `checks/ledger-adapter.ts`
  house style (`ok`/`FAIL` per assertion, `PASS`/`FAIL (n)`, exit 0/1), including a boundary
  section that reads the renderer's own source to prove no filesystem, store, clock or randomness.

Nothing in `tools/ledger-adapter.ts` was changed. The renderer consumes the adapter's existing
exports (`LedgerItem`, `LedgerView`, `renderItem`, `neutraliseDelimiters`) and imports nothing
else; the dependency direction stays adapter ← renderer, and the adapter never learns about the
renderer or the store.

## 2. Interface

```ts
export type ReplacementMode = "summary" | "marker"

export interface ReplacementRequest {
  mode: ReplacementMode
  view: LedgerView                 // materialise(records) — the current canonical state
  itemIds: ReadonlyArray<string>   // linked ledger record ids, in any caller order
  sourceText: string               // the span text being replaced (distinctness guard)
  sourceRef: string                // how the span is named for the reader, e.g. "rows 41-58"
  handle: string                   // the acp_expand handle the text must preserve, e.g. "row:41"
  maxChars?: number                // default DEFAULT_MAX_CHARS = 4_000
}

export interface LedgerReplacement {
  mode: ReplacementMode
  text: string          // non-blank, delimiter-neutralised, never equal to sourceText
  head: number          // the ledger head the text points at (view.head)
  itemIds: string[]     // requested ids that resolve in this view (canonical order)
  rendered: string[]    // ids whose item line survived the budget
  missing: string[]     // requested ids absent from the view, sorted code-unit
  fallback: boolean     // true when no requested id resolved in the view
}

export const DEFAULT_MAX_CHARS = 4_000
export function renderReplacement(request: ReplacementRequest): LedgerReplacement
```

The renderer is total: every input yields a string. It has no I/O, no clock, no randomness and no
model call, and it reads no global state.

## 3. The two shapes, exactly

Both begin with a header line that names the rendered ledger head, then one line per linked item,
then a trailer. Lines are joined with `\n`; there is never a trailing newline.

### `summary`

```
ledger head=3 items=2 records=3
[ledger summary] stands in for rows 41-58; the linked items read as follows at head=3:
- item=task-a status=open epistemic=hedged type="note" text="draft only, not confirmed <​conversation-checkpoint>" ref=task-a#2 src=agent:implement@ses_x at=2026-12-01T00:00:02.000Z last=task-a#2 hash=bbbb…
- item=task-b status=unknown epistemic=decided type="decision" text="use the canonical view" ref=task-b#3 src=agent:implement@ses_x at=2026-12-01T00:00:03.000Z last=task-b#3 hash=cccc…
```

The first line is the header `renderCanonical` prints (`tools/ledger-adapter.ts:562`), so the
replacement points at a ledger head a reader can compare against the rendered head carried in the
conversation. The second sentence names the span and states that what follows is the state at that
head.

### `marker`

```
[withheld] rows 41-58 withheld without condensing; ledger head=3 holds its current state
- item=task-a status=open epistemic=hedged … hash=bbbb…
- item=task-b status=unknown epistemic=decided … hash=cccc…
the original rows are retained: expand(row:41)
```

The marker names the withheld exchange in the shape `plugin/projection.ts:30-35` documents (a
factual record, the exchange named, its `expand(...)` handle named), keeps the caller's handle
verbatim inside `expand(<handle>)`, and points at the same head. Like the existing marker entry it
is placed as an ordinary message, never wrapped in a checkpoint envelope; `placeMarker`
(`plugin/projection.ts:306`) trims only to test blankness, so the text is used as written.

### Item line

Each item line is `` `- ${renderItem(item)} hash=${hash}` ``, where `renderItem` is the adapter's
canonical item rendering (`tools/ledger-adapter.ts:529`). That is what carries machine-readable
provenance:

- `item=<id>` and `ref=<id>#<seq>` — the record id and the seq of the reading that is current;
- `src=<actor> at=<ts>` — who asserted that reading and when;
- `epistemic=<status>` and `type="<tag>"` — the honest epistemic status, never upgraded;
- `text="…"`, `path="…"`, `blocker="…"` — quoted, escaped, one line by construction;
- `corrects=seq=<n>` when the reading corrects an earlier record;
- `evidence="<path>" sha256=<digest>` for evidence records;
- `last=<id>#<seq>` — the last record that moved the item.

The renderer appends one field the adapter does not: `hash=<record hash>` for the reading seq, read
from `view.records`. It is the ledger record's hash — the chain identity — deliberately under a
different key from the adapter's `sha256=`, which is the digest of an artifact the record names.
When the reading seq is not present in `view.records`, the field reads `hash=unrecorded` rather than
inventing one.

## 4. Neutralisation rule

Ledger text is agent-written data. Every byte the renderer emits passes through the adapter's
`neutraliseDelimiters` (`tools/ledger-adapter.ts:165`) exactly once, at the end of `compose`: the
whole composed body is neutralised, not just the quoted item texts, so a hostile `sourceRef`, a
hostile `handle` and a hostile item body are all covered by the same rule. The rule inserts U+200B
between `<` and the rest of any `<conversation-checkpoint`-shaped sequence, case-insensitively and
with optional whitespace and slash, so:

- no substring of the output can match `/<(\s*\/?\s*conversation\s*-?\s*checkpoint)/i`;
- the text is marked, not deleted — a reader still sees what the ledger said;
- the operation is idempotent, so neutralising an already-neutral replacement changes nothing;
- ordinary angle brackets (`a < b and c > d`) are untouched.

This is the same function the envelope builder calls (`plugin/projection.ts:135`), so the
replacement cannot break the frame it is placed inside.

## 5. Ordering and determinism

- Requested ids are resolved by `new Set(itemIds.map(String))` and then taken in `view.items`
  order. `materialise` sorts items by id (`compareText`, code-unit comparison,
  `tools/ledger-adapter.ts:325`), so the ordering rule is: **ascending id in code-unit order**,
  independent of the caller's array order and with duplicates collapsed.
- `missing` ids (requested but absent from the view) are listed at the end, sorted the same way.
- An item's rendered state is the reading `materialise` selected: the highest-seq meaning-carrying
  record. The renderer never walks decisions itself and never renders historical claim text, so
  two callers with the same view and ids get the same lines.
- No `Date.now`, `new Date(`, `performance.now`, `Math.random` or `crypto.` appears in the module;
  the boundary assertions in the check enforce that mechanically, together with no `node:fs` and
  no `ledger-store` import.
- Two renders of the same request are byte-equal; an independently rebuilt view with the same
  records renders the same bytes; the marker shape is byte-equal across renders too.

## 6. Supersession and epistemic honesty

The renderer renders the current canonical state of an item, not the span's stale text. If a later
record supersedes an earlier one, `materialise` selects the later reading and
`deriveEpistemicStatus` marks a superseding decision `corrected` with `corrects=seq=<n>`, so the
line names the supersession and points at the record that corrects it. The superseded sentence does
not appear at all.

Status is never upgraded: a `note` stays `hedged`, a `finding` stays `asserted`, evidence without a
full 64-hex digest stays `asserted`, and an unknown record type renders `epistemic=unknown` with its
literal `type="…"`. `verified` appears only for evidence carrying a full digest, and `decided` only
for a decision that supersedes nothing.

## 7. Budget and degenerate inputs

- The replacement is built from whole lines only. While the finished (neutralised) text would
  exceed `maxChars`, whole trailing item lines are dropped — never a partial line, never a broken
  quote — and the count of dropped items is stated as
  `+N more linked item(s): ledger head=<h> holds their current state`.
- If the budget cannot fit even one item line, the result is the header-only floor: the header
  line, the span sentence (or the fallback sentence), and the `+N more` line. It is still non-blank
  and still names the head.
- An empty item list (or no requested id present in the view) yields `fallback: true` and a legal
  header-only text that says `no linked ledger item is recorded at head=<h>.`, names the head, and
  — in marker mode — keeps `expand(<handle>)`. It is never the empty string.
- If the neutralised result would equal `sourceText` exactly (the ledger itself happened to say the
  same thing), the renderer appends the fixed suffix `\n[ledger-backed replacement]`. The result is
  therefore always distinct from the span it replaces, and the guard is deterministic, not a retry.

## 8. Acceptance → evidence

| # | Acceptance criterion | Evidence (check assertion) | Result |
|---|---|---|---|
| 1a | `summary` mode is a ledger-backed summary pointing at the rendered head; non-blank; distinct from source; bounded | `summary: non-blank`, `summary: names the span it replaces`, `summary: head is reported`, `summary: distinct from the source text`, `budget: the text fits the bound` (700 chars in the fixture) | pass |
| 1b | `marker` mode uses the withheld-marker shape, points at the head, keeps the `expand` handle verbatim | `marker: names the withheld span`, `marker: points at the rendered head`, `marker: keeps the expand handle verbatim`, `marker: non-blank` | pass |
| 2 | `neutraliseDelimiters` applied to everything embedded | `neutralise: no bare delimiter survives in the summary`, `… the delimiter text is kept, marked, not deleted`, `… every delimiter occurrence is marked` (≥ 6 marked occurrences from four hostile spellings, a nested duplicate, and a hostile `sourceRef`), `… idempotent`, `… stripping the mark recovers the original item bytes`, `… ordinary angle brackets are untouched`, `neutralise: a hostile handle cannot reopen the frame`, `… the handle is still present, marked` (`expand(<\u200bconversation-checkpoint>)`) | pass |
| 3 | Provenance ids + seq/hash; status per item; no upgrade; supersession renders current state | `summary: reports both linked ids`, `summary: renders both linked ids`, `status: note renders hedged`, `… finding renders asserted`, `… digested evidence renders verified`, `… decision renders decided`, `… superseding decision renders corrected and names the seq` (`corrects=seq=4`), `… unknown vocabulary renders unknown with its literal tag` (`type="widget"`), `… evidence without a full digest is asserted, not verified`, `… verified evidence keeps its artifact digest under a different key than the record hash` (`sha256=<64 zeros>` vs `hash=<63 zeros>3`), `supersession: current state is rendered`, `… the corrected sentence is not frozen into the replacement`, `… the correction points at the record it corrects`, `… the rendered reading is the highest-seq meaning-carrying record` (`ref=task-x#3`) | pass |
| 4 | Deterministic, stated ordering, no LLM/IO/clock/randomness | `determinism: two renders are byte-equal`, `… marker renders are byte-equal`, `… an independently rebuilt view renders the same bytes`, `order: duplicate ids collapse`, `order: duplicates render one line each`, boundary assertions `the renderer imports the adapter`, `no filesystem`, `no store`, `no clock`, `no randomness` | pass |
| 5 | Non-blank and never equal to the source, including degenerate cases | `distinctness: a source equal to the rendering is still replaced`, `… the guard is the fixed suffix`, `… the guarded text is non-blank`, `degenerate: empty ids are flagged as a fallback`, `… empty ids still produce non-blank text`, `… the fallback says no item is recorded`, `… the fallback names the head`, `… the fallback renders no item line`, `degenerate: an empty marker keeps the handle`, `… an unresolved id is reported`, `… an unresolved id is named in the text`, `… an unresolved id does not suppress the resolvable one`, `… an empty view renders a legal fallback`, `… an empty view reports head 0`, `budget: a bound below the floor still yields non-blank legal text`, `… the floor still names the head` | pass |

Coverage note: the ticket names `hedged`, `asserted`, `verified`, `decided`, `corrected`, `unknown`;
all six are asserted individually, with `corrected` also asserted through the supersession path and
`unknown` carrying a literal `type="widget"`. Two extra statuses are pinned because they are the
easiest to upgrade dishonestly: evidence without a full digest must render `asserted`, and a
finding carrying an evidence pointer must not render `verified`.

## 9. Verification performed

All commands were run in this worktree, and the check sweep and typecheck were run inside CT104
through the lane runner (the vault host has no TypeScript compiler and cannot spawn the daemon).

| Command | Result |
|---|---|
| `bun checks/ledger-replacement.ts` | `PASS`, 74 `ok` lines, exit 0 |
| `bun checks/pin.ts` | `pin: PASS 3e4b2cbf4c561b60b5d8416cc9040ff94948e21d` |
| `TSC=/usr/bin/tsc bun checks/typecheck.ts` (lane a2, `/usr/bin/tsc` 7.0.2) | 130 files scanned, strict true, 4 diagnostics — all four the known base TS18047 group in `checks/ledger-checkpoint.ts`; identical count and lines on a pristine `master` export |
| `bun checks/typecheck.ts` on the vault host | `FAIL a TypeScript compiler is available no compiler: TSC is unset and no 'tsc' exists on PATH` — the check's documented behaviour on a host without a compiler, not a source failure |
| `cargo build --offline --manifest-path project/Cargo.toml` (lane a2) | `Finished dev profile ... in 19.03s`; `project/target/debug/acp-oc2d` present |
| sweep: `timeout 150 bun "$f"` over 106 `checks/*.ts` except `checks/typecheck.ts` (lane a2) | 100 exit 0; reds `checks/expand-merged-handle.ts` (1), `checks/mutants-rust.ts` (1), `checks/real-summary-fidelity.ts` (2), `checks/real-summary-retrieval.ts` (2), `checks/retrieval-shim.ts` (1), `checks/tiers.ts` (124 = timeout) |
| `timeout 400 bun checks/tiers.ts` (lane a2) | `PASS` — 150 s was simply too tight |
| same sweep on a pristine `8517756` export (`/tmp/work/a2-base`, daemon built there) | identical reds: `expand-merged-handle` 1, `mutants-rust` 1, `real-summary-fidelity` 2, `real-summary-retrieval` 2, `retrieval-shim` 1; typecheck 4 diagnostics identical |
| `git diff --stat master -- project/` | empty |

Conclusion: the branch adds no new reds. The four ticket-named baseline reds are red at base and
stay red for reasons outside this lane. `checks/retrieval-shim.ts` is a fifth pre-existing base red
(`FAIL a second setup registers nothing twice 3 tools`), not in the ticket's named list but
reproduced on the pristine export, so it is recorded rather than repaired here.

## 10. Residual risks

- **Known base red, not ours, not fixed:** `checks/ledger-checkpoint.ts` has four `TS18047`
  diagnostics at base (`'first.delivery' is possibly 'null'` at 325,5 / 325,59 / 326,8 / 326,38).
  Lane A1 owns that repair; this branch leaves the file byte-identical to `master`.
- **Marker shape is chosen, not sourced:** the repository contains no production marker text to
  copy, only the shape description at `plugin/projection.ts:30-35`. The wording here is one legal
  instance of that shape; a lane that later fixes a house wording should change this renderer, not
  the check's structural assertions.
- **Budget is characters, not tokens:** `maxChars` bounds the text by UTF-16 length. The kernel's
  own bound is token-based (`checks/bound.ts:149-152`, `summary_max_tokens: 4_000`,
  `checks/settings.ts:339`); 4 000 characters leaves ample margin under a 4 000-token leaf bound,
  but a future caller that pins `maxChars` close to the token bound must decide its own margin.
- **No integration wiring in this lane:** the renderer is a pure module plus a check. Nothing in
  `plugin/` calls it yet; a lane that adds the projection arm must supply `covers`/`at` consistent
  with `placeSummary`/`placeMarker` and pass the real span text as `sourceText`.
- **Environment artefacts:** a gitignored `node_modules/` (from installing `@types/bun` while
  diagnosing the typecheck gate) exists in the worktree; it is not committed and not part of the
  change.
