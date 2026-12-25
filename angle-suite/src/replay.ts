// Deterministic seeded offline replay simulator. Produces a full RawRun with
// request/row/fold/tool/manager-event records and diagnostic events. All
// metrics derived from replay are labeled offline-proxy, never live truth.
// Safety: pure computation; no I/O, no network, no paid provider calls.

import { effectiveConstantsForTask } from "./arms"
import { buildReplayBody, diffNormalizedBodies, normalizeRequestBodyJson } from "./cache"
import { buildDeterministicAnswer } from "./grader"
import type { FactDef, ProbeDef, SuiteConfig, TaskDef } from "./manifest"
import { countTokens, mulberry32, round, seedFromString, seededTextForTokens, sha256Hex } from "./tokenizer"
import type {
  Arm,
  EstimatorSample,
  FoldRec,
  ManagerEventRec,
  RawRun,
  RequestRec,
  RowRec,
  ToolCallRec,
} from "./types"

export type ReplayCaseId =
  | "default"
  | "fast-growth-backlog-drain"
  | "slow-summary-recovery"
  | "notice-interleaved"
  | "window-200k"
  | "window-1m"

export interface ReplayOptions {
  task: TaskDef
  arm: Arm
  seed: string
  config?: SuiteConfig
  caseId?: ReplayCaseId
  windowArm?: "200K" | "1M" | null
  facts?: FactDef[]
  probes?: ProbeDef[]
  failure?: { status: "unavailable" | "blocked" | "failed"; reason: string } | null
}

interface ShadowRow {
  rec: RowRec
  text: string
}

const TOOL_NAMES: Record<Arm, string[]> = {
  folder: ["ctx_fetch", "fold_search", "fold_expand", "fold_ledger"],
  bili: ["ctx_fetch", "search_context", "decompress", "acp_status"],
  control: ["ctx_fetch"],
}

function makeSummaryRow(tag: string, tokens: number, text: string): RowRec {
  const bytes = countTokens(text)
  return {
    hash: sha256Hex(text),
    role: "summary",
    tokens: bytes,
    isSummary: true,
    summaryTag: tag,
    chars: text.length,
  }
}

export function defaultCaseForTask(taskId: string): ReplayCaseId {
  if (taskId === "long-coding") return "fast-growth-backlog-drain"
  if (taskId === "long-synthesis") return "notice-interleaved"
  if (taskId === "needle") return "slow-summary-recovery"
  return "default"
}

export function simulateReplay(options: ReplayOptions): RawRun {
  const { task, arm, seed } = options
  const caseId = options.caseId ?? (options.windowArm === "200K" ? "window-200k" : options.windowArm === "1M" ? "window-1m" : defaultCaseForTask(task.id))
  const probes = options.probes ?? options.config?.needles.unanswerable ?? []
  const facts = options.facts ?? task.facts
  const envFault = null
  if (options.failure) {
    return {
      schema_version: "angle-suite.raw.v1",
      arm,
      task: task.id,
      mode: "replay",
      source: "unavailable",
      status: options.failure.status,
      reason: options.failure.reason,
      seed,
      requests: [],
      folds: [],
      toolCalls: [],
      managerEvents: [],
      estimatorSamples: [],
      finalOutput: "",
      errors: [options.failure.reason],
      env: { tokenizer: "offline-char4-v1", replay: true },
    }
  }

  const rng = mulberry32(seedFromString(seed))
  const model = options.config?.model ?? { provider: "stub", id: "deepseek-flash", context_window: 120000, output_limit: 8000 }
  const windowArm = options.windowArm ?? (caseId === "window-200k" ? "200K" : caseId === "window-1m" ? "1M" : undefined)
  const effectiveWindow = windowArm === "200K"
    ? 200000
    : windowArm === "1M"
      ? 1000000
      : task.window_tokens
  const effectiveTail = Math.min(task.keep_tail_tokens, Math.floor(effectiveWindow * 0.1))
  const keepTailTokens = effectiveTail
  const toolNames = TOOL_NAMES[arm]

  const requests: RequestRec[] = []
  const folds: FoldRec[] = []
  const toolCalls: ToolCallRec[] = []
  const managerEvents: ManagerEventRec[] = []
  const estimatorSamples: EstimatorSample[] = []

  let seq = 0
  let tMs = 0
  let eventSeq = 0
  let toolSeq = 0
  let foldSeq = 0
  let attemptCounter = new Map<number, number>()

  const addEvent = (kind: string, detail: Record<string, unknown>, tokens: number | null = null): ManagerEventRec => {
    const rec: ManagerEventRec = { seq: ++eventSeq, tMs: round(tMs, 3), kind, arm, detail, tokens, raw: null }
    managerEvents.push(rec)
    return rec
  }

  const totalPromptSteps = task.prompts
  const stepsPerPrompt = task.steps_per_prompt
  const totalSteps = Math.max(1, totalPromptSteps * stepsPerPrompt)

  // Per-arm parameters (deliberately different to make delta rows meaningful;
  // these are replay-proxy behaviors, not live arm measurements).
  // The bili fold schedule consumes the effective per-task, window-proportional
  // foldStartTokens (50% window: 60K/60K/40K on canonical tasks) instead of a
  // fixed absolute threshold or hardcoded projected window fraction. Folder's
  // rotation consumes the pinned folder range token constant.
  const effective = effectiveConstantsForTask(
    { id: task.id, window_tokens: effectiveWindow },
    { provider: model.provider, id: model.id, context_window: model.context_window, output_limit: model.output_limit },
  )
  const biliFoldStartTokens = Number(effective.bili.foldStartTokens)
  const folderRangeTokens = Number(effective.folder.fold_range_tokens)
  const biliStartRatio = biliFoldStartTokens / effectiveWindow
  const foldEvery = arm === "control"
    ? 0
    : arm === "folder"
      ? 3
      : Math.max(2, Math.floor(stepsPerPrompt * biliStartRatio))
  // Spread the arm's effective start/range token budget across the run's
  // rotation periods (totalSteps / foldEvery), so a bounded offline episode
  // exercises several folds deterministically instead of stalling on one
  // absolute threshold larger than the whole episode.
  const foldThreshold = arm === "bili"
    ? Math.max(1, Math.round((biliFoldStartTokens * foldEvery) / totalSteps))
    : arm === "folder"
      ? Math.max(1, Math.round((folderRangeTokens * foldEvery) / totalSteps))
      : Number.POSITIVE_INFINITY
  const summaryTokensTarget = arm === "bili" ? 1400 : 1100
  const foldLatencyBase = arm === "bili" ? 3200 : 650
  const summaryLatencyBase = arm === "bili" ? 2600 : 550

  const factsText = facts.map((f) => f.answer).join("\n")
  const visibleFacts: FactDef[] = (() => {
    if (arm !== "bili") return [...facts]
    // Simulated async late-summary loss for the needle slow-recovery case only.
    if (task.id === "needle" && caseId === "slow-summary-recovery" && facts.length > 0) return facts.slice(0, facts.length - 1)
    return [...facts]
  })()

  // Rows shadow conversation.
  let rows: ShadowRow[] = []
  let messagesTokens = 0
  let previousMainBody: string | null = null

  const systemText = `offline angle-suite scripted session: ${task.id}; arm=${arm}; seed=${seed}`
  const systemTokens = countTokens(systemText)
  const toolDescriptions = toolNames.map((name) => `${name}: offline stub tool`).join("\n")
  const toolsTokens = countTokens(toolDescriptions)

  // Add user prompt row for prompt 0 before first request.
  let currentPrompt = 0
  const pushRow = (role: string, text: string, isSummary = false, summaryTag: string | null = null): ShadowRow => {
    const rec: RowRec = {
      hash: sha256Hex(text),
      role,
      tokens: countTokens(text),
      isSummary,
      summaryTag,
      chars: text.length,
    }
    const shadow = { rec, text }
    rows.push(shadow)
    messagesTokens += rec.tokens
    return shadow
  }

  const rowsToRowRecs = (): RowRec[] => rows.map((r) => ({ ...r.rec }))
  const bodyText = (): string => {
    const body = buildReplayBody(
      `${model.provider}/${model.id}`,
      rows.map((r) => ({ role: r.rec.role, text: r.text })),
      toolNames,
    )
    return normalizeRequestBodyJson(body)
  }

  const doFold = (triggerRequestSeq: number, nextMainSeq: number): FoldRec | null => {
    if (arm === "control") return null
    if (rows.length < 3) return null
    // Keep the tail worth keepTailTokens in the newest rows; fold the rest.
    let tail = 0
    let keepFrom = rows.length
    for (let i = rows.length - 1; i >= 0; i--) {
      tail += rows[i].rec.tokens
      if (tail > keepTailTokens) break
      keepFrom = i
    }
    if (keepFrom <= 1) return null
    const coveredRows = rows.slice(0, keepFrom)
    const coveredTokens = coveredRows.reduce((sum, r) => sum + r.rec.tokens, 0)
    if (coveredTokens < 500) return null
    foldSeq++
    const foldIndex = foldSeq
    const tag = `fold#${foldIndex}`
    const summaryText = `[compressed ${tag}] key facts retained:\n${factsText}\n` + seededTextForTokens(`${seed}:${task.id}:${arm}:${tag}`, Math.max(50, summaryTokensTarget - countTokens(factsText)))
    const summaryTokens = countTokens(summaryText)
    const summaryReqSeq = ++seq
    const summaryDuration = Math.round(summaryLatencyBase * (0.85 + rng() * 0.3))
    tMs += summaryDuration
    const summaryReq: RequestRec = {
      seq: summaryReqSeq,
      kind: "summary",
      prompt: currentPrompt,
      durationMs: summaryDuration,
      systemTokens: 0,
      toolsTokens: 0,
      messagesTokens: coveredTokens,
      totalTokens: coveredTokens + summaryTokens,
      bodyBytes: summaryText.length,
      bodySha256: sha256Hex(summaryText),
      normalizedBodyBytes: summaryText.length,
      rows: [],
      tags: [tag, "summary-request"],
      summaryTag: tag,
      toolNames: [],
      toolCallId: null,
      toolResult: null,
      usage: {
        inputTokens: Math.min(coveredTokens, 20000),
        outputTokens: summaryTokens,
        cacheReadTokens: 0,
        cacheCreationTokens: 0,
        summariser: true,
      },
      managerEstimateTokens: Math.round(coveredTokens * 0.96),
      cacheChanged: null,
      rawBodyPath: null,
    }
    requests.push(summaryReq)

    const isDelayed = caseId === "slow-summary-recovery" && task.id === "needle"
    const injectedDelay = isDelayed ? (arm === "bili" ? 4500 : 900) : 0
    const foldLatency = Math.round(foldLatencyBase + injectedDelay * 0.2 + rng() * 150)
    tMs += foldLatency
    let discarded = false
    let pending = false
    let delivered = true
    let attempt = 1
    let fault: string | null = null
    let error: string | null = null
    let hardStop = false

    if (arm === "bili" && task.id === "long-synthesis" && caseId === "notice-interleaved" && foldIndex === 2) {
      // Async fold discarded because notice wall released after its commit raced.
      discarded = true
      delivered = false
      fault = "notice_wall_release"
      error = "summary discarded after notice wall release"
    } else if (arm === "bili" && isDelayed) {
      // Slow summary times out once, is retried and recovered without a new request.
      attempt = 2
      fault = "summary_timeout"
      error = null
      tMs += 600
    } else if (arm === "bili" && caseId === "fast-growth-backlog-drain" && foldIndex === 2) {
      // Backlog enters and drains within the same run.
      pending = false
    }
    if (arm === "bili" && foldIndex === 4 && caseId === "fast-growth-backlog-drain") {
      hardStop = false
    }

    const beforeTokens = messagesTokens + systemTokens + toolsTokens
    const newMessagesTokens = messagesTokens - coveredTokens + summaryTokens
    const afterTokens = newMessagesTokens + systemTokens + toolsTokens
    const removed = Math.max(0, coveredTokens - summaryTokens)

    // Replace covered rows with one summary row.
    const tagRow = makeSummaryRow(tag, summaryTokens, summaryText)
    rows = [{ rec: tagRow, text: summaryText }, ...rows.slice(keepFrom)]
    messagesTokens = rows.reduce((sum, r) => sum + r.rec.tokens, 0)

    const fold: FoldRec = {
      seq: foldIndex,
      attempt,
      reason: task.id === "needle" ? "window_pressure" : "range_due",
      triggeredAtRequestSeq: triggerRequestSeq,
      requested: true,
      delivered,
      discarded,
      pending,
      summaryTokensWritten: summaryTokens,
      summaryTokensAccepted: delivered ? summaryTokens : null,
      coveredTokens,
      proxyTokensRemoved: delivered ? removed : 0,
      firstMainRequestSeq: nextMainSeq,
      latencyMs: foldLatency,
      managerEstimateTokens: Math.round(coveredTokens * 0.97),
      fault,
      hardStop,
      error,
      detail: {
        prompt_chars: coveredTokens * 4,
        prompt_tokens: coveredTokens,
        target_tokens: summaryTokensTarget,
        bound_tokens: Math.max(summaryTokensTarget, Math.round(summaryTokensTarget * 1.25)),
        output_tokens: summaryTokens,
        before_after_tokens: { before: beforeTokens, after: afterTokens, floor_after: Math.min(beforeTokens, afterTokens) },
        generate_latency_ms: summaryDuration,
        commit_latency_ms: foldLatency,
      },
    }
    folds.push(fold)
    attemptCounter.set(foldIndex, attempt)

    // Manager events for fold lifecycle and diagnostics.
    addEvent("plan", {
      fold_seq: foldIndex,
      range: { start: 0, end: keepFrom },
      eligible_mass: coveredTokens,
      release: removed,
      floor_components: { protected: 20000, tail: keepTailTokens, output: Math.round(effectiveWindow * 0.1) },
      effective_daemon_limit: effectiveWindow,
      target_tokens: summaryTokensTarget,
      folded: true,
    }, coveredTokens)
    addEvent("fold_trigger", { fold_seq: foldIndex, trigger_request: triggerRequestSeq, without_new_request: isDelayed && attempt === 2 }, coveredTokens)
    if (isDelayed) {
      addEvent("summary_start", { fold_seq: foldIndex, injected_delay_ms: injectedDelay, lease_id: `lease-${foldIndex}`, attempt }, summaryTokens)
      addEvent("lease_start", { fold_seq: foldIndex, lease_id: `lease-${foldIndex}`, timeout_ms: arm === "bili" ? 3000 : 15000 }, null)
      if (arm === "bili" && attempt === 2) {
        addEvent("summary_timeout", { fold_seq: foldIndex, lease_id: `lease-${foldIndex}`, timeout_ms: 3000, recovered: true }, null)
        addEvent("lease_end", { fold_seq: foldIndex, lease_id: `lease-${foldIndex}`, expired: true }, null)
        addEvent("summary_start", { fold_seq: foldIndex, injected_delay_ms: 0, lease_id: `lease-${foldIndex}-retry`, attempt: 2 }, summaryTokens)
      }
      addEvent("summary_end", { fold_seq: foldIndex, recovered: true, attempt, catch_up: true }, summaryTokens)
      addEvent("backlog", { backlog: attempt === 2 && arm === "bili" ? 1 : 0, drained: true, folds_to_recover: 1 }, null)
    } else {
      addEvent("summary_start", { fold_seq: foldIndex, injected_delay_ms: 0, attempt }, summaryTokens)
      addEvent("summary_end", { fold_seq: foldIndex, recovered: true, attempt }, summaryTokens)
    }
    addEvent(discarded ? "fold_discarded" : "fold_delivered", {
      fold_seq: foldIndex,
      attempt,
      covered_tokens: coveredTokens,
      summary_tokens: summaryTokens,
      removed_tokens: removed,
      commit_result: discarded ? "discarded" : "committed",
    }, delivered ? summaryTokens : null)
    return fold
  }

  for (let step = 0; step < totalSteps; step++) {
    const prompt = Math.min(totalPromptSteps - 1, Math.floor(step / stepsPerPrompt))
    if (prompt !== currentPrompt) {
      currentPrompt = prompt
      pushRow("user", `TASK ${task.id} prompt ${prompt + 1}: continue the staged work deterministically.`)
    } else if (step === 0) {
      currentPrompt = 0
      pushRow("user", `TASK ${task.id} prompt 1: begin the staged work deterministically.`)
    }

    // Main model request records current context BEFORE this step's tool result.
    const mainSeq = ++seq
    const body = bodyText()
    const changed = diffNormalizedBodies(previousMainBody, body)
    previousMainBody = body
    const duration = Math.round(140 + rng() * 220 + (arm === "bili" ? 40 : 0))
    tMs += duration
    const rowsSnapshot = rowsToRowRecs()
    const totalTokens = systemTokens + toolsTokens + messagesTokens
    const cacheRead = step > 0 && arm !== "control"
      ? Math.max(0, Math.min(messagesTokens, Math.round((messagesTokens - changed.changedBytes / 4) * 0.4)))
      : 0
    const mainReq: RequestRec = {
      seq: mainSeq,
      kind: "main",
      prompt,
      durationMs: duration,
      systemTokens,
      toolsTokens,
      messagesTokens,
      totalTokens,
      bodyBytes: Buffer.byteLength(body, "utf8"),
      bodySha256: sha256Hex(body),
      normalizedBodyBytes: Buffer.byteLength(body, "utf8"),
      rows: rowsSnapshot,
      tags: [`prompt:${prompt}`, `step:${step}`],
      summaryTag: null,
      toolNames,
      toolCallId: null,
      toolResult: null,
      usage: {
        inputTokens: Math.max(0, totalTokens - cacheRead),
        outputTokens: 160 + Math.round(rng() * 80),
        cacheReadTokens: cacheRead,
        cacheCreationTokens: 0,
        summariser: false,
      },
      managerEstimateTokens: Math.round(totalTokens * (arm === "control" ? 1 : 0.96)),
      cacheChanged: changed,
      rawBodyPath: null,
    }
    requests.push(mainReq)
    estimatorSamples.push({
      kind: "daemon-chars4",
      estimateTokens: Math.ceil((messagesTokens * 4) / 4),
      tokenizerTokens: messagesTokens,
      requestSeq: mainSeq,
      foldSeq: null,
    })
    estimatorSamples.push({
      kind: "plugin-estimate",
      estimateTokens: Math.round(messagesTokens * (arm === "control" ? 1 : 0.97)),
      tokenizerTokens: messagesTokens,
      requestSeq: mainSeq,
      foldSeq: null,
    })

    // Tool call generated by the model on this step.
    const isRetrievalArm = arm !== "control"
    const doRetrieval = isRetrievalArm && (task.retrieval || task.id === "needle") && step % Math.max(2, stepsPerPrompt - 1) === 1
    const duplicateEvery = Math.max(2, task.duplicate_fetch_every)
    const duplicateFetch = step > 0 && step % duplicateEvery === 0
    const fetchPath = duplicateFetch ? "src/step0.ts" : `src/step${step}.ts`
    let toolName = "ctx_fetch"
    let category: ToolCallRec["category"] = "fetch"
    let input: Record<string, unknown> = { path: fetchPath }
    let resultText = seededTextForTokens(`${seed}:${task.id}:${arm}:tool:${step}`, task.tokens_per_step)
    let resultTokens = countTokens(resultText)
    if (doRetrieval) {
      const isSearch = step % 2 === 1
      if (arm === "folder") {
        toolName = isSearch ? "fold_search" : "fold_expand"
        category = isSearch ? "search" : "expand"
        input = isSearch ? { query: `fact ${task.id} step ${step}` } : { handle: `fold#${Math.max(1, foldSeq)}`, depth: "full" }
      } else {
        toolName = isSearch ? "search_context" : "decompress"
        category = isSearch ? "search" : "expand"
        input = isSearch ? { query: `fact ${task.id} step ${step}` } : { token: `fold#${Math.max(1, foldSeq)}` }
      }
      resultText = `retrieved facts:\n${factsText}`
      resultTokens = countTokens(resultText)
    } else if (step === 0) {
      // Early facts arrive in the first tool result.
      resultText = `file notes:\n${factsText}\n` + seededTextForTokens(`${seed}:${task.id}:${arm}:tool:${step}`, Math.max(50, task.tokens_per_step - countTokens(factsText)))
      resultTokens = countTokens(resultText)
    }
    const toolLatency = Math.round(35 + rng() * 90)
    tMs += toolLatency
    const callId = `call_${String(toolSeq + 1).padStart(4, "0")}`
    const toolCall: ToolCallRec = {
      seq: ++toolSeq,
      requestSeq: mainSeq,
      id: callId,
      name: toolName,
      category,
      input,
      inputSignature: JSON.stringify(input),
      resultTokens,
      resultSha: sha256Hex(resultText),
      success: true,
      latencyMs: toolLatency,
      replacedByFoldReceipt: false,
      error: null,
    }
    toolCalls.push(toolCall)

    // Append the tool result as the next message row.
    pushRow("tool", `[tool:${toolName}] ${resultText}`)

    // Decide whether to fold after this step (leaving the last step's result visible).
    // Rotation is periodic per arm and the due threshold is derived from the
    // effective baseline constants (bili window-proportional foldStartTokens).
    if (foldEvery > 0 && (step + 1) % foldEvery === 0 && step < totalSteps - 1) {
      const projected = messagesTokens + systemTokens + toolsTokens
      if (projected >= foldThreshold) {
        const nextMainSeq = seq + 2 // one summary request + next main request
        doFold(mainSeq, nextMainSeq)
      }
    }
  }

  // Final answer produced by the deterministic scripted model. Facts are
  // present only if retained in the visible context/summary for that arm.
  const visibleText = visibleFacts.map((f) => f.answer).join("\n")
  const finalOutput = buildDeterministicAnswer(task.id, visibleText, facts, probes)

  // Diagnostics manager events: notices, plan refusals (all 4 reasons), floor
  // composition, blocked buckets, calibration, fast-growth backlog drain.
  const noticeRows = [
    { id: "notice-1", name: "agent contract", role: "system", group: "contracts", size_bytes: 1820, size_tokens: Math.ceil(1820 / 4) },
    { id: "notice-2", name: "task prompt", role: "user", group: "scenario", size_bytes: 640, size_tokens: 160 },
    { id: "notice-3", name: "tool receipt", role: "tool", group: "history", size_bytes: 4096, size_tokens: 1024 },
  ]
  const walls = caseId === "notice-interleaved" ? ["unnamed_barrier", "release_floor"] : []
  addEvent("notice", {
    rows: noticeRows,
    walls,
    run_mass_each_side: { before_wall: Math.round(effectiveWindow * 0.42), after_wall: Math.round(effectiveWindow * 0.31) },
    folds_per_stretch: { before_wall: Math.max(0, folds.length - 1), after_wall: folds.length > 0 ? 1 : 0 },
  }, null)
  if (caseId === "notice-interleaved") {
    addEvent("notice_wall", { wall: "unnamed_barrier", active: true, rows: noticeRows.length }, null)
    addEvent("fold_blocked", { cause: "notice_wall", ms: 1200 }, null)
    addEvent("notice_wall", { wall: "release_floor", active: true, rows: noticeRows.length }, null)
    addEvent("fold_blocked", { cause: "floor", ms: 800 }, null)
  }

  // Plan refusal records covering the four baseline refusal reasons.
  const refusalReasons = ["benefit_below_floor", "under_floor", "fit_span", "exhausted"]
  for (let i = 0; i < refusalReasons.length; i++) {
    if (arm === "control") break
    addEvent("plan_refusal", {
      range: { start: i * 4, end: (i + 1) * 4 },
      eligible_mass: Math.round(effectiveWindow * 0.05),
      release: Math.round(effectiveWindow * 0.01),
      floor_components: { protected: 20000, tail: keepTailTokens, output: Math.round(effectiveWindow * 0.1) },
      reason: refusalReasons[i],
      refused: true,
      effective_daemon_limit: effectiveWindow,
      target_tokens: summaryTokensTarget,
    }, null)
  }
  if (arm !== "control") {
    addEvent("calibration", { learned: arm === "folder", samples: requests.length, mean_ratio: arm === "folder" ? 1.02 : 0.96, estimator_prior: 0.3125, safety_factor: 1.05 }, null)
    addEvent("floor", {
      protected_tokens: 20000,
      tail_tokens: keepTailTokens,
      output_floor_tokens: Math.round(effectiveWindow * 0.1),
      tier_mass_tokens: messagesTokens,
      tier_count: rows.length,
      rollup_eligible: true,
      unreachable_tier: false,
    }, messagesTokens)
    const blockedCauses = arm === "folder"
      ? [["no_due_range", 300], ["floor", 220], ["per_turn_cap", 140]]
      : [["running_proposal", 500], ["summary_generation", 900], ["timeout", 300], ["lease", 250], ["unresolved_commit", 450], ["work_budget", 180], ["provider_latency", 120]]
    for (const [cause, ms] of blockedCauses) addEvent("fold_blocked", { cause, ms }, null)
  }
  if (caseId === "fast-growth-backlog-drain" && arm !== "control") {
    addEvent("backlog", { backlog: 3, drained: true, drain_steps: 2, per_stretch: [1, 2] }, null)
    addEvent("fold_trigger", { without_new_request: true, reason: "backlog_drain" }, null)
  }

  const env: Record<string, unknown> = {
    replay: true,
    tokenizer: "offline-char4-v1",
    model_provider: model.provider,
    model_id: model.id,
    window_arm: windowArm ?? `${Math.round(effectiveWindow / 1000)}K`,
    window_tokens: effectiveWindow,
    effective_daemon_limit: effectiveWindow,
    effective_range_tokens: Math.max(0, effectiveWindow - keepTailTokens),
    effective_tail_tokens: keepTailTokens,
    effective_target_tokens: summaryTokensTarget,
    effective_floor_tokens: 20000 + keepTailTokens + Math.round(effectiveWindow * 0.1),
    protected_recent_tokens: 20000,
    floor_tokens: 20000 + keepTailTokens + Math.round(effectiveWindow * 0.1),
    config_sha: sha256Hex(`${task.id}:${arm}:${seed}:${caseId}:${effectiveWindow}`).slice(0, 24),
    fault: envFault,
    case_id: caseId,
    fold_schedule: {
      fold_every_steps: foldEvery,
      total_steps: totalSteps,
      threshold_tokens: Number.isFinite(foldThreshold) ? foldThreshold : null,
      bili_fold_start_tokens: biliFoldStartTokens,
      folder_range_tokens: folderRangeTokens,
    },
    effective_constants: effective,
  }

  return {
    schema_version: "angle-suite.raw.v1",
    arm,
    task: task.id,
    mode: "replay",
    source: "offline-proxy",
    status: "ok",
    reason: null,
    seed,
    requests,
    folds,
    toolCalls,
    managerEvents,
    estimatorSamples,
    finalOutput,
    errors: [],
    env,
  }
}

export const REPLAY_CASES: ReplayCaseId[] = [
  "fast-growth-backlog-drain",
  "slow-summary-recovery",
  "notice-interleaved",
  "window-200k",
  "window-1m",
]
