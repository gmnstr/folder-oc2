# Wire protocol

The detailed protocol between the OpenCode shim and `folder-oc2d`. The overview is in the README.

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

Three additive fields, protocol version still 2. None changes an existing field.

- `status.block_list` gives each active block: `handle` (`b<n>`), `tier`, `title`, `first_id` and
  `last_id` (the host ids of its first and last covered row, `null` when it covers none). `title`
  is display text cut from the summary by `block_title`; the projection sends the summary, never
  the title. `blocks` stays the count of every block, which readers already rely on.
- `status.gate` is the verdict the next `sync` acts on: `{open, code, trigger, line}`, computed by
  `fold_gate::verdict`. `code` is `open` or the first gate that closes the fold (for example
  `within_budget`, `nudge_declined`, `irreducible`). Status runs no planner, so a plan fact that
  the last `sync` did not record is unknown, and the verdict says so in `line`.
- `expand` takes optional `start_id` and `end_id`, host row ids, for a block handle only. Only the
  rows the block covers inside the range are returned, in order, and `page` and `pages` count
  over the range. A range on a row handle, an id that is not a row, an id the block does not
  cover, or a start after the end is refused with `bad_request`. An unknown or retired block
  handle answers with a `reason` that lists the active blocks (at most 20) with their titles.
- `search` takes optional `scope`. Absent is the live search, byte for byte as before. The value
  `"behind_summary"` searches the rows that stand behind active summaries (`behind_search`); each
  hit and the reply carry `scope: "behind_summary"`. Any other value is refused and names the known
  value.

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

