# Wire protocol

This is the reference for a client of `folder-oc2d`, the daemon the OpenCode plugin starts.
The overview is in the [README](../README.md). The policy file the daemon reads is in
[settings.md](settings.md), and the daemon's internals are in [internals.md](internals.md).

Every example below is a real reply, from a daemon built from this tree and started on a
state directory of its own. The policy was the shipped `project/settings-v3.json`
(the `pressure` profile) with four gates set to 1:
`nudge_growth_tokens`, `min_growth_floor`, `min_pressure_benefit_tokens` and `tier_nudge_tokens`.
That is the change `checks/policy.ts` makes, so that a small test history can fold. The other
values are the shipped `settings-v3.json` values. Long strings and long lists are shortened and
marked with `…`.
Fold tokens and digests are shortened in the same way.

## Framing

The daemon reads one JSON object per line on stdin. It writes one JSON object per line on
stdout, in the same order. Calls are answered one at a time.

Every request states `"version": 2`. The daemon refuses any other version, or none, with
`version_mismatch`. The plugin adds the version to every request itself.

A reply is a success or a refusal.

- A success has `"ok": true`, `"version": 2` and the `verb` it answered, plus the verb's own
  fields.
- A refusal has `"ok": false`, `"version": 2` and `verb` when the verb was read. It carries the
  error twice: as `code` and `detail` at the top level, and as `error: {code, detail}`. Read
  `error.code`.

```json
{"code":"no_fold","detail":"commit needs a fold token","error":{"code":"no_fold","detail":"commit needs a fold token"},"ok":false,"verb":"commit","version":2}
```

A line that is not JSON is refused with `bad_json` and no `verb`. A request with no `verb` is
refused with `no_verb`. An unknown verb is refused with `unknown_verb`, and the name is in
`detail`.

Fold tokens are opaque strings. Send back the exact token that the `fold` object carried, on
`commit` or `abandon`.

The verbs are `sync`, `commit`, `abandon`, `expand`, `search`, `status`, `reset` and `adopt`.

## sync

`sync` sends the current rows. The reply says whether the projection fits, and it may offer a
fold: a summary to write for a run of rows.

### Request

| field | meaning |
|---|---|
| `session` | The session name. It must be a safe name (see [internals.md](internals.md#the-lineage-sidecar)). |
| `target_tokens` | The window the projection should fit, in tokens. `limit` is read in its place. |
| `rows` | The messages in order. Each is `{"id", "type", "raw"}`. `id` is required. `type` is the role, `user`, `assistant` or `tool`. A row without `type` did not fold in a test run. `raw` is the message as the host holds it. |
| `want_base` | `true` asks for `rows_base` in the reply. |
| `base` | `{"token", "count"}`, from an earlier `rows_base`. It names the rows the daemon kept. Send only the rows after `count`. If the daemon no longer holds them, it answers `resync`. |
| `held` | `{"count", "digest"}`, the prefix the caller believes the daemon holds. Only the rows after it are sent. A wrong count or digest gets a `resync` answer that gives the daemon's own `held`. `held` and `base` cannot both be sent. |
| `fold_token` | A fold token from a commit whose reply was lost. The reply says whether that fold was applied. |
| `augmentation` | An array of `{"kind", "slot", "text"}`. When present it replaces the whole set. `[]` clears it. |
| `prompt_in_view` | `true` says the conversation the summary call sends already shows the rows the fold covers. A fold offered in reply carries `prompt_in_view`. Without it the reply is unchanged. |
| `measured`, `overhead`, `deficit`, `evidence` | The plugin's measurements of the request it dispatched, and the caller's own evidence of overshoot. The daemon keeps them for the next fold decision. The test runs did not exercise them. |

### Reply

| field | meaning |
|---|---|
| `state` | `within` when the projection fits `target_tokens`, otherwise `over`. |
| `terminal` | `{"kind"}`, the state of this turn. `within`: the projection fits. `irreducible`: it does not, and there is nothing left to do. `not_converged`: it does not, and a plan was declined; `certificate.reason` says why. The last two carry a `certificate` with counts. The field is absent when this turn moved something or offers a fold and is still over, and on a `sync` with a `fold_token`. |
| `tokens`, `est_tokens` | The projection's size estimate. Both carry the same number. |
| `target_tokens` | The target the daemon used. |
| `projection` | The entries to send, in order. See below. |
| `projection_digest` | A SHA-256 over the projection entries, as 64 lowercase hex characters. Two projections with the same entries give the same digest. |
| `held` | `{"count", "digest"}`, the rows the daemon now holds. |
| `keep`, `drop` | Every named row is in one of them. `keep`: the rows with a `message` or `section` entry. `drop`: the rows a summary covers, and the rows that are withheld, which only a marker names. |
| `moves` | What this turn did to bring the projection under the target, and the fold it offers. Absent when there is nothing to list. See below. |
| `structural` | The last structural move of this turn, in the form it has in `moves`, with `planned` (the moves listed), `attempts` (the moves tried) and, when the turn stopped at its bound, `exhausted`. |
| `fold` | The fold offered, or `null`. See below. |
| `rewrite` | Present when a row changed under the same id. Its fields are `changed`, `dropped`, `blocks_dropped`, `blocks_kept`, `epoch` and `reproject`, which is `{"messages", "commit_rev", "mode"}`. |
| `rows_base` | `{"token", "count"}`, when `want_base` was sent. |
| `reconciliation` | `{"fold_token", "applied", "commit_rev"}`, when `fold_token` was sent. `applied` is `true`, `false`, or `null` when nothing is known: the daemon keeps the last 64 applied tokens and the last 64 proposals, and this one is older. `stamp_missing` is added, with the reason, when the fold landed but its template and policy stamp could not be written. The daemon keeps trying: the stamp is owed until it is written, on the next sync or when the store is next opened, and no token is needed for that. |
| `views` | How many render views the session has asked the kernel for. |

A projection entry is one of five kinds. Send them in the order of the list.

- `{"kind":"message","id":…}` is the row with that id, unchanged.
- `{"kind":"summary","block":…,"at":…,"covers":[…],"text":…}` is a summary. It replaces the rows in
  `covers` and renders in the leading summary zone ahead of the verbatim rows; `at` is
  earliest-cover provenance metadata, not its render position.
- `{"kind":"section","at":…,"covers":[…],"text":…,"pointers":[…]}` replaces the one row in `covers`, a
  file read of which the conversation already shows some lines. `text` holds the other lines and
  names the rows that show the rest. Each pointer is `{"handle","from","to"}`: a row, and the lines it
  shows. Those rows are elsewhere in the projection.
- `{"kind":"marker","at":…,"covers":[…],"text":…}` says that the rows in `covers` are withheld: they
  are stored, and neither they nor a summary of them is sent. It covers rows, and replaces none.
  It stands in front of `at`: the next row after them that is shown, or the nearest before them
  when there is none.
- `{"kind":"augmentation","slot":…,"text":…}` repeats an entry of the request's `augmentation`. These
  come first, in slot order. They name no row.

`covers` may leave out a row the host gave no id (in a marker it is then an empty string). A row
without an id is in no entry and in neither `keep` nor `drop`; the host sends it as it is.

A move is one of these.

- `{"kind":"fold","span":[first, last]}`: the offered fold. Nothing has changed yet.
- `{"kind":"digest","row":…,"seq":…,"chars":…,"accept":…}`: one row longer than `summary_row_chars` was
  replaced by an excerpt of itself, without a model. It is in the projection as a `summary`. The
  last user message, those before it that no answer followed, and other text in the protected tail
  are never taken. Only a row whose content is tool output is digested: an assistant row with its own
  text beside a tool part is never digested. The digest's cut names the exact number of characters it
  left out and the `fold_expand` call that returns the whole row.
- `{"kind":"omit","id":…,"rows":…,"tokens":…}`: that many rows of one tool exchange, from `id` on, are
  withheld from now on. A `marker` stands for them.
- `{"kind":"decompose","block":…,"parts":…,"accept":…}`: a merged summary over its bound was
  replaced by the summaries it was made from.

All but the first have happened when the reply arrives.

The `fold` object:

| field | meaning |
|---|---|
| `token` | The token to send on `commit` or `abandon`. |
| `sources` | The ids of the rows the summary covers, in order. |
| `span` | `[first, last]` of `sources`. |
| `bound_tokens` | The most a summary may be. A longer answer is refused with `over_bound`. For a merge that writes its own rules and file list, it is the room left for the index, the bound less the tokens of those two parts. |
| `summary_target_tokens` | The length the prompt asks the model to write. It is below `bound_tokens`. |
| `output_allowance_tokens` | The cap on what the model may emit. It is `summary_target_tokens` plus a fixed headroom, and never below `fold_output_floor_tokens`. It is not a length to write to. |
| `units` | One entry per checkpoint: `{"sources", "span", "bound_tokens", "summary_target_tokens"}`. A fold without batching has one unit that repeats the whole fold. |
| `prompt` | The instruction to the summariser, with the rows it covers. Each row is cut to `summary_row_chars` characters in the prompt. The stored row is not changed. |
| `prompt_in_view` | Present only when the sync sent `prompt_in_view: true`. The same prompt with each covered row replaced by one pointer line, `(shown above: N characters, starts "…", ends "…")`, which gives the row's size and its first and last 80 characters. A row no longer than its pointer is quoted as it is. A rollup's child summary is named `(shown above as blk:<n>: …)`. One sentence before the first pointer says the rows named below are in the conversation above, so only those rows are summarised. The size and digest decisions are made on `prompt`. A standing fold offers this field to any sync that asks for it, also when the first offer had none. |

A fold is offered only when the gate is open. The gate is reported by `status`.

`trigger` says what made the fold due: `pressure`, or `economic` when the eligible history reached
`fold_range_tokens` while the projection was under the pressure band.

### Standing proposals

A fold stands until it ends. While it stands it can be committed, and rows that arrive do not
replace it. A later `sync` that offers a fold offers this one: the same token, the same `sources`
and the same prompt. Two kinds of `sync` leave it standing and offer nothing: one whose request is
no longer over the band that made a `pressure` fold due, and one that carries a `fold_token`.

A fold ends in one of these ways.

- Its lease runs out. The lease is 180 seconds from the offer. In a test, a sync at 0 seconds and
  again at 0 seconds gave the same token. A sync at 185 seconds gave a new token.
- The plugin abandons it, with `abandon`.
- It is committed, or it is refused.
- The history is rewritten: a row is edited, moved or removed, also one the fold does not cover.
  Rows added at the end are not a rewrite, with one exception: a tool result whose call is already
  there. The two belong together, so the result changes a group that was complete. The `sync` that brings the rewrite offers another fold,
  with a new token, only if one is due then. A commit with the old token is refused with
  `stale_fold` when another fold stands, and with `no_fold` when none does.
- The request is still over the ceiling after every other structural step, and the last step needs a
  row the fold covers. The reply's `structural.ended_proposal` then gives the token and the reason,
  and a commit with that token is refused with `proposal_ended`. Structural steps leave the fold's
  rows alone while any other step is possible.

A commit builds on the rows that arrived meanwhile. In a test, the rows grew from 14 to 18
while a fold over the first 11 stood. The commit of that fold left rows 12 to 18 after the
summary, so the rows that arrived meanwhile stay as they are.

### Examples

First request, with a window over target. The daemon offers a fold over three rows.

```json
{"drop":[],"est_tokens":1690,"fold":{"bound_tokens":500,"output_allowance_tokens":12000,"prompt":"This is an internal request from the context manager. It is not from the user…","sources":["msg_001","msg_002","msg_003"],"span":["msg_001","msg_003"],"summary_target_tokens":375,"token":"325935…","units":[{"bound_tokens":500,"sources":["msg_001","msg_002","msg_003"],"span":["msg_001","msg_003"],"summary_target_tokens":375}]},"held":{"count":6,"digest":"9e9a189a…"},"keep":["msg_001","msg_002","…"],"moves":[{"kind":"fold","span":["msg_001","msg_003"]}],"ok":true,"projection":[{"id":"msg_001","kind":"message"},{"id":"msg_002","kind":"message"},"…"],"projection_digest":"09033e17…","state":"within","target_tokens":2000,"terminal":{"kind":"within"},"tokens":1690,"verb":"sync","version":2,"views":1}
```

The same rows again. The reply carries the same token.

```json
{"drop":[],"est_tokens":1690,"fold":{"bound_tokens":500,"output_allowance_tokens":12000,"prompt":"This is an internal request from the context manager. It is not from the user…","sources":["msg_001","msg_002","…"],"span":["msg_001","msg_003"],"summary_target_tokens":375,"token":"325935…","units":[{"bound_tokens":500,"sources":["msg_001","msg_002","…"],"span":["msg_001","msg_003"],"summary_target_tokens":375}]},"held":{"count":6,"digest":"9e9a189a…"},"keep":["msg_001","msg_002","…"],"moves":[{"kind":"fold","span":["msg_001","msg_003"]}],"ok":true,"projection":[{"id":"msg_001","kind":"message"},{"id":"msg_002","kind":"message"},"…"],"projection_digest":"09033e17…","state":"within","target_tokens":2000,"terminal":{"kind":"within"},"tokens":1690,"verb":"sync","version":2,"views":1}
```

A sync after a row the fold covers has changed. The reply carries a new token and a `rewrite`.

```json
{"drop":[],"est_tokens":3669,"fold":{"bound_tokens":705,"output_allowance_tokens":12000,"prompt":"This is an internal request from the context manager. It is not from the user…","sources":["msg_001","msg_002","…"],"span":["msg_001","msg_011"],"summary_target_tokens":529,"token":"9fcc531d…","units":[{"bound_tokens":705,"sources":["msg_001","msg_002","…"],"span":["msg_001","msg_011"],"summary_target_tokens":529}]},"held":{"count":14,"digest":"2a03a909…"},"keep":["msg_001","msg_002","…"],"moves":[{"kind":"fold","span":["msg_001","msg_011"]}],"ok":true,"projection":[{"id":"msg_001","kind":"message"},{"id":"msg_002","kind":"message"},"…"],"projection_digest":"06365945…","rewrite":{"blocks_dropped":1,"blocks_kept":0,"changed":1,"dropped":0,"epoch":2,"reproject":{"commit_rev":3,"messages":14,"mode":"committed"}},"state":"over","target_tokens":2000,"tokens":3669,"verb":"sync","version":2,"views":11}
```

A sync that names a prefix the daemon holds, with `want_base`. Only the rows after the prefix are
sent. The reply gives `rows_base` for the next sync.

```json
{"drop":["msg_001","msg_002","…"],"est_tokens":1889,"fold":{"bound_tokens":500,"output_allowance_tokens":12000,"prompt":"This is an internal request from the context manager. It is not from the user…","sources":["msg_004","msg_005","…"],"span":["msg_004","msg_006"],"summary_target_tokens":375,"token":"38d3d781…"},"held":{"count":9,"digest":"22013297…"},"keep":["msg_004","msg_005","…"],"moves":[{"kind":"fold","span":["msg_004","msg_006"]}],"ok":true,"projection":[{"at":"msg_001","block":1,"covers":["msg_001","msg_002","msg_003"],"kind":"summary","text":"A short summary of the first three rows."},{"id":"msg_004","kind":"message"},"…"],"projection_digest":"a3a1adc7…","rows_base":{"count":9,"token":"18d14071…"},"state":"within","target_tokens":2000,"terminal":{"kind":"within"},"tokens":1889,"verb":"sync","version":2,"views":2}
```

A `held` that does not match the daemon's prefix. The daemon answers `resync` and says what it holds.

```json
{"error":{"code":"resync","detail":"the daemon holds 11 rows and this shim names 9; send every row again"},"held":{"count":11,"digest":"ffc1b642…"},"ok":false,"resync":true,"verb":"sync","version":2}
```

A `fold_token` from a commit whose reply was lost. The fold was applied, so `fold` is `null`.

```json
{"drop":["msg_001","msg_002","…"],"est_tokens":2447,"fold":null,"held":{"count":11,"digest":"ffc1b642…"},"keep":["msg_004","msg_005","…"],"ok":true,"projection":[{"at":"msg_001","block":1,"covers":["msg_001","msg_002","msg_003"],"kind":"summary","text":"A short summary of the first three rows."},{"id":"msg_004","kind":"message"},"…"],"projection_digest":"0ba4cd35…","reconciliation":{"applied":true,"commit_rev":1,"fold_token":"0cf90cda…"},"state":"over","target_tokens":2000,"tokens":2447,"verb":"sync","version":2,"views":3}
```

### Errors for sync

| code | when |
|---|---|
| `no_rows` | `rows` is missing. |
| `bad_row` | A row has no `id`. |
| `bad_request` | `held` and `base` are both sent, or a field has the wrong shape. |
| `resync` | `base` names rows the daemon does not keep, or `held` does not match. The reply has `resync: true`, and the caller sends every row again. |
| `recovery`, `io`, `lineage` and other internal codes | The daemon could not read or write its state. The `detail` names the step. |

## commit

`commit` applies the summary for a fold. The summary replaces the rows the fold covers.

### Request

| field | meaning |
|---|---|
| `session` | The session name. |
| `fold` | The token from the `fold` object of the `sync` reply. |
| `summary` | The text that replaces the covered rows. It must not be empty, and it must fit `bound_tokens`. The answer holds a `Constraints:` block with the rules its messages add, change or withdraw, then the index. The daemon writes the `Files read:` section itself: a section the answer holds is removed, and the computed one is stored after the block. In a fold of several `units` the model writes both parts itself, and the sections are stored as written. For a merge, the answer is the index alone: a `Constraints:` block or `Files read:` section it holds is removed, and the stored summary is the daemon's rules and file list followed by the index. |

### Reply

| field | meaning |
|---|---|
| `accept` | `committed` for a new block. |
| `applied` | `true` when this call wrote the fold. `false` when it was already applied. |
| `commit_rev` | The revision the fold was written at. |
| `projection`, `projection_digest`, `keep`, `drop`, `tokens` | The projection after the commit, in the same form as `sync`. |
| `fold` | `null`, because the fold is no longer offered. |
| `reconciliation` | `{"fold_token", "applied", "commit_rev"}`. |
| `unresolved` | `false` in the repeat reply that was seen. |
| `detail` | A sentence, in a repeat reply. |
| `views` | Render views, as in `sync`. |

### Examples

A commit that is accepted.

```json
{"accept":"committed","applied":true,"commit_rev":1,"drop":["msg_001","msg_002","…"],"fold":null,"keep":["msg_004","msg_005","…"],"ok":true,"projection":[{"at":"msg_001","block":1,"covers":["msg_001","msg_002","msg_003"],"kind":"summary","text":"A short summary of the first three rows."},{"id":"msg_004","kind":"message"},"…"],"projection_digest":"20ac7a45…","tokens":1044,"verb":"commit","version":2,"views":2}
```

The same token again, after it applied. Nothing is written. The reply repeats the state.

The repeat is answered the same way when it is the first request after a restart: the store on disk is
attached first. A session with no store on disk is never created by a commit, so an unknown token there is
`no_fold`, and nothing is written.

```json
{"applied":false,"commit_rev":1,"detail":"this fold was already applied; the reply is repeated and nothing was written again","drop":["msg_001","msg_002","…"],"fold":null,"keep":["msg_004","msg_005","…"],"ok":true,"projection":[{"at":"msg_001","block":1,"covers":["msg_001","msg_002","msg_003"],"kind":"summary","text":"A short summary of the first three rows."},{"id":"msg_004","kind":"message"},"…"],"projection_digest":"20ac7a45…","reconciliation":{"applied":true,"commit_rev":1,"fold_token":"325935…"},"tokens":1044,"unresolved":false,"verb":"commit","version":2,"views":2}
```

A commit whose token is not the pending fold, because the rows changed after the offer.

```json
{"code":"stale_fold","detail":"the requested fold is not the pending one","error":{"code":"stale_fold","detail":"the requested fold is not the pending one"},"ok":false,"verb":"commit","version":2}
```

A commit that arrives after a `sync` has moved on, with the rows that arrived meanwhile kept after
the summary. The summary covers the eleven rows of the fold, and the rows 12 to 18 stay as they
were.

```json
{"accept":"committed","applied":true,"commit_rev":5,"drop":["msg_001","msg_002","…"],"fold":null,"keep":["msg_012","msg_013","…"],"ok":true,"projection":[{"at":"msg_001","block":2,"covers":["msg_001","msg_002","msg_003","msg_004","msg_005","msg_006","msg_007","msg_008","msg_009","msg_010","msg_011"],"kind":"summary","text":"Summary of the first rows."},{"id":"msg_012","kind":"message"},"…"],"projection_digest":"779358b3…","tokens":2176,"verb":"commit","version":2,"views":14}
```

### Errors for commit

| code | when |
|---|---|
| `no_fold` | `fold` is missing, or no fold is pending. The detail says which. |
| `no_summary` | `summary` is missing. |
| `empty_summary` | `summary` is empty. The refusal counts against the rows, as below. |
| `over_bound` | The summary is longer than `bound_tokens`. The detail gives both numbers. |
| `stale_fold` | The token is not the pending fold, because the rows changed. |
| `proposal_ended` | A structural step had to take a row this fold covers. The detail gives the reason. |
| `post_commit` | The commit was written at `commit_rev`, and the step after it failed. The detail names the step. See below. |
| `fold_moved` | The pending fold no longer matches the history when it is committed. The daemon drops the proposal. Ask for a new one with `sync`. |
| `session_capacity` | Every resident session holds a pending fold, so the commit cannot open a session and nothing is known about whether its fold was applied. Retry later. |

A refused summary, either empty or over bound, counts against the rows the fold covers. In a
test, an empty answer was followed by a new fold over the same six rows, with a new token. An
over-bound answer to that second fold followed. After those two refusals, the same six rows were
not offered again, and `status` gave the gate `irreducible`.

`post_commit` means the fold is in the journal. In a test the applied-fold record could not be
written, so the commit returned `post_commit` with `commit_rev` 1 in the detail. The plugin
repairs it by asking again with the same token. The repeat is answered from the record, as in
the repeat example above, with `applied: false` and `reconciliation.applied: true`.

```json
{"code":"post_commit","detail":"the commit was accepted at revision 1 and is durable; the step after it failed with code applied_record: the applied-fold record could not be written: cannot replace …","error":{"code":"post_commit","detail":"the commit was accepted at revision 1 and is durable; the step after it failed with code applied_record: the applied-fold record could not be written: cannot replace …"},"ok":false,"verb":"commit","version":2}
```

`duplicate: true` is the kernel's answer when it already holds the same proposal and the daemon
has no record of it. Then `applied` is `false` and nothing is written again. The repeat reply above is what a retry normally gets.

## abandon

`abandon` gives a fold back. The rows it covers are offered again on their own merits.

### Request

| field | meaning |
|---|---|
| `session` | The session name. |
| `fold` | The pending token. |
| `reason` | Optional. `empty` says the summariser returned nothing. The daemon records that against the rows, as a refusal. Any other word, or none, records nothing. |

### Reply

`dropped` is `true` when the token was pending and is now cleared. It is `false` when the token
was not pending. A second abandon of the same token gives `false`.

```json
{"dropped":true,"ok":true,"verb":"abandon","version":2}
```

### Errors for abandon

`no_session` when `session` is missing. `no_fold` when `fold` is missing.

## expand

`expand` returns the text behind a handle. It folds nothing and does not change the history. Like every
verb that opens a session, its first use after a restart can finish what a crash left: an owed stamp or
receipt, or the marker of a rewrite that was complete.

### Handles

- `b<n>` or `blk:<n>` names a block.
- `row:<n>`, a bare sequence number, or `m<n>` names a row.

### Request

| field | meaning |
|---|---|
| `session` | The session name. |
| `handle` | The handle to expand. Required. |
| `depth` | `"full"` returns every row a block covers, not its summary. Each row comes as the daemon's text for it: its text parts joined, and a tool call as its name, input and output. It is not the stored JSON. |
| `page` | The page, counted from 1. Default 1. |
| `max_tokens` | The budget for one page. Default 8000. |
| `start_id`, `end_id` | Row ids that bound the rows of a block. Only a block handle takes them. Both are optional. |

### Reply

`items` holds the entries. A block entry is `{"handle", "kind":"block", "tier", "text"}`. When
the entry is the block itself, `stamp` is added if it has one, and is null when the stamp file cannot be
read. The entries for the blocks a merge took in carry no `stamp`. A row entry is `{"handle", "kind":"row", "text", "tier"}`.
`page` and `pages` count the pages. When nothing is returned, `reason` says why. An unknown block
is not an error. The reason then lists the active blocks, at most 20 of them.

A block handle with no `depth`:

```json
{"items":[{"handle":"b1","kind":"block","stamp":{"block":1,"commit_rev":1,"policy_digest":"2149d050…","template_digest":"a14dea97…","template_version":"v4.2"},"text":"A short summary of the first three rows.","tier":0}],"ok":true,"page":1,"pages":1,"verb":"expand","version":2}
```

A block handle with a row range:

```json
{"items":[{"handle":"row:2","kind":"row","text":"message 2 lorem ipsum dolor sit amet…","tier":null}],"ok":true,"page":1,"pages":1,"verb":"expand","version":2}
```

A block that a later merge took in is answered by the active block that holds its rows now, and
`served` names that block:

```json
{"items":[{"handle":"b1","kind":"block","text":"Summary of the first rows","tier":0},{"handle":"b2","kind":"block","text":"Summary of the next rows","tier":0}],"ok":true,"page":1,"pages":1,"served":"b3","verb":"expand","version":2}
```

A block that is retired, with no active block in its place, has no items. `reason` says so and lists
the active blocks:

```json
{"items":[],"ok":true,"reason":"no longer available: block 1 has been retired; active blocks: b2 (tier 0, m00001–m00011) \"Summary of the first rows\"","verb":"expand","version":2}
```

### Errors for expand

`bad_request` when `handle` is missing. It is also returned when `start_id` or `end_id` is sent
with a row handle, when the start comes after the end, and when an id is not covered by the
block. Its `detail` says which.

```json
{"code":"bad_request","detail":"start_id and end_id select rows of a block: give the block's handle (b<n>) with them, not a row handle","error":{"code":"bad_request","detail":"start_id and end_id select rows of a block: give the block's handle (b<n>) with them, not a row handle"},"ok":false,"verb":"expand","version":2}
```

## search

`search` finds rows by text. It folds nothing and does not change the history. Opening the session can
finish what a crash left, as with `expand`.

### Request

| field | meaning |
|---|---|
| `session` | The session name. |
| `query` | The text to find. Must not be empty. |
| `max_results` | Between 1 and 50. Default 10. |
| `scope` | Absent is the live search. `"behind_summary"` searches only the rows that stand behind an active summary. Any other value is refused. |

### Reply

`matches` holds `{"handle", "row", "excerpt", "tier"}`. A behind-summary search adds `block` to
each match, and its reply carries `scope` and `more`.

```json
{"matches":[{"excerpt":"message 9 lorem ipsum dolor sit amet lorem ipsum dolor sit amet lorem…","handle":"row:9","row":"msg_009","tier":null}],"ok":true,"verb":"search","version":2}
```

```json
{"matches":[{"block":"b2","excerpt":"message 2 lorem ipsum dolor sit amet lorem ipsum dolor sit amet lorem…","handle":"row:2","row":2,"scope":"behind_summary","tier":0}],"more":false,"ok":true,"scope":"behind_summary","verb":"search","version":2}
```

### Errors for search

`bad_request` when `query` is missing or empty, and when `scope` is not a known value.

```json
{"code":"bad_request","detail":"scope \"elsewhere\" is not known: use \"behind_summary\", or leave scope out for the live search","error":{"code":"bad_request","detail":"scope \"elsewhere\" is not known: use \"behind_summary\", or leave scope out for the live search"},"ok":false,"verb":"search","version":2}
```

## status

`status` reads the session's state. It proposes nothing and does not change the history. Opening the
session can finish what a crash left, as with `expand`.

### Reply

| field | meaning |
|---|---|
| `state` | `within` or `over`. |
| `tokens`, `messages` | The projection's size, and the number of rows held. |
| `blocks`, `active_blocks` | The blocks ever made, and the ones still standing. |
| `block_list` | Each active block: `handle` (`b<n>`), `tier`, `title`, `first_id` and `last_id`. |
| `tiers` | Each block: `id`, `tier`, `active`, `children` and `covers`. Retired blocks are included. |
| `commit_rev`, `history_rev`, `epoch` | The last commit's revision, the history's revision, and the epoch. |
| `stamps` | One record per block a commit created: `block`, `commit_rev`, `policy_digest`, `template_digest` and `template_version`. Null when the stamp file cannot be read. |
| `compaction` | The last journal checkpoint, or `null`. |
| `pending_fold` | The standing proposal's token while its lease runs, or `null`. |
| `gate` | The verdict the next `sync` acts on: `open`, `code`, `line` and `trigger`. |
| `open` | The number of sessions this daemon holds. |
| `state_dir`, `lock` | The absolute state directory, and `lock: {path, held}`. |
| `events` | `{path, seq}` for the trace log. `path` is `null` when tracing is off. |

Gate codes: `open`, `within_budget`, `below_economic_range`, `too_few_messages`, `irreducible`,
`plan_unknown`, `no_ceiling`, `ceiling_unknown`, `projection_unknown`, `release_unknown`,
`nudge_declined`, `stalled_summary_gain`, `benefit_below_floor` and `lifetime_below_break_even`.
`too_few_messages` means a run reaches the economic range by mass but holds fewer messages than
`selection.min_covered`. The line says so, and no mass is reported for that run.
`gate.trigger` is `pressure_threshold`, `pressure_caller`, `pressure_seam`, `economic` or `null`.

```json
{"active_blocks":1,"block_list":[{"first_id":"msg_001","handle":"b1","last_id":"msg_003","tier":0,"title":"A short summary of the first three rows"}],"blocks":1,"commit_rev":1,"compaction":null,"epoch":1,"events":{"path":null,"seq":0},"gate":{"code":"within_budget","line":"no fold: 1,044 of 1,500 tokens, under the fold threshold","open":false,"trigger":null},"history_rev":6,"lock":{"held":true,"path":"/tmp/oc2doc-AMKlkK/.lock"},"messages":6,"ok":true,"open":1,"pending_fold":null,"stamps":[{"block":1,"commit_rev":1,"policy_digest":"2149d050…","template_digest":"a14dea97…","template_version":"v4.2"}],"state":"within","state_dir":"/tmp/oc2doc-AMKlkK","tiers":[{"active":true,"children":[],"covers":3,"id":1,"tier":0}],"tokens":1044,"verb":"status","version":2}
```

While a fold stands, `gate` is open and its `line` gives the seconds left on the lease:

```json
{"gate":{"code":"open","line":"fold open: 1,690 tokens is over the 1,500-token fold threshold; a proposal already waits for its answer with 179 s of lease left.","open":true,"trigger":"pressure_threshold"},"pending_fold":"325935…"}
```

### Errors for status

`no_session` when `session` is missing.

## reset

`reset` moves the session's journal aside and starts again from the rows sent. It is the only
verb that retires a journal. The daemon does not reset on its own.

A reset is a new history. Everything derived from the old one is dropped: withheld rows, refusals,
pending and committed proposals, the receipts that name them, stamps, and the caller's
augmentation. The session keeps its name, its window and its policy. A proposal token from
before the reset is refused, and it cannot be reconciled against the new store.

### Request

`session`, and `rows` (optional). Without `rows`, the session starts empty.

### Reply

`messages` is the number of rows written. `stale` is the path the old journal was moved to, named
`<session>.stale-<millis>` in the state directory.

```json
{"messages":3,"ok":true,"stale":"/tmp/oc2doc-AMKlkK/ses_doc.stale-1798123688639","verb":"reset","version":2}
```

## adopt

`adopt` is a read-only report on a session's state directory. It changes nothing. It compares the
ids of the caller's rows with the host ids of the rows that the journal's blocks cover. It compares no
content, so a covered id does not say that the caller's row is the one in the block. It does not read the lineage, so it does
not say whether the store will open: the first request that opens the session checks that.

### Reply

`adoptable`, `journaled` (the number of different host ids the blocks cover, whatever the caller sent), `row_count` (the rows sent),
`unaccounted_rows` and `unaccounted` (the sent ids that no block covers), and `reason`.

With no journal in the state directory, the store is adoptable and empty.

```json
{"adoptable":true,"journaled":0,"ok":true,"reason":"no journal in the state directory: there is nothing to adopt over","row_count":3,"session":"ses_new","unaccounted":["msg_001","msg_002","msg_003"],"unaccounted_rows":3,"verb":"adopt","version":2}
```

A journal that cannot be read is refused with `adopt`.

## Error codes

| code | from | meaning |
|---|---|---|
| `bad_json` | any line | The line is not a JSON object. |
| `version_mismatch` | any request | The version is not 2, or is missing. |
| `no_verb` | any request | The request has no `verb`. |
| `unknown_verb` | any request | The `verb` is not one of the eight. |
| `bad_request` | several | A field is missing or has the wrong shape. The `detail` says which. |
| `no_session` | several | `session` is missing. |
| `no_rows`, `bad_row` | `sync` | `rows` is missing, or a row has no `id`. |
| `resync` | `sync` | The prefix the caller named does not match. Send every row again. |
| `no_fold` | `commit`, `abandon` | No token, or no pending fold. |
| `no_summary`, `empty_summary` | `commit` | No summary, or an empty one. |
| `over_bound` | `commit` | The summary is longer than `bound_tokens`. |
| `stale_fold` | `commit` | The token is not the pending fold. |
| `proposal_ended` | `commit` | A structural step ended this fold. |
| `commit_unresolved` | `commit` | Whether the fold is in the journal is not known. Send a `sync` with its token. |
| `post_commit` | `commit` | The fold was written, and a later step failed. Ask again with the same token. |
| `fold_moved` | `commit` | The pending fold no longer matches the history. |
| `recovery`, `io`, `lineage` and others | any | An internal step failed. The `detail` names it. |

The daemon may send other internal codes. Treat any code this table does not list as a failed
step, and read its `detail`.
