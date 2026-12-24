# Policy settings

The daemon's policy is a versioned JSON file. The daemon has no built-in policy: it refuses to
start without `--settings <path>`, and it reads the file once, before it answers a request.
The plugin names the file, checks it, and passes the same absolute path to the daemon, so the
plugin and the daemon always run one policy.

## Profiles

Two profiles ship with the plugin. Pick one with the plugin option `profile`.

| profile | file | use |
|---|---|---|
| `bili` (default) | `project/profiles/bili.json` | The fold baseline. `detached_folds` is `1`, and the economic-trigger fields are set. Those fields are not read by the fold path yet: see Fields. |
| `pressure` | `project/settings-v3.json` | The policy the daemon shipped before the fold triggers existed. Only the pressure band folds. |

In the tables below, "bili" and "pressure" name the value each profile states. A field is shipped
with the value in the table for the profile named.

## Plugin options

| option | what it does |
|---|---|
| `profile` | The name of a shipped profile, `bili` or `pressure`. Absent means `bili`. An unknown name is refused, and the error lists the known names. |
| `settingsFile` | The path to a policy file of your own. It is resolved to a real path, and it must be a regular file. |
| `stateDir` | The state directory. It is resolved once, at setup, to an absolute path. The default is `.folder-oc2` under the project directory. |
| `handoff` | `"on"` or `"off"`. The default is `"off"`. See below. |

`profile` and `settingsFile` cannot be given together. The plugin refuses both with
`name a settings profile or a settings file, not both`.

If the policy file cannot be read or checked, the plugin logs `managing nothing: <detail>` at
setup and leaves context management off for that session. It does not fall back to another policy.

### handoff

With `handoff: "on"`, the plugin keeps the provider's prompt cache warm after a fold, because a fold makes the next request shorter and the cache misses once. While a hold stands, the plugin keeps sending the old projection, and one background request sends the new projection so the provider caches it; the conversation then switches, and a hold ends after at most 24 requests. The plugin reads only the cached-token count from each response, and it never stores or logs the response body.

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

| field | bili | pressure | decides |
|---|---|---|---|
| `version` | 3 | 3 | The file format. Must be `3`. |
| `leaf_bound_divisor` | 4 | 4 | The share of a window that one leaf fold may spend on the material it replaces. |
| `rollup_bound_divisor` | 3 | 3 | The same share, for a rollup of summaries. |
| `frontier_cap` | 2 | 2 | The number of frontier blocks at which the planner offers a merge. |
| `nudge_growth_tokens` | 8000 | 8000 | The pending mass needed before a nudge is worth making. |
| `min_growth_floor` | 8000 | 8000 | The least growth since the last accepted fold. |
| `min_growth_ratio` | 0.45 | 0.45 | With `min_growth_floor`: the growth needed is `max(min_growth_floor, ceil(min_growth_ratio × nudge_growth_tokens))`. Inside the pressure band the growth gates are bypassed. |
| `tier_nudge_tokens` | `t1` 8000, `t2` 8000, `t3` 20000 | same | The pending mass at a rung that justifies distilling it. `t1`, `t2` and `t3` are the thresholds for rungs 1, 2 and 3. A rung above 3 has none. |
| `max_context_pressure` | 0.75 | 0.75 | The share of the window at which the pressure band starts. The band starts at the share, not above it. |
| `min_pressure_benefit_tokens` | 5000 | 5000 | The least tokens a fold must release inside the band before a model call is made. |
| `min_pressure_benefit_ratio` | 0.01 | 0.01 | The least benefit is the larger of `min_pressure_benefit_tokens` and this share of the window. |
| `selection` | `keep_recent` 3, `min_covered` 2, `min_release` 0 | same | `keep_recent`: the newest slots never proposed. `min_covered`: the fewest rows a span may replace, at least 2. `min_release`: the fewest tokens a span must release, gross. |
| `protected_recent_tokens` | 20000 | 20000 | The tail the planner never proposes, in estimated tokens. |
| `protected_min_rows` | 4 | 4 | The tail the planner never proposes, in rows. |
| `summary_prompt_chars` | 120000 | 120000 | The bound on the summary prompt, in characters. |
| `summary_row_chars` | 40000 | 40000 | The most characters of one row that go into a summary prompt. A longer row is cut in the prompt. The stored row is not changed. |
| `span_target_tokens` | 0 | 0 | The size of one unit when a span is cut. `0` proposes the span as one unit. Above `0`, one summary per unit is asked for in one request. |
| `wide_merge_width` | 1 | 1 | The most neighbouring blocks one merge may consume. `1` is the pair rule. |
| `summary_max_tokens` | 4000 | 4000 | The most a summary may be asked to write, in tokens. |
| `summary_input_share` | 0.75 | 0.75 | The share of the input budget the summary material may take. |
| `summariser_input_tokens` | 200000 | 200000 | The input budget of the summary model. |
| `digest_max_tokens` | 2000 | 2000 | The bound on a row's digest. |
| `digest_text_chars` | 4000 | 4000 | How much of a text part a digest may carry. |
| `digest_reasoning_chars` | 2000 | 2000 | How much of a reasoning part a digest may carry. |
| `digest_tool_input_chars` | 2000 | 2000 | How much of a tool input a digest may carry. |
| `digest_tool_head_chars` | 1200 | 1200 | The start of a tool result a digest may carry. |
| `digest_tool_tail_chars` | 600 | 600 | The end of a tool result a digest may carry. |
| `max_folds_per_turn` | 8 | 8 | The most folds one turn may land. |
| `turn_work_budget_ms` | 90000 | 90000 | How long one turn may spend choosing folds. |
| `summariser_timeout_ms` | 120000 | 120000 | The plugin's bound on a summary model call. |
| `daemon_request_timeout_ms` | 120000 | 120000 | The plugin's bound on one daemon request. |
| `output_reserve_floor` | 8192 | 8192 | The room a request leaves for the answer. |
| `output_floor_tokens` | 1024 | 1024 | The smallest answer the plugin accepts. |
| `admission_margin` | 2048 | 2048 | The margin between an admitted estimate and the window. |
| `estimator_prior_tokens_per_char` | 0.3125 | 0.3125 | The tokens per character the estimate starts from. |
| `estimator_safety_factor` | 1.05 | 1.05 | The factor applied to the estimate. |
| `overflow_step` | 1.1 | 1.1 | The growth applied to the estimate after an overflow. |
| `max_consecutive_overflows` | 3 | 3 | The overflows tolerated in a row. |
| `shared_guidance` | 0 | 0 | `0` keeps the retrieval guidance in each checkpoint. `1` puts it once per projection. It changes the rendered bytes only. |
| `size_gate` | `"estimate"` | `"estimate"` | `"estimate"` admits a request on the estimate. `"upper_bound"` demands a provable bound. |
| `expand_max_tokens` | 8000 | 8000 | The budget one retrieval expansion may spend. |
| `auto_compression` | 0 | 0 | `1` gives the host the facts it needs to decide whether a ledger can stand in for a span. `0` leaves the proposal unchanged. |
| `detached_folds` | 1 | 0 | `1`: a fold the plugin is offered is started in the background, and the turn does not wait for it. The result lands on a later turn. `0`: the fold is awaited on the turn. The plugin reads this field. |
| `fold_range_tokens` | 20000 | 0 | The mass of eligible history that makes a fold due with no pressure. `0` turns the trigger off. **Not read by the fold path in this tree**: see below. |
| `fold_keep_tail_tokens` | 8000 | 0 | The newest mass that a range fold never touches. **Not read by the fold path in this tree.** |
| `fold_target_tokens` | 2000 | 0 | The writing target in the summary prompt, in tokens. `0` keeps the share rule. **Not read by the fold path in this tree.** |
| `fold_output_floor_tokens` | 12000 | 12000 | The smallest output allowance a summary call may carry. The daemon uses it for `output_allowance_tokens`. |
| `tier_mass_share` | 0.35 | 0 | The least share of the view the summaries of one tier must hold before a merge. **Not read by the fold path in this tree.** |
| `models` | see below | see below | Per model, keyed `<provider>/<model>`. |

The fields marked "not read by the fold path in this tree" are checked when the file loads and
shown by `--print-settings`. The economic planner in the kernel (`crates/folder-core`, file
`src/economic.rs`) takes `fold_range_tokens` and `fold_keep_tail_tokens`, and the tier rule in
`src/selection.rs` takes `tier_mass_share`. The daemon does not call them in this tree, so these
four values have no effect yet. `fold_target_tokens` is loaded and is not read by the prompt.

### models

`models` is a table keyed `<provider>/<model>`. The table must have at least one entry. Each entry has:

- `kind`: `bounded`, `validated` or `unbounded`;
- `framing_bytes`: the bytes the request adds around the rows, per request;
- `derivation`: a non-empty sentence that says where the numbers came from.

The bili profile and the pressure profile both name `openai/gpt-5.1` (`unbounded`) and
`anthropic/claude-opus-4-6` (`validated`, 16 framing bytes).

## Tiers

A summary of rows is a block of tier 0. A rollup of two blocks of one tier is one tier higher. The
tier numbers are the ones the kernel stores, and `status` reports them in `tiers`.

## State kept with the policy

The growth baseline is stored in the `.lineage` sidecar as `growth`. It is the projection size
that the last accepted fold left. A restart measures growth from that number. A sidecar written
before the field existed starts with no baseline, and it records one at the next fold. `reset`
retires the baseline with the rest of the session.
