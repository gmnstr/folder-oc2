# Angle 10 — Phase 2 design invariant and six-path verification checklist

**Scope:** Phase 2 design only. No repo/Vault edits, no live/paid requests, no commits. Reported code anchors are from the pinned pair:

- folder-oc2: `/mnt/vault/workspaces/folder-oc2-angle` @ `3a5414cf6333a7b14f849cd6aac43aa80479bd13` (v0.1.0)
- folder kernel: `/mnt/vault/workspaces/folder-angle` @ `212bd8ff8b70a2848eda4fda00ce6bb5ea104c5d` (v0.1.0)
- bili reference: `/mnt/vault/workspaces/billion-context` @ `4b3648318ac5dfed8cb99a7b4f92fbcac88bffb3`

A **fatal Refusal** is a thrown `Refusal` from the OpenCode context hook. Its class is documented as a deliberate turn abort (`/mnt/vault/workspaces/folder-oc2-angle/plugin/index.ts:420-444`) and the hook records/rethrows it at `:3553-3586`. It does **not** dispatch the turn. Current codes include `fold_malformed`, `host_invalid`, `projection_invalid_over_budget`, `daemon_unavailable_over_budget`, `commit_unresolved`, `irreducible`, `not_converged`, `summariser_unavailable`, and `over_budget`.

This sheet is a design-review contract: it does not claim the proposed tests exist yet. Planned test paths are named only to make the Phase 2 slices executable and reviewable.

---

## 0. Design invariant

> **INV-10.** For a structurally valid, measurable host message array that fits the provider window, the folding system must never throw a fatal `Refusal` turn abort. It must dispatch the host array (pass through) and reconcile folding asynchronously.
>
> If the array does not fit the provider window, the system must first exhaust **non-fatal degradation** in this order: outcome-preserving fold → structural digest/omit/reduce → forced last-resort reduction. Only when no legal degradation remains may it refuse, and the refusal evidence must name every degradation attempted and why each was unavailable.
>
> No silent truncation is an acceptable escape: neither provider context overflow nor output-limit truncation counts as success.

### 0.1 How "fits" is measured

The invariant must be asserted against a **known true token count and window** in offline tests, not only the plugin's estimator. The current plugin estimator is fixed at `prior × safety = 0.3125 × 1.05 = 0.328125` chars/token (`/mnt/vault/workspaces/folder-oc2-angle/plugin/admission.ts:930-1000`, seeded at `/mnt/vault/workspaces/folder-oc2-angle/plugin/index.ts:3706-3715`) while the daemon uses `chars/4` (`/mnt/vault/workspaces/folder-oc2-angle/plugin/index.ts:3906-3917`) and the live report records provider/estimate ratios 0.36–0.78. A test that only checks "the plugin thinks it fits" can therefore pass or fail for the wrong reason.

Use two explicit fixture predicates and report both:

- `fits_input`: true provider input token count of the array ≤ true provider input window.
- `fits_with_answer_floor`: `fits_input` **and** input count + configured answer/reserve floor ≤ true provider window.

**Open operator decision D1:** “fits the provider window” in INV-10 needs an exact threshold. The safe reading is `fits_with_answer_floor`; however, current code also refuses on an output-floor shortfall even when input fits (`/mnt/vault/workspaces/folder-oc2-angle/plugin/index.ts:4114-4135`, `:4960-5072`). If `fits_input` alone must forbid refusal, passing through with an output limit below floor risks provider output truncation, violating “no silent truncation.” The Phase 2 design should define whether a floor shortfall is (a) handled by more structural reduction before dispatch, or (b) treated as “does not fit for a complete answer” and allowed to refuse only after structural exhaustion. Tests below assert both predicates so this decision cannot be hidden.

**Open design constraint:** an array that is structurally invalid or unmeasurable is outside the size-fit guarantee (a provider would reject it too), but it still must not be “fixed” by fabricating history. Existing comments at `/mnt/vault/workspaces/folder-oc2-angle/plugin/index.ts:1849-1867` make that boundary explicit.

### 0.2 Ordering rule for every implementation

1. Materialize current committed projection / host history.
2. Check invariant predicate using the best available true capacity evidence.
3. If it fits the agreed threshold: **dispatch now**, never throw; queue reconciliation/maintenance asynchronously.
4. If it does not fit: attempt non-model structural reduction first (digest/omit/reduce), then bounded model fold if useful, then forced last-resort reduction.
5. Check again. Repeat only within deterministic bounds.
6. Refuse only after the degradation ladder records exhaustion; refusal must be for true capacity/structural impossibility, not for time, a stale signature, a transient error, no foldable group, an unresolved commit, or shared-daemon capacity.

### 0.3 Cross-cutting refusal inventory to audit in Phase 2

All `new Refusal(` sites in `/mnt/vault/workspaces/folder-oc2-angle/plugin/index.ts` are at lines `273, 1561, 1854, 1911, 3476, 3496, 3507, 3515, 3619, 3657, 3826, 4114, 4126, 4274, 4299, 4314, 4426, 4447, 4484, 4517, 4605, 4620, 4662, 4675, 4779, 4975, 5023, 5063, 5084, 5100, 5132`. Every site must get one disposition in the Phase 2 review:

- structurally invalid / malformed input or daemon reply (may remain non-size fatal, still no fabricated repair);
- output-floor refusal (D1);
- size-fit refusal (must move behind the degradation ladder);
- the six paths below.

Notable non-path sites to disposition: `:3618-3628` (unmeasurable), `:3657-3666` (unknown window + unresolved), `:3826` (unadmitted state), `:4114-4135` (empty rows over budget / answer floor), `:4426,4447,4484` (daemon unavailable), `:4605,4620,4662,4675` (projection validation), and `:4960-5072` (answer-floor and fold purchase).

---

## Phase 1 report framing note (required alongside this checklist)

1. **Do not merge outcome classes.** The control's **2 output-limit truncations** are provider output-limit events, not folding-system hard stops. They must be reported in a separate column from fatal `Refusal` hard stops (e.g. folder-oc2 run 016 `turn_work_budget` at 267K / one landed fold; run 018 `irreducible` at 251K; Pilot 2 `over_budget` repeat signature). The control truncations are separately consistent with "evidence folding is needed"; they do not excuse a folding hard stop, and folding hard stops must not be counted as the same failure mode as control truncation.
2. **Hard-stop count is not a quality pass.** Bili run 026 had **0 hard stops** but a **silent quality=0 collapse after 161 turns**. Report bili's zero hard stops beside that collapse, with its quality/tool-success failure counts, so hard-stop suppression is not read as quality health. Add a quality guard (e.g. task success/quality=0 detection) to run reports; a zero hard-stop result does not establish acceptable outcome.
3. Observed run references are from the parent brief; the Phase 1 report should attach each run record/path before claiming them as reproduced evidence. In particular, `never` runs in `/mnt/vault/system/Meta/reports/2026-12-25-folder-oc2-context-growth/runs/causal/table.md` are 300 s harness timeouts showing a 181 s gap, not proof of permanent stall.

---

## 1. Path 1 — `turn_work_budget` exhaustion (run 016)

### Current code map

- Deadline is fixed once at turn entry: `/mnt/vault/workspaces/folder-oc2-angle/plugin/index.ts:4208` (`deadline = Date.now() + settings.turn_work_budget_ms`; shipped `turn_work_budget_ms: 90000` at `/mnt/vault/workspaces/folder-oc2-angle/project/profiles/bili.json:10-49`).
- The budget is checked only at the top of the sync loop / move budget: `:4297-4321` (`not_converged` at `:4299`, `over_budget` at `:4314`; `moves`/`maxMoves` bounded at `:4212` and `:4310-4322`).
- Folds are awaited/committed inside `takeFold` (`:4230-4295`), inline detached-landing paths (`:4769-4864`), and before the loop begins folding: the right-arm starts or takes work at `:5033`, `:5064` and `:5113` after the earlier sync. There is no re-check of `deadline` immediately before starting `takeFold` after a sync reply. If a sync answer or fold consumes the remaining budget, the next loop-top check sees `Date.now() > deadline` and throws `not_converged`, even when a fold already committed in this turn.
- `foldOnce` itself can take up to the summariser timeout (`summariser_timeout_ms: 120000`, above the 90 s turn budget) and the daemon lease is 180 s (`/mnt/vault/workspaces/folder-oc2-angle/project/src/main.rs:160`). A slow summary can therefore cross the turn deadline while the turn is still in the awaited path.
- A fitting terminal state is dispatched only when the loop reaches the admission branch (`:4724-4733`, `:4734-4958`); a throw from `:4299` bypasses that dispatch even if the committed projection fits.

### Required behavior under INV-10

- A work-budget expiry is not a refusal reason. If the committed projection or host array fits the agreed threshold, **return it and dispatch**, record deferred maintenance for the next turn/background, and do not throw `not_converged`.
- Never start a new fold once the deadline has elapsed. Check deadline immediately before `takeFold` (both awaited and direct branches), not only at loop top. A fold already started may finish, but its commit must be landed and dispatched; do not discard the turn because time passed.
- If the committed projection still exceeds the threshold, enter the non-fatal structural degradation ladder. Refuse only if the ladder is exhausted and the array still cannot fit.
- `grace` (re-armed after a failed model move, `:4202-4207`) may exempt a **model-free** structural move from the budget refusal path; it must not silently authorize a new paid model call after deadline.

### Deterministic fault injection

**Planned check:** `checks/fault-invariant-budget.ts` (offline; fake clock + scripted fake daemon/backend; no paid models; no live server). Clock injection should replace `Date.now` around the hook or use an injectable clock hook; the test must not rely on real sleeps. Configure a tiny `turn_work_budget_ms` and a summariser stub that advances fake time by an exact delta.

Fixture arrays: use a known-token synthetic array with `fits_input=true` and one with `fits_input=false`; compute exact token count with a deterministic fixture tokenizer, not the production estimator.

Scenarios:

1. **Deadline crosses during sync, no commit:** fake sync advances the clock past `deadline`, then returns a fold proposal. Assert no `takeFold` / summariser call is started after the check; if the host array fits, dispatch passthrough; if not, structural degradation starts.
2. **Deadline crosses during an awaited fold, commit succeeds:** sync returns proposal before deadline; fake summariser advances clock past deadline and returns text; fake daemon commit returns `committed` with a projection. Assert commit is applied and dispatched; no `not_converged`; exactly one model call; a later already-expired proposal cannot start a second fold.
3. **Deadline crosses after commit, still over target but fits provider window:** dispatched array is the committed projection (or host array if projection invalid), `admission` event written, deferred maintenance recorded, no refusal.
4. **Deadline crosses after commit, array over provider window:** assert structural moves (`digest`/`omit`/last-resort) run before any refusal; if none remain, refusal evidence lists the attempted ladder. Do not claim pass by lowering the output limit below floor (D1).
5. **Grace after a failed model move:** assert a model-free structural move may execute with expired deadline, but no new paid summariser call starts; if structural move makes array fit, dispatch non-fatal.

### Assertions / acceptance cross-check

Cross-check against INV-10 clauses:

- (a) fit → no fatal `Refusal`: assert `handleContext` resolves normally and emits an `admission` event; assert no thrown `Refusal` code is `not_converged`/`over_budget`/`summariser_unavailable`.
- (b) over → ladder before refusal: assert ordered `structural_moves`/degradation records exist before any thrown size refusal; assert the refusal evidence includes exhaustion status.
- (c) no silent truncation: assert dispatched request token count ≤ true provider window and output limit ≥ configured floor where applicable; if D1 chooses a reduction path, assert output floor was restored by structural reduction, not bypassed.
- (d) committed work preserved: assert exactly one commit per fold token, no rollback, no second model call after expiration, and deferred-work record carries the session/proposal for next opportunity.

### Pass/fail criteria

**Pass:** all fit scenarios dispatch with zero fatal Refusals, no fold begins after the deadline, committed folds are visible in the dispatched array, and all over-window scenarios show a deterministic degradation sequence before any allowed refusal.

**Fail:** any `not_converged` throw after a commit or with a fitting array; any second fold start after deadline; any projection lost; any test that passes only because the estimator says fit while true tokens exceed the window.

**Baseline expectation:** current code reproduces run 016's failure at the `:4299` top-of-loop check after a landed fold; this test must be added red before the Phase 2 fix and re-run green after.

---

## 2. Path 2 — No group rows a fold could take whole (run 018, `irreducible`)

### Current code map

- Daemon builds `terminal` states (`/mnt/vault/workspaces/folder-oc2-angle/project/src/main.rs:3025-3053`). The irreducibility reason is built at `:3270-3294`; exact reason `"no group of rows is left that a fold could take whole"` at `:3282` (`NoSpan`/irreducibility path). A structural reply may carry `moves` and `structural_moves` (`:3071-3108`).
- Daemon has a limited non-model structural ladder:
  - `recover_once` tries `split_rollup`, `digest_oversized`, `omit_payload` in that order (`/mnt/vault/workspaces/folder-oc2-angle/project/src/main.rs:7713-7729`).
  - `structure()` loops and reports structural moves/attempts/exhaustion (`:7756-7881`).
  - `digest_oversized` only considers a row that is foldable, id-named, larger than `summary_row_chars` (shipped 40000), and has no uncondensed group sibling; it skips id-less rows (`:7883-8007`, skip at `:7929-7931`).
  - `omit_payload` records a durable obligation and returns an `omit` move, but keeps the last user/anchor/recent exchange and excludes covered rows (`:8009-8092`).
- Plugin forwards terminal refusals in `terminalRefusal` (`/mnt/vault/workspaces/folder-oc2-angle/plugin/index.ts:3456-3516`); `irreducible` becomes `Refusal` at `:3476`; terminal is carried until the size gate (`:4546-4558`) and admitted/refused through `:4968` and `:5057`.
- There is no plugin-side local structural reduction in `handleContext`. If a daemon's last-resort structure does not cover an arbitrary row (tool payload under `summary_row_chars`, unpaired/opaque/id-less rows, or rows outside foldable groups), the daemon can reach `irreducible` while the provider array is still over target or the plugin still under its own gate.

### Required behavior under INV-10

- If the host array fits the agreed predicate, daemon `irreducible` must never cause a fatal Refusal: dispatch/passthrough (the plugin should not turn an operational "no fold" into turn abort), record that folding made no progress, and schedule maintenance.
- If the array does not fit, exhaust non-fatal structural reduction before terminal `irreducible`. Extend the structural ladder so every legal row can be reduced when needed (e.g. digest/omit payload of old non-protected rows, not only >`summary_row_chars`, and forced last-resort reduction after lower rungs), preserving tool-call/result pairing and durable obligations. The ladder order and record must show what was tried.
- Notices/id-less rows must be handled as structural constraints, not leaked as a fatal `irreducible` while a legal digest/omit path remains.
- Refusal is allowed only when the reported residual is truly irreducible: e.g. a single non-reducible message larger than the true provider window, or structural impossibility where every legal reduction was tried. Evidence must list each attempted rung and why unavailable.
- Do not fabricate tool results or delete the last user request to make the array fit (existing host-invalid boundary at `/mnt/vault/workspaces/folder-oc2-angle/plugin/index.ts:1849-1867`).

### Deterministic fault injection

**Planned checks:** plugin unit `checks/fault-invariant-irreducible-plugin.ts` + daemon offline scripted/unit test `project/tests`/`checks/fault-invariant-structure.ts` (offline, synthetic row histories, no network, no paid calls).

1. **Daemon terminal irreducible + fitting host:** fake sync returns `terminal.kind = "irreducible"` and a reason; host array has `fits_input = true`. Assert hook dispatches host array/projection with no thrown `Refusal`; maintenance/deferred event present; no infinite sync loop.
2. **No whole-group row, over window:** construct synthetic view with no foldable whole group (unpaired rows, opaque/unfoldable rows, id-less notice rows, and one ordinary payload below `summary_row_chars` if needed) with exact count over the provider window. Scripted daemon offers structural replies only through the ladder. Assert the ladder performs legal digest/omit/forced reduction, respects pairing and last-user retention, records obligations, and makes the dispatched array fit. Assert terminal `irreducible` is not accepted until every structural rung reports exhausted.
3. **Single giant irreducible message:** one message alone exceeds window and no legal reduction exists (e.g. a user message that cannot be omitted without losing the request). Assert refusal is permitted **only** with evidence naming the structural attempts and residual; no silent truncation of that message; no fabricated result.
4. **Id-less notice barrier case:** id-less rows create a wall; assert they do not terminate folding while a legal structural reduction exists; if protected by policy, record it as a named reason.
5. **Tool grammar guard:** after any digest/omit, assert validation at `projection`/host boundary finds no orphaned tool call/result and no invalid pair; run the existing structural/projection checks as a regression cross-check.

### Assertions / acceptance cross-check

- Fit case: no fatal `Refusal` (`irreducible` or `over_budget`); dispatch event recorded.
- Over case: at least one structural move in the ladder before any final refusal; preserved pairing/last-user assertions; durable `omit`/digest obligation observable; reported token count after reduction ≤ true window.
- No silent truncation: output limit not reduced below floor as a substitute for reduction (unless D1 explicitly defines it as fit); message content is conserved in digest/omit evidence rather than truncated.
- Irreducible evidence contains attempt list and exhaustion result; refusal code cannot be used as a catch-all for "no fold group".

### Pass/fail criteria

**Pass:** fitting arrays never throw on `irreducible`; over-window arrays become fit via the structural ladder with preserved grammar and obligations; refusal appears only in the single-message/no-legal-reduction fixture with complete exhaustion evidence.

**Fail:** `irreducible` thrown for a fitting array; daemon/plugin refuses while `omit_payload`/digest/forced reduction is legal; tool pairing or last user lost; silent provider overflow/truncation.

**Baseline expectation:** reproduces run 018 (`irreducible` at 251K) with no structural rung exercised for otherwise legal rows.

---

## 3. Path 3 — Repeated-signature `over_budget` (Pilot 2)

### Current code map

- The loop keeps `previousSignature` declared around `/mnt/vault/workspaces/folder-oc2-angle/plugin/index.ts:4153-4156` (the signature is state/tokens/deficit as used below).
- Each sync reply compares against it; an identical signature while still unadmitted throws `over_budget` at `:5130-5141`.
- `mayTake` protects against re-offering an already-attempted span (`:4197-4201`); refusal paths for repeat/floor/fold are at `:5018-5031`, `:5079-5092`, `:5100-5103`; the loop's `maxMoves`/iteration backstop is at `:4209-4212`, `:4310-4322` (`not_converged`/`over_budget`).
- On a repeated daemon reply with no move, the plugin has no structural fallback request and no local non-fatal reduce; it turns repeat into a fatal `over_budget`. This can be triggered when the daemon's own view thinks the session is inside its budget/ceiling (daemon `chars/4` at `:3906-3917`) while the plugin's admission gate disagrees (`prior×safety`, floor reserve), or when all remaining changes are non-foldable.

### Required behavior under INV-10

- A repeated identical state is a signal to change strategy, not abort: invoke structural digest/omit/forced reduction (request daemon structural move or perform the plugin's non-fatal reduction) exactly once per detected repeat; if the resulting array fits the agreed predicate, dispatch; if not, continue the ladder within bounded steps.
- If the original host array fits, immediately pass through and schedule asynchronous reconciliation/maintenance—even if the daemon repeatedly offers no fold or reports `over`.
- If the daemon repeated state is actually an `irreducible`-equivalent (no legal structural reduction), follow path 2 exhaustion rules; do not turn "no fold available" into fatal `over_budget`.
- A repeated span after a committed/abandoned span must never call the summariser twice; it must be skipped and the strategy ladder entered, not refused with `over_budget`.

### Deterministic fault injection

**Planned check:** `checks/fault-invariant-repeat.ts` (offline fake daemon + fake clock + counted fake summariser).

1. **Identical over reply, fitting host:** fake daemon returns the same `over` state/tokens/deficit and no fold for N syncs; host array has `fits_input=true`. Assert after the first/second identical reply the hook either dispatches or begins structural reduction; no `over_budget` throw; sync count bounded; dispatch event recorded; maintenance marker present.
2. **Identical over reply, over window:** fake daemon supplies structural moves on the degradation request. Assert at least one structural move/digest before any refusal; array becomes fit; if scripted daemon never allows structural reduction, the plugin's local forced reduction still runs and refusal repeats only with exhaustion evidence.
3. **Budget loop with changing tiny deficits:** fake daemon never fits and changes one token each reply, triggering `maxMoves`/`maxSteps` guards (`:4310-4322`). Assert bounded iterations end in pass-through if fit / degradation if over, never `not_converged` fatal for a fitting array.
4. **Repeated span after commit/failure:** fake daemon re-offers the exact same fold key/sources; fake summariser call counter must stay at one (no duplicate paid call); strategy proceeds to structural/passthrough; no `over_budget` thrown.
5. **Same signature after a committed move or structural move:** signature resets when state changes; assert no false repeat detection and no duplicate structural move on the first real new state.

### Assertions / acceptance cross-check

- Fit case: zero fatal `Refusal`s; bounded sync/model calls; dispatch event with array.
- Over case: structural ladder attempted before refusal; residual token count ≤ true window after reduction; no foldable-span duplicate summariser call.
- Repeat counter/evidence includes the repeated signature and action taken; no unbounded loop.
- Acceptance cross-check: repeated state never bypasses the no-fatal-refusal rule or no-silent-truncation rule.

### Pass/fail criteria

**Pass:** fitting repeated reply dispatches without fatal Refusal; over-window repeated reply degrades first; model call count does not increase on repeated spans; loop bounded.

**Fail:** any `over_budget`/`not_converged` thrown for a fitting array or before structural exhaustion; duplicate summariser call; infinite sync loop.

**Baseline expectation:** current comparison at `:5130-5141` throws on the second identical reply, reproducing Pilot 2's repeated-signature hard stop.

---

## 4. Path 4 — `commit_unresolved` / daemon unavailable (latent)

### Current code map

- Unresolved commits are a closed code set: `/mnt/vault/workspaces/folder-oc2-angle/plugin/index.ts:1870` (`UnresolvedCode = "post_commit" | "floor" | "commit_unresolved" | "no_reply"`); outcome type at `:1872-1885`.
- `landCommit` classifies outcomes: unresolved bookmarking at `:3254-3263`, unresolved result codes at `:3282-3290`; only `commit_unresolved`/`floor`/`post_commit` map to unresolved, and `no_reply` at `:3294-3297`. Other daemon errors—including `session_capacity` (the daemon itself says "nothing known", `/mnt/vault/workspaces/folder-oc2-angle/project/src/main.rs:903-917`)—currently fall through as `refused` (`:3282-3290`), losing the unknown-commit obligation (also relevant to path 6).
- Fatal throw sites:
  - `takeFold` throws `commit_unresolved` at `:4272-4282` when a commit outcome is unresolved.
  - Inline awaited path throws at `:4778-4793`.
  - Sync catch with an existing unresolved record throws `commit_unresolved` / `daemon_unavailable_over_budget` at `:4424-4447`; daemon-unavailable with no unresolved passes through only if the fail-open gate admits, else throws `daemon_unavailable_over_budget` at `:4447-4496` (including `:4484`).
  - Missing reconciliation in the reply throws at `:4511-4525`.
  - Unknown window with unresolved throws at `:3655-3666`.
- `sendSync` retry only handles transport resync with at most three attempts (`:250-283`); no asynchronous worker exists. Reconciliation is only synchronous with a later request (`:248-281` carries `fold_token`); the daemon reconciles token-based records at `/mnt/vault/workspaces/folder-oc2-angle/project/src/main.rs:820-890`.
- A fitting host array is currently refused if an unresolved record exists (`:4424-4440`), even though the array itself could safely be sent to the provider.

### Required behavior under INV-10

- If the host array fits the agreed predicate, **dispatch it without waiting for commit reconciliation**; do not throw `commit_unresolved`, `daemon_unavailable_over_budget`, or unknown-window `over_budget` for a fitting array.
- Preserve the unresolved commit record (token, session, origin, time) durably, and reconcile asynchronously (background queue/timer/opportunistic maintenance)—not inside the user turn, and not by silently dropping it.
- On the next successful sync/commit reply, reconcile exactly once using the existing token path; if the daemon reports applied, apply the committed projection when safe; if not applied, clear the obligation and let a later fold proceed. Never duplicate a commit or a paid summary call.
- Daemon unavailable: try/handle transport failures without blocking a fitting turn; if the array is over window, perform local structural degradation; refusal only if degradation is exhausted and the provider request cannot fit (and, for D1, no valid answer floor can be met).
- Classify `session_capacity` on commit as unknown/unresolved/retriable, not as a final refusal, because the daemon says it could not look up/commit the session.

**Open design question D3:** passthrough dispatches the raw host array while a landed summary may exist in daemon state. The test must specify how the later sync/reconciliation avoids re-anchoring conflicts (e.g. daemon returns the applied projection and plugin applies it on a later idle request, or resets the projection anchor). The invariant prefers raw host array (superset of content) over a stale projection; the adapter must still converge to the daemon's durable history without losing the summary.

### Deterministic fault injection

**Planned check:** `checks/fault-invariant-commit.ts` (offline fake daemon with a durable commit journal and injectable response loss; fake clock/timers; no network). Cases:

1. **Commit acknowledgement lost / unresolved:** fake daemon applies commit internally, then the commit call returns `no_reply` / `post_commit` / `commit_unresolved` (or transport error). Host array fits. Assert hook returns normally, dispatches host array (or safe committed projection), records unresolved token, schedules async reconcile; no fatal Refusal.
2. **Daemon unavailable with fitting host and unresolved record:** before reconciliation, next sync throws `DaemonError`/timeout. Assert no `commit_unresolved`/`daemon_unavailable_over_budget` throw; dispatch is allowed; record remains; async retry scheduled with bounded backoff.
3. **Unresolved + over-window host:** fake daemon unavailable, host over window. Assert structural ladder runs locally; refusal only if exhausted; no assumption the commit landed; output floor not silently lowered (D1).
4. **Reconciliation applied:** background/next sync returns reconciliation `applied: true` with projection. Assert obligation cleared once; projection/content consistent; no duplicate model call; subsequent turn uses reconciled state without double-applying the same fold.
5. **Reconciliation not applied:** daemon returns applied false/expired; assert record cleared and a fresh fold may be proposed later; no infinite unresolved loop and no data loss.
6. **`session_capacity` on commit:** fake daemon returns capacity refusal at commit. Assert plugin classifies as unresolved/retry (not plain abandoned), retains host safe dispatch, does not lose the token, and tries again after capacity frees.
7. **sendSync retries exhausted:** three failed transport attempts (`:250-283`) while host fits. Assert hook does not throw `commit_unresolved`; returns pass-through and schedules background retry.

### Assertions / acceptance cross-check

- Fit cases: zero fatal Refusals; dispatch occurred; unresolved record durable; async reconcile scheduled/attempted; no duplicate commit/model call; exactly-once clear.
- Over cases: structural ladder evidence before any refusal; residual array fits true window; no silent truncation.
- State: daemon journal applied count equals at most one per token; browser/host dispatch contains all host messages if projection was not safely applicable; reconciliation converges to daemon history.
- unknown-window path `:3655-3666` must also pass the fitting-array invariant in a dedicated case (window metadata unavailable but host array is fixture-known to fit, or structurally unmeasurable is reported rather than mislabeled).

### Pass/fail criteria

**Pass:** a fitting array always dispatches despite unknown commit/daemon unavailability; unresolved obligations are retained and reconciled exactly once asynchronously; over-window path degrades before refusal; no lost or duplicated commit.

**Fail:** any `commit_unresolved`/`daemon_unavailable_over_budget`/`over_budget` fatal throw for a fitting array; dropped unresolved token; double commit or stale projection applied blindly; synchronous wait/refusal.

---

## 5. Path 5 — Transient 429/500 in `takeFold` → `mayTake` over_budget

### Current code map

- Failure classification exists: `/mnt/vault/workspaces/folder-oc2-angle/plugin/admission.ts:1040-1073` defines failure classes/status mapping; `classifyFailure` at `:1096-1110` maps HTTP 429/529 to `provider.rate-limit` and 500/502/503/504 to `provider.internal`; overflow regex around `:1046-1047` distinguishes provider overflow.
- But the fold path discards that distinction for retry decisions:
  - `foldOnce` sets `failure` on the generation (`/mnt/vault/workspaces/folder-oc2-angle/plugin/index.ts:3069-3197`), catches the provider failure at `:3175-3197`, and abandons the proposal without a refusal reason (`abandonFold` at `:3195`; `AbandonReason` only `"empty"` at `:3352-3364`); empty is abandoned at `:3199-3206`. The abort is recorded with no "this span deterministically refused" memory.
  - `takeFold` marks `tried` for the key as failed before/after running (`:4290-4291`), and `mayTake` (`:4187-4201`) only allows retrying a failed key if it was a multi-section batch reduced to a single section; a single-section key whose generation hit 429/500 stays marked spent for the turn.
  - If the daemon re-offers the same span after the unclassified abandon, `mayTake` refuses; the flow then reaches `over_budget` refusals at `:5079-5092` (or floor path `:5018-5031`) and can turn a transient model failure into a fatal hard stop. `lastFailure` (`:4169`) is stored but not used to distinguish transient from deterministic for this decision.
- On transient failure while the host array fits, the correct fallback is pass-through with deferred retry/maintenance; currently it can still abort via the repeated/mayTake refusal path.

### Required behavior under INV-10

- Wire `classifyFailure` outcome into retry/abandon policy:
  - **Transient:** provider rate-limit (429/529), internal 5xx (500/502/503/504), transport/timeout-equivalent failures → do not poison the span as a deterministic refusal. Allow a bounded retry of the same span in the same turn (or defer to next turn/async worker), with a small deterministic bound/backoff; never throw fatal `over_budget` merely because `mayTake` saw a transient-failed key. If retry budget is spent and the host array fits, pass through and retain deferred fold work; if over window, enter structural ladder.
  - **Deterministic span refusal:** invalid request (400/422 class), malformed/empty-after-fallback, provider over-bound summary error → no repeat of the same prompt; stand the span down, then structural reduce/passthrough per invariant.
  - **Provider overflow:** do not retry the same oversized prompt; shrink/select a smaller span or structural reduce before retrying.
- Keep bounded cost: no unbounded retry/paid call loop; event evidence records failure class, attempt count, and next choice.
- `summariser_unavailable` terminal (`:3507`) must not become fatal when the host array fits; current terminal forwarding leads to gate refusal for over only, but repeated transient path at `:5130-5141` must also be removed for fitting arrays.

### Deterministic fault injection

**Planned check:** `checks/fault-invariant-transient.ts` (offline fake summariser + fake daemon; failure injection via structured `Error`/status and `classifyFailure` fixture; no paid calls). Capture `failure.class`, call count, abandon payloads.

1. **429 first, success second:** fake daemon offers span; first fake summariser throws status 429/`provider.rate-limit` (or 529 equivalent); fake daemon re-offers same span after abandon. Assert first abandon has no deterministic-refusal memory; retry is allowed within bound; second call commits; zero `Refusal`; one successful fold.
2. **500 persistent, fitting host:** summariser always returns status 500/`provider.internal`; after the bounded retry count, assert no fatal `over_budget`/`summariser_unavailable`/`not_converged`; dispatch host array; deferred fold recorded; paid call count ≤ policy bound.
3. **500 persistent, over window:** after retry bound, assert structural digest/omit ladder runs before any refusal; array eventually fits; refusal only if ladder exhausted; no hidden output-limit reduction.
4. **Deterministic 400/422:** classify as deterministic; assert no retry/summariser second call for the same span; stand down span; then structural/passthrough; no duplicate cost.
5. **Provider overflow error:** classify as overflow; assert same prompt is not retried unchanged; a smaller span or structural reduction is chosen; output floor not silently cut.
6. **Batch→single fallback regression:** batch failure may still fall back once to single-section proposal (existing `mayTake` rule at `:4197-4201`); a transient single failure must not be refused by `mayTake`; assert both paths preserve bounded call counts.
7. **Repeat signature after transient:** fake daemon repeats same state after failure; assert path 3 behavior (structural/passthrough), never `over_budget` at `:5132`.

### Assertions / acceptance cross-check

- Failure class wiring: 429/529 and 500/502/503/504 are `provider.rate-limit`/`provider.internal`; behavior different from 400/422; events carry class and `retryable` decision.
- Fit case: zero fatal refusal; bounded retries; pass-through when exhausted; no paid call after bound.
- Over case: structural reductions before refusal; no truncation.
- No deterministic span poisoning from transient failures: `mayTake` does not turn the transient failure into `over_budget`; a new turn may retry (or bounded backoff handles it).

### Pass/fail criteria

**Pass:** transient 429/500 failures produce bounded retry or non-fatal pass-through/degradation, never fatal `over_budget` on a fitting array; deterministic failures avoid repeat paid calls and feed structural fallback; provider overflow does not retry the unchanged prompt; all call counts bounded.

**Fail:** same 429/500 yields fatal Refusal; retry unbounded/duplicated; deterministic 400 retried; overflow path loops; over-window array truncated instead of reduced.

---

## 6. Path 6 — `session_capacity` shared-daemon lockout (latent)

### Current code map

- Daemon capacity: `SESSION_CAP: usize = 32` at `/mnt/vault/workspaces/folder-oc2-angle/project/src/main.rs:158`; `FOLD_LEASE: Duration = 180s` at `:160`.
- `session_allowing_eviction` (`:631-685`): when a new session would exceed cap, it calls `expire_pending` on all sessions (`:653-655`), evicts the oldest non-pending session (`:660-663`), and returns `session_capacity` with `"all resident sessions have pending folds; commit or abandon one before starting another"` if every resident still has pending (`:664-667`). `expire_pending` clears pending whose lease is no longer running (`:2309-2314`, lease check `:11451-11455`) and records a `Timeout` termination (`:2327-2329`).
- Daemon `commit` maps capacity session lookup to "nothing known" (`:903-917`). `abandon` clears a matching pending token without creating/evicting sessions (`:994-1032`) and is how a client can free a slot.
- Plugin has one generation per token and `FOLD_LEASE_MS = 180_000` (`/mnt/vault/workspaces/folder-oc2-angle/plugin/index.ts:1934-1983`); timeout handling deliberately leaves a timed-out proposal standing for the rest of its lease so a late answer can still land (`:3118-3148`, comment at `:3352-3364`).
- Collection pressure: per-session state is bounded to 32 sessions in daemon memory; if 32 sessions time out around the summariser timeout (120 s), each retains a pending proposal until the 180 s lease expires. A 33rd session arriving inside that window hits `session_capacity`. There is no `session_capacity` handling string in the plugin; commit path maps it to plain `refused` at `:3282-3290` and `commitFold` logs/returns abandoned at `:3342-3349` without calling `abandonFold`, despite the daemon saying nothing was known; sync catch treats daemon errors as unavailable (`:4415-4496`) without scheduling capacity reconciliation.
- `abandonFold` exists (`:3367-3384`) and is called for missing prompt (`:3069-3072`), concurrent generation (`:3109-3116`), provider failure (`:3175-3197`), empty answer (`:3199-3206`), background catch (`:2391-2396`), and the late-answer/wait path (`:4243`). It is **not** called on `session_capacity` commit refusal or other orphan rejection outcomes routed as `refused` by `landCommit`; the daemon's refusal memory only remembers `"empty"` (`:3352-3364`), while other abandons are unclassified.

### Required behavior under INV-10

- A shared-daemon capacity response must never produce a fatal turn abort when the host array fits the agreed predicate: dispatch host array/passthrough and schedule maintenance/reconciliation; if over window, local structural degradation applies before reconsidering capacity.
- Capacity should not lock out: sessions with an expired `FOLD_LEASE` must be evictable/spilled deterministically so a new session can proceed; a later late commit for an evicted session must be rejected safely (`no_fold`/`stale`) without double application, with its durable state recoverable.
- Do not strand pending proposals/slots: call `abandonFold` on orphan rejection/empty outcomes where a proposal may still pin capacity. In particular:
  - empty summary already calls abandon (`:3199-3206`) and must keep doing so;
  - prompt missing/concurrent generation/provider failure paths must keep freeing slots through abandon where the proposal still exists;
  - a `session_capacity` commit/sync response must be treated as unknown/retryable (not silently mapped to a plain refused/abandoned outcome) and must not leak a pending proposal; retry/abandon reconciliation is required.
- `session_capacity` from commit must not lose the commit obligation: preserve it as unresolved (path 4) until daemon can answer.
- Plugin should not treat sessions with expired leases as permanent capacity consumers; retry sync/abandon/late handling after capacity error should be bounded and non-fatal.

**Open design decision D4:** the 120 s summariser timeout vs 180 s `FOLD_LEASE` leaves a 60 s window where 32 timed-out proposals can still occupy all slots. Requirement wording says “allow evicting/spilling sessions with expired FOLD_LEASE so 32 timed-out sessions never lock out shared daemon.” To make “never lock out” true in the 120–180 s window, choose one of: (a) tie the proposal-holding lease to the turn's timeout (shorter effective lease, abandoning timeout proposals and losing late answers), (b) spill an oldest unexpired session to durable state and let its late commit fail deterministically with `no_fold`, or (c) capacity fallback evicts an unexpired pending session and returns a retryable capacity code that the plugin handles non-fatally. Tests should cover both expired-lease and unexpired timeout-window cases; the expired case is mandatory, and D4 decides whether unexpired eviction/spill is required. In all cases a fitting array must dispatch without fatal abort.

### Deterministic fault injection

**Planned checks:** daemon unit/integration `project/.../fault-invariant-capacity` with injectable `SESSION_CAP`/fake clock and scripted plugin fake backend `checks/fault-invariant-capacity.ts`; no real timers.

1. **32 expired-lease pending sessions:** populate 32 sessions with standing pending proposals; advance fake clock past `FOLD_LEASE` (≥180 s) and call sync/new session. Assert `expire_pending` clears expired proposals, at least one eviction occurs, new session succeeds, no `session_capacity` response; a late commit from an evicted session returns deterministic `no_fold`/`stale` and does not double-apply; durable state can be reconstructed.
2. **32 unexpired pending sessions:** call new session at 130 s (<180 s). Assert current daemon returns `session_capacity` (baseline repro). Plugin assert: fitting host array dispatches with zero fatal Refusal; capacity response is recorded/reconciled asynchronously; no lost commit obligation. Per D4, either spill/evict to succeed or define explicit bounded retry behavior; test records whichever policy is approved.
3. **32 timed-out turns at summariser timeout:** simulate turns timing out at 120 s; verify how many sessions retain standing pending proposals; assert `session_capacity` handling is non-fatal for host fit, `abandonFold`/retry calls are made appropriately, and no slot is leaked after cancellation/orphan rejection.
4. **Orphan rejection/empty abandon calls:** fake daemon captures `abandon` requests. For empty answer (`:3199-3206`), missing prompt (`:3069-3072`), concurrent generation (`:3109-3116`), provider failure (`:3175-3197`), background catch (`:2391-2396`), late wait (`:4243`), assert exactly one valid abandon call when a proposal may still stand, and no `abandon failed` logged under normal fake response. For `no_fold`/`stale_fold`/`proposal_ended` already gone, assert no lingering in-memory running/proposal lock and no duplicate commit.
5. **`session_capacity` on commit and sync:**
   - commit returns capacity: assert plugin does not silently treat it as a plain refused outcome; retains unresolved token, dispatches fitting host array, schedules async retry/abandon; once capacity frees, retries/reconciles exactly once; no duplicate commit.
   - sync returns capacity: assert fit array passthrough; over array structural reduction; no fatal `daemon_unavailable_over_budget` for fit; maintenance queued.
6. **Durable spill/recovery:** if D4 chooses spill, assert a spilled session's journal/state (rows, pending token, summary) survives eviction, reloads on next request, and late commits cannot apply to a stale token.

### Assertions / acceptance cross-check

- No fatal Refusal for a fitting array on any capacity outcome; dispatch event present.
- Daemon: expired leases never block new sessions permanently; if D4 allows unexpired spill, capacity at cap never returns unrecoverable lockout; session store/cap state remains consistent; late commit safe.
- Plugin: `abandonFold` on orphan/empty/rejectable proposals; capacity commit classified unresolved/retriable, not lost; bounded capacity retries; no stale running map.
- Acceptance cross-check: paths 4, 5, and 6 share fake-daemon assertions for commit idempotence and unresolved preservation; running all three with one fixture ensures no contradictory handling of the same token.

### Pass/fail criteria

**Pass:** expired-lease capacity never lockout; any `session_capacity` with a fitting array never fatal and never drops commit obligations; orphan/empty proposals free slots via abandon; no duplicate/lost commits; over-window capacity path degrades structurally before refusal.

**Fail:** `session_capacity` causes a fatal Refusal for fitting array; `landCommit` drops capacity/unknown commit as plain refused; pending proposals leak on empty/orphan rejection; 32 timed-out sessions lock out new sessions past lease expiry; state lost on eviction without recovery.

---

## 7. Consolidated offline fault matrix (acceptance cross-check)

| ID | Fault injected | Setup | Baseline expectation | Required pass signal |
|---|---|---|---|---|
| P1 | Deadline expires during sync/fold/after commit | fake clock + scripted daemon; `turn_work_budget_ms` tiny | `not_converged` at `:4299` after commit | no fatal Refusal if fit; no fold after deadline; commit dispatched |
| P2 | No whole-group row / daemon `irreducible` | scripted no-group history; single giant message; tool grammar fixture | `irreducible` Refusal at `:3476` | structural ladder exhausted before refusal; fit case passthrough; grammar preserved |
| P3 | Identical daemon state/tokens | fake daemon repeats `over` reply; repeated fold key | `over_budget` at `:5132` | bounded retry of strategy → reduce/passthrough; no duplicate summariser call |
| P4 | Commit reply lost / daemon down / unresolved sync | durable fake daemon journal + response loss + timers | `commit_unresolved` at `:4274/:4517/:4426` | fit dispatch + async reconcile exactly once; over degrades first |
| P5 | Summariser 429/500/503, then 400 | fake summariser failure statuses; re-offer same span | `mayTake` → `over_budget` at `:5079-5092/:5018-5031` | transient bounded retry/defer or pass-through; deterministic no retry; overflow shrinks |
| P6 | 32 pending sessions / capacity response | fake clock + capacity-injected daemon; fake backend abandon log | `session_capacity` at `main.rs:664-667`; plugin drops/aborts | expired-lease eviction works; fit dispatch non-fatal; abandon on orphan/empty; capacity commit unresolved |

Cross-cutting acceptance checks for every row:

1. **Fit precondition:** fixture asserts true provider token count + output reserve; not only plugin estimate.
2. **No fatal Refusal:** assert no thrown `Refusal` and no host-visible turn abort when fit; count `admission` dispatch events.
3. **No silent truncation:** assert dispatched input tokens ≤ true window; when answer limit is constrained, assert either structural reduction restored floor or D1 explicitly classifies/surfaces truncation risk—not silent.
4. **Degradation exhaustion:** for over-window cases, assert ordered structural moves/digest/omit/forced reductions and recording before refusal; refusal evidence includes ladder; no refusal if a legal reduction remains.
5. **State integrity:** fake daemon journal asserts at-most-once commit per token; no duplicate paid model calls; unresolved tokens preserved; reconciliation/clear exactly once; tool call/result structure valid; last user message preserved.
6. **Boundedness:** sync/model/structural retry counts bounded; fake clock advances; no busy loop; no `not_converged` as a substitute for refactor.
7. **Regression checks:** existing folder-oc2 checks (`checks/projection.ts`, `checks/notice.ts`, `checks/economic-trigger.ts`, `checks/admission.ts`, `checks/summary-route.ts`, `checks/settings.ts`) must continue passing; host-invalid structural refusal boundary must remain.

---

## 8. Implementation seams for Phase 2 (design notes, not edits)

- A single pure admission guard near `/mnt/vault/workspaces/folder-oc2-angle/plugin/index.ts:4539-4559`/`:4724-4733` should receive (a) measured host/projection count, (b) degradation result, (c) deadline status, and return `dispatch`/`degrade`/`refuse`; every fatal refusal site must go through it (or be explicitly classified as structural-invalid outside INV-10).
- Centralize the `Failure` class decision for transient/deterministic/overflow at `admission.ts:1096-1110` and consume it in `foldOnce` (`:3175-3197`), `takeFold` (`:4187-4201`, `:4290-4291`), and refusal paths (`:5018-5031`, `:5079-5092`, `:5130-5141`) so the same 429/500 cannot become `over_budget`.
- Add non-fatal structural-degradation entry points available to the plugin and daemon: extend daemon `structure()` (`main.rs:7756-7881`) / `recover_once` (`:7713-7729`) beyond foldable/oversized-only rules for last resort, and expose/perform structural moves from plugin when the daemon is unavailable or repeated. Preserve `digest_oversized`/`omit_payload` safety constraints and tool grammar.
- Add an asynchronous maintenance/reconciliation queue for unresolved commits, capacity retries, deferred folds, and snapshot refresh; its tests must use fake timers and prove no user-turn wait. The last sync after commit must carry `fold_token` exactly as `sendSync` does today (`:248-281`), and daemon side reconciliation remains `/mnt/vault/workspaces/folder-oc2-angle/project/src/main.rs:820-890`.
- Do not re-tune the shipped profile (`protected_recent_tokens 20000`, `fold_keep_tail_tokens 8000`, `fold_target_tokens 2000`, `fold_output_floor_tokens 12000`, `tier_mass_share 0.35`, `detached_folds 1`) as a fix; these are bili-validated defaults (`/mnt/vault/workspaces/folder-oc2-angle/project/profiles/bili.json:10-49`). Invariant changes must work under those defaults; any new retry/lease behavior is a mechanism change with its own measured policy, not retuning those constants.
- Keep the v0.1.0 pinned pair untouched; implement in next version branch only per task authority.

---

## 9. Open questions / blockers to resolve before Phase 2 acceptance

1. **D1 (operator-owned):** exact meaning of “fits provider window” for INV-10—`fits_input` vs `fits_with_answer_floor`; disposition of output-floor refusals at `/mnt/vault/workspaces/folder-oc2-angle/plugin/index.ts:4114-4135` and `:4960-5072`. Tests report both predicates until decided.
2. **D2 (operator-owned):** scope of forced last-resort structural reduction: may it digest/omit protected recent or keep-tail rows after smaller rungs exhausted, or is that a refusal boundary? Must preserve last user request and tool grammar; evidence must make any sacrifice explicit.
3. **D3 (design):** how raw host-array passthrough after an unresolved/landed commit converges with daemon history without duplicate projection anchor or data loss; test must demonstrate convergence.
4. **D4 (operator-owned):** 120 s summariser timeout vs 180 s `FOLD_LEASE` gap: whether unexpired pending sessions may be spilled/evicted (and late answers lost deterministically) to guarantee no lockout inside the lease window, or only expired-lease eviction is required.
5. **Unresolved source trivia:** exact daemon `limit` for the CT104 “~10K” floor observation is not established from source (`0.01 × 786432` gives `max(7865,8000)=8000` under `max_context_pressure 0.75`; a raw 1M limit gives 10K). Needs the actual run request/daemon limit record.
6. **Test harness limitation:** no offline fixture currently asserts true provider token counts for these six paths; Phase 2 check additions need a deterministic fixture tokenizer/window fixture so estimator error cannot mask pass/fail. (Existing report harness uses an `o200k_base` proxy, not provider billing.)
7. **Run record provenance:** run 016/018/Pilot 2/run 026 numbers in this sheet come from the parent brief; attach exact run paths/log exports in the Phase 1 report before citing them as reproduced evidence. `never` runs in `runs/causal/table.md` are 300 s harness timeouts showing an 181 s gap, not proof of permanent stall.

---

## 10. Evidence pointers (source anchors used in this sheet)

- Plugin: `/mnt/vault/workspaces/folder-oc2-angle/plugin/index.ts:420-444, 1849-1885, 1934-1983, 2035-2074, 2325-2402, 250-283, 3069-3207, 3254-3384, 3456-3521, 3553-3586, 3618-3666, 3706-3715, 3826, 3906-3917, 4114-4135, 4153-4225, 4272-4322, 4424-4496, 4511-4525, 4539-4559, 4605-4675, 4724-4793, 4960-5141`.
- Admission taxonomy: `/mnt/vault/workspaces/folder-oc2-angle/plugin/admission.ts:930-1017, 1040-1110`.
- Daemon: `/mnt/vault/workspaces/folder-oc2-angle/project/src/main.rs:158-160, 631-685, 820-890, 903-917, 994-1032, 2309-2330, 3025-3108, 3270-3294, 7713-7881, 7883-8007, 8009-8092, 11451-11455`.
- Shipped profile: `/mnt/vault/workspaces/folder-oc2-angle/project/profiles/bili.json:10-49`.
- Existing harness/evidence: `/mnt/vault/system/Meta/reports/2026-12-25-folder-oc2-context-growth/harness/report.py:27-70`, `harness/run.ts:151,208`, `runs/causal/table.md`, `evidence/live/SUMMARY.md`, `evidence/state-machines.md`, `evidence/build.md`.
