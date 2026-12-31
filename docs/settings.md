# Policy settings

The daemon's policy is a versioned JSON file. The daemon has no built-in policy: it refuses to
start without `--settings <path>`, and it reads the file once, before it answers a request.
The plugin names the file, checks it, and passes the same absolute path to the daemon, so the
plugin and the daemon always run one policy.

## Profiles

Two profiles ship with the plugin. Pick one with the plugin option `profile`.

| profile | file | use |
|---|---|---|
| `default` | `project/profiles/default.json` | The fold baseline. `detached_folds` is `1`, and the economic-trigger fields are set. |
| `pressure` | `project/settings-v3.json` | The policy the daemon shipped before the fold triggers existed. Only the pressure band folds. |

In the tables below, "default" and "pressure" name the value each profile states. A field is shipped
with the value in the table for the profile named.

## Plugin options

| option | what it does |
|---|---|
| `profile` | The name of a shipped profile, `default` or `pressure`. Absent means `default`. An unknown name is refused, and the error lists the known names. |
| `settingsFile` | The path to a policy file of your own. It is resolved to a real path, and it must be a regular file. |
| `stateDir` | The state directory. It is resolved once, at setup, to an absolute path. The default is `.folder-oc2` under the project directory. |
| `handoff` | Experimental. `"view"`, `"on"` or `"off"`. The default is `"off"`. See below. |
| `waitLimitMs` | The most whole milliseconds a turn waits for a summary. Absent means `8000`. `0` turns the wait limit and the second summary call off. Any other value that is not a whole number of zero or more is refused at setup. See [The wait limit](#the-wait-limit). |
| `waitLimitAnswerTokens` | The answer room, in whole tokens, that a request sent at the wait limit aims for. Absent means `4096`. `0` aims for the `output_floor_tokens` floor only. Any other value that is not a whole number of zero or more is refused at setup. A change takes effect when OpenCode is restarted; no rebuild is needed. See [The wait limit](#the-wait-limit). |

`profile` and `settingsFile` cannot be given together. The plugin refuses both with
`name a settings profile or a settings file, not both`.

If the policy file cannot be read or checked, the plugin logs `managing nothing: <detail>` at
setup and leaves context management off for that session. It does not fall back to another policy.

### Summary requests

A summary request goes through the session. It carries the session's system prompt and tools, then only the fold prompt, which quotes the rows it covers. With `handoff` set to `"view"` or `"on"`, the request can name those rows in the view above it instead (see [handoff](#handoff)). The prompt forbids tool calls in words. An answer without text is asked for once more, and so is one that came with a tool call: the text beside a call is not the summary. OpenCode returns the text alone, so the plugin looks for the call in the provider's response as it passes, and changes nothing in it. The request states an output limit (`fold_output_floor_tokens`). The summary is written at the session's own variant: `session.generate` takes no model, and the host's model hook does not say which request it is asked about. A session at a high reasoning variant therefore gets slower summaries. `detached_folds: 1` keeps a turn that fits from waiting for them.

The plugin falls back to OpenCode's stateless call when the host has no `session.generate` or no generate hook, when it does not show the plugin the response (a provider it does not call over HTTP; the model's later summaries then use the stateless call at once), when the request fails, or when the window has no room for the prompt and the full answer. A failed request does not fall back while another request of the same fold is still running. That call takes only a prompt and a model: it carries no tools, and it runs under the host's own output limit. When the session runs at the `high` variant and the model has a `low` one, this call is written at `low`.

The `usage` event records each summary request: an answer without text and its second request, or a failed request and its fallback, are two events. A request the fold stopped waiting for is recorded as `timeout`, without the tokens it may still use. A duplicate that loses the race is recorded with its own usage when it ends. `duplicate` is true for the second request a fold makes at the wait limit. `variant` is the variant the request was served at. `output_limit` is the limit the request carried, `usage` and `costUsd` are what OpenCode reported. These last three are null for the stateless call. OpenCode adds the cost of summaries that go through the session to the session's total.

### The wait limit

A turn waits for a summary for at most `waitLimitMs` in all, as long as it has a request it can send. The limit covers every wait of one turn together. The first wait of a turn starts the clock, and later waits in that turn use what is left. A later turn does not wait again for a fold whose limit has passed.

When the limit passes, the plugin sends what it can send. It aims for the answer room `waitLimitAnswerTokens` (4,096 by default), capped at the most the model can answer, and never less than `output_floor_tokens`:

- First, the whole request, if it leaves that room.
- Otherwise, a copy with each tool result over 8,000 characters shortened. The newest results the model has already seen are shortened first, until the room is reached. Only results that `fold_expand` can return are shortened. The stored rows do not change.
- If shortening cannot reach the room, the request goes out whole when the floor is met, and otherwise shortened just enough to meet the floor.

With `waitLimitAnswerTokens` at `0`, the plugin aims for the floor only. The shortening at 40,000 characters, oldest first, is the last resort. It is unchanged for every other request.

A turn whose request cannot be made to fit waits on, because that request cannot be sent. A running summary is no reason to refuse the turn.

When the summary call is still running at the limit, the plugin starts one duplicate summary call for that fold. A fold gets at most one duplicate. The duplicate is one more paid summary request, and it is counted in `usage` with `duplicate` set. The first answer with text wins. An answer with no text does not win, so the plugin waits for the other call. The losing call is released at once. If it ends later, its usage is still recorded.

With `waitLimitMs` at `0`, the turn waits for the fold as long as the fold takes, and no duplicate call is made.

The limit adds these events:

- `wait_limit` `{fold, sent, limit_ms, blocked_ms, answer_tokens}`: the fold's token, whether the turn was sent, the limit, the time the turn was blocked, and the answer room the request was sent with (`answer_tokens`, a number, or null when nothing was sent).
- `summary_duplicate` `{fold, after_ms}`: the fold, and the time before the duplicate call started.
- `duplicate` on `usage`: true for the duplicate summary request.

### handoff

`handoff` takes three values. The default is `"off"`. Any other value is refused at setup, and the error names the three.

- `"view"`: the plugin registers the http and generate hooks. A background fold asks for its summary at once when every row it covers is in the view the conversation last sent. Otherwise it asks only after the turn that started it has been sent and has begun its answer, because only then is that turn's view in the provider's cache. The summary request starts with the rows that were sent. When that view shows every row the fold covers, the prompt names those rows and does not quote them again. A row edited since the view was sent gets the full prompt. A blocking fold whose current turn does not fit plans over the view the conversation last received. The conversation does not hold its old view: it switches to a new projection on its next request. When that view leaves no room for the prompt, the request carries only its start, to the end of the covered rows. The turn's unfinished answer is never in the request.
- `"on"`: the same hooks and the same timing for the summary. In addition, after a background fold commits, the conversation keeps its old view for now. New messages are added to that view as they arrive. The next fold's summary request then carries the new view in front of its prompt. When that request has finished, the conversation switches to the new view.
- `"off"`: no handoff hooks are registered, and the requests are what they were before this option existed.

A background fold waits for its turn in `"on"`, and in `"view"` unless its covered rows are in the view last sent. The wait ends at the first of these: the turn's answer begins, the session's next context call, a forced turn that needs the fold, dispose of the plugin, or 30 seconds. The fold's `summariser_timeout_ms` counts from the moment the summary is asked for. A wait for a fold also ends at the wait limit, which is shorter in most turns (see [The wait limit](#the-wait-limit)).

A fold changes the start of the next request, so the provider's prompt cache usually misses once. The handoff makes an attempt to reuse the cache. It is not a guarantee. The handoff is experimental.

With `"on"`, two things are separate. Delivery is the plugin sending the new view in the summary request. Cache reuse is the provider reading that view from its cache. The plugin counts a summary as primed when its request carried the new view, its answer had text, and no fallback answered. That is delivery, not reuse. The plugin cannot confirm reuse itself. The `handoff` event reports the cached tokens OpenCode reports for the summary request. That number is measured, and it can be 0.

With `"on"`, the conversation switches without the warm-up when the old view no longer fits, when the model, agent, system prompt or tools change, when the session forks, when the summary request fails, takes longer than `summariser_timeout_ms`, does not fit the window or falls back to the stateless call, or after 24 requests. While a hold stands, the requests are larger than they would be without the handoff.

The handoff works only for providers that OpenCode calls over HTTP. A session on another route switches at once.

In a paid comparison before v0.1.0, with `"on"` on MiniMax-M3.1-Flash and deepseek-flash, the handoff did not lower the cost. The summary request carried the whole new view uncached, and that cost more than the switch saved. That comparison did not measure `"view"`, so whether `"view"` lowers the cost is not known.

## Validation

The file is version 3, flat, and states every field. A file is refused when:

- `version` is not `3`;
- a field is missing, or an unknown field is present;
- a value has the wrong shape, or a number is not finite;
- a value is below its minimum, for example `keep_recent` or `min_covered` below 2;
- a share is outside its range, or a divisor or cap is zero.

The daemon names the field on stderr and stops. The plugin's loader in `plugin/settings.ts` and
the daemon's loader in `project/src/config.rs` read the same file under the same rules.
`checks/settings.ts` asserts that both accept the shipped files and refuse the same invalid
fixtures.

Shares are decimals in the file, such as `0.45`. The daemon keeps each share as an exact fraction,
so `0.45` is nine twentieths. `--print-settings` prints each share as `{"numerator", "denominator"}`.

## Fields

Each field is in the table once. The value columns give the shipped value in each profile.

| field | default | pressure | decides |
|---|---|---|---|
| `version` | 3 | 3 | The file format. Must be `3`. |
| `leaf_bound_divisor` | 4 | 4 | The share of a window that one leaf fold may spend on the material it replaces. |
| `rollup_bound_divisor` | 3 | 3 | The same share, for a rollup of summaries. |
| `frontier_cap` | 8 | 2 | The number of frontier blocks at which the planner offers a merge. |
| `nudge_growth_tokens` | 8000 | 8000 | The pending mass needed before a nudge is worth making. |
| `min_growth_floor` | 8000 | 8000 | The least growth since the last accepted fold. |
| `min_growth_ratio` | 0.45 | 0.45 | With `min_growth_floor`: the growth needed is `max(min_growth_floor, ceil(min_growth_ratio × nudge_growth_tokens))`. Inside the pressure band the growth gates are bypassed. |
| `tier_nudge_tokens` | `t1` 8000, `t2` 8000, `t3` 20000 | same | The pending mass at a rung that justifies distilling it. `t1`, `t2` and `t3` are the thresholds for rungs 1, 2 and 3. A rung above 3 has none. |
| `max_context_pressure` | 0.45 | 0.75 | Sets the pressure target: this share of the window, less the deductions the plugin makes. A pressure fold starts only when the projection is above three quarters of that target, not at it. Folds continue until the projection is back at or under the target. Example: a 100 000-token window, a share of 0.75 and no deductions give a target of 75 000, and a fold starts above 56 250 tokens; 56 250 itself does not fold. |
| `min_pressure_benefit_tokens` | 5000 | 5000 | The least tokens a fold must release inside the band before a model call is made. |
| `min_pressure_benefit_ratio` | 0.01 | 0.01 | The least benefit is the larger of `min_pressure_benefit_tokens` and this share of the window. |
| `selection` | `keep_recent` 2, `min_covered` 2, `min_release` 0 | `keep_recent` 3, `min_covered` 2, `min_release` 0 | `keep_recent`: the newest slots never proposed. `min_covered`: the fewest rows a span may replace, at least 2. `min_release`: the fewest tokens a span must release, gross. |
| `protected_recent_tokens` | 12000 | 20000 | The tail the planner never proposes, in estimated tokens. |
| `protected_min_rows` | 4 | 4 | The tail the planner never proposes, in rows. |
| `summary_prompt_chars` | 160000 | 120000 | The bound on the summary prompt, in characters. |
| `summary_row_chars` | 40000 | 40000 | The most characters of one row that go into a summary prompt. A longer row is cut in the prompt. The stored row is not changed. |
| `span_target_tokens` | 0 | 0 | The size of one unit when a span is cut. `0` proposes the span as one unit. Above `0`, one summary per unit is asked for in one request. |
| `wide_merge_width` | 1 | 1 | The most neighbouring blocks one merge may consume. `1` is the pair rule. |
| `summary_max_tokens` | 4000 | 4000 | The most a summary may be asked to write, in tokens. |
| `summary_input_share` | 0.75 | 0.75 | The share of the input budget the summary material may take. |
| `summariser_input_tokens` | 200000 | 200000 | The input budget of the summary model. |
| `digest_max_tokens` | 2000 | 2000 | The bound on a row's digest, at four characters a token. See below. |
| `digest_text_chars` | 4000 | 4000 | Not used. The file must state it. |
| `digest_reasoning_chars` | 2000 | 2000 | Not used. The file must state it. |
| `digest_tool_input_chars` | 2000 | 2000 | Not used. The file must state it. |
| `digest_tool_head_chars` | 1200 | 1200 | Not used. The file must state it. |
| `digest_tool_tail_chars` | 600 | 600 | Not used. The file must state it. |
| `max_folds_per_turn` | 4 | 8 | The most folds one turn may land. |
| `turn_work_budget_ms` | 45000 | 90000 | How long one turn may spend choosing folds. |
| `summariser_timeout_ms` | 60000 | 120000 | The plugin's bound on a summary model call. |
| `daemon_request_timeout_ms` | 120000 | 120000 | The plugin's bound on one daemon request. |
| `output_reserve_floor` | 8192 | 8192 | The room a request leaves for the answer. The answer itself may use more: up to the model's own output limit, at most 32,000 tokens, as far as the window has room. |
| `output_floor_tokens` | 1024 | 1024 | The smallest answer the plugin accepts. |
| `admission_margin` | 4096 | 2048 | The margin between an admitted estimate and the window. |
| `estimator_prior_tokens_per_char` | 0.3125 | 0.3125 | The tokens per character the estimate starts from. It holds until three of the provider's own input counts have arrived for a model. The estimate then follows the largest of the last eight counts per byte, and can fall below the prior. A step that fails for a reason that may be its size puts the prior back. |
| `estimator_safety_factor` | 1.05 | 1.05 | The factor applied to the estimate, and to the learned ratio. |
| `overflow_step` | 1.1 | 1.1 | The growth applied to the estimate after an overflow. |
| `max_consecutive_overflows` | 3 | 3 | The overflows tolerated in a row. |
| `shared_guidance` | 0 | 0 | `0` keeps the retrieval guidance in each checkpoint. `1` puts it once per projection. It changes the rendered bytes only. |
| `size_gate` | `"estimate"` | `"estimate"` | `"estimate"` admits a request on the estimate. `"upper_bound"` demands a provable bound. |
| `expand_max_tokens` | 8000 | 8000 | The budget one retrieval expansion may spend. |
| `auto_compression` | 0 | 0 | `1` gives the host the facts it needs to decide whether a ledger can stand in for a span. `0` leaves the proposal unchanged. |
| `detached_folds` | 1 | 0 | `1`: a fold the plugin is offered is started in the background, and the turn does not wait for it. The result lands on a later turn. `0`: the fold is awaited on the turn. The plugin reads this field. |
| `fold_range_tokens` | 20000 | 0 | The mass of eligible history that makes a fold due with no pressure. A row nothing can name, such as a notice without an id, ends a stretch of eligible history, and the rows behind it still count. `0` turns the trigger off, and then only the pressure band starts a fold. |
| `fold_keep_tail_tokens` | 5000 | 0 | The newest mass that a range fold never touches. A pressure fold keeps `protected_recent_tokens` instead. |
| `fold_tail_down` | 0 | 0 | `1`: the kept tail rounds down to whole steps — the newest step is always kept, and older whole steps are kept only while the kept mass stays within `fold_keep_tail_tokens`. `0`: the tail rounds up to the message that first reaches that mass. A zero `fold_keep_tail_tokens` keeps nothing under either rounding. |
| `fold_target_tokens` | 2000 | 0 | The writing target of a fold in the summary prompt, in tokens. Above 0 it is a ceiling on the first ask of every fold: a range fold, a pressure fold and a rollup. A range fold's answer is accepted up to twice this, and never above what the fold replaces. Smaller asks that follow from the acceptance bound or from a refused answer stay smaller. `0` sets no ceiling: the bound and `summary_max_tokens` decide the ask. Required when `fold_range_tokens` is above 0. |
| `fold_output_floor_tokens` | 12000 | 12000 | The smallest output allowance a summary call may carry. The daemon uses it for `output_allowance_tokens`, and the plugin sets that as the output limit of the summary request, never above the model's catalogue limit. See [Summary requests](#summary-requests) for the one case without a limit. |
| `settle_wait` | 0 | 0 | `1`: a turn that fits waits briefly for an already-running background summary to settle when the arriving step is large (see `settle_wait_step_tokens`), then re-syncs against what it wrote instead of dispatching beside it. The wait shares the turn's `waitLimitMs` budget and never runs past it; past the limit the turn proceeds as it would have without the wait. `0`: a fitting turn never waits to settle. The plugin reads this field. |
| `settle_wait_step_tokens` | 6000 | 12000 | The estimated tokens of arriving step at or above which `settle_wait` waits. The arriving step is the trailing run of non-user messages, or the newest message when the array ends with the user. `0`: every arriving step qualifies. |
| `tier_mass_share` | 0.35 | 0 | The least share of the view the summaries of one tier must hold before a range merge. The tier's `tier_nudge_tokens` threshold must be met too. |
| `models` | see below | see below | Per model, keyed `<provider>/<model>`. |

`fold_range_tokens`, `fold_keep_tail_tokens`, `fold_target_tokens` and `tier_mass_share` drive the
trigger that works without pressure, and `fold_tail_down` sets how that trigger rounds its kept
tail. Above the pressure band, the pressure rules decide alone.
Range merges join two neighbours of one tier and stop after the third tier; pressure merges go on.

### models

`models` is a table keyed `<provider>/<model>`. The table must have at least one entry. Each entry has:

- `kind`: `bounded`, `validated` or `unbounded`;
- `framing_bytes`: the bytes the request adds around the rows, per request;
- `derivation`: a non-empty sentence that says where the numbers came from.

The default profile and the pressure profile both name `openai/gpt-5.1` (`unbounded`) and
`anthropic/claude-opus-4-6` (`validated`, 16 framing bytes).

## Tiers

A summary of rows is a block of tier 0. A rollup of two blocks of one tier is one tier higher. The
tier numbers are the ones the kernel stores, and `status` reports them in `tiers`.

## State kept with the policy

The growth baseline is stored in the `.lineage` sidecar as `growth`. It is the projection size
that the last accepted fold left. A restart measures growth from that number. A sidecar written
before the field existed starts with no baseline, and it records one at the next fold. `reset`
retires the baseline with the rest of the session.
