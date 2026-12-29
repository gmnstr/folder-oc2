# Folder Angle Suite — live tier

Permanent paid/milestone harness for the 12-angle Folder Angle Suite. It runs the
pinned **folder**, **bili**, and **control** arms against the frozen suite manifest,
interleaves them per task, enforces hard token/dollar caps (no request cap), captures raw
evidence, emits all 12 angles, and supports blind grading.

The CLI is **dry-run by default**. No provider call or paid request happens without
`--apply`. Fake mode (`--mode fake`) exercises the full orchestration with a
deterministic local adapter and makes **no network calls**.

## Files

- `bin/angle-live.ts` — CLI entry (`run`, `grade`, `angles-check`). `Safety:` header;
  dry-run default; live calls only with `--apply --mode live`.
- `src/manifest.ts` — loads `../spec/manifest.json` (or `--manifest`), frozen prompts,
  scoring sheets, SHA-256 checks, task fixtures/commits, model route and limits.
- `src/schedule.ts` — deterministic round-robin arm alternation within one
  window (folder, bili, control, folder, …; arms pairwise alternate and no arm
  repeats adjacently), minimum/default 3 repeats per task per arm,
  interleaving validation.
- `src/config.ts` — clean per-run HOME/XDG tree, arm-only OpenCode config, permission
  rules, credential injection (never persisted), Phase 1 baseline assertions.
- `src/fixture.ts` — materializes the task fixture repository at the manifest commit.
- `src/live.ts` — spawns `opencode serve` in the clean env, streams SSE, records
  requests/usage/cost, denies unexpected permissions, interrupts at caps, captures
  transcript and raw events.
- `src/fake.ts` — deterministic no-network adapter used by tests/verifier.
- `src/budget.ts` — strict pre-call cap checks and clean stop reporting.
- `src/scoring.ts` — deterministic remembrance / false-recall / quality helpers.
- `src/extension.ts` — per-arm/task Angle 5 extension record (provider vs plugin vs
  estimated input tokens, fold details, delayed summaries, floor, blocked time).
- `src/metrics.ts` — computes all 12 angles per run with `measured` / `unavailable`
  sources; task-quality becomes measured only after blind grade application.
- `src/grading.ts` — blind packet creation, leak scan, encrypted mapping, manual/judge
  score ingestion, unlock only after every packet is scored, apply to metrics/report.
- `src/runner.ts` — orchestration and evidence output.
- `test/verify.ts` — standalone fake-mode verifier (no paid calls, no provider network).
- `pricing.json`, `baseline.json` — route prices and frozen Phase 1 baseline constants.

## Quick start

```bash
# 1. Dry run (default): prints planned interleaved schedule and caps; writes nothing.
bun angle-suite/live/bin/angle-live.ts run \
  --max-tokens 8000000 --max-cost-usd 5

# 2. Fake run: full orchestration, zero network/paid calls.
bun angle-suite/live/bin/angle-live.ts run --apply --out /tmp/work/angle-live/fake-run \
  --mode fake --max-tokens 8000000 --max-cost-usd 5 --seed demo

# 3. Scoped typecheck + fake verifier.
cd angle-suite/live
bun x tsc --noEmit -p tsconfig.json
bun test/verify.ts
```

Missing `--max-tokens` or `--max-cost-usd` fails before any run; `--max-requests` is
refused outright (Phase 4 caps are token + dollar only). `--repeats` below 3
is refused unless `--allow-fewer-repeats` is explicitly passed (warning is printed).

## `run` options

| Option | Meaning |
| --- | --- |
| `--apply --out DIR` | Execute and write evidence to `DIR`. Without `--apply`, dry-run only. |
| `--mode live\|fake` | `live` (paid, default when applying) or `fake` (deterministic local). |
| `--suite-dir DIR` | Suite root (default: two levels above the CLI). |
| `--manifest FILE` | Manifest override (default `spec/manifest.json`). |
| `--prices FILE` | Price sheet override. |
| `--model ROUTE` | Provider/model route. Default from manifest: `minimax/DeepSeek-Flash` (`canonical_route: deepseek/deepseek-v4.1-flash-1214` recorded in meta). |
| `--arms a,b,c` | Default `folder,bili,control`. |
| `--tasks a,b,c` | Default all manifest tasks (`long-coding,long-synthesis,needle`). |
| `--repeats N` | Default 3; minimum 3 unless `--allow-fewer-repeats`. |
| `--seed S` | Deterministic schedule/order and grading packet seed. |
| `--max-requests N` | **Refused**: there is no request cap (Phase 4); token + dollar caps bound spend. |
| `--max-tokens N` | **Required** hard cap (total prompt+completion tokens, incl. summariser), sized to the task window. |
| `--max-cost-usd X` | **Required** hard cost cap, charged at recorded-or-formula cost. |
| `--opencode PATH` | OpenCode 2.5.1 binary (default `/app/dist/opencode-linux-x64/bin/opencode` if present). |
| `--folder-plugin PATH` | Folder plugin directory (default workspace `plugin/`). |
| `--folder-daemon PATH` | `folder-oc2d` binary (default `/tmp/work/angle-runtime/bin/folder-oc2d`). |
| `--folder-settings PATH` | **Refused** in Phase 1 baseline (folder always uses shipped profile `default`; folder-frozen pinned profile `bili`). |
| `--bili-plugin PATH` | Bili plugin directory (default `/tmp/work/angle-runtime/bin/bili-plugin`). |
| `--bili-dist PATH` | Bili native plugin file (alternative to wrapper dir). |
| `--bili-settings PATH` | Override bili compress settings (baseline assertion then fails unless it matches pinned baseline). |
| `--runtime-manifest FILE` | JSON listing runtime artifacts `{role, destination, sha256}` expected check (default `/tmp/work/angle-runtime/local-manifest.json` if present). Live mode fails closed if a listed artifact is missing/hash-mismatched. Matching is by resolved destination. Live mode fails closed unless some manifest entry resolves to the folder-plugin directory (the `folderPackageTree` binding): a `folderPluginTree`/`folderPackageTree` entry there is compared against the full-tree digest, and its absence fails the gate unless `FOLDER_ANGLE_LIVE_ALLOW_UNMANIFESTED=1` is set deliberately. |
| `--credential-source db\|env\|none` | Default `db` reads the local `opencode.db` minimax credential into child env only; `env` uses `MINIMAX_API_KEY`; `none` disables. Never written to artifacts. |
| `--task-timeout-ms N` / `--startup-timeout-ms N` | Per-task / server startup timeouts. |
| `--grader-max-requests N` / `--grader-max-tokens N` | Separate caps for `grade judge`. |

### Phase 1 live baseline invocation

Once the binaries and provider credential are staged (defaults shown; override with
explicit flags if paths differ):

```bash
cd /mnt/vault/workspaces/folder-oc2-angle
bun angle-suite/live/bin/angle-live.ts run \
  --apply --out /tmp/work/angle-live/phase1-baseline \
  --mode live --repeats 3 --seed phase1 \
  --max-tokens 8000000 --max-cost-usd 5 \
  --opencode /app/dist/opencode-linux-x64/bin/opencode \
  --folder-daemon /tmp/work/angle-runtime/bin/folder-oc2d \
  --bili-plugin /tmp/work/angle-runtime/bin/bili-plugin \
  --runtime-manifest /tmp/work/angle-runtime/local-manifest.json
```

Adjust caps upward only deliberately; the run stops cleanly at the first cap hit and
records `stop-report.json` with skipped entries.

## Per-run isolation and evidence

Each scheduled run gets its own fresh tree under `<out>/env/<run_id>/`
(`home/`, `config/`, `data/`, `state/`, `cache/`, `tmp/`, `work/`, `manager-state/`,
`plugin/`, `evidence/`), with `HOME`, `XDG_*`, `TMPDIR` and `OPENCODE_CONFIG`
pointing only there. Generated `opencode.json` contains only:

- singular `provider` entry for the pinned model route (OC 2.5.1 legacy shape migrated
  by config normalize; model `limit.context = task.window_tokens`, `limit.output =
  manifest.model.output_limit`, costs from `pricing.json`),
- the arm plugin (`folder` options with `profile: "default"`, `nativeCompaction: "off"`,
  `handoff: "view"` (`"off"` and pinned `profile: "bili"` for the `folder-frozen` plugin); `bili` compress settings from `baseline.json`; `control` = vanilla),
- `compaction: { auto: false }`,
- `mcp: {}` (no MCP servers/plugins),
- restrictive `permissions`: deny `*` first, then allow only task-needed tools
  (`read`, `glob`, `grep`, `todowrite`, coding `edit`/`shell`, and the manager's own
  tools). Both arm plugins register their tools with `options.permission: "allow"`;
  OpenCode filters tools by that action name, so an explicit allow rule for action
  `allow` is required or every plugin tool is hidden. MCP/test-setup access is never
  granted.

Home, config, state and session directories start empty; global config and other
plugins are never inherited. Fixtures are materialized at the manifest's
`expected_commit` and verified. Fixed prompts/scoring are read verbatim and checked
against manifest SHA-256. Secrets are injected only into process env and redacted
from logs/config evidence (`env.redacted.json`).

Per-run evidence under `<out>/runs/<run_id>/`:
`raw.json` (requests/usage/cost/folds/extension5/config summary), `metrics.json`
(all 12 angles incl. `extension5`), `transcript.json`, `events.redacted.json`
(fake/blocked) or `events.raw.jsonl` (live), `errors.json` when present, and
`server.redacted.log` (live). Run-level outputs: `schedule.json` (deterministic
interleaved order), `meta.json` (pins, model route, caps, runtime artifact hashes,
effective baseline constants, status), `stop-report.json` (completed/capped/skipped/
cap_hit), `ledger.jsonl`, `angles.json`, `metrics.json`, `report.md`.

Both `meta.json` and each run's `raw.json.configSummary.runtime_hashes` record
SHA-256 hashes for the configured `opencode`, `folderPlugin`, `folderDaemon`,
`biliPlugin`, and `biliDist` paths in live and fake modes. A missing configured path
is recorded as `null`; live mode still fails closed on missing or mismatched
artifacts, while fake mode records real hashes of whatever exists (stubs included)
without fabricating values. `folderPlugin` remains the `index.js`/`index.ts` digest
used for existing manifest and baseline comparability. `folderPluginTree` is the
full folder-plugin-directory digest: SHA-256 over sorted UTF-8 lines
`<relative-posix-path>:<per-file-sha256>\n` for every file under the directory
(`null` when the path is not a non-empty directory). A runtime-manifest entry with
`role: "folderPluginTree"` and resolved `destination` equal to the folder-plugin
directory is compared when present; in live mode the package-manifested gate
additionally requires some entry resolving to that directory — absence fails
closed unless `FOLDER_ANGLE_LIVE_ALLOW_UNMANIFESTED=1` is set deliberately.

Bili runs a detached proxy on port `18787` (or `18431`/`18432` fallback) that
self-stops shortly after its parent OpenCode process exits. After each live bili
run the runner waits for those ports to free, and only if still listening stops a
listener it can positively identify from `/proc/<pid>/cmdline` as the pinned bili
`bili/dist/index.js start --host ... --port <port>` (or `opencode-native.js start`)
child; unrelated listeners are never signalled. The wait allows up to 12s for the
proxy's self-stop before warning. Pre-run `bili proxy port(s) already in use` still
fails closed instead of racing another session.

### Baseline constants

`baseline.json` freezes the Phase 1 arm constants. Folder must use the shipped
`profile: "default"` (fold range 20K, keep-tail 8K, target 2K, etc.) and must not
inherit offline fallback settings such as `fold_range_tokens: 60000`. Bili keeps the
pinned `bili-compress.json` protected constants (range 20K, keep-tail 8K, target 2K,
output floor 12K, mass 0.35, detached 1, async) while `foldStartTokens` is
window-proportional at 50% of the task window: 60000 for long-coding/long-synthesis
(120K window) and 40000 for needle (80K window), recorded per task in
`baseline.json` → `bili.per_task`. Each run's config summary and `meta.json`
(`arm_constants`) record the exact effective constants; route/config/baseline
mismatches fail closed.

### Accounting sources

- Bili summariser usage comes from the proxy fold telemetry
  (`bili.fold.telemetry/v1` attempt/outcome JSON lines, including prefixed log
  lines); folder summariser usage comes from manager `plugin-events.jsonl`
  `usage` events with `detail.call == "summary"`. Summariser requests are added to
  `raw.requests` as `kind: "summary"` so total tokens and cost include foreground
  plus summariser, while `tokens.details.foreground` / `summariser_detail` keep the
  split. Recorded cost is used where present; otherwise the price formula is used.
  `cost.details.recordedVsFormulaMismatches` reports any disagreement.
- `fold-reliability` / `folds` count delivered fold events from actual delivery
  logs (`[Compressed ...]` lines and folder fold notices), not idle/synthesized
  hook chatter. Failed/cancelled telemetry outcomes and folder refusals are
  recorded as non-delivered attempts (`delivered: false`), never as delivered.
  Folder attempts are reconciled in event order across `fold_start` notices,
  summary `usage` events and `fold` commit notices: empty summaries
  (`summary-empty`), refusals, answered summaries without a commit
  (`not-committed`) and `fold_start` stretches with no summary (`abandoned`) all
  count as non-delivered attempts, avoiding double counting a usage plus its
  commit notice.
- `recall-retrieval` counts folder retrieval tools (`fold_search`,
  `fold_ledger`, `fold_expand`) and bili retrieval tools (`search_context`,
  `decompress`, including MCP-prefixed names) as attempted/succeeded/calls, while
  excluding `compress`/`acp_status`/`acp_cache`/`bash` and other non-retrieval
  calls. Time is reported only when raw tool latency exists; otherwise
  `timeMs` is `null` with `timeAvailable: false` (no fabricated 0).
- `extension5.config` maps recorded effective constants from
  `configSummary.effectiveConstants` for both arms; unpopulated diagnostics
  (plugin estimate, daemon chars/4, notice-wall/floor evidence) are reported in
  `extension5.diagnostics` and the report's `Diagnostic coverage` section as
  unavailable, so notice/wall inference stays unverified rather than invented.
  Peak context/growth are derived only from recorded provider request usage.

## Angles

`angles.json` / `metrics.json` / `report.md` always contain all 12 angles, per run
and aggregated:

1. `latency` — wall per completed task; turn p50/p95; provider vs local time; fold-blocked time buckets.
2. `tokens` — uncached input, cached input, cache write, output, reasoning; foreground vs summariser; total.
3. `steps` — turns, tool calls, re-reads/duplicates, messages.
4. `cost` — at actual route prices (recorded provider cost when present, otherwise formula from usage); flags incomplete prices (e.g. unknown cache-write price).
5. `context-growth` — peak, time over budget, growth vs removal rate, floor.
6. `cache-preservation` — overall hit rate and separately the turn right after a fold.
7. `task-quality` — blind graded; `unavailable` until `grade apply`.
8. `remembrance` — needle exact/partial/wrong/absent per class; constraint survival / decision fidelity in final output.
9. `false-recall` — separately counted never-in-session assertions (correct-absent / false-recall / partial).
10. `fold-reliability` — failures, discards, backlog, delivered exactly once, hard stops.
11. `recall-retrieval` — attempts, successes, calls, time spent retrieving.
12. `wasted-work` — duplicate/repeated reads and wasted tokens/time.

Each angle is marked `measured` or `unavailable` with a reason in the same schema
across arms. `extension5` carries the richer per-arm/task Angle 5 calibration/fold
record (provider input tokens vs plugin estimate vs chars/4, ratios by class,
overflow count, per-fold details, notice/walls/folds per stretch, delayed-summary
in-flight timing/backlog, floor composition, fold-blocked time bucket causes).

## Blind grading

Grading packets are written under `<out>/grading/packets/<opaque_id>/` with
`packet.json`, `prompt.md`, `output.md`, `rubric.md`. Packet ids are deterministic
from `--seed` (or randomized without seed) and opaque. Arm/repeat/order metadata is
stripped from the packet; sanitizer replaces arm-identifying terms and
manager-specific tool names with neutral labels and scans for leak terms. `mapping.json`
contains only encrypted ciphertext + SHA; the mapping key is stored separately outside
packets (`grading/mapping.key`) and is unlocked only after **every** packet has a
validated score in `(0..1)`.

Workflow:

```bash
# create packets + locked mapping
bun angle-suite/live/bin/angle-live.ts grade prepare --out RUN_DIR [--seed S]

# deterministic manual ingestion (JSON array/object of {packet_id, score, ...})
bun angle-suite/live/bin/angle-live.ts grade ingest --out RUN_DIR --scores scores.json \
  --grader-model human-grader --grader-route manual [--grader-requests N --grader-tokens N --grader-cost-usd X]

# or invoke an external judge command per packet (receives PACKET_DIR, PACKET_ID,
# PACKET_JSON, OUTPUT_FILE, PROMPT_FILE, RUBRIC_FILE; prints a JSON score to stdout)
bun angle-suite/live/bin/angle-live.ts grade judge --out RUN_DIR \
  --cmd /path/to/judge --grader-model grader-model --grader-route provider/model \
  [--grader-max-requests N --grader-max-tokens N] [--grader-cost-usd X]

# unlock mapping only when all packets are scored, then apply scores to metrics/report
bun angle-suite/live/bin/angle-live.ts grade unlock --out RUN_DIR
bun angle-suite/live/bin/angle-live.ts grade apply --out RUN_DIR
```

Grader accounting (model, route, pin, requests, tokens, cost, caps) is stored
separately in `grading/scores.json` → `grader_accounting`; judge invocation makes a
separate call path and is bounded by grader caps independent of the run caps.

## Verification in this build slice

No paid/live calls were made. Verification uses only fake mode and dry-run:

```bash
cd /mnt/vault/workspaces/folder-oc2-angle/angle-suite/live
bun x tsc --noEmit -p tsconfig.json
bun test/verify.ts
```

`test/verify.ts` covers: repeats refusal/override, deterministic interleaved A-B-C
rotation, clean per-run config (isolated HOME/XDG, only singular `provider`, arm
plugin, compaction off, no MCP, restricted permissions, task-window context and
manifest output limits, Phase 1 baseline guards), CLI dry-run schedule/caps
and missing-caps rejection, full fake run with raw evidence + 12 angles + token/cost
accounting and >=2 delivered bili folds per task, caps stop report, blind packet opaque ids/no-arm leak/locked mapping/
unlock/apply, judge command separate accounting/caps, cached/uncached/summariser
cost math, and synthetic manager telemetry/folder events covering delivered vs
idle/failed folds, summariser tokens/cost inclusion and reconciliation, and bili
proxy listener cleanup matching.

Live behaviour that cannot be exercised with zero paid requests (real SSE stream,
provider interrupt timing, live folder/bili process cleanup, actual prices/cache
hit rates) remains unverified until Phase 1. Live caps are checked before each
prompt and on every `session.step.ended` usage event; a single in-flight provider
response may complete before the interrupt lands, and the stop report records that
overshoot honestly.
