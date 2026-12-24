# Policy settings

The daemon's policy is a versioned JSON file, and there is no compiled fallback: the daemon
refuses to start without `--settings <path>` and reads the file once, before it accepts a
request (N5/O1). The shim resolves that path — the plugin option `settingsFile`, or the
shipped `project/settings-v3.json` — to an absolute real path, fails visibly if it is
missing or is not a regular file, and passes the same path to the daemon, so both sides
always run one policy. The daemon's state directory is likewise resolved once at setup to an
absolute path under the host's project directory (`ctx.directory ?? process.cwd()` plus
`.folder-oc2`), never a bare name the child would resolve against its own working directory.

The file is version 3, flat, and states every field. There are no partial defaults: a policy that leaves a number out is refused rather than
completed from another policy's values, and `version` must be `3`. A missing field, an unknown field, a value of the wrong
shape, a non-finite number, a zero divisor or cap, a share outside `(0, 1]`, and a
`keep_recent` or `min_covered` below 2 all stop the daemon at startup with the field named
on stderr. The plugin logs `managing nothing: <detail>` at setup and leaves context
management off for that session — it never falls back to a policy the operator did not
choose.

Two loaders read the same file: `plugin/settings.ts` for the shim's budget arithmetic and
timeouts, and `project/src/config.rs` for the daemon's folding. `checks/settings.ts`
asserts that they accept and refuse the same documents, and — through the daemon's
`--print-settings` diagnostic — that they hold the same values, shares included.

**What the kernel owns.** These fields feed the kernel's `Settings`: `nudge_growth_tokens`, `min_growth_floor`,
`min_growth_ratio`, `tier_nudge_tokens`, `max_context_pressure`,
`min_pressure_benefit_tokens`, `min_pressure_benefit_ratio` and `selection`. Everything else
in the file is the daemon's own policy: it bounds what the daemon asks a model to write,
when it asks, how long it waits and what it reserves, and no kernel code reads it.

**Shares are decimals in the file, exact fractions in the daemon.** `0.45` is read as the
literal nine twentieths and held as `Ratio { 9, 20 }`, never as a binary float, because the
kernel decides a band boundary by exact comparison and the nearest double is not nine
twentieths. The file may state any decimal; `--print-settings` answers with each share as
`{ "numerator": 9, "denominator": 20 }`, which is the value the daemon actually compares.

The complete document this build ships is `project/settings-v3.json` — every field is
required. Copy it and change the numbers.

| field | decides |
|---|---|
| `leaf_bound_divisor`, `rollup_bound_divisor` | the share of a window a leaf fold, or a rollup of summaries, may spend on the material it replaces |
| `frontier_cap` | how many frontier blocks the projection keeps in view. This is a merge's whole eligibility rule: once that many blocks stand and two adjacent ones share a tier, the next proposal is a rollup of that pair, whatever the summaries and the leaf floor say |
| `max_context_pressure` | the share of the window at which a projection is over budget. The band fires *at* the share, where the shipped ceiling fires strictly over three quarters. The shim states `window × share` as the turn's `target_tokens` (never more than the admission budget), so above the band the daemon keeps being asked to fold — the shipped 0.75 on a 1,048,576 window is a 786,432-token target, and 0.1 is 104,858 |
| `nudge_growth_tokens`, `min_growth_floor`, `min_growth_ratio` | how much the projection must have grown since the last accepted fold before another is worth proposing: the floor is `max(min_growth_floor, ceil(min_growth_ratio × nudge_growth_tokens))` |
| `tier_nudge_tokens` | the pending mass at a rung that justifies distilling it; a merge is eligible on the frontier alone (see below) |
| `min_pressure_benefit_tokens`, `min_pressure_benefit_ratio` | the mass a plan must release inside the band before the model call is spent |
| `selection` | `keep_recent` tail slots never proposed, `min_covered` rows a span must replace, `min_release` gross tokens a span must release |
| `protected_recent_tokens`, `protected_min_rows` | the tail the planner never proposes, counted in estimated tokens and in rows |
| `summary_prompt_chars`, `summary_row_chars`, `summary_max_tokens`, `summary_input_share`, `summariser_input_tokens` | what a summariser is asked to read and write: the rendered prompt's bound, one row's bound, the answer's ask, the share of the input budget the material may take, and the input budget itself. `summary_max_tokens` caps the **ask** — the number the prompt tells the model to write to — while `bound_tokens` remains the number a longer answer is refused at, so the two are not the same number and the gap is headroom: an answer that overshoots its ask by a few percent still lands |
| `span_target_tokens` | the size one work unit aims at when the planner cuts the span it selected. `0` — the shipped value — is the frozen shape: one span, one summariser request, one checkpoint. Positive, the span is cut at deterministic points, derived from the rows alone and never stored, into consecutive units of about this many tokens; a unit runs on to the next turn or lifecycle row before it reaches twice the target, and a row larger than the target is its own unit. One request then asks for one summary per unit — `summary_max_tokens` is split across the units rather than asked once per unit — and the answer commits as one proposal carrying one fold per unit, or nothing at all: a missing, extra, unreadable or oversized section refuses the whole answer, the rows stay as they are, and the same rows are offered once more as a single summary before the session stands down. Units never change what a block stands for: each carries its own `bound_tokens` and its own share of the ask, and `covered`, `served` and expansion read the same either way |
| `wide_merge_width` | the most neighbouring blocks one merge proposal may consume. `1` — the shipped value — is the frozen pair rule run as its own search, not a narrow run of the wider one: the oldest adjacent pair of one tier in row order, two blocks, one rollup retires them, exactly as before this setting existed. Above one, a merge takes a run of up to this many equally-tiered blocks that stand contiguous in the rows and whose summaries together stay inside the rollup bound (`rollup_bound_divisor`) — the number `split_rollup` splits at, so a wider merge is never proposed above the size that would be taken apart again. That search is a different one: lowest tier first, then the oldest run, then the widest run at that run's left edge, so nothing reads a hash map unsorted and two processes over the same history propose the same merge. A refusal is remembered against the covered set and answered in two steps, the same record the pair rule uses: the first refusal offers the same run again at the smaller ask it implies, and the second stands that run down, so the next turn takes it one narrower from the same left edge — the narrower run is a prefix of the refused one, so a refusal never moves the search off that edge. The pair rule has no narrower prefix: its first refusal is the same pair at the smaller ask, its second stands the pair down. A width above one changes fold scheduling and not only merge width: it reinstates the eager merge under a positive `span_target_tokens`, where the cut otherwise keeps a merge to the last resort, so the merge moves ahead of the leaf fold and is taken whenever the frontier is at the cap. The merged block still stands one tier above its children's, so the tier algebra is unchanged. The selection and the bound are pinned by the daemon's tests |
| `digest_max_tokens`, `digest_text_chars`, `digest_reasoning_chars`, `digest_tool_input_chars`, `digest_tool_head_chars`, `digest_tool_tail_chars` | the digest's bound, and how much of each part of a row it may carry |
| `max_folds_per_turn`, `turn_work_budget_ms` | how many folds one turn may land, and how long the daemon may spend choosing them |
| `summariser_timeout_ms`, `daemon_request_timeout_ms` | the shim's bound on the summary model call and on a daemon request. The host has no timeout of its own, so these are the only ones. A fold is written at the cheapest **variant** of the conversation's own model: when the turn runs a `high` variant and the host's catalogue lists a `low` one for that provider and model, the summary is asked at `low` and the conversation keeps `high`. A model with no `low` variant, a reference already below `high`, and a host that cannot list variants all keep the reference they were given — the variant is never invented |
| `output_reserve_floor`, `output_floor_tokens`, `admission_margin` | the room a request leaves for the answer: the reserve floor, the smallest answer the adapter accepts, and the margin between an admitted estimate and the window |
| `estimator_prior_tokens_per_char`, `estimator_safety_factor`, `overflow_step`, `max_consecutive_overflows`, `size_gate` | how a request is measured and admitted: the prior tokens per character, the factor applied to it, the growth per overflow and how many are tolerated, and whether admission demands a provable upper bound or accepts the estimate |
| `expand_max_tokens` | the budget a retrieval expansion may spend |
| `models` | per model, keyed `<provider>/<model>`: `kind` (`bounded`, `validated` or `unbounded`), `framing_bytes` and a written `derivation`. A `bounded` model is refused without one, and the table may not be empty |

Tiers keep the numbers they are stored with: a leaf is tier `0`, and the policy's rungs
start above it — a stored tier `n` is judged at rung `n + 1`, so leaves are judged by `t1`
and a merge of leaves by `t2`. Rungs deeper than the policy names are judged by `t3`; the
stored ids never move.

The growth baseline lives in the `.lineage` sidecar as `growth`: the projection size the
last accepted fold left, written in the same step that records the fold. A restart measures
growth from that number rather than from zero, a sidecar written before the field existed
opens with no baseline and records one at the next fold, and `reset` retires it with the
rest of the session.

