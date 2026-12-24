# Bili to Folder Migration Map

Date: 2026-12-24
Scope: Read-only mapping of what to bring from bili (`gmnstr/billion-context`) into `folder` (`gmnstr/folder` and `gmnstr/folder-oc2`), where each item lands, and how.
Constraint: No code changes, no merges, no deploys, no paid calls, no live config edits.

Verified heads at audit time:
- `workspaces/billion-context`: `2026-11-18_affinity-shipping` at `4b3648318` (Merge PR #89); branch-only handoff work on `2026-12-21_fold-prefix-handoff` (`feba5fe74`, `9fff7c3ec`, `1d2566351`, `673aca6a0`); vendored `pi-subagents` v0.2.2 (`d19481e`).
- `workspaces/folder` (`folder-core`): `main` at `81b2902` (one commit past post-rename `feb6736`).
- `workspaces/folder-oc2`: `master` at `3668368` (one commit past `49338b5`; includes `b64313b`).

## Executive conclusion

Folder already has a stronger transactional kernel than bili, including monotonic non-wrapping message IDs, durable provenance, atomic apply, at-most-once idempotency, tier rollups, and one-level recall. What folder lacks to finish is not another rewrite of those primitives, but five targeted transfers from bili: (1) append-safe detached async folding with economic threshold planning, (2) the v4 fold prompt contract (2K index target, marked Constraints section, instruction-leak filter, and tool-prohibition invariant), (3) 2026-12-22 compression ergonomics (semantic block titles, honest fold-gate status, and range restore), (4) explicit policy separation for the 20K/8K/2K/12K working baseline, and (5) prefix-stability and staged handoff only once an adapter owns the final serialized request bytes.

Almost no TypeScript code from bili should be ported verbatim. Carry the contracts, prompt templates, echo-filter rules, and adversarial test fixtures; implement the runtime pieces in Rust in `folder-core` and `folder-oc2/project`, and leave bili's proxy/launcher/OC1/pi glue behind.

Three major ground-truth corrections to `folder/IDEAS.md` (2026-12-21):
- Fold prompts moved past v2 to v3 (PR #86, marked Constraints) and v4 (PR #89, fixing 8/35 v3 blocks that recorded bili's own tool ban as a user rule).
- Cache-transparent delivery / stacked handoff (`feba5fe74`, `9fff7c3ec`) is still branch-only on `2026-12-21_fold-prefix-handoff`, not merged to `2026-11-18_affinity-shipping`, and OC2's current stateless `Generate.text` shim cannot execute it.
- Adopting upstream bili's `MESSAGE-IDENTITY.md` blindly would reintroduce bili P1 issue #69 (content-hash plus occurrence-number ID reuse) that `folder-core` already prevents by construction.

---

## Candidate-by-candidate migration map

### 1. Async threshold folding (lifecycle, validation, atomic apply, non-blocking delivery, canary findings)

- Source: `THRESHOLD_FOLDING_SPEC.md` (updated 2026-12-20), `src/fold-planner.ts`, `src/trusted-fold-apply.ts`, PR #24 (`37f5ca6cf`), PR #26 (`9037c9c29`), PR #31 (`8d587e616`), `system/Meta/reports/2026-12-20-bili-phase1-async-folding-campaign-summary/REPORT.md`. Status: merged and live on `2026-11-18_affinity-shipping` (Phase 1 canary Run 3 on `9037c9c29` paused promotion due to +52.9% post-delivery uncached tokens and +33.6% p50 upstream latency; PR #31 lookahead verified offline only; issue #29 forced-recovery discard still open).
- What it is: Pure economic range selection (`foldRangeTokens` + `foldKeepTailTokens`, tool-call pair safety, forced recovery) paired with an `Idle -> Running -> Ready -> Awaiting receipt -> Applied` single-flight lifecycle that never blocks foreground turns.
- Folder today: partial / in conflict.
  - `folder-core` already has atomic apply (`Kernel::accept`, `src/kernel.rs:1235-1289`), at-most-once idempotency (`state.applied`, `src/kernel.rs:1299-1306`), protected-hole contiguity (`check_range_coverage`, `src/kernel/fold.rs:509-529`), and indivisible `GroupId` checks (`src/kernel/fold.rs:306-331`).
  - Conflict: `History::append` (`src/history.rs:106-114`) advances `HistoryRev`, and both `Kernel::check_fences` (`src/kernel.rs:1294-1318`) and `Selection::staleness` (`src/selection.rs:265-282`) reject any `HistoryRev` advance (`Fault::StaleHistory` / `SelectionStaleness::HistoryMoved`), blocking append-safe async commit.
  - `folder-core` lacks token-based `keep_recent` (slot-only in `src/settings.rs:15-17`), forced recovery (`src/settings.rs:64-68`), reasoning-group boundaries, and a canonical fold ID distinct from attempt tokens (`Proposal` has one `ProposalId`, `src/kernel.rs:313-321`).
  - `folder-oc2` daemon already has `Pending`, 16-byte nonce tokens, `FOLD_LEASE = 180s`, `commit`/`abandon`, and commit-time gain measurement (`b64313b`, `project/src/main.rs:6558,6659`), plus a pressure trigger at `3/4 * limit` (`main.rs:2496-2498`) and break-even `lifetime_decline` (`main.rs:6036`). However, `plugin/index.ts:1952,2032` still blocks the foreground hook until `withTimeout(summariser_timeout_ms)` fires (`landLateAnswer` only runs after timeout), and a new sync planning a different span replaces a waiting proposal and discards paid work (bili #53, `main.rs:6010-6027`).
- Destination: both (`folder-core` for pure token-mass range selection + append-safe source re-establishment + canonical fold ID; `folder-oc2` for detached non-blocking dispatch, single-flight coalescing, and forced recovery).
- How: rewrite in Rust and share rules and test fixtures only. TypeScript state in `trusted-fold-apply.ts` is tightly coupled to bili's synthetic tool-call round trip; `folder-core` already owns the transactional commit, so only the pure planner rules and state-transition fixtures should cross over.
- Effort: medium-high (1-2 weeks).
- Risk: high if `check_fences` is relaxed globally (must re-establish exact ordered sources on a fresh view rather than weakening staleness checks) or if #53 (standing proposal replacement) is left unresolved.
- Verification gate: Rust unit and property tests covering append during generation, protected holes, duplicate/late replies, crash between commit and ack, forced recovery preempting ready/running work, and zero foreground blocking latency in `folder-oc2` checks.
- Depends on / blocks: depends on Daniel's decision on #53 (preserve standing paid work vs replan); blocks prefix alignment and production rollout of `folder-oc2`.

### 2. Fold prompt v2 / v3 / v4 (marked Constraints section, instruction-leak fix, and tool-prohibition invariant)

- Source:
  - v2 lean index: `d594482bb` (PR #41), `system/Meta/reports/2026-12-21-bili-lean-fold-review/V2-REAL-MODEL-TEST.md` (merged).
  - Tool prohibition + warm-cache retry: `f58a96924` / PR #42 (`caed87aa6`), `system/Meta/reports/2026-12-21-bili-async-fold-tool-prefix-fix` (merged/live).
  - v3 marked Constraints section: `7dd7e6920` / PR #86 (`fd487437f`), `src/server/fold-request.ts:136-156` (merged/live at `54b44e230`).
  - v4 instruction-leak fix + echo filter: `20325f445` / PR #89 (`4b3648318`, refs #88), `src/server/fold-prompt-registry.ts:23`, `src/server/fold-request.ts:183-194`, `src/server/fold-send.ts:512` (merged on branch; verified live on 5 auto-folds in `2026-12-24-bili-fork-test-and-acp-licensing/REPORT.md`).
- What it is: Versioned, SHA-256-digested fold prompt opening with an explicit internal-request notice and a marked `Constraints:` ... `End constraints.` block (`- rule:`, `- allowed:`, `- id:`, `- lifted:`, verbatim user wording + message ref, excluded from length budget), followed by the 2K compact index, tool-call prohibition (keeping `tools` inherited for cache reuse rather than omitting them), and `dropFoldInstructionEchoes()` stripping leaked tool-ban lines.
- Folder today: partial / missing. `folder-oc2` builds `fold_prompt` from `SUMMARY_INSTRUCTIONS` and `ROLLUP_INSTRUCTIONS` (`project/src/main.rs:161-175, 10169-10194`) with target/bound sizing, but has no `Constraints` section, no prompt template version/digest registry, no internal-request framing, no echo filter, no tool prohibition, and no tool-call-present retry. `plugin/index.ts:1981-1986` calls stateless `Generate.text({payload: {prompt, model}})` with no `maxTokens`, finish reason, or tool controls.
- Destination: `folder-oc2` (daemon `fold_prompt` builder + validation + prompt-template registry; `folder-core` remains prompt-agnostic).
- How: port the contract and adapt prompt text + echo-filter regex into Rust. The v4 wording and `dropFoldInstructionEchoes` rule were proven against real `deepseek-flash` failures (v2 lost `"no rm"` in range `r14`; v3 leaked bili's tool ban in 8/35 stored blocks and answered an open request in 1 block).
- Effort: small (1-2 days).
- Risk: low. Must keep writing target (2K), provider output allowance (12K), and accepted bound separate (bili #58), and keep `tools` inherited verbatim whenever a shared-prefix summarizer path is added (R3 `omitTools` and R4 `tool_choice: "none"` collapsed DeepSeek KV cache from 83-88% to 2.8-14.8%).
- Verification gate: Lockstep unit tests pinning v4 template digest, `Constraints:` marker parsing, `dropFoldInstructionEchoes` stripping leaked tool bans (replacing empty section with `- none`), and refusal of tool-call-present replies once tool-bearing summarizer calls exist.
- Depends on / blocks: no hard blocker; immediately ships value in `folder-oc2`.

### 3. Summaries as index into recallable originals (2K target, provenance, canonical fold identity, at-most-once receipt delivery)

- Source: `d594482bb` (2K default), `src/server/fold-prompt-registry.ts`, `src/trusted-fold-apply.ts:253-445`, `THRESHOLD_FOLDING_SPEC.md` §§I, VI, VIII, `system/Meta/reports/2026-12-21-bili-lean-summaries/REPORT.md`. Status: merged/live in bili.
- What it is: Treats every summary as a ~2K lookup index with exact paths/symbols/IDs/refs into durably archived originals, backed by SHA-256 prompt/policy provenance, one canonical fold identity across invalidation/eviction/GC, and at-most-once receipt commit.
- Folder today: already there (for provenance, identity, and receipts) / partial (for 2K target and prompt provenance).
  - `folder-core` already stores durable provenance (`Block`: `id`, `epoch`, `tier`, `summary`, `sources`, `children`, `copied`, `status`, `restored`, `refolds`, `src/kernel.rs:185-208`), canonical `StoreId`/`Incarnation`/`Epoch`/`MsgRef`/`BlockRef` (`src/identity.rs:69-123`), and at-most-once idempotency (`state.applied`, `src/kernel.rs:1299-1306`).
  - `folder-oc2` currently defaults `summary_max_tokens: 4000` (`project/settings-v3.json`) and does not persist prompt template version/digest or effective policy digest on committed blocks.
- Destination: `folder-oc2` (2K writing target policy + prompt/policy digest metadata on commit) and `folder-core` (optional opaque provenance metadata bag on `Block` if kernel-stored).
- How: adapt. Do not touch `folder-core`'s existing provenance or idempotency semantics; add template/policy digest stamping and lower the writing target to 2,000 while keeping the acceptance bound independent.
- Effort: small (1 day).
- Risk: low. Note that bili's offline 2K replay used a deterministic telemetry summarizer (`2026-12-21-bili-lean-fold-review` #36), so real-model retention depends on v4 Constraints + exact recall cues, not the 2K number alone.
- Verification gate: Replay test confirming committed blocks record prompt/policy digest and `fold_expand` resolves cited `mNNNNN` / `row:<seq>` refs back to verbatim originals.
- Depends on / blocks: pairs with Candidate 2 (v4 prompt).

### 4. Cache-transparent delivery and prefix-stability guard / handoff

- Source:
  - Stacked handoff: `2026-12-21_fold-prefix-handoff` (`feba5fe74`, `9fff7c3ec` 24-request hold cap, `1d2566351`, `673aca6a0`), `system/Meta/reports/2026-12-20-bili-async-prefix/REPORT.md`, `system/Meta/reports/2026-12-21-bili-handoff-live-replay/REPORT.md`. Status: branch-only (not merged to `2026-11-18_affinity-shipping`). Offline excess dropped 24,327 B -> 2 B; live DeepSeek switch-turn hit rose 28.2% -> 87.8% (+59.6 pp), at +83% offline foreground message bytes during hold.
  - Prefix-stability guard: `system/Meta/reports/2026-12-21-oc2-prefix-stability-plugin/SPEC.md` (v2). Status: spec-only (no code landed).
- What it is: Two coupled cache mechanisms: (a) staged delivery where fold A commits while foreground still renders originals until the next due background fold B primes the compact prefix (`onPrefill()`, capped at 24 foreground requests, no warming call); (b) an egress prefix-stability guard maintaining a per-session prefix epoch, restoring only plugin-attributed mutations and re-anchoring on legitimate resets (`revert`, `fork`, `model_switch`, `agent_switch`, `native_compaction`).
- Folder today: missing.
  - `folder-core` is purely projection-agnostic; `Epoch` is for history rewrites, not prompt-cache epochs.
  - `folder-oc2` computes `projection_digest` (`project/src/projection_digest.rs`, tag `acp-oc2/projection-digest/1`) in `report()` (`main.rs:4827`), but never compares it and `plugin/` never reads it. `proto.rs` caches daemon-side hashing only.
  - Critical OC2 shim limitation (`plugin/index.ts:3644-3661, 1981-1986`): the OC2 context hook never sees final serialized provider request bytes, provider cache-hit usage, or shared-prefix summarizer calls (`Generate.text` sends `{prompt, model}` only). Staged handoff cannot work through the current OC2 shim.
- Destination: `folder-oc2` (future egress/proxy adapter or OC2 final-request hook; NOT `folder-core`).
- How: port the contract (SPEC v2 + 24-request hold cap + stale-ticket invalidation + no-tool-omission invariant) only when an adapter owns the final serialized request bytes.
- Effort: high (2-3 weeks including OC2/egress hook integration and live provider verification).
- Risk: high. Anthropic breakpoint-cache reuse across background-to-foreground requests is still unverified live; introducing shared-prefix summarizer calls also re-exposes bili issues #58, #59, and #60 (output budget, ambiguous span markers, cached-input vs generation-control split).
- Verification gate: Deterministic wire-byte tests (stale ticket cannot switch, request 25 switches cold, every view renders each covered source once, unattributed user edit re-anchors instead of reverting) plus live DeepSeek and Anthropic cache-reuse verification.
- Depends on / blocks: depends on async detached folding (Candidate 1) and Daniel's architectural decision on egress/proxy placement vs OC2 core patch A.

### 5. Summary-budget problem (tier 2/3 merge trigger, one-level recall, and search over merged blocks)

- Source: `src/config.ts:619-646`, `src/compress-settings.ts:73-89, 322-335` (`tierNudgeTokens`, `tierMassShare`, commit `c31eb9b12`), `src/preflight.ts:82-92, 1222` (`MAX_TIER_DISTILL_CALLS = 6`), `src/decompress-shared.ts:265-295`. Status: live/configurable in bili (though `d77f7258e` retired the model-decided nudge ladder in favor of threshold folding).
- What it is: Prevents T1 summaries from accumulating unboundedly by gating T2/T3 rollups on both absolute token mass and minimum share of current context (`tierMassShare`), bounded preflight distillation recovery when raw folds cannot close a window gap, one-level recall (`one` vs `full`), and search across merged blocks.
- Folder today: already there (mostly) / partial.
  - `folder-core` already has `tiers.rs` (`SUMMARY=1, ROLLUP=2, ARCHIVE=3`), non-descent and strict-ascent checks, `selection::rollup()` (`src/selection.rs:789-998`), and `retrieval::block` (`Depth::OneTierUp` and `Depth::Full`, `src/retrieval.rs:34-86`). Gap: `settings::TierThresholds` is not wired into `selection::rollup()`, and `discovery::search` (`src/discovery.rs:388-466`) searches `Scope::Visible` or one named `Scope::BehindSummary(BlockId)` at `OneTierUp` — no single-query recursive search across hidden/consumed/archived blocks.
  - `folder-oc2` already has `frontier_cap = 2`, `rollup_bound(limit, rollup_divisor)`, `wide_merge_width`, `adjacent_same_tier` (`main.rs:10224-10306`), one-level `expand` (`depth:"up"` default vs `depth:"full"`, `main.rs:5116-5325`), and `search` over active block summaries + live rows (`main.rs:5329-5373`). Gap: `folder-oc2`'s `search` does not search behind active summaries (folded rows are skipped), and it has no `tierMassShare` gate to prevent premature large-window rollups that bust prefix cache.
- Destination: both (`folder-core` for optional recursive/scoped search behind summaries in `discovery.rs` and wiring `TierThresholds` + mass-share predicate into `selection::rollup`; `folder-oc2` for exposing behind-summary search and `tierMassShare` gating).
- How: adapt onto `folder-core`'s existing `tiers.rs` / `selection.rs` / `discovery.rs` / `retrieval.rs` and `folder-oc2`'s existing `summariser_plan`. Do not re-port bili's `BlockContent` `one`/`full` cache or preflight loop.
- Effort: small-medium (3-5 days).
- Risk: low-medium. Must preserve `folder/docs/roadmap.md` disclosure boundaries (retired/invalidated material must never silently surface as current context) and add the missing mixed-child-plus-direct-message retrieval test noted in `2026-12-22-bili-44-77-vs-acp-rust` (#56/#61).
- Verification gate: Unit tests for `tierMassShare` gating on large windows, mixed child-summary + direct-message `OneTierUp` vs `Full` ordering, and scoped behind-summary search returning exact block/row provenance without mutating state.
- Depends on / blocks: independent of async folding; improves long-session stability.

### 6. Compression ergonomics from 2026-12-22 (block titles, status surface, partial restore, unknown-block handling, overlap refusal)

- Source: `system/Meta/reports/2026-12-22-bili-compression-session-findings-and-agent-ergonomics.md`, PR #87 (`f690a7337`, merge `843e15fa3`), PR #85 (`d1aa43dea`, merge `a25b70691`), `d624ca182`. Status: merged on `2026-11-18_affinity-shipping` (not yet live in the 2026-12-22 report's `54b44e230` run).
- What it is: Five UX fixes discovered in live agent sessions: (a) readable 80-char block titles skipping `Constraints:` headers (`kernel/src/panel/topic.ts:1-54`); (b) honest fold status showing exact gate state (`src/fold-gate.ts`) and automatic-fold receipt attribution; (c) partial/range restore (`startId`/`endId`) with `mNNNNN` ref labels in plugin mode without CCR; (d) unknown-block errors listing active blocks; (e) overlap refusals naming the first usable unfolded run meeting `minCompressRange`.
- Folder today: partial.
  - Unknown-block handling: already there in both `folder-core` (`RefError::UnknownBlock`, `discovery::Error::Unknown`) and `folder-oc2` (`no longer available: <why>`, `main.rs:5116-5325`).
  - Overlap refusal and refold-restored: already there in `folder-core` (`RangeError::OverlapsCommitted`, `resolve_refold` requires `restored == true`, `src/kernel.rs:1994-2029`).
  - Block titles: missing in both `folder-core` (`Block` has no title/label, only positional `b00002`) and `folder-oc2` (`protocol/checkpoint-envelope.txt` has fixed boilerplate only).
  - Status surface: partial in both (`folder-core` `discovery::status` reports `BlockCounts` and `tiers` but no compressible regions or token mass; `folder-oc2` `Session::status` reports counts/tiers/pending/compaction but no explicit manual/auto fold gate status).
  - Partial/range restore: partial (`folder-core` has `Op::Decompose` for splitting and read-only `retrieval::block`; `folder-oc2` `expand` paginates by `expand_max_tokens=8000` over whole rows/blocks, with no `startId`/`endId` slice restore).
- Destination: `folder-oc2` (display-only `blockTitle` extractor in envelope/status, fold-gate status lines, `startId`/`endId` range filtering in `expand`, active-block list on unknown handle) and `folder-core` (optional compressible-region / token-mass summary in `discovery::status`).
- How: port the contract and rewrite the small display/filter helpers in Rust (leave wire prompt bytes unchanged for titles).
- Effort: small (2-3 days).
- Risk: very low.
- Verification gate: Fixture tests for `blockTitle` over v4 `Constraints:` summaries, unknown-block responses listing active handles, range-bounded `expand(handle, start_id, end_id)` returning `mNNNNN` labels without marking the block restored, and honest gate lines matching refusal logic.
- Depends on / blocks: pairs naturally with Candidate 2 (v4 prompt), since v4 puts `Constraints:` at line 1 of every summary.

### 7. Working defaults, kept separate as policy, not core (20K range, 8K tail, 2K summary target, 12K output floor, looser waterlines)

- Source: `src/compress-settings.ts:427-444`, `src/config.ts:247-257, 662-671`, `src/server/fold-request.ts:16-24` (`aeacf1081`), `src/fold-planner.ts:34, 392`, `folder/docs/folding.md`, `2026-12-21-bili-lean-summaries/REPORT.md`, `2026-12-22-bili-compression-session-findings-and-agent-ergonomics.md`. Status: live working config in bili (`foldRangeTokens: 20_000`, `foldKeepTailTokens: 8_000`, `foldSummaryTokens: 2_000`, `foldOutputBudget: max(target+4K, 12_000)`, `foldStartTokens: 500_000`, forced slack `2_000`) vs generic repo defaults (`50_000` / `16_000` / `2_000` / `80_000`) and 40K offline replay cell.
- What it is: Empirical tuning profile that produced 50-75:1 compression and clean 2K summaries in live DeepSeek-Flash runs, explicitly separated from kernel invariants and from bili's 50K/16K generic defaults and Vault-hardcoded `DEFAULT_VERBATIM_PATHS`.
- Folder today: partial / in conflict.
  - `folder-core` `src/settings.rs` intentionally has zero defaults, no parser, and no profile loader (good boundary — keep it that way).
  - `folder-oc2` `project/settings-v3.json` ships `nudge_growth_tokens: 8000`, `protected_recent_tokens: 20000`, `summary_max_tokens: 4000`, `output_floor_tokens: 1024`, `max_context_pressure: 0.75`, `span_target_tokens: 0` — a different cadence from bili's validated 20K/8K/2K/12K working baseline.
- Destination: `folder-oc2` (policy profile JSON / `config.rs` schema, NOT `folder-core`).
- How: adapt as an explicit named policy profile in `folder-oc2` (`config.rs` + `settings-v3.json` or v4 policy file) with exact rational parsing preserved. Keep `verbatim_paths` in config, never hardcoded to Vault paths; keep `foldStartTokens` manual gate separate from automatic economic scheduling; keep 40K/50K looser waterlines as selectable profile variants rather than kernel constants.
- Effort: small (1-2 days).
- Risk: low, provided writing target (2K), output allowance (12K), and acceptance bound stay separate fields and model-budget scaling (bili's `usable / 792_576` DeepSeek-Flash anchor) is made explicit rather than hidden.
- Verification gate: Config schema validation tests refusing unknown keys and verifying exact rational round-trip, plus replay comparison between current `settings-v3.json` and the 20K/8K/2K/12K profile.
- Depends on / blocks: depends on Candidate 1's economic range planner in `folder-core`/`folder-oc2`; blocks live tuning of `folder-oc2`.

### 8. Post-2026-12-21 bili items not covered by `folder/IDEAS.md`

Every commit/report after 2026-12-21 was audited against `folder` and `folder-oc2`:

| Bili item (post-2026-12-21) | Source & status | Folder today | Destination & how | Effort / risk |
|---|---|---|---|---|
| **Tool-prohibition + warm-cache retry** (R5) vs R3/R4 KV collapse | PR #42 (`caed87aa6`, `f58a96924`), `2026-12-21-bili-async-fold-tool-prefix-fix` (merged/live) | Missing in `folder-oc2` (not triggered yet because `Generate.text` sends no tools) | `folder-oc2`: port contract (keep `tools` + `tool_choice` inherited; forbid tools in prompt; 1 immediate retry on tool-call-present) before any shared-prefix summarizer | Small / high cache risk if omitted |
| **Issue #69: reused/renumbered message IDs** + `MESSAGE-IDENTITY.md` hazard | PR #78 (`47e6836f3`: `30905b23c`, `9a5666aac`) (merged) | Already prevented in `folder-core` (`History::push_item` monotonic `MsgId`, `src/history.rs:131-138`) and OC2 (`plugin/index.ts:1267` host IDs) | Spec/tests only: do NOT adopt `MESSAGE-IDENTITY.md` content-hash + occurrence-number IDs without #69 collision/reap invariants | Small / P1 data-loss risk if ignored on a non-OC2 client |
| **Issue #82: generation boundary evidence** (own receipts only) | PR #83 (`54b44e230`, `68423ecd3`) (merged) | N/A in `folder-core` (uses typed `Epoch`/`HistoryRev`, not regex scans of `mNNNNN` in text) | Do not bring code; port negative invariant (never infer ledger reset from arbitrary `mNNNNN` strings in user/tool text) | Trivial / prevents false cache-busting resets |
| **Issue #79: invariant judge compress carrier** | PR #80 (`bc0a13b33`, `14670a734`) (merged) | N/A (`folder` has no external invariant judge) | Spec/tests only: if an external telemetry/audit judge is added, exempt fold-creating call IDs + covered IDs | Trivial / observability only |
| **Issue #88/#89: fold instruction leak + open-request hallucination** | PR #89 (`4b3648318`, `20325f445`) (merged; live-tested 2026-12-24) | Missing in `folder-oc2` | `folder-oc2`: port v4 prompt + `dropFoldInstructionEchoes` (covered in Candidate 2) | Small / low |
| **Triage #44–#77 cross-check (`2026-12-22-bili-44-77-vs-acp-rust`)** | `2026-12-22-bili-44-77-vs-acp-rust/REPORT.md` (audit) | Exposes 4 concrete `folder-oc2` bugs today: `#44` unbounded `rowsBases` leak (`plugin/index.ts:659-687`), `#45` unbounded request queue (`plugin/index.ts:726-762`), `#51` reverse error treating post-commit metadata failure as refusal (`plugin/index.ts:2143`), `#53` standing proposal replaced on replan (`main.rs:6010-6027`), plus `#58/#59/#60` returning with prefix alignment and `#48` missing `Truncated` test | `folder-oc2` + `folder-core` tests: fix `#44`, `#45`, `#51`, `#53` directly in `folder-oc2`; add `#48` and `#56/#61` tests in `folder-core` | Small-medium / prevents production leaks and wasted spend |
| **Upstream governance patterns in `IDEAS.md`** (config lifecycle ledger, deterministic rollout bucketing, foreign compaction interception, shadow storage migration) | `folder/IDEAS.md` (spec-only idea) | Missing (`folder/src/rollout.rs` is a Codex JSONL parser, not rollout bucketing) | `folder-oc2` / repo CI: adopt config lifecycle ledger early; defer shadow storage migration until storage format changes | Small (ledger) / medium (foreign compaction) |
| **Zombie self-heal (#2155), Windows socket/health/launcher fixes (#4380, #4341, #707)** | `db38e09a9`, `2358044be`, `29ad0fc15`, `f04425477` (merged) | N/A | Do not bring (bili Node server / Windows launcher glue) | — |

---

## Explicit four-way separation

### 1. Contracts to inherit

- Threshold-driven economic folding: pure eligible-token-mass selection, pair-safe tool/reasoning boundaries, independent forced-recovery preemption, and single-flight non-blocking async lifecycle (`Idle -> Running -> Ready -> Awaiting receipt -> Applied`).
- Append-safe re-establishment: never weaken `HistoryRev` staleness globally; re-establish exact ordered sources and group evidence against a fresh view and commit atomically once.
- Fold prompt v4 contract: internal-request framing, marked `Constraints:` ... `End constraints.` verbatim section excluded from length target, 2K index target with exact lookup cues, separate writing target / output floor (`max(target + 4K, 12K)`) / acceptance bound, and tool-prohibition + single warm-cache retry whenever tools are inherited.
- Prefix-stability and staged-handoff contract (when an adapter owns final request bytes): per-session prefix epoch, restore only attributed mutations, re-anchor on legitimate resets, keep `tools` inherited verbatim, prime compact prefix via next due background fold (`onPrefill()`), 24-request hold cap, never infer reset from arbitrary `mNNNNN` text (#82).
- Compression ergonomics contract: display-only `blockTitle` skipping `Constraints:`, single fold-gate verdict shared between status and refusals, plugin-mode `startId`/`endId` range restore with `mNNNNN` ref labels, unknown-block responses listing active blocks, and overlap refusals naming the first usable unfolded run.
- Summary-budget governance: gate T2/T3 rollups on both absolute mass and `tierMassShare` so large windows do not thrash prefix cache; expose scoped behind-summary search without leaking retired/invalidated material into visible context.
- Policy-vs-core separation and config lifecycle ledger: keep 20K/8K/2K/12K working baseline, `verbatim_paths`, and model-budget anchors in adapter policy config, never in `folder-core`; register temporary switches with retirement conditions.

### 2. Code worth porting

Very little TypeScript code should be ported; port only narrow, pure logic and fixtures:
- `dropFoldInstructionEchoes` regex and v4 prompt template text + digest registry structure (`src/server/fold-request.ts:136-194`, `src/server/fold-prompt-registry.ts`) -> port directly into `folder-oc2/project/src/`.
- `blockTitle` extraction logic (`kernel/src/panel/topic.ts:1-54`) -> port into `folder-oc2/project/src/` (or a tiny display helper).
- Pure planner test fixtures and adversarial regression suites: `tests/async-fold-verification-matrix.test.ts`, `tests/issue69-reused-message-id.test.ts`, `tests/cache-proof.test.ts`, `tests/fold-request.test.ts` -> translate the scenarios into Rust integration tests in `folder-core` and `folder-oc2/checks`.
- `halvesByCallId` non-adjacent/interleaved tool-pair span logic (`src/fold-planner.ts:183-198`) -> translate into Rust in `folder-oc2/project/src/rows.rs` (or client adapters) when grouping messages for `History::append_grouped`.

### 3. Bili / OpenCode / pi-specific glue to leave behind

- Entire `workspaces/billion-context/pi-subagents/` subtree (v0.2.2, `@earendil-works/pi-*` peer deps, `PI_ACP_FORK_HOST=1` host gate, fleet widget/footer UI, `Symbol.for("acp-delegate.embedded")` singleton).
- Bili's synthetic `compress` tool-call round trip and `v1RuntimeCallId` tuple-matching fallback (`src/trusted-fold-apply.ts`, `opencode-native.ts`) — `folder-oc2` already has a trusted daemon `commit` protocol.
- Bili Node HTTP proxy server, launcher, and Windows process glue (`src/server.ts`, `src/instance.ts`, `src/session-self-heal.ts`, #707, #2155, #4341, #4380).
- Bili's `foldSessionScope` file-only rollout allowlist, `promptPack: "lean"` legacy pack indirection, `DEFAULT_VERBATIM_PATHS` Vault hardcoding, `mergeCompress` global-only bypass hacks, and `BILI_FOLD_START_TOKENS` 500K manual-compress floor inside automatic scheduling.
- Bili's `BlockContent` `one`/`full` duplicate in-memory cache and preflight `MAX_TIER_DISTILL_CALLS` loop — `folder-core` already stores the provenance graph and `folder-oc2` already has `summariser_plan`.
- Bili's `acp_cache` jargon surface (`w`, `r`, `q`, `ΔC₁`, `n*`) and `snapshot-render.ts` `#3756` proxy-only transcript renderer.
- Unmerged dead ends: R3 `omitTools` (`01574c951`) and R4 `tool_choice: "none"` (`98c7185ec`).

### 4. Already in folder — do not redo

- Transactional kernel & durability (`folder-core`): atomic `Kernel::accept` snapshot/rollback (`src/kernel.rs:1235-1289`), file locking (`src/store/file.rs:81-106`), read-only recovery, `StoreId`/`Incarnation`/`Epoch` identity fencing (`src/identity.rs:69-123`), `reconcile` invalidation tombstones (`src/kernel.rs:1542-1628`).
- At-most-once receipt idempotency (`folder-core`): `state.applied` returning `AcceptOutcome::Duplicate` on exact replay and `Fault::TokenReused` on mismatch (`src/kernel.rs:1299-1306`).
- Monotonic non-reused message IDs (`folder-core`): `History::push_item` with checked non-wrapping `MsgId` (`src/history.rs:131-138`), eliminating bili #69 by construction when adapters pass stable host IDs.
- Protected-hole contiguity, overlap refusal, and refold-requires-restored (`folder-core`): `check_range_coverage`, `check_overlap`, `check_span_blocks`, `resolve_refold` (`src/kernel/fold.rs:260-304, 509-529`, `src/kernel.rs:1994-2029`).
- Tier hierarchy, rollups, and one-level recall (`folder-core` + `folder-oc2`): `tiers.rs` (`SUMMARY=1, ROLLUP=2, ARCHIVE=3`), non-descent/strict-ascent, `selection::rollup()`, `retrieval::block` (`OneTierUp`/`Full`), `folder-oc2` `frontier_cap`/`rollup_bound`/`wide_merge_width`, and `expand` (`depth:"up"` vs `depth:"full"`).
- Daemon pending-plan lifecycle & commit-time gain (`folder-oc2`): `Pending`, 16-byte nonce tokens, `FOLD_LEASE`, `commit`/`abandon`, commit-time gain measurement (`b64313b`), exact-rational strict config parser (`config.rs` + `settings-v3.json`), unknown-block handling, and canonical `projection_digest.rs`.

---

## Recommended finishing sequence for folder

1. **Slice 1 (hygiene + v4 prompt + ergonomics in `folder-oc2`)**: Fix the four concrete `folder-oc2` bugs surfaced by the #44–#77 audit (`#44` cap/evict `rowsBases`, `#45` bound plugin request queue, `#51` treat post-commit metadata failure separately from refusal, `#53` preserve standing proposal across replans), port v4 `Constraints:` prompt + template digest + `dropFoldInstructionEchoes`, add display-only `blockTitle` + active-block list on unknown handles + `startId`/`endId` range restore in `expand`, and add the missing `folder-core` tests (`#48` `Truncated`, `#56/#61` mixed-child retrieval).
2. **Slice 2 (pure economic range planner + append-safe re-establishment in `folder-core`)**: Add token-mass range selection (`fold_range_tokens`, `fold_keep_tail_tokens`, `tier_mass_share`), reasoning-group awareness, a canonical fold ID alongside attempt tokens, and a dedicated re-establishment API that re-validates exact ordered sources + group evidence against a moved `HistoryRev` without relaxing `check_fences`.
3. **Slice 3 (detached non-blocking async folding + working policy profile in `folder-oc2`)**: Move `plugin/index.ts` `foldOnce` off the foreground turn critical path (return current view immediately on economic work; commit async result via append-safe re-establishment; keep forced recovery foreground-capable), wire the 20K/8K/2K/12K policy profile into `settings-v3.json` (or v4), and expose scoped behind-summary search (`discovery::search` extension).
4. **Slice 4 (prefix-stability guard + optional staged handoff, gated on egress capability)**: Once the final-request-bytes seam is decided (OC2 egress/proxy hook or second client adapter), implement SPEC v2 prefix-epoch tracking using `projection_digest.rs`, inherit `tools` verbatim with PR #42 tool-prohibition + retry, and add staged 24-request-capped handoff with live DeepSeek and Anthropic cache verification.
5. **Slice 5 (multi-client identity & governance)**: Finalize portable client-adapter identity contract (preserving #69 non-reuse invariants for clients without host IDs), add CI-enforced config lifecycle ledger, and harden public `folder-core` API per `docs/roadmap.md` Phase 5.

## Smallest next buildable slice

**Slice 1A — `folder-oc2` v4 prompt, ergonomics, and leak/bug cleanup (no `folder-core` ABI changes required):**
- Update `SUMMARY_INSTRUCTIONS` / `ROLLUP_INSTRUCTIONS` in `workspaces/folder-oc2/project/src/main.rs` to v4 (`internal request` notice + marked `Constraints:` section + 2K writing target separate from acceptance bound) and add `dropFoldInstructionEchoes` validation on `commit`.
- Add display-only `blockTitle` skipping `Constraints:` to `protocol/checkpoint-envelope.txt` / status output, and list active blocks in `expand` unknown-handle replies.
- Fix `#44` (`rowsBases` eviction), `#45` (bounded plugin queue), and `#51` (post-commit metadata error classification) in `workspaces/folder-oc2/plugin/index.ts`.
- Verification: `cargo test` on CT 104 for `folder-oc2/project` + `folder-oc2/checks` suite (zero paid calls, zero `folder-core` changes, ships immediate summary quality and memory-safety wins).

## Open decisions (Daniel's only)

1. **Where does the final-request-bytes seam live for prefix stability and staged handoff?** Options: (a) local OC2 core patch A + egress hook in `folder-oc2`, (b) a thin local proxy in front of providers, or (c) accept immediate switching on OC2 (no staged handoff) and build staged handoff first for a proxy-capable client.
2. **Standing proposal policy (#53) before detached async folding:** When a new turn's sync sees a larger or different span while a paid background fold is still in flight or ready, should `folder-oc2` always honor the standing valid proposal (bili's "generate once, apply mandatorily" rule) or allow supersession?
3. **Working default profile for `folder-oc2`:** Switch `settings-v3.json` to bili's validated 20K range / 8K tail / 2K target / 12K output floor profile, keep the current `settings-v3.json` values (`protected_recent_tokens: 20000`, `summary_max_tokens: 4000`, `max_context_pressure: 0.75`), or ship named profiles (including a looser 40K/50K waterline option)?
4. **First second client and identity contract:** Which client follows OC2 (Codex, Claude Code, pi, or another), and for clients without native host message IDs, should `folder` require adapter-assigned persistent IDs rather than adopting bili's content-hash + occurrence-number `MESSAGE-IDENTITY.md`?
5. **Live provider verification spend gate:** Whether to authorize a small paid Anthropic breakpoint-cache test (and DeepSeek-Flash matched canary on `caed87aa6` / `4b3648318`) before building staged handoff into `folder-oc2`.
6. **Active-instruction architecture (`docs/folding.md`):** Whether the marked v4 `Constraints:` section inside summaries is sufficient for `folder` v1, or whether `folder-core` should also grow a first-class pinned/authoritative instruction lane separate from prose summaries.
