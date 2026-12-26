// Safety: pure derivation of extension accounting from raw run records; no I/O, no network.
// Angle 5 trailing tracking (Phase 2) is recorded as honest measured/unavailable fields.

import type { EffectiveConfigRec, Extension5Rec, FloorCompositionRec, RawLiveRun, RequestRec } from "./types"
import { asNumber, asRecord, asString, round } from "./util"

function promptTokens(r: RequestRec): number {
  return r.usage.inputTokens + r.usage.cacheReadTokens + r.usage.cacheWriteTokens
}

function knownReasoningTokens(r: RequestRec): number {
  return r.usage.reasoningTokens ?? 0
}

function allTokens(r: RequestRec): number {
  return promptTokens(r) + r.usage.outputTokens + knownReasoningTokens(r)
}

export function rawRunTokenTotals(raw: RawLiveRun): {
  total: number
  prompt: number
  cached: number
  uncached: number
  cacheWrite: number
  output: number
  reasoning: number | null
  reasoningAvailable: boolean
  unknownReasoningRequests: number
  totalComplete: boolean
  summariser: number
  requestCount: number
} {
  let total = 0
  let prompt = 0
  let cached = 0
  let uncached = 0
  let cacheWrite = 0
  let output = 0
  let reasoning = 0
  let summariser = 0
  let unknownReasoningRequests = 0
  for (const r of raw.requests) {
    prompt += promptTokens(r)
    cached += r.usage.cacheReadTokens
    uncached += r.usage.inputTokens
    cacheWrite += r.usage.cacheWriteTokens
    output += r.usage.outputTokens
    if (r.usage.reasoningTokens === null) unknownReasoningRequests += 1
    else reasoning += r.usage.reasoningTokens
    if (r.kind === "summary") summariser += allTokens(r)
    total += allTokens(r)
  }
  const reasoningAvailable = unknownReasoningRequests === 0
  return {
    total,
    prompt,
    cached,
    uncached,
    cacheWrite,
    output,
    reasoning: reasoningAvailable ? reasoning : null,
    reasoningAvailable,
    unknownReasoningRequests,
    totalComplete: reasoningAvailable,
    summariser,
    requestCount: raw.requests.length,
  }
}

function asEffectiveConfig(summary: Record<string, unknown>): EffectiveConfigRec {
  const explicit = asRecord(summary.effectiveConfig)
  if (Object.keys(explicit).length > 0) {
    return {
      configuredLimitTokens: asNumber(explicit.configuredLimitTokens ?? summary.contextLimit),
      effectiveLimitTokens: asNumber(explicit.effectiveLimitTokens),
      targetTokens: asNumber(explicit.targetTokens),
      rangeTokens: asNumber(explicit.rangeTokens),
      tailTokens: asNumber(explicit.tailTokens),
      promptTokens: asNumber(explicit.promptTokens),
      floorTokens: asNumber(explicit.floorTokens),
      source: asString(explicit.source) ?? "arm-effective-config",
      configured: asRecord(explicit.configured),
      effective: asRecord(explicit.effective),
    }
  }
  // Live runner records the arm config under configSummary.effectiveConstants:
  // folder: { options, profile, effectiveConstants:{fold_range_tokens,...}, effectiveConstantsSource }
  // bili:   { effectiveConstants:{foldRangeTokens, foldStartTokens,...}, effectiveConstantsSource }
  const armConfig = asRecord(summary.effectiveConstants)
  const nested = asRecord(armConfig.effectiveConstants)
  if (Object.keys(nested).length === 0) {
    return {
      configuredLimitTokens: null, effectiveLimitTokens: null, targetTokens: null, rangeTokens: null,
      tailTokens: null, promptTokens: null, floorTokens: null, source: null, configured: {}, effective: {},
    }
  }
  const arm = asString(summary.arm)
  const source = asString(armConfig.effectiveConstantsSource)
  if (arm === "folder" || arm === "folder-frozen") {
    const options = asRecord(armConfig.options)
    const limit = asNumber(options.contextLimit)
    return {
      configuredLimitTokens: limit,
      effectiveLimitTokens: limit,
      targetTokens: asNumber(nested.fold_target_tokens),
      rangeTokens: asNumber(nested.fold_range_tokens),
      tailTokens: asNumber(nested.fold_keep_tail_tokens),
      promptTokens: asNumber(nested.summariser_input_tokens),
      floorTokens: asNumber(nested.protected_recent_tokens),
      source,
      configured: { profile: asString(armConfig.profile), settingsFile: armConfig.settingsFile ?? null, contextLimit: limit, ...nested },
      effective: nested,
    }
  }
  // bili reports foldStartTokens as the window-derived start threshold and a percentage
  // maxContextLimit; absolute window/limit/target/floor are not stored in raw configSummary.
  return {
    configuredLimitTokens: null,
    effectiveLimitTokens: null,
    targetTokens: null,
    rangeTokens: asNumber(nested.foldRangeTokens),
    tailTokens: asNumber(nested.foldKeepTailTokens),
    promptTokens: null,
    floorTokens: null,
    source,
    configured: { maxContextLimit: nested.maxContextLimit ?? null, foldStartTokens: nested.foldStartTokens ?? null, settingsPath: armConfig.settingsPath ?? null, ...nested },
    effective: nested,
  }
}

function buildWalls(raw: RawLiveRun): { walls: Extension5Rec["walls"]; folds_per_stretch: number[] } {
  const notices = raw.managerEvents.filter((e) => e.kind === "notice")
  const walls: Extension5Rec["walls"] = []
  const stretchFolds: number[] = []
  if (notices.length === 0) {
    stretchFolds.push(raw.folds.filter((f) => f.delivered).length)
    return { walls, folds_per_stretch: stretchFolds }
  }
  const times = notices.map((n) => n.tMs).filter((t): t is number => t !== null).sort((a, b) => a - b)
  const foldEvents = raw.managerEvents.filter((e) =>
    e.kind === "fold" || e.kind === "fold_delivered" || e.kind === "fold_failed" ||
    (e.kind === "notice" && asString(e.detail.kind) === "fold"),
  )
  const foldTimes = foldEvents.map((e) => e.tMs).filter((t): t is number => t !== null)
  for (let i = 0; i < times.length; i++) {
    const start = times[i]!
    const end = i + 1 < times.length ? times[i + 1]! : Math.max(raw.wallMs, start)
    const noticeCount = notices.filter((n) => n.tMs !== null && n.tMs >= start && (i + 1 < times.length ? n.tMs < end : n.tMs <= end)).length
    const folds = foldTimes.filter((t) => t >= start && (i + 1 < times.length ? t < end : t <= end)).length
    walls.push({ wallMs: Math.max(0, Math.round(end - start)), notices: noticeCount, folds })
    stretchFolds.push(folds)
  }
  return { walls, folds_per_stretch: stretchFolds }
}

export function buildExtension5(raw: RawLiveRun): Extension5Rec {
  const mainReqs = raw.requests.filter((r) => r.kind === "main")
  const summaryReqs = raw.requests.filter((r) => r.kind === "summary")
  const allReqs = raw.requests
  const foregroundInput = mainReqs.reduce((a, r) => a + promptTokens(r), 0)
  const foregroundCached = mainReqs.reduce((a, r) => a + r.usage.cacheReadTokens, 0)
  const summariserInput = summaryReqs.reduce((a, r) => a + promptTokens(r), 0)
  const summariserCached = summaryReqs.reduce((a, r) => a + r.usage.cacheReadTokens, 0)
  const totalInput = foregroundInput + summariserInput
  const cached = foregroundCached + summariserCached
  const cacheWrite = allReqs.reduce((a, r) => a + r.usage.cacheWriteTokens, 0)

  const byClass: Extension5Rec["ratio_by_content_class"] = {}
  for (const r of allReqs) {
    const cls = r.contentClass || "unknown"
    const row = byClass[cls] ?? { provider: 0, estimate: 0, ratio: null, overflowCount: 0 }
    row.provider += promptTokens(r)
    if (r.managerEstimateTokens !== null) row.estimate = (row.estimate ?? 0) + r.managerEstimateTokens
    if (r.overflow) row.overflowCount += 1
    row.ratio = row.estimate !== null && row.estimate > 0 ? round(row.provider / row.estimate, 4) : null
    byClass[cls] = row
  }

  const pluginEstimate = mainReqs.reduce((a, r) => a + (r.managerEstimateTokens ?? 0), 0)
  const daemonChars4 = mainReqs.reduce((a, r) => a + (r.chars4Estimate ?? Math.ceil(r.promptChars / 4)), 0)
  const calibration = allReqs.flatMap((r) => r.calibration ? [r.calibration] : [])

  const config = asEffectiveConfig(raw.configSummary)
  const folds = raw.folds.map((f) => ({
    seq: f.seq,
    attempt: f.attempt,
    trigger: f.trigger,
    requested: f.requested,
    delivered: f.delivered,
    deliveredCount: f.deliveredCount,
    discarded: f.discarded,
    pending: f.pending,
    refusal: f.refusal,
    fault: f.fault,
    hardStop: f.hardStop,
    covered_raw: f.coveredRaw,
    covered_tokens: f.coveredTokens,
    prompt_chars: f.promptChars,
    prompt_tokens: f.promptTokens,
    target_tokens: f.targetTokens,
    bound_tokens: f.boundTokens,
    output_tokens: f.outputTokens,
    summary_tokens: f.summaryTokens,
    added_tokens: f.addedTokens,
    before_context: f.beforeContext,
    after_context: f.afterContext,
    gross_removed_tokens: f.grossRemovedTokens,
    net_release_tokens: f.netReleaseTokens,
    floor_slope: f.floorSlope,
    generate_ms: f.generateMs,
    commit_ms: f.commitMs,
    latency_ms: f.latencyMs,
    commit_result: f.commitResult,
    first_main_request: f.firstMainRequestSeq,
  }))
  const notices = raw.managerEvents
    .filter((e) => e.kind === "notice" || e.kind === "fold")
    .map((e) => ({ kind: e.kind, tMs: e.tMs, tokens: e.tokens }))
  const wallInfo = buildWalls(raw)

  const delayed: Extension5Rec["delayed_summary"] = mainReqs.map((r) => {
    const pending = raw.folds.filter((f) => f.pending)
    const inFlight = pending.length > 0 || raw.folds.some((f) => f.triggeredAtRequestSeq === r.seq && !f.delivered)
    const backlogRows = pending.map((f) => f.coveredTokens ?? 0)
    const backlogTokens = inFlight ? backlogRows.reduce((a, b) => a + b, 0) : 0
    const foldTimes = raw.folds.map((f) => f.latencyMs).filter((x): x is number => x !== null)
    return {
      inFlight,
      backlogTokens: inFlight ? backlogTokens : 0,
      pendingFolds: pending.length,
      foldInFlightMs: foldTimes.length > 0 ? Math.max(...foldTimes) : null,
      foldsToRecover: null,
      postDelaySlope: null,
    }
  })

  const floor: FloorCompositionRec = {
    floorTokens: asNumber(raw.configSummary.floorTokens ?? asRecord(raw.configSummary.floor).tokens),
    floorChars: asNumber(raw.configSummary.floorChars ?? asRecord(raw.configSummary.floor).chars),
    composition: asRecord(raw.configSummary.floorComposition ?? asRecord(raw.configSummary.floor).composition) as Record<string, number>,
    source: asString(raw.configSummary.floorSource ?? asRecord(raw.configSummary.floor).source),
  }

  const buckets: Record<string, number> = {}
  for (const r of allReqs) {
    if (r.blockedMs > 0) {
      const key = r.blockBucket ?? "unknown"
      buckets[key] = (buckets[key] ?? 0) + r.blockedMs
    }
  }
  for (const [k, v] of Object.entries(raw.foldBlockedBuckets)) buckets[k] = (buckets[k] ?? 0) + v

  const overflowCount = allReqs.filter((r) => r.overflow).length

  return {
    provider_input_tokens: {
      total: totalInput,
      uncached: totalInput - cached - cacheWrite,
      cached,
      cache_write: cacheWrite,
      foreground_input: foregroundInput,
      foreground_cached: foregroundCached,
      summariser_input: summariserInput,
      summariser_cached: summariserCached,
    },
    plugin_estimate_tokens: pluginEstimate,
    daemon_chars4_tokens: daemonChars4,
    ratio_by_content_class: byClass,
    overflow_count: overflowCount,
    calibration_learned: calibration,
    config,
    folds,
    notices,
    walls: wallInfo.walls,
    folds_per_stretch: wallInfo.folds_per_stretch,
    delayed_summary: delayed,
    floor,
    fold_blocked_buckets: buckets,
    diagnostics: {
      plugin_estimate_populated: pluginEstimate > 0,
      daemon_chars4_populated: daemonChars4 > 0,
      notice_walls_populated: wallInfo.walls.length > 0,
      floor_populated: asNumber(raw.configSummary.floorTokens ?? asRecord(raw.configSummary.floor).tokens) !== null,
      peak_context_source: raw.requests.length > 0 ? "provider_request_usage" : "unavailable",
      notes: [
        pluginEstimate > 0 ? "plugin_estimate_tokens populated from recorded request estimates" : "plugin_estimate_tokens unpopulated in raw evidence (0): plugin estimate unavailable for this run",
        daemonChars4 > 0 ? "daemon_chars4_tokens populated from recorded prompt chars" : "daemon_chars4_tokens unpopulated in raw evidence (0): provider-visible prompt chars were not recorded",
        wallInfo.walls.length > 0 ? "notice walls derived from manager notice timestamps" : "notice-wall evidence not captured: walls empty; notices/fold timing are unverified inference (not evidence)",
        asNumber(raw.configSummary.floorTokens ?? asRecord(raw.configSummary.floor).tokens) !== null ? "floor populated from raw configSummary" : "floor composition unpopulated in raw evidence; floor slope inferred only from request prompts and not asserted as measured",
      ],
    },  }
}

export function defaultConfigSummary(task: { window_tokens: number; keep_tail_tokens: number }, arm: string): Record<string, unknown> {
  return {
    contextLimit: task.window_tokens,
    effectiveConfig: {
      configuredLimitTokens: task.window_tokens,
      effectiveLimitTokens: task.window_tokens,
      targetTokens: Math.max(0, task.window_tokens - task.keep_tail_tokens),
      rangeTokens: task.keep_tail_tokens,
      tailTokens: task.keep_tail_tokens,
      promptTokens: null,
      floorTokens: null,
      source: roleForArm(arm),
      configured: { contextLimit: task.window_tokens, keep_tail_tokens: task.keep_tail_tokens },
      effective: { note: "effective values populated from arm config when available" },
    },
    floorTokens: null,
    floorChars: null,
    floorComposition: {},
    floorSource: null,
  }
}

function roleForArm(arm: string): string {
  if (arm === "folder" || arm === "folder-frozen") return "folder-oc2 options/profile"
  if (arm === "bili") return "billion-context compress config"
  return "no manager"
}
