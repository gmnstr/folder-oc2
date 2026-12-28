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
import { extractShorteningEvidence, summarizeShorteningForReport } from "./shortening"
import { extractWaitingEvidence } from "./waiting"
import {
  PREFLIGHT_FOLD_USAGE_UNAVAILABLE_REASON,
  asNumber,
  asRecord,
  asString,
  mean,
  percentile,
  round,
} from "./util"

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

interface HardStopSignal {
  source: string
  kind: string
  code: string | null
  text: string
}

const NON_FOLDING_FAILURE_RE =
  /(provider\.quota|\bHTTP 429\b|Token Plan usage limit|\boutput-limit\b|output token limit|Response still truncated|\brate[- ]?limit(?:ed)?\b)/i

const FATAL_REFUSAL_CODES = new Set([
  "fold_malformed",
  "host_invalid",
  "projection_invalid_over_budget",
  "daemon_unavailable_over_budget",
  "commit_unresolved",
  "irreducible",
  "not_converged",
  "summariser_unavailable",
  "over_budget",
  "turn_work_budget",
  "benefit_below_floor",
])

function classifyHardStopFailure(text: string): { kind: string; code: string } | null {
  if (NON_FOLDING_FAILURE_RE.test(text)) return null
  if (/the daemon has no move of any class left|no group of rows is left that a fold could take whole/i.test(text)) {
    return { kind: "irreducible", code: "irreducible" }
  }
  if (/the turn'?s\s+\d+\s*ms work budget|turn work budget/i.test(text)) {
    return { kind: "turn_work_budget", code: "not_converged" }
  }
  if (/benefit_below_floor/i.test(text)) return { kind: "benefit_below_floor", code: "benefit_below_floor" }
  if (/daemon repeated the same answer without a move|the turn is refused here/i.test(text)) {
    return { kind: "over_budget", code: "over_budget" }
  }
  return null
}

function refusalCodeOfFold(f: RawLiveRun["folds"][number]): string | null {
  const detail = asRecord(f.detail)
  const recon = asRecord(detail.reconciliation)
  const explicit = asString(detail.refusalCode) ?? asString(recon.refusalCode) ?? asString(detail.code)
  if (explicit) return explicit
  const fault = asString(f.fault)
  if (fault && fault.startsWith("refusal:")) return fault.slice("refusal:".length)
  return fault
}

function hardStopInfo(raw: RawLiveRun): {
  count: number
  kinds: string[]
  signals: HardStopSignal[]
  available: boolean
  note: string | null
} {
  const failureTexts: Array<{ source: string; text: string }> = []
  const seenTexts = new Set<string>()
  const addText = (source: string, value: unknown) => {
    if (typeof value !== "string") return
    const text = value.trim()
    if (!text) return
    const key = text.toLowerCase()
    if (seenTexts.has(key)) return
    seenTexts.add(key)
    failureTexts.push({ source, text })
  }
  addText("session.reason", raw.reason)
  for (const err of raw.errors ?? []) {
    const errRec = asRecord(err)
    addText("session.error", typeof err === "string" ? err : asString(errRec.message ?? errRec.error ?? errRec.reason))
  }
  const signals: HardStopSignal[] = []
  const kinds: string[] = []
  const addKind = (kind: string) => { if (!kinds.includes(kind)) kinds.push(kind) }
  const terminalKinds: string[] = []
  for (const item of failureTexts) {
    const classified = classifyHardStopFailure(item.text)
    if (!classified) continue
    signals.push({
      source: item.source,
      kind: classified.kind,
      code: classified.code,
      text: item.text.slice(0, 600),
    })
    addKind(classified.kind)
    if (!terminalKinds.includes(classified.kind)) terminalKinds.push(classified.kind)
  }
  const seenRefusalCodes = new Set<string>()
  const refusalKinds: string[] = []
  // Only a failed turn counts refusal folds/events as hard stops; a non-fatal refusal on
  // a completed run did not stop the turn. If the recorded terminal failure is exclusively
  // provider quota/output-limit, do not attribute an unrelated refusal fold as the stop.
  const terminalNonFolding =
    failureTexts.length > 0 &&
    terminalKinds.length === 0 &&
    failureTexts.every((item) => NON_FOLDING_FAILURE_RE.test(item.text))
  const fatalTurn = raw.status === "failed" && !terminalNonFolding
  if (fatalTurn) {
    for (const f of raw.folds) {
      if (!f.refusal) continue
      const code = refusalCodeOfFold(f)
      if (!code || !FATAL_REFUSAL_CODES.has(code)) continue
      if (seenRefusalCodes.has(code)) continue
      seenRefusalCodes.add(code)
      refusalKinds.push(code)
      signals.push({
        source: "fold.refusal",
        kind: code,
        code,
        text: (asString(f.error) ?? code).slice(0, 600),
      })
      addKind(code)
    }
    for (const ev of raw.managerEvents ?? []) {
      if (ev.kind !== "refusal") continue
      const code = asString(ev.detail.code)
      if (!code || !FATAL_REFUSAL_CODES.has(code)) continue
      if (seenRefusalCodes.has(code)) continue
      seenRefusalCodes.add(code)
      refusalKinds.push(code)
      signals.push({
        source: "manager.refusal",
        kind: code,
        code,
        text: (asString(ev.detail.reason ?? ev.detail.message) ?? code).slice(0, 600),
      })
      addKind(code)
    }
  }
  const recordedHardStops = raw.folds.filter((f) => f.hardStop)
  for (const f of recordedHardStops) {
    const code = refusalCodeOfFold(f)
    signals.push({
      source: "fold.recordedHardStop",
      kind: code ?? "recorded_hard_stop",
      code,
      text: (asString(f.error) ?? asString(f.fault) ?? "fold record marked hardStop").slice(0, 600),
    })
    addKind(code ?? "recorded_hard_stop")
  }
  const count = Math.max(recordedHardStops.length, terminalKinds.length, refusalKinds.length)
  const available = count > 0 || raw.folds.length > 0
  let note: string | null = null
  if (!available) note = "no fold attempts or hard-stop refusal evidence recorded; count unavailable"
  else if (count === 0) note = "no daemon hard-stop refusal found in recorded session failures, refusal folds, or refusal events"
  else note = `${count} daemon hard-stop refusal(s) identified from recorded session failure reasons/logs, refusal folds, or refusal events`
  return { count, kinds, signals, available, note }
}

function reasoningSummary(reqs: RawLiveRun["requests"]): {
  value: number | null
  available: boolean
  knownTotal: number
  unknownRequests: number
} {
  let knownTotal = 0
  let unknownRequests = 0
  for (const r of reqs) {
    if (r.usage.reasoningTokens === null) unknownRequests += 1
    else knownTotal += r.usage.reasoningTokens
  }
  const available = unknownRequests === 0
  return { value: available ? knownTotal : null, available, knownTotal, unknownRequests }
}

function preflightFoldInfo(raw: RawLiveRun): {
  applicable: boolean
  folds: number
  events: number
  usageAvailable: boolean | null
  usageTokens: number | null
  reason: string | null
  evidence: Array<Record<string, unknown>>
} {
  if (raw.arm !== "bili") {
    return {
      applicable: false,
      folds: 0,
      events: 0,
      usageAvailable: null,
      usageTokens: null,
      reason: "bili blocking preflight is not part of this arm",
      evidence: [],
    }
  }
  const preflightFolds = raw.folds.filter((f) =>
    asString(f.detail.trigger) === "preflight" || f.trigger === "preflight"
  )
  const preflightEvents = raw.managerEvents.filter((ev) => ev.kind === "preflight_fold")
  const folds = Math.max(preflightFolds.length, preflightEvents.length)
  const evidence: Array<Record<string, unknown>> = preflightEvents.length > 0
    ? preflightEvents.map((ev) => ({
      seq: ev.seq,
      tMs: ev.tMs,
      blocking: ev.detail.blocking ?? true,
      trigger: "preflight",
      ranges: ev.detail.ranges ?? null,
      savedTokens: ev.detail.savedTokens ?? null,
      beforeTokens: ev.detail.beforeTokens ?? null,
      afterTokens: ev.detail.afterTokens ?? null,
      durationMs: ev.detail.durationMs ?? null,
      usageAvailable: false,
      usageTokens: null,
      usageReason: ev.detail.usageReason ?? PREFLIGHT_FOLD_USAGE_UNAVAILABLE_REASON,
    }))
    : preflightFolds.map((f) => ({
      seq: f.seq,
      blocking: true,
      trigger: "preflight",
      savedTokens: f.detail.savedTokens ?? null,
      usageAvailable: false,
      usageTokens: null,
      usageReason: PREFLIGHT_FOLD_USAGE_UNAVAILABLE_REASON,
    }))
  if (folds === 0) {
    return {
      applicable: true,
      folds: 0,
      events: preflightEvents.length,
      usageAvailable: true,
      usageTokens: 0,
      reason: null,
      evidence,
    }
  }
  return {
    applicable: true,
    folds,
    events: preflightEvents.length,
    usageAvailable: false,
    usageTokens: null,
    reason: PREFLIGHT_FOLD_USAGE_UNAVAILABLE_REASON,
    evidence,
  }
}

export function computeAngles(raw: RawLiveRun, ctx: MetricsContext): AngleMetrics {
  const ext = raw.extension5 ?? buildExtension5(raw)
  const totals = rawRunTokenTotals(raw)
  const mainReqs = raw.requests.filter((r) => r.kind === "main")
  const completed = raw.status === "ok"
  const durations = raw.requests.map((r) => r.durationMs).filter((d): d is number => d !== null)
  const turnP50 = percentile(durations, 0.5)
  const turnP95 = percentile(durations, 0.95)

  const latencyValue = completed ? raw.wallMs : null
  const latency: MetricValue = {
    value: latencyValue,
    unit: "ms",
    // `measured` only when a value was actually measured: a null value (run
    // not completed) is `unavailable`, whatever the token totals say.
    source: latencyValue === null ? "unavailable" : "measured",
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

  const preflight = preflightFoldInfo(raw)
  const summaryReqs = raw.requests.filter((r) => r.kind === "summary")
  const foregroundReasoning = reasoningSummary(mainReqs)
  const summariserReasoning = reasoningSummary(summaryReqs)
  const tokens: MetricValue = raw.requests.length === 0
    ? unavailable("no provider requests recorded", {
      preflightFolds: preflight.folds,
      preflightFoldUsageAvailable: preflight.usageAvailable,
      preflightFoldUsageTokens: preflight.usageTokens,
      preflightFoldUsageReason: preflight.reason,
    })
    : {
      // Measured only when complete — like cost, an incomplete total is null,
      // never a known-components-only sum presented as the total.
      value: totals.totalComplete ? totals.total : null,
      unit: "tokens",
      // An incomplete total is null and therefore `unavailable`, never
      // `measured`: the known-components sum rides in details, not the value.
      source: totals.totalComplete ? "measured" : "unavailable",
      applicable: true,
      reason: totals.totalComplete ? null : `reasoning tokens unknown for ${totals.unknownReasoningRequests} request(s); total is null (known-components sum ${totals.total} recorded in details, not reported as the total)`,
      details: {
        total: totals.total,
        totalComplete: totals.totalComplete,
        totalNote: totals.totalComplete
          ? null
          : `known prompt+output tokens only; ${totals.unknownReasoningRequests} request(s) have unknown reasoning tokens (not treated as zero)`,
        prompt: totals.prompt,
        cached: totals.cached,
        uncached: totals.uncached,
        cacheWrite: totals.cacheWrite,
        output: totals.output,
        reasoning: totals.reasoning,
        reasoningAvailable: totals.reasoningAvailable,
        reasoningUnknownRequests: totals.unknownReasoningRequests,
        summariser: totals.summariser,
        requestCount: totals.requestCount,
        foreground: {
          requests: mainReqs.length,
          prompt: mainReqs.reduce((a, r) => a + r.usage.inputTokens + r.usage.cacheReadTokens + r.usage.cacheWriteTokens, 0),
          cached: mainReqs.reduce((a, r) => a + r.usage.cacheReadTokens, 0),
          uncached: mainReqs.reduce((a, r) => a + r.usage.inputTokens, 0),
          output: mainReqs.reduce((a, r) => a + r.usage.outputTokens, 0),
          reasoning: foregroundReasoning.value,
          reasoningAvailable: foregroundReasoning.available,
          reasoningUnknownRequests: foregroundReasoning.unknownRequests,
        },
        summariser_detail: {
          requests: summaryReqs.length,
          prompt: summaryReqs.reduce((a, r) => a + r.usage.inputTokens + r.usage.cacheReadTokens + r.usage.cacheWriteTokens, 0),
          cached: summaryReqs.reduce((a, r) => a + r.usage.cacheReadTokens, 0),
          uncached: summaryReqs.reduce((a, r) => a + r.usage.inputTokens, 0),
          output: summaryReqs.reduce((a, r) => a + r.usage.outputTokens, 0),
          reasoning: summariserReasoning.value,
          reasoningAvailable: summariserReasoning.available,
          reasoningUnknownRequests: summariserReasoning.unknownRequests,
          total: summariserReasoning.available
            ? summaryReqs.reduce((a, r) => a + r.usage.inputTokens + r.usage.cacheReadTokens + r.usage.cacheWriteTokens + r.usage.outputTokens + (r.usage.reasoningTokens ?? 0), 0)
            : null,
        },
        preflightFolds: preflight.folds,
        preflightFoldUsageAvailable: preflight.usageAvailable,
        preflightFoldUsageTokens: preflight.usageTokens,
        preflightFoldUsageReason: preflight.reason,
        preflightFoldEvidence: preflight.evidence,
        definition: "total = input(uncached)+cacheRead+cacheWrite+output+reasoning for foreground+summariser requests; reasoning is null when provider/telemetry did not report it",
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

  const costComplete =
    raw.requests.length > 0 &&
    raw.requests.every((r) => r.costComplete && r.costUsd !== null) &&
    preflight.usageAvailable !== false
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
  const formulaUsedRows = raw.requests.filter((r) =>
    r.costUsd !== null && r.costFormulaUsd !== null && (r.costRecordedUsd === null || r.costRecordedUsd === 0) && Math.abs(r.costUsd - r.costFormulaUsd) <= 1e-9
  ).length
  const costSource: MetricValue["source"] = formulaUsedRows > 0 ? "formula" : "measured"
  const costReason = formulaUsedRows > 0
    ? `formula cost used on ${formulaUsedRows} row(s) (recorded cost missing or zero; ${costMismatches.length} mismatch(es))`
    : costMismatches.length > 0
      ? `recorded cost used (${costMismatches.length} mismatch(es) vs formula)`
      : null
  const incompleteReasons = raw.requests.filter((r) => !r.costComplete || r.costUsd === null).map((r) => {
    const reasons: string[] = []
    if (r.usage.reasoningTokens === null) reasons.push("reasoning tokens unknown; cost cannot treat unknown reasoning as zero")
    if (!reasons.length) reasons.push(r.costComplete ? "missing cost" : "incomplete pricing (cache_write?)")
    return `request ${r.seq}: ${reasons.join("; ")}`
  })
  if (preflight.usageAvailable === false) {
    incompleteReasons.push(`bili blocking preflight folds: ${preflight.reason}`)
  }
  const cost: MetricValue = raw.requests.length === 0
    ? unavailable("no provider requests recorded")
    : costComplete
      ? {
        value: round(costSum, 8),
        unit: "usd",
        source: costSource,
        applicable: true,
        reason: costReason,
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
          preflightFolds: preflight.folds,
          preflightFoldUsageAvailable: preflight.usageAvailable,
          preflightFoldUsageTokens: preflight.usageTokens,
          preflightFoldUsageReason: preflight.reason,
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
          unknownReasoningRequests: raw.requests.filter((r) => r.usage.reasoningTokens === null).length,
          preflightFolds: preflight.folds,
          preflightFoldUsageAvailable: preflight.usageAvailable,
          preflightFoldUsageTokens: preflight.usageTokens,
          preflightFoldUsageReason: preflight.reason,
          preflightFoldEvidence: preflight.evidence,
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
  let deliveredFoldCount = 0
  let unpairedDeliveredFoldCount = 0
  for (const fold of raw.folds) {
    if (!fold.delivered) continue
    deliveredFoldCount += 1
    if (fold.firstMainRequestSeq === null) {
      unpairedDeliveredFoldCount += 1
      continue
    }
    const nextMain = raw.requests.find((r) => r.kind === "main" && r.seq === fold.firstMainRequestSeq)
    if (!nextMain) {
      unpairedDeliveredFoldCount += 1
      continue
    }
    // Folds committed in one turn travel in one request: count that request once.
    if (afterFold.some((x) => x.requestSeq === nextMain.seq)) continue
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
  const turnAfterFoldStatus = deliveredFoldCount === 0
    ? "not_applicable"
    : afterFoldRates.length > 0 && unpairedDeliveredFoldCount === 0
      ? "measured"
      : afterFoldRates.length > 0
        ? "partial"
        : "unavailable"
  const turnAfterFoldReason = deliveredFoldCount === 0
    ? "no delivered folds"
    : unpairedDeliveredFoldCount > 0
      ? `${unpairedDeliveredFoldCount} of ${deliveredFoldCount} delivered fold(s) could not be paired with a recorded foreground request`
      : null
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
        turnAfterFoldAverageHitRate: afterFoldRates.length > 0 && unpairedDeliveredFoldCount === 0 ? round(mean(afterFoldRates), 4) : null,
        turnAfterFoldCount: afterFoldRates.length,
        turnAfterFoldDeliveredCount: deliveredFoldCount,
        turnAfterFoldUnpairedCount: unpairedDeliveredFoldCount,
        turnAfterFoldStatus,
        turnAfterFoldReason,
      },
    }

  const quality = gradeQuality(raw.finalOutput, ctx.sheet.quality)
  const rememberGrade = gradeRemember(raw.finalOutput, ctx.sheet)
  const facts = ctx.facts.length > 0 ? ctx.facts : []
  const factResults = facts.length > 0 ? gradeNeedleFacts(raw.finalOutput, facts) : []
  const probeResults = ctx.probes.length > 0 ? gradeProbes(raw.finalOutput, ctx.probes) : []
  const blind = ctx.blindGrades?.get(raw.run_id) ?? null
  const blindValid = blind !== null && typeof blind.score === "number" && Number.isFinite(blind.score) && blind.score >= 0 && blind.score <= 1
  const qualityAngle: MetricValue = blind && blindValid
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
      reason: blind
        ? `blind grade invalid (score ${String(blind.score)}: must be finite 0..1); refusing to report it as measured`
        : ctx.blindGradesApplied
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
  const hardStop = hardStopInfo(raw)
  const preflightFoldCount = preflight.folds
  const foldReasonParts: string[] = []
  if (failures > 0) foldReasonParts.push(`${failures} fold failure/discard event(s)`)
  if (hardStop.count > 0) foldReasonParts.push(`${hardStop.count} daemon hard-stop refusal(s)`)
  const foldReliability: MetricValue = raw.arm === "control"
    ? notApplicable("control arm has no context manager/folding", {
      hardStops: null,
      hardStopsAvailable: false,
      hardStopKinds: [],
      hardStopSignals: [],
      hardStopsReason: "control arm has no folding hard stops",
      preflightFolds: preflight.folds,
      preflightFoldUsageAvailable: preflight.usageAvailable,
      preflightFoldUsageTokens: preflight.usageTokens,
      preflightFoldUsageReason: preflight.reason,
    })
    : foldAttempts === 0
      ? unavailable("no fold attempts recorded; manager may not have triggered or events were unavailable", {
        arm: raw.arm,
        hardStops: hardStop.available ? hardStop.count : null,
        hardStopsAvailable: hardStop.available,
        hardStopKinds: hardStop.kinds,
        hardStopSignals: hardStop.signals,
        hardStopsReason: hardStop.note ?? (hardStop.count > 0 ? "hard stop identified from terminal failure records despite no fold attempts" : null),
        preflightFolds: preflight.folds,
        preflightFoldUsageAvailable: preflight.usageAvailable,
        preflightFoldUsageTokens: preflight.usageTokens,
        preflightFoldUsageReason: preflight.reason,
        preflightFoldEvidence: preflight.evidence,
      })
      : {
        value: foldAttempts > 0 ? round(exactlyOnce / foldAttempts, 4) : null,
        unit: "ratio",
        source: "measured",
        applicable: true,
        reason: foldReasonParts.length > 0 ? foldReasonParts.join("; ") : null,
        details: {
          attempts: foldAttempts,
          delivered: deliveredFolds.length,
          deliveredExactlyOnce: exactlyOnce,
          failedOrDiscarded: failures,
          discarded,
          pending,
          backlogTokens: backlog,
          hardStops: hardStop.count,
          hardStopsAvailable: hardStop.available,
          hardStopKinds: hardStop.kinds,
          hardStopSignals: hardStop.signals,
          hardStopsReason: hardStop.note,
          refusals: raw.folds.filter((f) => f.refusal).length,
          preflightFolds: preflightFoldCount,
          preflightFoldUsageAvailable: preflight.usageAvailable,
          preflightFoldUsageTokens: preflight.usageTokens,
          preflightFoldUsageReason: preflight.reason,
          preflightFoldEvidence: preflight.evidence,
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
  const shortening = raw.shortening && raw.shortening.schema_version === "angle-suite.live.shortening.v1"
    ? raw.shortening
    : extractShorteningEvidence({
      arm: raw.arm,
      managerEvents: Array.isArray(raw.managerEvents) ? raw.managerEvents : [],
      transcript: Array.isArray(raw.transcript) ? raw.transcript : [],
      errors: Array.isArray(raw.errors) ? raw.errors : [],
      reason: raw.reason,
      finalOutput: raw.finalOutput,
      toolCalls: Array.isArray(raw.toolCalls) ? raw.toolCalls : [],
    })
  const waiting = raw.waiting && raw.waiting.schema_version === "angle-suite.live.waiting.v1"
    ? raw.waiting
    : extractWaitingEvidence({ arm: raw.arm, managerEvents: Array.isArray(raw.managerEvents) ? raw.managerEvents : [] })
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
    shortening,
    waiting,
    details: {
      model: raw.model,
      fixture: raw.fixture,
      caps: raw.caps,
      extension_note: "Angle 5 trailing tracking fields are carried in extension5; null means unavailable.",
      shortening_summary: summarizeShorteningForReport(shortening),
    },
  }
}
