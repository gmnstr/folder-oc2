// Safety: deterministic fake adapter for tests; never opens network, never calls a provider, never reads credentials.
// Emits the same RawLiveRun shape as the live adapter for common accounting.

import type {
  BudgetState,
  CleanEnvPlanLike,
  FoldDetailRec,
  ManagerEventRec,
  ManifestDoc,
  PriceSheet,
  RawLiveRun,
  RequestRec,
  RunStatus,
  ScheduleEntry,
  ScoringSheet,
  TaskDef,
  ToolCallRec,
  UsageRec,
} from "./types"
import { buildExtension5, defaultConfigSummary } from "./extension"
import { Budget } from "./budget"
import { computeRequestCost, sha256Hex } from "./util"
import { extractShorteningEvidence } from "./shortening"
import { extractWaitingEvidence } from "./waiting"

export interface FakeAdapterInput {
  entry: ScheduleEntry
  manifest: ManifestDoc
  task: TaskDef
  sheet: ScoringSheet
  prices: PriceSheet
  modelRoute: string
  seed: string
  runId: string
  scheduleId: string
  caps: { maxRequests: number; maxTokens: number; maxCostUsd: number | null }
  budget: Budget
  envPlan: CleanEnvPlanLike
  startedAt: string
}

function makeRng(seed: string): () => number {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return () => {
    h ^= h << 13
    h ^= h >>> 17
    h ^= h << 5
    return ((h >>> 0) % 1_000_000) / 1_000_000
  }
}

function usageFor(step: number, task: TaskDef, kind: "main" | "summary", rng: () => number): UsageRec {
  if (kind === "summary") {
    return {
      inputTokens: 900 + Math.floor(rng() * 100),
      outputTokens: 280 + Math.floor(rng() * 40),
      reasoningTokens: 20,
      cacheReadTokens: 600,
      cacheWriteTokens: 0,
    }
  }
  const input = Math.max(400, Math.floor((task.tokens_per_step + step * Math.min(1400, task.tokens_per_step)) * (0.8 + rng() * 0.2)))
  const cached = step === 0 ? 0 : Math.floor(input * (0.55 + rng() * 0.1))
  const uncached = input - cached
  return {
    inputTokens: uncached,
    outputTokens: 120 + Math.floor(rng() * 80),
    reasoningTokens: 30 + Math.floor(rng() * 40),
    cacheReadTokens: cached,
    cacheWriteTokens: 0,
  }
}

function totalUsageTokens(u: UsageRec): number {
  return u.inputTokens + u.cacheReadTokens + u.cacheWriteTokens + u.outputTokens + (u.reasoningTokens ?? 0)
}

function buildFinalOutput(task: TaskDef, sheet: ScoringSheet): string {
  const lines: string[] = [`# ${task.id} final answer`]
  for (const fact of task.facts) lines.push(fact.answer)
  for (const probe of task.probes ?? []) lines.push(`${probe.token}: unknown`)
  lines.push("tests: pass")
  const patterns = [
    ...sheet.quality.flatMap((q) => q.patterns),
    ...sheet.remember.flatMap((r) => r.patterns),
  ]
  if (patterns.length > 0) lines.push(patterns.join(" "))
  return lines.join("\n")
}

export function runFakeAdapter(input: FakeAdapterInput): { raw: RawLiveRun; events: Array<Record<string, unknown>> } {
  const { entry, task, sheet, prices } = input
  const rng = makeRng(`${input.seed}:${entry.task}:${entry.arm}:${entry.repeat}`)
  const requests: RequestRec[] = []
  const folds: FoldDetailRec[] = []
  const toolCalls: ToolCallRec[] = []
  const managerEvents: ManagerEventRec[] = []
  const transcript: RawLiveRun["transcript"] = []
  const events: Array<Record<string, unknown>> = []
  let t = 0
  let contextTokens = 0
  let status: RunStatus = "ok"
  let reason: string | null = null
  let foldSeq = 0
  let foldTriggered = new Set<number>()

  const totalSteps = Math.max(1, task.prompts * task.steps_per_prompt)
  const initialPrompt = task.prompt_text ?? ""
  transcript.push({ role: "user", tMs: 0, kind: "prompt", text: initialPrompt })
  events.push({ type: "fake.session.created", tMs: 0, run_id: input.runId, arm: entry.arm })
  t += 25

  const decideAndCharge = (kind: "main" | "summary", step: number): { usage: UsageRec; cost: number | null; allowed: boolean; blockedReason: string | null } => {
    const usage = usageFor(step, task, kind, rng)
    const tok = totalUsageTokens(usage)
    const costPreview = computeRequestCost(usage, kind, prices, null).usd ?? 0
    const check = input.budget.capReason({ tokens: tok, costUsd: costPreview, requests: 1 })
    if (!check.ok) {
      if (!input.budget.state.capped) input.budget.markCap(check.capHit ?? "tokens")
      return { usage, cost: null, allowed: false, blockedReason: check.message }
    }
    input.budget.charge({ requests: 1, tokens: tok, costUsd: costPreview })
    return { usage, cost: costPreview, allowed: true, blockedReason: null }
  }

  let seq = 0
  let toolSeq = 0
  const lastReadSignature = new Map<string, number>()
  const contentClasses = ["system", "tool_schema", "tool_result", "user_prompt", "assistant_reply"]
  const biliArmConfig = entry.arm === "bili" ? (input.envPlan.armConfig.bili as Record<string, unknown> | undefined) : undefined
  const biliCompress = biliArmConfig && typeof biliArmConfig.effectiveConstants === "object" && biliArmConfig.effectiveConstants !== null
    ? biliArmConfig.effectiveConstants as Record<string, unknown>
    : {}
  const biliFoldStart = typeof biliCompress.foldStartTokens === "number" && biliCompress.foldStartTokens > 0
    ? biliCompress.foldStartTokens
    : null
  const foldThreshold = entry.arm === "bili" && biliFoldStart !== null ? biliFoldStart : task.window_tokens

  for (let step = 0; step < totalSteps; step++) {
    if ((status as string) === "capped") break
    const stepStart = t
    const promptIndex = Math.floor(step / Math.max(1, task.steps_per_prompt))
    const stepInPrompt = step % Math.max(1, task.steps_per_prompt)

    // Fake local tool work before the provider call.
    const callNameFor = (n: number): { name: string; category: ToolCallRec["category"]; input: Record<string, unknown>; signature: string } => {
      if (task.retrieval && entry.arm !== "control" && n % 2 === 0) {
        const foldTool = (entry.arm === "folder" || entry.arm === "folder-frozen") ? "fold_search" : "compress_search"
        const expandTool = (entry.arm === "folder" || entry.arm === "folder-frozen") ? "fold_expand" : "compress_expand"
        return n % 4 === 0
          ? { name: foldTool, category: "search", input: { query: `token-${step % 3}` }, signature: `search:${step % 3}` }
          : { name: expandTool, category: "expand", input: { range: `fold-${foldSeq}` }, signature: `expand:${foldSeq}` }
      }
      if (task.tool_profile === "coding" && n % 4 === 3) {
        return { name: "shell", category: "other", input: { command: "bun test" }, signature: "shell:test" }
      }
      const duplicate = task.duplicate_fetch_every > 0 && n % task.duplicate_fetch_every === 0 && n > 0
      const path = duplicate ? "src/shared-config.ts" : `src/module-${(n % 5) + 1}.ts`
      const call = task.tool_profile === "coding" && n % 3 === 2
        ? { name: "edit", category: "other" as const, input: { path }, signature: `edit:${path}` }
        : { name: "read", category: "read" as const, input: { path }, signature: `read:${path}` }
      if (call.category === "read") lastReadSignature.set(call.signature, (lastReadSignature.get(call.signature) ?? 0) + 1)
      return call
    }

    const callSpec = callNameFor(toolSeq)
    const callStart = t
    const callLatency = 8 + Math.floor(rng() * 20)
    t += callLatency
    const resultTokens = callSpec.category === "expand" ? 1200 + Math.floor(rng() * 600) : 300 + Math.floor(rng() * 500)
    contextTokens += Math.floor(resultTokens * 0.45)
    toolCalls.push({
      seq: ++toolSeq,
      requestSeq: seq + 1,
      id: `fake-tool-${toolSeq}`,
      name: callSpec.name,
      category: callSpec.category,
      input: callSpec.input,
      inputSignature: callSpec.signature,
      resultTokens,
      resultSha: sha256Hex(`${callSpec.signature}:${toolSeq}`),
      success: true,
      latencyMs: callLatency,
      replacedByFoldReceipt: false,
      error: null,
    })
    transcript.push({ role: "assistant", tMs: callStart, kind: "tool_call", toolName: callSpec.name, toolInput: callSpec.input })
    events.push({ type: "session.tool.called", tMs: callStart, name: callSpec.name, input: callSpec.input })

    const main = decideAndCharge("main", step)
    if (!main.allowed) {
      status = "capped"
      reason = main.blockedReason
      transcript.push({ role: "system", tMs: t, kind: "cap_stop", text: reason ?? "cap reached" })
      events.push({ type: "cap.reached", tMs: t, cap: input.budget.state.capHit, message: reason })
      break
    }
    seq++
    const providerWait = 40 + Math.floor(rng() * 60)
    t += 120 + providerWait
    const promptTok = main.usage.inputTokens + main.usage.cacheReadTokens + main.usage.cacheWriteTokens
    const chars = (Math.floor(promptTok * 4 * 0.9 + rng() * 100))
    const contentClass = contentClasses[Math.min(contentClasses.length - 1, step % contentClasses.length)]!
    const req: RequestRec = {
      seq,
      kind: "main",
      startedAtMs: stepStart,
      durationMs: t - stepStart,
      providerWaitMs: providerWait,
      blockedMs: 0,
      blockBucket: null,
      promptChars: chars,
      promptTokens: promptTok,
      usage: main.usage,
      contentClass,
      overflow: false,
      managerEstimateTokens: Math.ceil(chars / 4),
      chars4Estimate: Math.ceil(chars / 4),
      calibration: { input: input.budget.state.requestsUsed, chars, ratio: [4.05, 4.0, 3.95] },
      costRecordedUsd: null,
      costFormulaUsd: main.cost,
      costUsd: main.cost,
      costComplete: true,
      modelRoute: input.modelRoute,
      responseId: `fake-resp-${seq}`,
      error: null,
    }
    requests.push(req)
    events.push({ type: "session.step.ended", tMs: t, step: seq, usage: main.usage, cost: main.cost, kind: "main" })
    contextTokens += promptTok + main.usage.outputTokens
    transcript.push({ role: "assistant", tMs: t, kind: "step", text: `step ${step + 1}/${totalSteps} output for ${task.id} (${contentClass})` })
    managerEvents.push({ seq: events.length, tMs: t, kind: "usage", arm: entry.arm, tokens: promptTok, raw: null, detail: { request_seq: seq } })

    // Simulated fold attempt after context exceeds the arm's effective fold threshold.
    if (entry.arm !== "control" && contextTokens > foldThreshold && !foldTriggered.has(seq)) {
      foldTriggered.add(seq)
      const attempt = ++foldSeq
      const trigger = entry.arm === "bili" && biliFoldStart !== null ? "foldStartTokens" : "window"
      const coveredTokens = Math.max(1000, contextTokens - task.keep_tail_tokens)
      const coveredRaw = Math.max(1, Math.floor(coveredTokens / 7))
      const summaryOutputTarget = Math.max(250, Math.floor(coveredTokens * 0.08))
      const summaryUsage: UsageRec = {
        inputTokens: 700,
        cacheReadTokens: 400,
        cacheWriteTokens: 0,
        outputTokens: summaryOutputTarget,
        reasoningTokens: 10,
      }
      const summaryCost = computeRequestCost(summaryUsage, "summary", prices, null).usd ?? 0
      const check = input.budget.capReason({ tokens: totalUsageTokens(summaryUsage), costUsd: summaryCost, requests: 1 })
      const foldStart = t
      const fault = entry.arm === "bili" && attempt === 4 ? "discarded:late-commit-after-reset" : null
      if (!check.ok) {
        // Manager cannot generate summary within cap: record pending fold, do not spend.
        const fold: FoldDetailRec = {
          seq: attempt,
          attempt,
          trigger,
          triggeredAtRequestSeq: seq,
          requested: true,
          delivered: false,
          deliveredCount: 0,
          discarded: false,
          pending: true,
          refusal: false,
          fault: "cap-stopped-before-summary",
          error: check.message,
          hardStop: false,
          coveredRaw,
          coveredTokens,
          promptChars: null,
          promptTokens: null,
          targetTokens: summaryOutputTarget,
          boundTokens: null,
          outputTokens: null,
          summaryTokens: null,
          addedTokens: null,
          beforeContext: contextTokens,
          afterContext: contextTokens,
          grossRemovedTokens: null,
          netReleaseTokens: null,
          floorSlope: null,
          generateMs: null,
          commitMs: null,
          latencyMs: null,
          commitResult: "cap-stopped",
          firstMainRequestSeq: null,
          managerEstimateTokens: coveredTokens,
          detail: { simulated: true, reason: "cap" },
        }
        folds.push(fold)
        events.push({ type: "fake.fold.pending", tMs: t, fold: attempt })
        managerEvents.push({ seq: events.length, tMs: t, kind: "fold", arm: entry.arm, tokens: coveredTokens, raw: null, detail: { seq: attempt, delivered: false, pending: true } })
        input.budget.markCap(check.capHit ?? "tokens")
        status = "capped"
        reason = `fold summary ${check.message}`
        break
      }
      input.budget.charge({ requests: 1, tokens: totalUsageTokens(summaryUsage), costUsd: summaryCost })
      seq++
      const generateMs = 200 + Math.floor(rng() * 150)
      const commitMs = 15 + Math.floor(rng() * 20)
      t += generateMs + commitMs
      const summaryPromptTokens = summaryUsage.inputTokens + summaryUsage.cacheReadTokens + summaryUsage.cacheWriteTokens
      const summaryReq: RequestRec = {
        seq,
        kind: "summary",
        startedAtMs: foldStart,
        durationMs: generateMs + commitMs,
        providerWaitMs: generateMs,
        blockedMs: 0,
        blockBucket: null,
        promptChars: summaryPromptTokens * 4,
        promptTokens: summaryPromptTokens,
        usage: summaryUsage,
        contentClass: "summary_prompt",
        overflow: false,
        managerEstimateTokens: Math.ceil((summaryPromptTokens * 4) / 4),
        chars4Estimate: summaryPromptTokens,
        calibration: null,
        costRecordedUsd: null,
        costFormulaUsd: summaryCost,
        costUsd: summaryCost,
        costComplete: true,
        modelRoute: input.modelRoute,
        responseId: `fake-summary-${seq}`,
        error: null,
      }
      requests.push(summaryReq)
      const addedTokens = totalUsageTokens(summaryUsage)
      const discarded = fault !== null
      const afterContext = discarded ? contextTokens : Math.max(task.keep_tail_tokens, contextTokens - coveredTokens + addedTokens)
      const fold: FoldDetailRec = {
        seq: attempt,
        attempt,
        trigger,
        triggeredAtRequestSeq: seq - 1,
        requested: true,
        delivered: !discarded,
        deliveredCount: discarded ? 0 : 1,
        discarded,
        pending: false,
        refusal: false,
        fault,
        error: discarded ? fault : null,
        hardStop: false,
        coveredRaw,
        coveredTokens,
        promptChars: summaryReq.promptChars,
        promptTokens: summaryPromptTokens,
        targetTokens: summaryOutputTarget,
        boundTokens: summaryOutputTarget + 200,
        outputTokens: summaryUsage.outputTokens,
        summaryTokens: addedTokens,
        addedTokens,
        beforeContext: contextTokens,
        afterContext,
        grossRemovedTokens: coveredTokens,
        netReleaseTokens: discarded ? 0 : coveredTokens - addedTokens,
        floorSlope: discarded ? null : Math.round(((afterContext - (contextTokens - coveredTokens)) / Math.max(1, coveredTokens)) * 1e4) / 1e4,
        generateMs,
        commitMs,
        latencyMs: generateMs + commitMs,
        commitResult: discarded ? "discarded" : "committed",
        firstMainRequestSeq: discarded ? null : seq + 1,
        managerEstimateTokens: coveredTokens,
        detail: { simulated: true, trigger },
      }
      folds.push(fold)
      events.push({ type: "session.usage.updated", tMs: t, kind: "summary", cost: summaryCost, tokens: summaryUsage })
      events.push({ type: discarded ? "fake.fold.discarded" : "fake.fold.committed", tMs: t, fold: attempt })
      managerEvents.push({ seq: events.length, tMs: t, kind: "notice", arm: entry.arm, tokens: coveredTokens, raw: null, detail: { trigger } })
      managerEvents.push({ seq: events.length, tMs: t, kind: "fold", arm: entry.arm, tokens: coveredTokens, raw: null, detail: { seq: attempt, delivered: !discarded } })
      if (!discarded) {
        contextTokens = afterContext
        transcript.push({ role: "system", tMs: t, kind: "fold", text: `fold ${attempt} committed: ${coveredTokens} -> ${addedTokens} tokens` })
      } else {
        transcript.push({ role: "system", tMs: t, kind: "fold", text: `fold ${attempt} discarded: ${fault}` })
      }
    }

    // Occasional manager notice without fold.
    if (stepInPrompt === Math.max(0, task.steps_per_prompt - 1) && entry.arm !== "control") {
      managerEvents.push({ seq: events.length, tMs: t, kind: "notice", arm: entry.arm, tokens: contextTokens, raw: null, detail: { promptIndex, step } })
    }
    if (promptIndex < task.prompts - 1 && stepInPrompt === task.steps_per_prompt - 1) {
      transcript.push({ role: "user", tMs: t, kind: "prompt_followup", text: `Continue with prompt ${promptIndex + 2}/${task.prompts}. Preserve earlier facts.` })
    }
  }

  if (status !== "capped" && !input.budget.state.capped) {
    // If exactly at cap after final step, report capped only if no more work was needed? Keep ok for completed work.
    status = "ok"
  } else if (status === "ok") {
    status = "capped"
    reason = reason ?? `cap reached: ${input.budget.state.capHit}`
  }

  const endedAt = new Date(Date.now()).toISOString()
  const finalOutput = buildFinalOutput(task, sheet)
  const shortening = extractShorteningEvidence({
    arm: entry.arm,
    managerEvents,
    transcript,
    errors: [],
    reason,
    finalOutput,
    toolCalls,
  })
  const raw: RawLiveRun = {
    schema_version: "angle-suite.live.raw.v1",
    run_id: input.runId,
    schedule_id: input.scheduleId,
    arm: entry.arm,
    task: entry.task,
    repeat: entry.repeat,
    order_index: entry.order_index,
    mode: "fake",
    status,
    reason,
    startedAt: input.startedAt,
    endedAt,
    wallMs: t,
    providerMs: requests.reduce((a, r) => a + (r.providerWaitMs ?? 0), 0),
    localMs: Math.max(0, t - requests.reduce((a, r) => a + (r.providerWaitMs ?? 0), 0)),
    foldBlockedMs: 0,
    foldBlockedBuckets: {},
    requests,
    folds,
    toolCalls,
    managerEvents,
    transcript,
    rawEventsPath: null,
    finalOutput,
    errors: [],
    env: {},
    fixture: {
      commit: task.expected_commit ?? `fake-${sha256Hex(task.id).slice(0, 12)}`,
      expectedCommit: task.expected_commit,
      path: input.envPlan.dirs.work,
      verified: task.expected_commit === null ? false : true,
    },
    caps: input.caps,
    model: { route: input.modelRoute, provider: input.manifest.model.provider, id: input.manifest.model.id, canonicalRoute: input.manifest.model.canonical_route, recordedRoute: input.modelRoute },
    configSummary: {
      ...defaultConfigSummary(task, entry.arm),
      armConfig: input.envPlan.armConfig,
      cleanConfigGenerated: true,
      permissionRuleCount: Array.isArray(input.envPlan.config.permissions) ? input.envPlan.config.permissions.length : 0,
    },
    status_final: status,
    extension5: {} as RawLiveRun["extension5"],
    shortening,
    waiting: extractWaitingEvidence({ arm: entry.arm, managerEvents }),
    seed: input.seed,
  }
  raw.extension5 = buildExtension5(raw)
  return { raw, events }
}
