# Folder Angle Suite — Offline Tier

Deterministic offline measurements for the 12 Folder Angle Suite angles across
three arms (`folder`, `bili`, `control`) and three tasks (`long-coding`,
`long-synthesis`, `needle`). No paid or live provider calls are made.

## Run

```sh
# Dry-run/plan (default: no --out, nothing written)
bun run angle-suite/bin/offline.ts --mode replay

# Deterministic replay (offline proxy records; runnable in seconds)
bun run angle-suite/bin/offline.ts --mode replay --out /tmp/work/angle-run

# Scripted mode against real pinned OpenCode + arm artifacts, local stub provider
bun run angle-suite/bin/offline.ts --mode scripted --out /tmp/work/angle-scripted \
  --opencode /app/dist/opencode-linux-x64/bin/opencode \
  --folder-daemon /tmp/work/angle-runtime/bin/folder-oc2d \
  --folder-plugin /tmp/work/angle-runtime/bin/folder-plugin \
  --bili-dist /tmp/work/angle-runtime/bin/bili-plugin

# Custom permitted scratch root (--out, run dirs and fixture temp dirs must
# stay strictly beneath it; default is /tmp/work; empty/relative// rejected)
bun run angle-suite/bin/offline.ts --mode replay \
  --scratch-root /home/gemini/angle-standin --out /home/gemini/angle-standin/angle-run

# Subset
bun run angle-suite/bin/offline.ts --mode replay --arms folder,control \
  --tasks needle --out /tmp/work/angle-subset

# Tests and typecheck
bun run angle-suite/test/run.ts
/mnt/vault/workspaces/acceptd/node_modules/typescript/bin/tsc --noEmit -p angle-suite/tsconfig.json
```

CLI options: `--out <dir>` (required to write), `--arms all|folder,bili,control`,
`--tasks all|id,id`, `--mode scripted|replay` (default `replay`),
`--opencode`, `--folder-daemon`, `--folder-plugin`, `--bili-plugin` /
`--bili-dist`, `--prices <json>`, `--seed <seed>`,
`--scratch-root <abs-dir>` (default `/tmp/work`; CLI-only, must be absolute,
non-root, and not empty/relative), `--dry-run|--plan`, `--no-extra-cases`,
`--timeout-ms`, `--summary-ms`, `--step-ms`. Dry-run without `--out` writes
nothing. With `--out`, the directory must be strictly beneath the scratch root
and is created only for execute runs; scripted fixture temp dirs follow the
same root. When the scratch root is not `/tmp/work`, scripted fixtures are
materialized locally from `fixtures/<task>` with the pinned git commit validated
against the manifest (the builder at `fixtures/build.ts` remains `/tmp/work`-only).

Artifact paths also come from env vars: `ANGLE_OPENCODE_BIN`,
`ANGLE_FOLDER_DAEMON`, `ANGLE_FOLDER_PLUGIN`, `ANGLE_BILI_PLUGIN` or
`ANGLE_BILI_DIST`. An explicitly supplied path that does not exist is reported
as `unavailable`/`blocked`; it is never replaced by a stub. Default discovery
checks the staged runtime dir `/tmp/work/angle-runtime/bin` and the pinned
`/app/dist/opencode-linux-x64/bin/opencode` before manifest/workspace paths.
Per-run clean config/state is generated under the run's `XDG_CONFIG_HOME` /
`XDG_STATE_HOME`; scripted runs refuse to start bili if its fixed proxy ports
(`18787`/`18431`/`18432`) are already in use and kill any detached proxy left
after the run.

## Inputs

- `spec/manifest.json` — pins, model, tasks, prompts/scoring sha256, arms paths.
  Loaded when present; otherwise `scenarios/fallback.json` provides fallback
  task/scoring definitions (warnings/errors are recorded in `metrics.json`).
- `tasks/<task>/prompt.md`, `scoring/<task>.json`, `scoring/needle-facts.json`
  — read when present. `scenarios/*.json` hold fallback definitions.
- `scenarios/prices.json` — proxy prices used for offline cost, explicitly not
  billed truth.
- `--prices` overrides the proxy price sheet and is logged in meta.

## Outputs (under `--out`)

- `plan.json` — deterministic plan (arms, tasks, interleaving, discovery,
  readiness, blockers, mode, seed).
- `raw/<task>/<arm>/raw.json` plus JSONL extracts (`requests.jsonl`,
  `folds.jsonl`, `tool-calls.jsonl`, `manager-events.jsonl`) and `run.log`.
- `metrics.json` — schema `angle-suite.metrics.v1`: all 12 angles per
  task/arm with values and `source` (`measured`, `offline-proxy`, `unavailable`),
  delta table (`folder` vs `control`, `bili` vs `control`, `folder` vs `bili`),
  aggregate across tasks, hash of the canonical document excluding `hash`.
  Deterministic across reruns for replay (no timestamps/temp paths in hashed
  fields).
- `report.md` — delta/status table, context growth curves, fold accounting,
  diagnostics.
- `cases.json` — auxiliary Angle 5 cases (`window-200k`, `window-1m` for each
  task, plus `notice-interleaved` for `long-synthesis` with notice rows and
  `unnamed_barrier`/`release_floor` walls).
- `fact-classes.json` — Angle 8 five-class fact definition copied from
  `scenarios/fact-classes.json` when present.

## What is measured vs proxy

- **Replay mode** (`--mode replay`): all records are synthetic deterministic
  tapes derived from the seed and task config (`source: "offline-proxy"`).
  Covers growth curves, estimator accuracy, cache-changed bytes (normalized
  body diff independent of `cache_control`), fold accounting
  (attempted/delivered/discarded/backlog/exactly-once/hard-stops), retrieval
  calls/time, wasted work, context growth peak/over-budget/removal/floor,
  tokens cached/uncached incl. summariser, steps, deterministic task quality,
  needle facts exact/partial/wrong/absent, false-recall probes, and Angle 5
  deterministic cases (`fast-growth-backlog-drain`, `slow-summary-recovery`,
  `notice-interleaved`, `window-200k`, `window-1m`; `notice-interleaved` uses
  the declared `notice`/`wall`/`run_mass` model and `unnamed_barrier` +
  `release_floor` manager events). Replay does not exercise real binaries.
- **Scripted mode** (`--mode scripted`): runs pinned OpenCode and supplied arm
  artifacts in a clean per-run `HOME`/`XDG`/config/state/session with native
  compaction off, denied built-in tools and no MCP servers, against a
  localhost-only Anthropic-SSE stub provider with deterministic scripted
  responses (no provider network). Request counts/latencies/folds/manager
  events from the actual binaries are `measured`; token counts use the local
  deterministic `offline-char4-v1` proxy tokenizer (UTF-8 bytes / 4), and
  cost/quality/needle grading are `offline-proxy`. Missing artifacts produce
  `unavailable`/`blocked` evidence with an explicit reason, never synthetic
  manager measurements.
- Arm order is interleaved per task (Latin-square rotation) and recorded in
  `plan.json`/`metrics.json`.
- Scripted mode materializes each frozen task fixture with
  `fixtures/build.ts --apply` into a fresh run directory, validates its commit
  against the manifest (`expected_commit` / `fixtures.expected_commits`),
  writes a sorted payload file, and sends the frozen `prompt.md` text plus
  `ctx_fetch` fixture slices sized so the whole payload is consumed. Raw `env`
  records fixture commit/payload hashes, prompt source/sha256, and effective
  constants.
- Baseline constants are fail-closed and recorded per task in
  `metrics.json` meta (`effective_constants_by_task`) and raw `env`. Folder
  uses the pinned strict v3 profile (`fold_range_tokens: 20000`,
  `fold_keep_tail_tokens: 8000`, `fold_target_tokens: 2000`, etc.). Bili
  keeps protected constants (`foldRangeTokens: 20000`,
  `foldKeepTailTokens: 8000`, `foldSummaryTokens: 2000`, floor 12000,
  `tierMassShare: {t2: 0.35}`, detached 1, async) and sets
  `foldStartTokens` to 50% of the task window (60000/60000/40000), plus
  `modelContextLimit` equal to the task window. All arms get the task window
  as model context limit and manifest `output_limit` (8000) as output limit.

## Known environment requirements

- Bun 1.3+ (no external npm dependencies; node built-ins only).
- Replay requires no binaries. Scripted requires OpenCode 2.5.1 (or `--opencode`),
  and for folder: `folder-oc2d` + folder plugin; for bili: pinned bili plugin
  directory/file (`--bili-dist`). Control only needs OpenCode.
- Bili requires real Node >=20: scripted mode sets `BILLION_CONTEXT_NODE` (and
  prepends its bin dir to `PATH`) to `/mnt/vault/workspaces/.toolchains/node-v22.23.1-linux-x64/bin/node`
  unless `ANGLE_NODE_BIN` overrides it.
- Bili proxy port checks use `ss` or `lsof`; if neither is available bili is
  reported `blocked` rather than risking a port collision. After each bili run
  the runner kills only detached proxies whose command line matches
  `bili/dist/index.js start` (started during that run) plus listeners on the
  fixed ports, and records the cleanup PIDs and remaining probes in raw data.
- Python is not used; scripts are TypeScript on Bun.
