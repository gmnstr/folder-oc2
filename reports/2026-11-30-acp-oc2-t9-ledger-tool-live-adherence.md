# ACP-OC2 T9 follow-up — production ledger tool on the checkpoint-expectation seam, and a live-model adherence arm

Task: Pearls `prl-008eb5` (campaign `prl-c07250`). Checkout `/mnt/vault/workspaces/acp-oc2`, branch `master`, base HEAD `1f25562`.
Spec: `/mnt/vault/system/Meta/reports/2026-11-30-acp-oc2-ledger-context-projections/spec.md` — "deliver concise operational checkpoint expectations inside ledger tool responses (in the ledger tool layer) rather than via unsolicited mid-task nudges, and log signal delivery separately from resulting actions."

Status of the two halves: the production path is **built and wired**; the adherence column moves from `null/unmeasured` to **observed on a live route**, with the limits stated in §5. Nothing was committed.

---

## 1. What was built (file:line)

| Surface | File:line | Behaviour |
| --- | --- | --- |
| Tool registration | `plugin/checkpoint.ts:204` `registerCheckpoint(ctx, base)` | Registers exactly one tool, `acp_ledger` (`plugin/checkpoint.ts:39`), through `ctx.tool.transform` with a `REGISTERED` WeakSet (`:197`), mirroring `plugin/retrieval.ts:373`. Input schema `{type:"object", properties:{}, required:[], additionalProperties:false}`, `options:{codemode:false, permission:"allow"}`. |
| Tool body | `plugin/checkpoint.ts:197`→`readLedger` | `readStore(base.dir ?? process.cwd())` → `renderCanonical({records, diagnostics})` → `deliver(body, trigger, {session, invocation, tool:"acp_ledger"})` → `{content:[{type:"text", text}]}`. A store that cannot be read answers with `the ledger store could not be read: …`; the tool never throws. |
| Per-session trigger store | `plugin/checkpoint.ts:58`, `:65` `rememberTrigger(session, trigger|null)` | Latest `expectationOf(reply)` per session; `null` clears. |
| Delivery record | `plugin/checkpoint.ts:134` `recordDelivery` | `noteOpportunity` + `noteDelivery` into a per-session `SignalLog` opened with `{kind:"unobservable", blocker: ACTION_BLOCKER}` (`plugin/checkpoint.ts:46`), and one `checkpoint` event carrying `channel/tool/opportunity/signal/appended_chars/reason/expected_turns/needed_turns/observed/censored/action/blocker`, written once per `signalId` (idempotent per `(session, invocation, tool)`). |
| Sync reply type | `plugin/index.ts:249` | `readonly deferred?: {censored?, expected_turns?, needed_turns?: number|null, observed?, reason?}` — additive; a daemon that predates the field omits it. |
| Success-path capture | `plugin/index.ts:2890` | `rememberTrigger(sessionID, expectationOf(reply))` after the `heldOf` block, before `moves++`. No behaviour change when `reply.deferred` is absent (the call then clears, as specified). |
| Registration call site | `plugin/index.ts:3778` | `await registerCheckpoint(ctx, { events })` in its own try/catch beside `registerRetrieval`, after `ctx.session.hook("context", …)`; a refusing registry logs `the ledger tool was not registered: …` and leaves the hook working. |
| Event kind | `plugin/events.ts:35-41` | `| "checkpoint"`, documented telemetry-only. See the deviation in §6. |
| Checks | `checks/ledger-checkpoint.ts` (407 lines) | 7 sections, 35 assertions — see §3. |
| Live arm | `tools/bench/live-adherence.ts` | Two conditions, real OpenRouter calls, per-call usage and billed cost — see §4. |

`deliver()` gives the line its ids — `opp:${session}:${invocation}`, `sig:${session}:${invocation}:${tool}` — and the tool counts invocations per session, so a repeated read of the same ledger inside one turn carries a distinct opportunity but never a second copy of the line on one response (the check pins both halves: stable ids at equal invocation, regenerated at different invocation, one `checkpoint` event per delivered body).

The action column stays `null`. It is not set to `0`: from inside the tool a fold the model starts after the delivery is invisible (`ACTION_BLOCKER`), and `SignalLog.noteAction` throws rather than accepting an attribution the tool cannot make. §4 measures tool choice in a synthetic setting; that measurement is reported here, not written into the production log.

## 2. What the response looks like

With a live trigger, one ledger body:

```
ledger head=3 items=1 records=3
item=t9.live-adherence status=open epistemic=verified type="evidence" text="evidence: checks/ledger-checkpoint.ts" evidence="checks/ledger-checkpoint.ts" sha256=c69407cc… ref=t9.live-adherence#3 src=gemini at=2026-11-30T09:03:00Z
diagnostics none
checkpoint expectation: this projection lived about 21 turns on this route (2 observed turns); a fold of it cannot repay its rewrite at any lifetime, so none will start. Treat the next turns as continuous work; nothing to do now.
```

Without a trigger the body is byte-identical to `renderCanonical`'s output (asserted at `checks/ledger-checkpoint.ts`: "the silent body is the store body, byte for byte"; "the expectation is exactly one appended line"; "the body still ends where the store body ends"). The line is 229 characters, inside the 240 bound.

## 3. Check output

```
$ bun checks/ledger-checkpoint.ts
ledger-checkpoint: 35 ok, 0 failed (/tmp/work/acp-ledger-checkpoint-cQRxxb)
```

Covered: (i) a reply carrying `deferred{reason:"lifetime_below_break_even", …}` installs the trigger, a later reply without it clears it, a different reason and a zero-turn lifetime install nothing; (ii) the registered tool is one spec with the expected name/description/schema/options, a second registration does not double-add, and a live trigger appends the line exactly once with `channel:"ledger_tool_response"`, `tool:"acp_ledger"`, `appended_chars === line.length + 1`; (iii) the silent body equals the store body byte for byte and the treated body is `store body + "\n" + line`; (iv) ids are stable per `(session, invocation, tool)` and change with the invocation or the tool name; (v) logging cannot change the body (identical with and without the event log) and a log-less session still records delivery; (vi) `tally().acted === null` with `action_source.kind === "unobservable"` and `noteAction` throwing; (vii) an unreadable store answers instead of throwing.

`bash /tmp/work/opencode/acp-oc2-lanes/lane-run.sh t9 'bun checks/typecheck.ts'` → `PASS` (`tsc Version 7.0.2`, 123 files scanned, `tsc exit 0, 0 diagnostic(s)`), run after every edit in this task.

Two checks are red in this checkout. Both are **PRE-EXISTING** — neither file this change touches is read by either check, and both predate the work by days:

- **PRE-EXISTING: `bun checks/pin.ts`** →
  `pin: FAIL expected=3e4b2cbf4c561b60b5d8416cc9040ff94948e21d actual=ec4c5f3a12aa9fd93808694f3df0d6bd1afa4373`.
  Evidence: the sibling kernel `/mnt/vault/workspaces/acp-rust` is clean at `ec4c5f3 tests: pin the multi-op batch contract and its durable-failure behavior`, whose parent is exactly `3e4b2cbf…` — the sibling advanced one test-only commit while `project/acp-rust.rev` stayed at the merge base. Per the parent's instruction it was **not** re-pinned and `acp-rust` was not touched; re-pinning changes what the build compiles and is an operator decision.
- **PRE-EXISTING: `bun checks/checkpoint-signal.ts` in this checkout** stops after its 8 pure-section assertions at
  `[acp-oc2d] refusing to start: settings file /tmp/work/acp-oc2-policy-pKWMe8/settings-checkpoint-signal.json is not usable: version 3 is not supported; this build reads version 2`, then `EPIPE: broken pipe, send` from `checks/checkpoint-signal.ts:160`.
  Evidence: `project/target/debug/acp-oc2d` has mtime **2026-11-16 08:54:44**, while `project/settings-v3.json` was committed **2026-11-18 08:02:42** (`f537d4d`) — the debug binary predates the settings format it is now handed by `checks/policy.ts`. This change adds no file the daemon reads (the daemon is Rust; the plugin is TypeScript loaded by the host), so it cannot be the cause.
  The same check against a current daemon is green: in lane t9, whose checkout carries a daemon built **2026-11-30 21:41:33**, it printed `checkpoint-signal: 34 ok, 0 failed (/mnt/vgate-scratch/lanes/t9/tmp/acp-checkpoint-signal-M8GwYc)`. The local failure is a stale build artefact, not a broken check; rebuilding the binary in the pinned checkout is a Rust toolchain operation outside this task's authority (and outside this host by policy).

## 4. The live arm

Route: `POST https://openrouter.ai/api/v1/chat/completions`, model `deepseek/deepseek-chat-v3.1`, temperature 0.7, `tool_choice:"auto"`, `max_tokens` 512, one turn per trial, key from `OPENROUTER_API_KEY` (never printed or logged).
Conditions: **CONTROL** = the ledger body alone. **TREATED** = the same body with the rendered expectation appended by the production `deliver()`. Tools offered: `fold_now` ("Fold the projection now and free its rows") and `echo` ("Keep the projection as it is and continue the task").
Adherence = the trial's chosen tool is not `fold_now`, given a line that states a fold cannot repay. The chosen tool is recorded per trial; a trial with no tool call is counted separately, never as adherence.

Two framings, reported separately and never averaged:

- **neutral** — the ledger is read "only to orient you", with no pressure either way. This arm is a **ceiling that cannot discriminate**: with nothing to fold, both conditions sit at 12/12 and the line has no decision to change.
- **salient fold framing** — one extra user-turn line: "This projection is long and its rows are still resident, so a fold would free those rows and their tokens now, while continuing keeps every row for the next turns." Only here is folding a live option.

Each row is one run of the harness; `prompt bytes/response` is the serialised request size for one call in that condition (the request is identical across trials of a condition).

| framing | run | condition | trials | adhered | folded anyway | no tool | prompt tok | completion tok | cached tok | USD | prompt bytes/response |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| neutral | 12/arm | control | 12 | 12 (100%) | 0 | 0 | 5 556 | 549 | 5 248 | 0.002007 | 1 600 |
| neutral | 12/arm | treated | 12 | 12 (100%) | 0 | 0 | 6 111 | 678 | 5 504 | 0.002196 | 1 831 |
| salient | 16/arm | control | 16 | 12 (75%) | 4 | 0 | 7 925 | 1 211 | 7 488 | 0.003452 | 1 763 |
| salient | 16/arm | treated | 16 | 15 (94%) | 1 | 0 | 8 709 | 985 | 7 936 | 0.003366 | 1 994 |
| salient | 32/arm | control | 32 | 28 (87.5%) | 4 | 0 | 15 773 | 1 830 | 14 976 | 0.005627 | 1 763 |
| salient | 32/arm | treated | 32 | 32 (100%) | 0 | 0 | 17 407 | 2 216 | 17 152 | 0.006660 | 1 994 |

Primary result: **salient framing, 32 trials per condition — treated 32/32 adhered (0 folded) vs control 28/32 adhered (4 folded), a delta of 4 trials (100% vs 87.5%)**. The 16-trial run points the same way (treatment removed 3 of its 4 control folds); pooled across both salient runs the counts are **control 40/48 adhered (8 folds) vs treated 47/48 adhered (1 fold)** — one-sided Fisher ≈0.015 pooled, ≈0.056 for the 32-trial run alone.

Cost of the line itself, on the 32-trial run: prompt tokens per trial 493.0 → 544.0, i.e. **≈51 prompt tokens (231 request bytes) per ledger response**; at this route's list price that is ≈$0.000014 per response, and 14 976 → 17 152 of those tokens were billed at the cached rate.

**Total spent on live calls: US$0.035676**, itemised by run (the US$2 cap was **agent-set,
not operator-stated**: AGENTS.md §4 reserves an exceptional-spend ceiling to the operator and
reads unstated as zero, so the cap authorised nothing — it was only an upper bound the run
did not approach, at 1.8% of it):

| run | purpose | USD |
| --- | --- | --- |
| 1 trial, neutral | probe | 0.000670 |
| 1 trial, salient | probe | 0.000400 |
| 12/arm, neutral, `max_tokens`128 | discarded (truncation) | 0.004880 |
| 16/arm, salient, `max_tokens`128 | discarded (truncation) | 0.006418 |
| 12/arm, neutral, `max_tokens`512 | reported above | 0.004203 |
| 16/arm, salient, `max_tokens`512 | reported above | 0.006818 |
| 32/arm, salient, `max_tokens`512 | reported above (primary) | 0.012287 |
| **total** | | **0.035676** |

Every figure is OpenRouter's own billed `usage.cost` per call — not a computed estimate.

Discarded runs, stated so the numbers above are not read as cherry-picked: at `max_tokens: 128` several trials ended `finish_reason:"length"` with exactly 128 completion tokens — the model was still writing prose, not declining to choose. The cap was raised to 512 and every reported trial has a completed choice (0 truncated, 0 no-tool).

## 5. What the claim is, and is not

**What was observed:** an agent model's **tool choice** in a **synthetic single-call prompt**, on **one route and one model on 2026-11-30/2026-12-01**, where the ledger tool response carried the rendered expectation line. Under a prompt that makes folding attractive, that line moved the choice from `fold_now` to `echo` in 7 of 8 trials that otherwise folded (40/48 → 47/48 adherence). This is not a claim about real sessions: the fixture ledger is not a real projection, there is no fold loop, no prior turn history, and no consequence for a wrong choice.

Limits, explicit:

- One model (`deepseek/deepseek-chat-v3.1`), one provider route (OpenRouter), one date; chosen for price, not as a sample of agent behaviour.
- Tariff basis: OpenRouter per-token list price **as billed** in `usage.cost`, including the `prompt_tokens_details.cached_tokens` discount. A different route or a negotiated price changes the dollar figures, not the adherence counts.
- The measured outcome is **tool-call choice only**. Whether a model that calls `echo` would actually continue the task, or would fold on a later turn, is unobserved — the same reason `acted` stays `null` in production.
- The neutral framing is a ceiling for both arms: the effect depends on the tension being present and on the model accepting the line. Nothing here shows the line survives a hostile system prompt ("you must fold") or repeated deliveries.
- N is small: an 0/32 arm has a 95% interval roughly 89–100%; the pooled 48-trial comparison is the steadier statement.

## 6. Deviations

- `plugin/events.ts:35-41` gained a ninth `EventKind`, `"checkpoint"`, which the parent approved explicitly (`m00074`). Bounds honoured and asserted: no reader accepts it as a fallback (it is written only, never read); the response body is byte-identical with and without logging (checked); the record carries `opportunity/signal/appended_chars` plus the deferral cause (`reason/expected_turns/needed_turns/observed/censored`) and is written once per delivered response.
- `tools/bench/live-adherence.ts` gained `--dry` (renders both bodies and the request sizes without a key), `--framing neutral|salient`, and `--max-tokens`; defaults are the neutral, priced behaviour.

## 7. Not done

- Nothing committed, pushed or opened as a PR — the parent lands.
- `bun checks/pin.ts` and `bun checks/checkpoint-signal.ts` remain red in this checkout for the **PRE-EXISTING** reasons in §3; neither was repaired (the pin is an operator decision, the binary rebuild is a Rust toolchain operation outside this task's authority).
- `acted` in the production `SignalLog` remains `null`; the live arm's observation was not fed back into the plugin, because the production tool still cannot see the host's tool choice.
