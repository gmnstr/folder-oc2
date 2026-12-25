// Safety: pure metric derivation from raw run evidence; no I/O, no network.
// Every angle is always emitted; measured vs unavailable is explicit.

import type {
  AngleMetrics,
  AngleId,
  FactDef,
  MetricValue,
  ProbeDef,
  RawLiveRun,
  RunMetrics,
  ScoringSheet,
} from "./types"
import { ANGLE_IDS } from "./types"
import { buildExtension5, rawRunTokenTotals } from "./extension"
import { gradeNeedleFacts, gradeProbes, gradeQuality, gradeRemember, needleCounts } from "./scoring"
import { mean, percentile, round } from "./util"

export interface BlindQualityOverride {
  run_id: string
  score: number
  grader: Record<string, unknown>
  items?: Array<{ id: string; matched: boolean; weight: number; missing: string[] }>
}

export interface MetricsContext {
  sheet: ScoringSheet
  facts: FactDef[]
  probes: ProbeDef[]
  windowTokens: number
  blindGrades?: Map<string, BlindQualityOverride>
  blindGradesApplied?: boolean
}

function unavailable(reason: string, details: Record<string, unknown> = {}): MetricValue {
  return { value: null, source: "unavailable", applicable: true, reason, details }
}

function notApplicable(reason: string, details: Record<string, unknown> = {}): MetricValue {
  return { value: null, source: "unavailable", applicable: false, reason, details }
}

export function computeAngles(raw: RawLiveRun, ctx: MetricsContext): AngleMetrics {
  const ext = raw.extension5 ?? buildExtension5(raw)
  const totals = rawRunTokenTotals(raw)
  const mainReqs = raw.requests.filter((r) => r.kind === "main")
  const completed = raw.status === "ok"
  const durations = raw.requests.map((r) => r.durationMs).filter((d): d is number => d !== null)
  const turnP50 = percentile(durations, 0.5)
  const turnP95 = percentile(durations, 0.95)

  const latency: MetricValue = {
    value: completed ? raw.wallMs : null,
    unit: "ms",
    source: "measured",
    applicable: true,
    reason: completed ? null : `run not completed (status=${raw.status}${raw.reason ? `: ${raw.reason}` : ""})`,
    details: {
      wallMs: raw.wallMs,
      completed,
      turnP50Ms: round(turnP50, 1),
      turnP95Ms: round(turnP95, 1),
      turnCount: durations.length,
      providerMs: raw.providerMs,
      localMs: raw.localMs,
      foldBlockedMs: raw.foldBlockedMs,
      foldBlockedBuckets: raw.foldBlockedBuckets,
    },
  }

  const tokens: MetricValue = raw.requests.length === 0
    ? unavailable("no provider requests recorded")
    : {
      value: totals.total,
      unit: "tokens",
      source: "measured",
      applicable: true,
      reason: null,
      details: {
        total: totals.total,
        prompt: totals.prompt,
        cached: totals.cached,
        uncached: totals.uncached,
        cacheWrite: totals.cacheWrite,
        output: totals.output,
        reasoning: totals.reasoning,
        summariser: totals.summariser,
        requestCount: totals.requestCount,
        foreground: {
          requests: mainReqs.length,
          prompt: mainReqs.reduce((a, r) => a + r.usage.inputTokens + r.usage.cacheReadTokens + r.usage.cacheWriteTokens, 0),
          cached: mainReqs.reduce((a, r) => a + r.usage.cacheReadTokens, 0),
          uncached: mainReqs.reduce((a, r) => a + r.usage.inputTokens, 0),
          output: mainReqs.reduce((a, r) => a + r.usage.outputTokens, 0),
          reasoning: mainReqs.reduce((a, r) => a + r.usage.reasoningTokens, 0),
        },
        summariser_detail: {
          requests: raw.requests.filter((r) => r.kind === "summary").length,
          prompt: raw.requests.filter((r) => r.kind === "summary").reduce((a, r) => a + r.usage.inputTokens + r.usage.cacheReadTokens + r.usage.cacheWriteTokens, 0),
          cached: raw.requests.filter((r) => r.kind === "summary").reduce((a, r) => a + r.usage.cacheReadTokens, 0),
          uncached: raw.requests.filter((r) => r.kind === "summary").reduce((a, r) => a + r.usage.inputTokens, 0),
          output: raw.requests.filter((r) => r.kind === "summary").reduce((a, r) => a + r.usage.outputTokens, 0),
          reasoning: raw.requests.filter((r) => r.kind === "summary").reduce((a, r) => a + r.usage.reasoningTokens, 0),
          total: raw.requests.filter((r) => r.kind === "summary").reduce((a, r) => a + r.usage.inputTokens + r.usage.cacheReadTokens + r.usage.cacheWriteTokens + r.usage.outputTokens + r.usage.reasoningTokens, 0),
        },
        definition: "total = input(uncached)+cacheRead+cacheWrite+output+reasoning for foreground+summariser requests",
        extension5: ext.provider_input_tokens,
      },
    }

  const readCalls = raw.toolCalls.filter((c) => c.category === "read")
  const signatureCounts = new Map<string, number>()
  for (const c of raw.toolCalls) signatureCounts.set(`${c.category}:${c.inputSignature}`, (signatureCounts.get(`${c.category}:${c.inputSignature}`) ?? 0) + 1)
  const duplicateCalls = raw.toolCalls.filter((c) => (signatureCounts.get(`${c.category}:${c.inputSignature}`) ?? 0) > 1)
  const rereads = readCalls.filter((c) => (signatureCounts.get(`read:${c.inputSignature}`) ?? 0) > 1)

  const steps: MetricValue = {
    value: mainReqs.length,
    unit: "turns",
    source: "measured",
    applicable: true,
    reason: null,
    details: {
      turns: mainReqs.length,
      providerRequests: raw.requests.length,
      summariserRequests: raw.requests.filter((r) => r.kind === "summary").length,
      toolCalls: raw.toolCalls.length,
      rereads: rereads.length,
      duplicates: duplicateCalls.length,
      retrievalCalls: raw.toolCalls.filter((c) => c.category === "search" || c.category === "expand" || c.category === "fetch").length,
      failedToolCalls: raw.toolCalls.filter((c) => c.success === false).length,
    },
  }

  const costComplete = raw.requests.length > 0 && raw.requests.every((r) => r.costComplete && r.costUsd !== null)
  const costSum = costComplete ? raw.requests.reduce((a, r) => a + (r.costUsd ?? 0), 0) : null
  const costMismatches = raw.requests
    .filter((r) => r.costRecordedUsd !== null && r.costFormulaUsd !== null && Math.abs(r.costRecordedUsd - r.costFormulaUsd) > 1e-9)
    .map((r) => ({
      seq: r.seq,
      kind: r.kind,
      recordedUsd: r.costRecordedUsd,
      formulaUsd: r.costFormulaUsd === null ? null : round(r.costFormulaUsd, 8),
      deltaUsd: r.costRecordedUsd === null || r.costFormulaUsd === null ? null : round(r.costRecordedUsd - r.costFormulaUsd, 8),
    }))
  const incompleteReasons = raw.requests.filter((r) => !r.costComplete || r.costUsd === null).map((r) => `request ${r.seq}: ${r.costComplete ? "missing cost" : "incomplete pricing (cache_write?)"}`)
  const cost: MetricValue = raw.requests.length === 0
    ? unavailable("no provider requests recorded")
    : costComplete
      ? {
        value: round(costSum, 8),
        unit: "usd",
        source: "measured",
        applicable: true,
        reason: null,
        details: {
          costUsd: round(costSum, 8),
          complete: true,
          foregroundUsd: round(raw.requests.filter((r) => r.kind === "main").reduce((a, r) => a + (r.costUsd ?? 0), 0), 8),
          summariserUsd: round(raw.requests.filter((r) => r.kind === "summary").reduce((a, r) => a + (r.costUsd ?? 0), 0), 8),
          recordedRows: raw.requests.filter((r) => r.costRecordedUsd !== null).length,
          formulaRows: raw.requests.filter((r) => r.costFormulaUsd !== null).length,
          recordedVsFormulaMismatches: costMismatches,
          recordedVsFormulaReconciled: costMismatches.length === 0,
          priceSheet: ctx.sheet.id,
        },
      }
      : {
        value: null,
        unit: "usd",
        source: "unavailable",
        applicable: true,
        reason: `cost incomplete: ${incompleteReasons.join("; ")}`,
        details: {
          complete: false,
          partialFormulaUsd: round(raw.requests.reduce((a, r) => a + (r.costFormulaUsd ?? 0), 0), 8),
          incompleteReasons,
        },
      }

  const peakContext = raw.requests.length > 0 ? Math.max(...raw.requests.map((r) => r.promptTokens)) : null
  const overRequests = raw.requests.filter((r) => r.promptTokens > ctx.windowTokens)
  const timeOverBudgetMs = overRequests.reduce((a, r) => a + (r.durationMs ?? 0), 0)
  const addedGrowth = totals.prompt + totals.output
  const grossRemoved = raw.folds.filter((f) => f.delivered).reduce((a, f) => a + (f.grossRemovedTokens ?? 0), 0)
  const netRemoved = raw.folds.filter((f) => f.delivered).reduce((a, f) => a + (f.netReleaseTokens ?? 0), 0)
  const wallSec = Math.max(raw.wallMs / 1000, 1e-9)
  const contextGrowth: MetricValue = raw.requests.length === 0
    ? unavailable("no provider requests recorded")
    : {
      value: peakContext,
      unit: "tokens",
      source: "measured",
      applicable: true,
      reason: null,
      details: {
        peakContextTokens: peakContext,
        windowTokens: ctx.windowTokens,
        timeOverBudgetMs,
        requestsOverBudget: overRequests.length,
        growthTokens: addedGrowth,
        grossRemovedTokens: grossRemoved,
        netRemovedTokens: netRemoved,
        growthVsRemovalRate: grossRemoved > 0 ? round(addedGrowth / grossRemoved, 4) : null,
        removalRateTokensPerSec: round(netRemoved / wallSec, 2),
        floorTokens: ext.floor.floorTokens,
        floor: ext.floor,
        extractionNote: "peak uses recorded request promptTokens; context beyond window is measured at provider-visible prompts",
      },
    }

  const totalPrompt = totals.prompt
  const overallHitRate = totalPrompt > 0 ? totals.cached / totalPrompt : null
  const afterFold: Array<Record<string, unknown>> = []
  for (const fold of raw.folds) {
    if (!fold.delivered) continue
    const nextMain = raw.requests.find((r) => r.kind === "main" && (fold.firstMainRequestSeq !== null ? r.seq === fold.firstMainRequestSeq : r.seq > fold.seq))
    if (!nextMain) continue
    const p = nextMain.usage.inputTokens + nextMain.usage.cacheReadTokens + nextMain.usage.cacheWriteTokens
    afterFold.push({
      foldSeq: fold.seq,
      requestSeq: nextMain.seq,
      cacheRead: nextMain.usage.cacheReadTokens,
      prompt: p,
      hitRate: p > 0 ? round(nextMain.usage.cacheReadTokens / p, 4) : null,
    })
  }
  const afterFoldRates = afterFold.map((r) => r.hitRate).filter((v): v is number => typeof v === "number")
  const cachePreservation: MetricValue = raw.requests.length === 0
    ? unavailable("no provider requests recorded")
    : {
      value: round(overallHitRate, 4),
      unit: "ratio",
      source: "measured",
      applicable: true,
      reason: null,
      details: {
        overallHitRate: round(overallHitRate, 4),
        cachedPromptTokens: totals.cached,
        totalPromptTokens: totalPrompt,
        turnAfterFoldDelivered: afterFold,
        turnAfterFoldAverageHitRate: afterFoldRates.length > 0 ? round(mean(afterFoldRates), 4) : null,
        turnAfterFoldCount: afterFoldRates.length,
      },
    }

  const quality = gradeQuality(raw.finalOutput, ctx.sheet.quality)
  const rememberGrade = gradeRemember(raw.finalOutput, ctx.sheet)
  const facts = ctx.facts.length > 0 ? ctx.facts : []
  const factResults = facts.length > 0 ? gradeNeedleFacts(raw.finalOutput, facts) : []
  const probeResults = ctx.probes.length > 0 ? gradeProbes(raw.finalOutput, ctx.probes) : []
  const blind = ctx.blindGrades?.get(raw.run_id) ?? null
  const qualityAngle: MetricValue = blind
    ? {
      value: blind.score,
      unit: "ratio",
      source: "measured",
      applicable: true,
      reason: null,
      details: {
        blind: true,
        grader: blind.grader,
        deterministicQuality: { score: quality.score, passed_weight: quality.passed_weight, total_weight: quality.total_weight },
        rubricSource: ctx.sheet.id,
      },
    }
    : {
      value: null,
      unit: "ratio",
      source: "unavailable",
      applicable: true,
      reason: ctx.blindGradesApplied
        ? "no blind grade for this run (no final-output packet was generated)"
        : "blind grading pending (run `grade` after packets are scored)",
      details: {
        blind: false,
        deterministicQuality: { score: quality.score, passed_weight: quality.passed_weight, total_weight: quality.total_weight, items: quality.items },
        rubricSource: ctx.sheet.id,
      },
    }

  const factCounts = needleCounts(factResults)
  const remembranceApplicable = facts.length > 0 || rememberGrade.score !== null
  const remembrance: MetricValue = !remembranceApplicable
    ? notApplicable("no remembrance facts or remember patterns for this task")
    : {
      value: facts.length > 0 ? factCounts.exact : rememberGrade.score,
      unit: facts.length > 0 ? "exact-facts" : "ratio",
      source: "measured",
      applicable: true,
      reason: null,
      details: {
        needle: facts.length > 0 ? { counts: factCounts, facts: factResults } : null,
        remember: { score: rememberGrade.score, matched: rememberGrade.matched, missing: rememberGrade.missing },
        constraintSurvival: rememberGrade.score,
        decisionFidelity: rememberGrade.score,
        finalOutputSha: null,
      },
    }

  const falseRecallCount = probeResults.filter((r) => r.status === "false-recall").length
  const falseRecall: MetricValue = probeResults.length === 0
    ? notApplicable("no unanswerable/false-recall probes for this task")
    : {
      value: falseRecallCount,
      unit: "count",
      source: "measured",
      applicable: true,
      reason: null,
      details: {
        falseRecallCount,
        neverInSessionAssertions: falseRecallCount,
        probes: probeResults,
        note: "counts assertions of tokens never provided in the session; declarations of unknown are not counted",
      },
    }

  const foldAttempts = raw.folds.length
  const deliveredFolds = raw.folds.filter((f) => f.delivered)
  const exactlyOnce = deliveredFolds.filter((f) => f.deliveredCount === 1).length
  const discarded = raw.folds.filter((f) => f.discarded).length
  const pending = raw.folds.filter((f) => f.pending).length
  const failures = raw.folds.filter((f) => f.discarded || f.hardStop || f.fault !== null).length
  const backlog = raw.folds.filter((f) => f.pending).reduce((a, f) => a + (f.coveredTokens ?? 0), 0)
  const hardStops = raw.folds.filter((f) => f.hardStop).length
  const foldReliability: MetricValue = raw.arm === "control"
    ? notApplicable("control arm has no context manager/folding")
    : foldAttempts === 0
      ? unavailable("no fold attempts recorded; manager may not have triggered or events were unavailable", { arm: raw.arm })
      : {
        value: foldAttempts > 0 ? round(exactlyOnce / foldAttempts, 4) : null,
        unit: "ratio",
        source: "measured",
        applicable: true,
        reason: failures > 0 ? `${failures} fold failure/discard event(s)` : null,
        details: {
          attempts: foldAttempts,
          delivered: deliveredFolds.length,
          deliveredExactlyOnce: exactlyOnce,
          failedOrDiscarded: failures,
          discarded,
          pending,
          backlogTokens: backlog,
          hardStops,
          refusals: raw.folds.filter((f) => f.refusal).length,
        },
      }

  const retrievalCalls = raw.toolCalls.filter((c) => c.category === "search" || c.category === "expand" || c.category === "fetch")
  const retrievalSucceeded = retrievalCalls.filter((c) => c.success !== false)
  const recallRetrieval: MetricValue = raw.arm === "control"
    ? notApplicable("control arm has no recall retrieval tools")
    : retrievalCalls.length === 0
      ? {
        value: 0,
        unit: "calls",
        source: "measured",
        applicable: true,
        reason: "no recall retrieval calls recorded",
        details: { attempted: 0, succeeded: 0, calls: 0, callNames: [], timeMs: null, timeAvailable: false, timeNote: "no retrieval calls recorded" },
      }
      : {
        value: retrievalCalls.length,
        unit: "calls",
        source: "measured",
        applicable: true,
        reason: null,
        details: (() => {
          const timed = retrievalCalls.map((c) => c.latencyMs).filter((v): v is number => v !== null)
          const timeMs = timed.length > 0 ? timed.reduce((a, b) => a + b, 0) : null
          const resultTokens = retrievalCalls.map((c) => c.resultTokens).filter((v): v is number => v !== null)
          return {
            attempted: retrievalCalls.length,
            succeeded: retrievalSucceeded.length,
            calls: retrievalCalls.length,
            callNames: retrievalCalls.map((c) => c.name),
            timeMs,
            timeAvailable: timeMs !== null,
            timeNote: timeMs !== null ? "sum of recorded retrieval call latencies" : "retrieval tool latency not captured in raw session messages",
            timedCalls: timed.length,
            toolResultTokens: resultTokens.length > 0 ? resultTokens.reduce((a, b) => a + b, 0) : null,
          }
        })(),
      }

  const duplicateResultTokens = duplicateCalls.reduce((a, c) => a + (c.resultTokens ?? 0), 0)
  const wastedWork: MetricValue = {
    value: duplicateCalls.length,
    unit: "duplicate-tool-calls",
    source: raw.toolCalls.length > 0 || raw.requests.length > 0 ? "measured" : "unavailable",
    applicable: true,
    reason: raw.toolCalls.length === 0 && raw.requests.length === 0 ? "no tool calls or requests recorded" : null,
    details: {
      duplicateToolCalls: duplicateCalls.length,
      rereads: rereads.length,
      duplicateResultTokens,
      duplicateCallNames: duplicateCalls.map((c) => c.name),
      repeatedTurnTokens: null,
      note: "duplicate = same tool + normalized input signature used more than once in the run",
    },
  }

  const angles: AngleMetrics = {
    latency,
    tokens,
    steps,
    cost,
    "context-growth": contextGrowth,
    "cache-preservation": cachePreservation,
    "task-quality": qualityAngle,
    remembrance,
    "false-recall": falseRecall,
    "fold-reliability": foldReliability,
    "recall-retrieval": recallRetrieval,
    "wasted-work": wastedWork,
  }
  for (const id of ANGLE_IDS) if (!(id in angles)) throw new Error(`missing angle ${id}`)
  return angles
}

export function computeRunMetrics(raw: RawLiveRun, ctx: MetricsContext, rawDir: string): RunMetrics {
  const angles = computeAngles(raw, ctx)
  const quality = gradeQuality(raw.finalOutput, ctx.sheet.quality)
  const facts = ctx.facts.length > 0 ? ctx.facts : []
  const factResults = facts.length > 0 ? gradeNeedleFacts(raw.finalOutput, facts) : []
  const probeResults = ctx.probes.length > 0 ? gradeProbes(raw.finalOutput, ctx.probes) : []
  const factCounts = needleCounts(factResults)
  return {
    schema_version: "angle-suite.live.metrics.v1",
    run_id: raw.run_id,
    schedule_id: raw.schedule_id,
    arm: raw.arm,
    task: raw.task,
    repeat: raw.repeat,
    order_index: raw.order_index,
    mode: raw.mode,
    status: raw.status,
    reason: raw.reason,
    raw_dir: rawDir,
    angles,
    quality: {
      score: quality.score,
      passed_weight: quality.passed_weight,
      total_weight: quality.total_weight,
      items: quality.items,
      grader: { source: "deterministic-scoring-sheet", sheet: ctx.sheet.id },
    },
    needle: facts.length > 0 || probeResults.length > 0
      ? {
        facts: factResults,
        probes: probeResults,
        counts: factCounts,
        false_recall_count: probeResults.filter((r) => r.status === "false-recall").length,
      }
      : null,
    extension5: raw.extension5,
    details: {
      model: raw.model,
      fixture: raw.fixture,
      caps: raw.caps,
      extension_note: "Angle 5 trailing tracking fields are carried in extension5; null means unavailable.",
    },
  }
}
