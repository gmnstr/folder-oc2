// Metric computation for all 12 angles plus delta/aggregate rows and Phase 2
// baseline diagnostics. Source labels: measured (actual run observation),
// offline-proxy (simulated/estimated; never live truth), unavailable.
// Safety: pure computation over supplied records; no I/O, no network.

import { gradeFalseRecall, gradeNeedleFacts, gradeQuality, gradeRemember } from "./grader"
import type { FactDef, ScoringSheet, SuiteConfig, TaskDef } from "./manifest"
import { canonicalJson, round, sha256Hex, TOKENIZER_ID } from "./tokenizer"
import type {
  AngleId,
  AngleMetrics,
  Arm,
  DeltaRow,
  MetricValue,
  MetricsDoc,
  RawRun,
  RunMetrics,
  Source,
} from "./types"
import { ANGLE_IDS } from "./types"

export interface MetricsContext {
  task: TaskDef
  sheet: ScoringSheet | undefined
  needles: { facts: FactDef[]; unanswerable: Array<{ id: string; token: string; probe: string; assert_patterns: string[] }> }
  prices: Record<string, number>
  pricesName: string
  rawDir: string
}

function unavailable(reason: string): MetricValue {
  return { value: null, source: "unavailable", applicable: false, reason, details: {} }
}

function sourceFor(raw: RawRun): Source {
  return raw.source === "measured" ? "measured" : "offline-proxy"
}

function foldReliability(raw: RawRun, src: Source): MetricValue {
  const folds = raw.folds
  const attempted = folds.length
  const delivered = folds.filter((f) => f.delivered && !f.discarded).length
  const discarded = folds.filter((f) => f.discarded).length
  const pending = folds.filter((f) => f.pending || (!f.delivered && !f.discarded)).length
  const requested = folds.filter((f) => f.requested).length
  const hardStops = folds.filter((f) => f.hardStop).length
  const acceptedTokens = folds.reduce((sum, f) => sum + (f.summaryTokensAccepted ?? 0), 0)
  const writtenTokens = folds.reduce((sum, f) => sum + (f.summaryTokensWritten ?? 0), 0)
  const coveredTokens = folds.reduce((sum, f) => sum + (f.coveredTokens ?? 0), 0)
  const removedTokens = folds.reduce((sum, f) => sum + (f.proxyTokensRemoved ?? 0), 0)
  // Prefer the manager's committed identity. Multiple folds can precede the
  // same main request and may have no token coverage measurement at all.
  // Legacy replay records lack identities and retain the proxy comparison.
  const seenIdentities = new Set<string>()
  const seenProxies = new Set<string>()
  let duplicateDeliveries = 0
  for (const f of folds) {
    if (!f.delivered || f.discarded) continue
    const evidence = f.detail?.delivery_evidence
    const detail = evidence !== null && typeof evidence === "object" ? evidence as Record<string, unknown> : {}
    const identities = ["fold_id", "operation_id"].flatMap((field) => {
      const id = detail[field]
      return (typeof id === "string" && id.length > 0) || (typeof id === "number" && Number.isSafeInteger(id))
        ? [`${field}:${String(id)}`]
        : []
    })
    if (identities.length > 0) {
      if (identities.some((id) => seenIdentities.has(id))) duplicateDeliveries++
      for (const id of identities) seenIdentities.add(id)
    } else {
      const key = `${f.firstMainRequestSeq ?? "na"}:${f.coveredTokens ?? "na"}`
      if (seenProxies.has(key)) duplicateDeliveries++
      seenProxies.add(key)
    }
  }
  const contradictory = folds.filter((f) => f.delivered && f.discarded).length
  const exactlyOnceViolations = duplicateDeliveries + contradictory
  const managerHardStops = raw.managerEvents.filter((e) => /hard[-_ ]?stop/i.test(e.kind) || e.detail.hardStop === true).length
  const deliveryRate = attempted > 0 ? round(delivered / attempted, 6) : null
  const details = {
    attempted,
    requested,
    delivered,
    discarded,
    pending,
    backlog: pending,
    exactly_once: exactlyOnceViolations === 0,
    exactly_once_violations: exactlyOnceViolations,
    duplicate_deliveries: duplicateDeliveries,
    hard_stops: hardStops,
    manager_hard_stop_events: managerHardStops,
    delivery_rate: deliveryRate,
    summary_tokens_written: writtenTokens,
    summary_tokens_accepted: acceptedTokens,
    covered_tokens: coveredTokens,
    proxy_tokens_removed: removedTokens,
    refusals: raw.managerEvents.filter((e) => /refus|plan/i.test(e.kind) && (e.detail.refused === true || e.detail.refusal === true || /refus/i.test(e.kind))).length,
  }
  if (raw.arm === "control" && attempted === 0) {
    return {
      value: null,
      source: src,
      applicable: false,
      reason: "control arm has no fold manager",
      details,
    }
  }
  if (attempted === 0) {
    return {
      value: 0,
      source: src,
      applicable: true,
      reason: "no fold attempts recorded",
      details: { ...details, delivery_rate: 0 },
    }
  }
  return {
    value: deliveryRate,
    unit: "fraction",
    source: src,
    applicable: true,
    reason: exactlyOnceViolations > 0 ? `${exactlyOnceViolations} exactly-once violation(s)` : null,
    details,
  }
}

function isRetrievalTool(name: string, category: string): "search" | "expand" | null {
  const n = name.toLowerCase()
  if (n.includes("search")) return "search"
  if (n.includes("expand") || n.includes("decompress")) return "expand"
  if (category === "search") return "search"
  if (category === "expand") return "expand"
  return null
}

function recallRetrieval(raw: RawRun, src: Source): MetricValue {
  const calls = raw.toolCalls.filter((call) => isRetrievalTool(call.name, call.category) !== null)
  if (raw.status !== "ok") return unavailable("run did not complete")
  let searchAttempted = 0
  let searchSucceeded = 0
  let expandAttempted = 0
  let expandSucceeded = 0
  let succeeded = 0
  let failed = 0
  let timeMs = 0
  let timed = 0
  const perCall: Array<Record<string, unknown>> = []
  for (const call of calls) {
    const kind = isRetrievalTool(call.name, call.category)
    if (kind === "search") searchAttempted++
    if (kind === "expand") expandAttempted++
    const ok = call.success === true
    if (ok) {
      succeeded++
      if (kind === "search") searchSucceeded++
      if (kind === "expand") expandSucceeded++
    }
    if (call.success === false) failed++
    if (call.latencyMs !== null) {
      timeMs += call.latencyMs
      timed++
    }
    perCall.push({
      seq: call.seq,
      name: call.name,
      kind,
      success: call.success,
      latency_ms: call.latencyMs,
      input_signature: call.inputSignature,
    })
  }
  return {
    value: succeeded,
    unit: "calls",
    source: src,
    applicable: true,
    reason: null,
    details: {
      attempted: calls.length,
      succeeded,
      failed,
      success_rate: calls.length > 0 ? round(succeeded / calls.length, 6) : null,
      search_attempted: searchAttempted,
      search_succeeded: searchSucceeded,
      expand_attempted: expandAttempted,
      expand_succeeded: expandSucceeded,
      calls: calls.length,
      time_ms: timed > 0 ? timeMs : null,
      timed_calls: timed,
      mean_call_ms: timed > 0 ? round(timeMs / timed, 3) : null,
      per_call: perCall,
    },
  }
}

function wastedWork(raw: RawRun, src: Source): MetricValue {
  if (raw.status !== "ok") return unavailable("run did not complete")
  const seen = new Map<string, number>()
  let repeatedCalls = 0
  let reReads = 0
  let reFetches = 0
  let reSearches = 0
  let repeatedExpands = 0
  let repeatedTokens = 0
  let wastedToolMs = 0
  let failedCalls = 0
  for (const call of raw.toolCalls) {
    const sig = `${call.name}|${call.inputSignature}`
    const count = seen.get(sig) ?? 0
    if (count > 0) {
      repeatedCalls++
      if (call.category === "read") reReads++
      else if (call.category === "fetch") reFetches++
      else if (isRetrievalTool(call.name, call.category) === "search") reSearches++
      else if (isRetrievalTool(call.name, call.category) === "expand") repeatedExpands++
      if (call.resultTokens !== null) repeatedTokens += call.resultTokens
      if (call.latencyMs !== null) wastedToolMs += call.latencyMs
    }
    if (call.success === false) failedCalls++
    seen.set(sig, count + 1)
  }
  const consulted = raw.toolCalls.filter((call) => call.category === "fetch" || call.category === "read" || isRetrievalTool(call.name, call.category) !== null).length
  return {
    value: repeatedTokens,
    unit: "tokens",
    source: src,
    applicable: true,
    reason: null,
    details: {
      calls_total: raw.toolCalls.length,
      distinct_calls: seen.size,
      repeated_calls: repeatedCalls,
      re_reads: reReads,
      re_fetches: reFetches,
      re_searches: reSearches,
      repeated_expands: repeatedExpands,
      repeated_derivations: reSearches + repeatedExpands + reReads,
      consulted_calls: consulted,
      failed_calls: failedCalls,
      wasted_tokens: repeatedTokens,
      wasted_tool_ms: wastedToolMs > 0 ? wastedToolMs : null,
      wasted_work_items: repeatedCalls + failedCalls,
    },
  }
}

function contextGrowth(raw: RawRun, task: TaskDef, src: Source): MetricValue {
  const mains = raw.requests.filter((r) => r.kind === "main")
  if (mains.length === 0) return unavailable("no main requests recorded")
  const window = task.window_tokens
  const curve = mains.map((r) => ({
    seq: r.seq,
    prompt: r.prompt,
    total_tokens: r.totalTokens,
    messages_tokens: r.messagesTokens,
    fraction_of_window: round(r.totalTokens / window, 6),
  }))
  const totals = mains.map((r) => r.totalTokens)
  const peak = Math.max(...totals)
  const floor = Math.min(...totals)
  const final = totals[totals.length - 1]
  const initial = totals[0]
  const overBudget = mains.filter((r) => r.totalTokens > window).length
  const tokensAdded = raw.toolCalls.reduce((sum, c) => sum + (c.resultTokens ?? 0), 0)
  const tokensRemoved = raw.folds.reduce((sum, f) => sum + (f.proxyTokensRemoved ?? 0), 0)
  const ratio = tokensRemoved > 0 ? round(tokensAdded / tokensRemoved, 6) : null
  return {
    value: peak,
    unit: "tokens",
    source: src,
    applicable: true,
    reason: null,
    details: {
      window_tokens: window,
      peak_tokens: peak,
      peak_fraction_window: round(peak / window, 6),
      over_budget: overBudget > 0,
      over_budget_count: overBudget,
      initial_tokens: initial,
      final_tokens: final,
      net_growth_tokens: final - initial,
      floor_tokens: floor,
      steps_over_window: overBudget,
      tokens_added: tokensAdded,
      tokens_removed: tokensRemoved,
      growth_to_removal_ratio: ratio,
      growth_curve: curve,
      fold_count: raw.folds.length,
    },
  }
}

function cachePreservation(raw: RawRun, src: Source): MetricValue {
  const mains = raw.requests.filter((r) => r.kind === "main")
  if (mains.length === 0) return unavailable("no main requests recorded")
  const withDiff = mains.filter((r) => r.cacheChanged !== null)
  if (withDiff.length === 0) return unavailable("no normalized request bodies recorded for diffing")
  // First request of a session establishes the prompt cache baseline, not a change.
  const diffs = mains.slice(1).filter((r) => r.cacheChanged !== null)
  let changedTotal = 0
  let stablePrefixTotal = 0
  let prevBytesTotal = 0
  const perRequest: Array<Record<string, unknown>> = []
  for (const r of diffs) {
    const d = r.cacheChanged!
    changedTotal += d.changedBytes
    stablePrefixTotal += d.stablePrefixBytes
    prevBytesTotal += d.prevBytes
    perRequest.push({
      seq: r.seq,
      changed_bytes: d.changedBytes,
      stable_prefix_bytes: d.stablePrefixBytes,
      prev_bytes: d.prevBytes,
      stable_ratio: d.stableRatio,
    })
  }
  const changedMean = diffs.length > 0 ? round(changedTotal / diffs.length, 3) : null
  const changedMax = diffs.length > 0 ? Math.max(...diffs.map((r) => r.cacheChanged!.changedBytes)) : null
  const unchanged = diffs.filter((r) => r.cacheChanged!.changedBytes === 0).length
  const ratioMean = diffs.length > 0
    ? round(diffs.reduce((sum, r) => sum + (r.cacheChanged!.stableRatio ?? 0), 0) / diffs.length, 6)
    : null
  let cacheRead = 0
  let cacheCreation = 0
  let uncached = 0
  for (const r of mains) {
    cacheRead += r.usage.cacheReadTokens ?? 0
    cacheCreation += r.usage.cacheCreationTokens ?? 0
    uncached += r.usage.inputTokens
  }
  const cacheDenom = cacheRead + uncached
  const first = mains[0]
  return {
    value: changedTotal,
    unit: "bytes",
    source: src,
    applicable: true,
    reason: null,
    details: {
      diff_pairs: diffs.length,
      changed_bytes_total: changedTotal,
      changed_bytes_mean: changedMean,
      changed_bytes_max: changedMax,
      unchanged_requests: unchanged,
      stable_prefix_bytes_total: stablePrefixTotal,
      stable_ratio_mean: ratioMean,
      first_request_bytes: first.normalizedBodyBytes,
      prev_bytes_total: prevBytesTotal,
      cache_read_tokens: cacheRead,
      cache_creation_tokens: cacheCreation,
      cache_read_ratio: cacheDenom > 0 ? round(cacheRead / cacheDenom, 6) : null,
      per_request: perRequest,
      normalization: "cache_control stripped before diff",
    },
  }
}

function tokensMetric(raw: RawRun): MetricValue {
  const requests = raw.requests
  if (requests.length === 0) return unavailable("no requests recorded")
  let uncached = 0
  let cachedRead = 0
  let cacheCreation = 0
  let output = 0
  let summariserInput = 0
  let summariserOutput = 0
  for (const r of requests) {
    uncached += r.usage.inputTokens
    cachedRead += r.usage.cacheReadTokens ?? 0
    cacheCreation += r.usage.cacheCreationTokens ?? 0
    output += r.usage.outputTokens
    if (r.usage.summariser || r.kind === "summary") {
      summariserInput += r.usage.inputTokens + (r.usage.cacheReadTokens ?? 0) + (r.usage.cacheCreationTokens ?? 0)
      summariserOutput += r.usage.outputTokens
    }
  }
  const total = uncached + cachedRead + cacheCreation + output
  return {
    value: total,
    unit: "tokens",
    source: "offline-proxy",
    applicable: true,
    reason: null,
    details: {
      uncached_input_tokens: uncached,
      cached_input_tokens: cachedRead,
      cache_creation_input_tokens: cacheCreation,
      output_tokens: output,
      summariser_input_tokens: summariserInput,
      summariser_output_tokens: summariserOutput,
      total_tokens: total,
      requests: requests.length,
      tokenizer: TOKENIZER_ID,
      proxy: true,
      tokenizer_note: raw.env.tokenizer ?? "offline proxy tokenizer; not provider truth",
    },
  }
}

function costMetric(raw: RawRun, ctx: MetricsContext): MetricValue {
  const requests = raw.requests
  if (requests.length === 0) return unavailable("no requests recorded")
  const p = ctx.prices
  const pu = p.input_uncached ?? 1
  const pc = p.input_cached ?? 0.1
  const po = p.output ?? 4
  const psu = p.summariser_input ?? pu
  const pso = p.summariser_output ?? po
  let uncachedCost = 0
  let cachedCost = 0
  let outputCost = 0
  let summariserCost = 0
  let sumTokens = 0
  for (const r of requests) {
    const inp = r.usage.inputTokens
    const cr = r.usage.cacheReadTokens ?? 0
    const cc = r.usage.cacheCreationTokens ?? 0
    const out = r.usage.outputTokens
    if (r.usage.summariser || r.kind === "summary") {
      summariserCost += ((inp + cr + cc) * psu + out * pso) / 1_000_000
      sumTokens += inp + cr + cc + out
    } else {
      uncachedCost += ((inp + cc) * pu) / 1_000_000
      cachedCost += (cr * pc) / 1_000_000
      outputCost += (out * po) / 1_000_000
    }
  }
  const total = uncachedCost + cachedCost + outputCost + summariserCost
  return {
    value: round(total, 8),
    unit: "usd",
    source: "offline-proxy",
    applicable: true,
    reason: null,
    details: {
      prices_name: ctx.pricesName,
      prices_per_million: { ...p },
      uncached_input_usd: round(uncachedCost, 8),
      cached_input_usd: round(cachedCost, 8),
      output_usd: round(outputCost, 8),
      summariser_usd: round(summariserCost, 8),
      summariser_tokens: sumTokens,
      total_usd: round(total, 8),
      note: "offline price proxy; never billed/live spend",
    },
  }
}

function stepsMetric(raw: RawRun, src: Source): MetricValue {
  const mains = raw.requests.filter((r) => r.kind === "main")
  if (raw.requests.length === 0) return unavailable("no requests recorded")
  const prompts = new Set(mains.map((r) => r.prompt).filter((p): p is number => p !== null))
  return {
    value: mains.length,
    unit: "steps",
    source: src,
    applicable: true,
    reason: null,
    details: {
      main_requests: mains.length,
      summary_requests: raw.requests.filter((r) => r.kind === "summary").length,
      total_requests: raw.requests.length,
      prompts: prompts.size,
      tool_calls: raw.toolCalls.length,
      tool_calls_per_step: mains.length > 0 ? round(raw.toolCalls.length / mains.length, 4) : null,
    },
  }
}

function latencyMetric(raw: RawRun, src: Source): MetricValue {
  const timedRequests = raw.requests.filter((r) => r.durationMs !== null)
  const timedTools = raw.toolCalls.filter((c) => c.latencyMs !== null)
  const timedFolds = raw.folds.filter((f) => f.latencyMs !== null)
  if (timedRequests.length === 0 && timedTools.length === 0 && timedFolds.length === 0) {
    return unavailable("no timing recorded")
  }
  const durations = timedRequests.map((r) => r.durationMs!).sort((a, b) => a - b)
  const pct = (arr: number[], p: number): number | null => {
    if (arr.length === 0) return null
    const idx = Math.min(arr.length - 1, Math.max(0, Math.ceil((p / 100) * arr.length) - 1))
    return round(arr[idx], 3)
  }
  const requestMs = durations.reduce((a, b) => a + b, 0)
  const summaryMs = timedRequests.filter((r) => r.kind === "summary").reduce((sum, r) => sum + r.durationMs!, 0)
  const mainMs = timedRequests.filter((r) => r.kind === "main").reduce((sum, r) => sum + r.durationMs!, 0)
  const toolMs = timedTools.reduce((sum, c) => sum + c.latencyMs!, 0)
  const foldMs = timedFolds.reduce((sum, f) => sum + f.latencyMs!, 0)
  const total = requestMs + toolMs + foldMs
  return {
    value: round(total, 3),
    unit: "ms",
    source: src,
    applicable: true,
    reason: null,
    details: {
      total_ms: round(total, 3),
      request_ms: round(requestMs, 3),
      main_request_ms: round(mainMs, 3),
      summary_request_ms: round(summaryMs, 3),
      tool_ms: round(toolMs, 3),
      fold_ms: round(foldMs, 3),
      p50_request_ms: pct(durations, 50),
      p95_request_ms: pct(durations, 95),
      timed_requests: timedRequests.length,
      timed_tools: timedTools.length,
      timed_folds: timedFolds.length,
    },
  }
}

export function computeRunMetrics(raw: RawRun, ctx: MetricsContext): RunMetrics {
  const baseSrc = sourceFor(raw)
  if (raw.status !== "ok") {
    const reason = (raw.reason ?? raw.errors.join("; ")) || `arm status ${raw.status}`
    const angles = {} as AngleMetrics
    for (const angle of ANGLE_IDS) angles[angle] = unavailable(reason)
    return {
      arm: raw.arm,
      task: raw.task,
      mode: raw.mode,
      status: raw.status,
      reason: raw.reason,
      source: "unavailable",
      raw_dir: ctx.rawDir,
      angles,
      needle: null,
      quality: null,
      details: { reason, errors: raw.errors, unavailable_reason: reason },
    }
  }

  const facts = ctx.task.facts.length > 0 ? ctx.task.facts : ctx.needles.facts
  const needleFacts = gradeNeedleFacts(raw.finalOutput, raw.task === "needle" || ctx.task.id === "needle" ? ctx.needles.facts.length > 0 ? ctx.needles.facts : facts : facts)
  const probes = gradeFalseRecall(raw.finalOutput, ctx.needles.unanswerable)
  const counts = { exact: 0, partial: 0, wrong: 0, absent: 0 }
  for (const f of needleFacts) counts[f.status]++
  const verdictCount = (status: "false-recall" | "partial-assert" | "correct-absent"): number => probes.filter((p) => p.status === status).length
  const falseRecallCount = verdictCount("false-recall")

  const qualityGrade = ctx.sheet && ctx.sheet.quality.length > 0 ? gradeQuality(raw.finalOutput, ctx.sheet.quality) : null
  const quality: MetricValue = qualityGrade
    ? {
      value: qualityGrade.score,
      unit: "fraction",
      source: "offline-proxy",
      applicable: true,
      reason: null,
      details: {
        passed_weight: qualityGrade.passed_weight,
        total_weight: qualityGrade.total_weight,
        items: qualityGrade.items,
        scoring_sheet: ctx.task.scoring_path ?? "scenarios/scoring.json",
      },
    }
    : unavailable("no fixed scoring sheet quality items")

  let remembrance: MetricValue
  if (ctx.task.id === "needle") {
    const total = needleFacts.length
    remembrance = total > 0
      ? {
        value: round(counts.exact / total, 6),
        unit: "fraction",
        source: "offline-proxy",
        applicable: true,
        reason: null,
        details: { exact: counts.exact, partial: counts.partial, wrong: counts.wrong, absent: counts.absent, total, per_fact: needleFacts },
      }
      : unavailable("no needle facts in fixture")
  } else if (ctx.sheet && ctx.sheet.remember.length > 0) {
    const score = gradeRemember(raw.finalOutput, ctx.sheet)
    remembrance = {
      value: score,
      unit: "fraction",
      source: "offline-proxy",
      applicable: score !== null,
      reason: score === null ? "no remember items" : null,
      details: { items: ctx.sheet.remember.length, sheet: ctx.task.scoring_path ?? "scenarios/scoring.json" },
    }
  } else {
    const total = needleFacts.length
    remembrance = total > 0
      ? {
        value: round(counts.exact / total, 6),
        unit: "fraction",
        source: "offline-proxy",
        applicable: true,
        reason: null,
        details: { exact: counts.exact, partial: counts.partial, wrong: counts.wrong, absent: counts.absent, total, per_fact: needleFacts },
      }
      : unavailable("no remember items in scoring sheet")
  }

  const falseRecall: MetricValue = ctx.needles.unanswerable.length > 0
    ? {
      value: falseRecallCount,
      unit: "probes",
      source: "offline-proxy",
      applicable: true,
      reason: falseRecallCount > 0 ? `${falseRecallCount} false-recall probe(s) asserted` : null,
      details: {
        probes: ctx.needles.unanswerable.length,
        false_recall_count: falseRecallCount,
        false_recall_rate: round(falseRecallCount / ctx.needles.unanswerable.length, 6),
        partial_assertions: verdictCount("partial-assert"),
        correct_absent: verdictCount("correct-absent"),
        per_probe: probes,
      },
    }
    : unavailable("no false-recall probes in fixture")

  const src = baseSrc
  const angles: AngleMetrics = {
    latency: latencyMetric(raw, src),
    tokens: tokensMetric(raw),
    steps: stepsMetric(raw, src),
    cost: costMetric(raw, ctx),
    "context-growth": contextGrowth(raw, ctx.task, src),
    "cache-preservation": cachePreservation(raw, src),
    "task-quality": quality,
    remembrance,
    "false-recall": falseRecall,
    "fold-reliability": foldReliability(raw, src),
    "recall-retrieval": recallRetrieval(raw, src),
    "wasted-work": wastedWork(raw, src),
  }

  return {
    arm: raw.arm,
    task: raw.task,
    mode: raw.mode,
    status: raw.status,
    reason: raw.reason,
    source: src,
    raw_dir: ctx.rawDir,
    angles,
    needle: {
      facts: needleFacts,
      probes,
      counts,
      false_recall_count: falseRecallCount,
    },
    quality: qualityGrade,
    details: {
      final_output_chars: raw.finalOutput.length,
      requests: raw.requests.length,
      folds: raw.folds.length,
      tool_calls: raw.toolCalls.length,
      manager_events: raw.managerEvents.length,
      estimator_samples: raw.estimatorSamples.length,
      diagnostics: buildDiagnostics(raw, ctx),
      ...(raw.diagnostics ? { adapter_diagnostics: raw.diagnostics } : {}),
    },
  }
}

// ---- Phase 2 baseline diagnostics ----

export interface DiagnosticsResult {
  estimator: Record<string, unknown>
  fold_details: Array<Record<string, unknown>>
  plan_refusals: Array<Record<string, unknown>>
  notice_rows: Array<Record<string, unknown>>
  window_config: Record<string, unknown>
  delayed_summary: Record<string, unknown>
  floor_composition: Record<string, unknown>
  fold_blocked_buckets: Record<string, unknown>
  pairing: Record<string, unknown>
  sources: Record<string, Source>
}

function extractNoticeRows(raw: RawRun): Array<Record<string, unknown>> {
  const rows: Array<Record<string, unknown>> = []
  for (const event of raw.managerEvents) {
    if (!/notice/i.test(event.kind)) continue
    const entries = Array.isArray(event.detail.rows) ? event.detail.rows : null
    if (entries) {
      for (const item of entries) {
        const rec = item as Record<string, unknown>
        rows.push({
          event_seq: event.seq,
          id: rec.id ?? null,
          name: rec.name ?? rec.path ?? null,
          role: rec.role ?? null,
          group: rec.group ?? null,
          size_bytes: rec.size_bytes ?? rec.bytes ?? null,
          size_tokens: rec.size_tokens ?? rec.tokens ?? null,
          walls: event.detail.walls ?? null,
        })
      }
    } else {
      rows.push({
        event_seq: event.seq,
        id: event.detail.id ?? null,
        name: event.detail.name ?? null,
        role: event.detail.role ?? null,
        group: event.detail.group ?? null,
        size_bytes: event.detail.size_bytes ?? null,
        size_tokens: event.detail.tokens ?? event.tokens ?? null,
        walls: event.detail.walls ?? null,
        run_mass_each_side: event.detail.run_mass_each_side ?? null,
      })
    }
  }
  return rows
}

export function buildDiagnostics(raw: RawRun, ctx: MetricsContext): DiagnosticsResult {
  const src = sourceFor(raw)
  const byKind = new Map<string, { count: number; ratioSum: number; absErrSum: number; maxAbsErr: number; estimates: number[]; tokenizers: number[] }>()
  for (const sample of raw.estimatorSamples) {
    if (sample.tokenizerTokens <= 0) continue
    const entry = byKind.get(sample.kind) ?? { count: 0, ratioSum: 0, absErrSum: 0, maxAbsErr: 0, estimates: [], tokenizers: [] }
    const ratio = sample.estimateTokens / sample.tokenizerTokens
    const absErr = Math.abs(sample.estimateTokens - sample.tokenizerTokens)
    entry.count++
    entry.ratioSum += ratio
    entry.absErrSum += absErr
    entry.maxAbsErr = Math.max(entry.maxAbsErr, absErr)
    entry.estimates.push(sample.estimateTokens)
    entry.tokenizers.push(sample.tokenizerTokens)
    byKind.set(sample.kind, entry)
  }
  const estimatorKinds: Record<string, unknown> = {}
  for (const [kind, entry] of byKind) {
    estimatorKinds[kind] = {
      samples: entry.count,
      mean_ratio: round(entry.ratioSum / entry.count, 6),
      mean_abs_error_tokens: round(entry.absErrSum / entry.count, 3),
      max_abs_error_tokens: entry.maxAbsErr,
      mean_estimate_tokens: round(entry.estimates.reduce((a, b) => a + b, 0) / entry.count, 3),
      mean_tokenizer_tokens: round(entry.tokenizers.reduce((a, b) => a + b, 0) / entry.count, 3),
    }
  }
  const mains = raw.requests.filter((r) => r.kind === "main")
  const overflowCount = mains.filter((r) => r.totalTokens > ctx.task.window_tokens).length
  const calibrationEvent = raw.managerEvents.find((e) => /calibrat/i.test(e.kind))
  const calibrationLearned = calibrationEvent
    ? (typeof calibrationEvent.detail.learned === "boolean"
      ? calibrationEvent.detail.learned
      : typeof calibrationEvent.detail.calibration_learned === "boolean"
        ? calibrationEvent.detail.calibration_learned
        : null)
    : null
  const triggerTiming = raw.folds.map((f) => {
    const req = f.triggeredAtRequestSeq !== null ? raw.requests.find((r) => r.seq === f.triggeredAtRequestSeq) : undefined
    return {
      fold_seq: f.seq,
      attempt: f.attempt,
      triggered_at_request_seq: f.triggeredAtRequestSeq,
      request_total_tokens: req ? req.totalTokens : null,
      window_tokens: ctx.task.window_tokens,
      fraction_window: req ? round(req.totalTokens / ctx.task.window_tokens, 6) : null,
      manager_estimate_tokens: f.managerEstimateTokens,
      reason: f.reason,
      hard_stop: f.hardStop,
    }
  })

  const foldDetails = raw.folds.map((f, index) => {
    const prev = index > 0 ? raw.folds[index - 1] : null
    const beforeAfter = f.detail?.before_after_tokens as unknown
    const gross = f.summaryTokensWritten ?? 0
    const covered = f.coveredTokens ?? 0
    const removed = f.proxyTokensRemoved ?? 0
    const added = gross
    const net = removed - added
    return {
      seq: f.seq,
      attempt: f.attempt,
      reason: f.reason,
      trigger: f.triggeredAtRequestSeq,
      covered_raw_tokens: covered,
      tokens: f.coveredTokens,
      prompt_chars: f.detail?.prompt_chars ?? null,
      prompt_tokens: f.detail?.prompt_tokens ?? null,
      target_tokens: f.detail?.target_tokens ?? null,
      bound_tokens: f.detail?.bound_tokens ?? null,
      output_tokens: f.detail?.output_tokens ?? f.summaryTokensWritten,
      summary_tokens_written: f.summaryTokensWritten,
      summary_tokens_accepted: f.summaryTokensAccepted,
      before_after_context: beforeAfter ?? null,
      gross_removed: removed,
      added: added,
      net_release: removed > 0 || gross > 0 ? net : null,
      floor_slope_tokens: beforeAfter && typeof beforeAfter === "object"
        ? ((beforeAfter as Record<string, unknown>).floor_after ?? null)
        : null,
      refusal: raw.managerEvents.some((e) => /refus|plan/i.test(e.kind) && e.detail.fold_seq === f.seq && e.detail.refused === true),
      generate_latency_ms: f.detail?.generate_latency_ms ?? f.latencyMs,
      commit_latency_ms: f.detail?.commit_latency_ms ?? null,
      commit_result: f.error ?? (f.delivered ? "committed" : f.discarded ? "discarded" : f.pending ? "pending" : null),
      delivered: f.delivered,
      discarded: f.discarded,
      pending: f.pending,
      fault: f.fault,
      hard_stop: f.hardStop,
      prior_fold_seq: prev ? prev.seq : null,
    }
  })

  const planRefusals: Array<Record<string, unknown>> = []
  for (const event of raw.managerEvents) {
    const kind = event.kind.toLowerCase()
    const isPlan = kind.includes("plan") || kind.includes("refus") || kind.includes("fold_decision") || kind.includes("no_fold")
    if (!isPlan) continue
    const d = event.detail
    const reason = typeof d.reason === "string" ? d.reason : null
    if (!(event.kind.toLowerCase().includes("refus") || d.refused === true || reason !== null || d.eligible_mass !== undefined)) continue
    planRefusals.push({
      event_seq: event.seq,
      t_ms: event.tMs,
      kind: event.kind,
      range: d.range ?? null,
      eligible_mass: d.eligible_mass ?? d.eligibleMass ?? null,
      release: d.release ?? null,
      floor_components: d.floor_components ?? d.floorComponents ?? null,
      reason: reason ?? "unknown",
      effective_daemon_limit: d.effective_daemon_limit ?? d.effectiveLimit ?? null,
      target_tokens: d.target_tokens ?? d.targetTokens ?? null,
      folded: d.folded ?? false,
    })
  }

  const noticeRows = extractNoticeRows(raw)
  const envEffective = {
    window_tokens: ctx.task.window_tokens,
    keep_tail_tokens: ctx.task.keep_tail_tokens,
    configured_range_tokens: ctx.task.window_tokens - ctx.task.keep_tail_tokens,
    configured_tail_tokens: ctx.task.keep_tail_tokens,
    configured_target_tokens: 2000,
    effective_daemon_limit: raw.env.effective_daemon_limit ?? null,
    effective_range_tokens: raw.env.effective_range_tokens ?? null,
    effective_tail_tokens: raw.env.effective_tail_tokens ?? null,
    effective_target_tokens: raw.env.effective_target_tokens ?? null,
    effective_floor_tokens: raw.env.effective_floor_tokens ?? null,
    window_arm: raw.env.window_arm ?? `${Math.round(ctx.task.window_tokens / 1000)}K`,
    window_arms_supported: ["200K", "1M"],
  }

  const delayedEvents = raw.managerEvents.filter((e) => /delay|lease|timeout|catch.?up|summary_start|summary_end|summary_delay/i.test(e.kind))
  const leaseEvents = delayedEvents.filter((e) => /lease|timeout/i.test(e.kind))
  let injectedDelayMs: number | null = null
  for (const e of delayedEvents) {
    if (typeof e.detail.injected_delay_ms === "number") injectedDelayMs = e.detail.injected_delay_ms
    if (typeof e.detail.delay_ms === "number" && injectedDelayMs === null) injectedDelayMs = e.detail.delay_ms
  }
  const summaryStarts = delayedEvents.filter((e) => /summary_start|delay_start|in[-_]?flight_start/i.test(e.kind))
  const summaryEnds = delayedEvents.filter((e) => /summary_end|delay_end|in[-_]?flight_end|catch.?up/i.test(e.kind))
  const summaryTimeouts = delayedEvents.filter((e) => /timeout/i.test(e.kind))
  const pendingAtEnd = raw.folds.filter((f) => f.pending || (!f.delivered && !f.discarded)).length
  const foldsAfterDelay = injectedDelayMs !== null
    ? raw.folds.filter((f) => summaryEnds.some((e) => e.seq < f.seq)).length
    : null
  const delayedSummary = {
    injected_delay_ms: injectedDelayMs,
    in_flight_starts: summaryStarts.map((e) => ({ seq: e.seq, t_ms: e.tMs, detail: e.detail })),
    in_flight_ends: summaryEnds.map((e) => ({ seq: e.seq, t_ms: e.tMs, detail: e.detail })),
    timeouts: summaryTimeouts.map((e) => ({ seq: e.seq, t_ms: e.tMs, detail: e.detail })),
    lease_events: leaseEvents.map((e) => ({ seq: e.seq, kind: e.kind, t_ms: e.tMs, detail: e.detail })),
    context_trajectory: mains.map((r) => ({ seq: r.seq, prompt: r.prompt, total_tokens: r.totalTokens })),
    backlog: pendingAtEnd,
    folds_to_recover: foldsAfterDelay,
    post_delay_slope_tokens: summaryEnds.length > 0
      ? (() => {
        const endSeq = summaryEnds[0].seq
        const after = mains.filter((r) => r.seq > endSeq)
        if (after.length < 2) return null
        return round((after[after.length - 1].totalTokens - after[0].totalTokens) / (after.length - 1), 3)
      })()
      : null,
    next_fold_without_new_request: raw.folds.some((f) => summaryEnds.some((e) => e.seq < f.seq) && f.triggeredAtRequestSeq !== null)
      ? true
      : null,
    source: delayedEvents.length > 0 ? src : "unavailable",
  }

  const floorParts = {
    protected_tokens: typeof raw.env.protected_recent_tokens === "number" ? raw.env.protected_recent_tokens : 20000,
    tail_tokens: envEffective.configured_tail_tokens,
    output_floor_tokens: ctx.task.window_tokens * 0.1,
    floor_total_tokens: typeof raw.env.floor_tokens === "number"
      ? raw.env.floor_tokens
      : (typeof raw.env.protected_recent_tokens === "number" ? raw.env.protected_recent_tokens : 20000) + envEffective.configured_tail_tokens + ctx.task.window_tokens * 0.1,
    tier_mass_tokens: mains.length > 0 ? mains[0].totalTokens : null,
    tier_counts: mains.length > 0 ? mains[0].rows.length : null,
    rollup_eligibility: raw.managerEvents.some((e) => /rollup|tier/i.test(e.kind)) ? true : null,
    unreachable_tier: raw.managerEvents.some((e) => /unreachable/i.test(e.kind)) ? true : null,
    manager_floor_events: raw.managerEvents.filter((e) => /floor|tier/i.test(e.kind)).length,
  }

  const bucketCauses = [
    "no_due_range",
    "floor",
    "notice_wall",
    "running_proposal",
    "summary_generation",
    "timeout",
    "lease",
    "unresolved_commit",
    "per_turn_cap",
    "work_budget",
    "provider_latency",
  ]
  const buckets: Record<string, number> = {}
  for (const cause of bucketCauses) buckets[cause] = 0
  for (const event of raw.managerEvents) {
    if (!/block|bucket|wait|stall/i.test(event.kind)) continue
    const d = event.detail
    const causeRaw = typeof d.cause === "string" ? d.cause : (typeof d.reason === "string" ? d.reason : "unknown")
    const cause = causeRaw.toLowerCase().replace(/[\s-]+/g, "_")
    const matched = bucketCauses.find((item) => cause === item || cause.includes(item)) ?? causeRaw
    const ms = typeof d.ms === "number" ? d.ms : (typeof d.duration_ms === "number" ? d.duration_ms : 0)
    buckets[matched] = (buckets[matched] ?? 0) + ms
  }
  const hasBlockedEvents = raw.managerEvents.some((e) => /block|bucket|wait|stall/i.test(e.kind))
  let totalBlocked = 0
  for (const value of Object.values(buckets)) totalBlocked += value

  const pairing = {
    seed: raw.seed,
    arm: raw.arm,
    model: { provider: raw.env.model_provider ?? "stub", id: raw.env.model_id ?? "deepseek-flash" },
    pins: raw.env.pins ? raw.env.pins : null,
    config_sha: raw.env.config_sha ?? null,
    tokenizer: TOKENIZER_ID,
    tokenizer_is_proxy: true,
    provider_tokens_available: false,
    fault_injection: raw.folds.some((f) => f.fault !== null) || raw.env.fault ? (raw.env.fault ?? null) : null,
    tool_receipt_integrity: raw.toolCalls.every((c) => c.replacedByFoldReceipt !== true || c.resultSha !== null),
    billed_tokens_available: false,
    billed_cost_available: false,
    bili_comparison_note: "compare via delta rows across arms under same seed/fixture; offline tier never uses paid providers",
  }

  const sources: Record<string, Source> = {
    estimator: raw.estimatorSamples.length > 0 ? src : "unavailable",
    fold_details: raw.folds.length > 0 ? src : "unavailable",
    plan_refusals: planRefusals.length > 0 ? src : "unavailable",
    notice_rows: noticeRows.length > 0 ? src : "unavailable",
    window_config: "offline-proxy",
    delayed_summary: delayedEvents.length > 0 ? src : "unavailable",
    floor_composition: mains.length > 0 ? src : "unavailable",
    fold_blocked_buckets: hasBlockedEvents ? src : "unavailable",
    pairing: src,
  }

  return {
    estimator: {
      kinds: estimatorKinds,
      tokenizer: TOKENIZER_ID,
      calibration_learned: calibrationLearned,
      overflow_count: overflowCount,
      trigger_timing: triggerTiming,
      source: sources.estimator,
    },
    fold_details: foldDetails,
    plan_refusals: planRefusals,
    notice_rows: noticeRows,
    window_config: envEffective,
    delayed_summary: delayedSummary,
    floor_composition: floorParts,
    fold_blocked_buckets: {
      buckets_ms: buckets,
      total_ms: hasBlockedEvents ? totalBlocked : null,
      cause_count: Object.values(buckets).filter((v) => v > 0).length,
      source: sources.fold_blocked_buckets,
    },
    pairing,
    sources,
  }
}

// ---- Delta and aggregate ----

export const ANGLE_PRIMARY: Record<AngleId, { metric: string; unit: string }> = {
  latency: { metric: "total_ms", unit: "ms" },
  tokens: { metric: "total_tokens", unit: "tokens" },
  steps: { metric: "main_requests", unit: "steps" },
  cost: { metric: "total_usd", unit: "usd" },
  "context-growth": { metric: "peak_tokens", unit: "tokens" },
  "cache-preservation": { metric: "changed_bytes_total", unit: "bytes" },
  "task-quality": { metric: "score", unit: "fraction" },
  remembrance: { metric: "score", unit: "fraction" },
  "false-recall": { metric: "false_recall_count", unit: "probes" },
  "fold-reliability": { metric: "delivery_rate", unit: "fraction" },
  "recall-retrieval": { metric: "succeeded", unit: "calls" },
  "wasted-work": { metric: "wasted_tokens", unit: "tokens" },
}

export function computeDelta(runs: RunMetrics[], arms: Arm[], tasks: string[]): DeltaRow[] {
  const rows: DeltaRow[] = []
  for (const task of tasks) {
    for (const angle of ANGLE_IDS) {
      const primary = ANGLE_PRIMARY[angle]
      const values: Record<Arm, number | null> = { folder: null, bili: null, control: null }
      const sources: Record<Arm, Source> = { folder: "unavailable", bili: "unavailable", control: "unavailable" }
      let unit = primary.unit
      for (const arm of arms) {
        const run = runs.find((r) => r.task === task && r.arm === arm)
        if (!run) continue
        const mv = run.angles[angle]
        values[arm] = mv.applicable ? mv.value : null
        sources[arm] = mv.source
        if (mv.unit) unit = mv.unit
      }
      const diff = (a: Arm, b: Arm): number | null => {
        if (values[a] === null || values[b] === null) return null
        return round(values[a]! - values[b]!, 8)
      }
      rows.push({
        task,
        angle,
        metric: primary.metric,
        unit,
        values,
        sources,
        deltas: {
          bili_minus_folder: diff("bili", "folder"),
          folder_minus_control: diff("folder", "control"),
          bili_minus_control: diff("bili", "control"),
        },
      })
    }
  }
  return rows
}

export function computeAggregate(runs: RunMetrics[], arms: Arm[], tasks: string[]): MetricsDoc["aggregate"] {
  const rows: MetricsDoc["aggregate"] = []
  for (const arm of arms) {
    for (const angle of ANGLE_IDS) {
      const primary = ANGLE_PRIMARY[angle]
      const values: Record<string, number | null> = {}
      const nums: number[] = []
      const srcSet: Source[] = []
      for (const task of tasks) {
        const run = runs.find((r) => r.task === task && r.arm === arm)
        const mv = run?.angles[angle]
        const val = mv && mv.applicable ? mv.value : null
        values[task] = val
        if (val !== null) nums.push(val)
        if (mv) srcSet.push(mv.source)
      }
      const sortedPriority: Source[] = ["measured", "offline-proxy", "unavailable"]
      const source = srcSet.length === 0
        ? "unavailable"
        : sortedPriority.find((s) => srcSet.every((item) => item === s)) ?? (srcSet.some((s) => s !== "unavailable") ? "offline-proxy" : "unavailable")
      rows.push({
        arm,
        angle,
        metric: primary.metric,
        unit: primary.unit,
        mean: nums.length > 0 ? round(nums.reduce((a, b) => a + b, 0) / nums.length, 6) : null,
        values,
        source,
      })
    }
  }
  return rows
}

export function buildMetricsDoc(input: {
  config: SuiteConfig
  runs: RunMetrics[]
  meta: Record<string, unknown>
  arms: Arm[]
  tasks: string[]
}): MetricsDoc {
  const sortedRuns = [...input.runs].sort((a, b) => a.task.localeCompare(b.task) || input.arms.indexOf(a.arm) - input.arms.indexOf(b.arm))
  const doc: MetricsDoc = {
    schema_version: "angle-suite.metrics.v1",
    suite: "folder-angle-suite",
    meta: input.meta,
    angles: [...ANGLE_IDS],
    tasks: [...input.tasks],
    arms: [...input.arms],
    runs: sortedRuns,
    delta: computeDelta(sortedRuns, input.arms, input.tasks),
    aggregate: computeAggregate(sortedRuns, input.arms, input.tasks),
    hash: "",
  }
  const { hash: _omit, ...withoutHash } = doc
  void _omit
  doc.hash = sha256Hex(canonicalJson(withoutHash))
  return doc
}

export function renderReport(doc: MetricsDoc): string {
  const lines: string[] = []
  lines.push("# Folder Angle Suite — Offline Report")
  lines.push("")
  lines.push(`- mode: ${String(doc.meta.mode ?? "unknown")}`)
  lines.push(`- manifest: ${String(doc.meta.manifest_source ?? "unknown")} (${String(doc.meta.manifest_path ?? "fallback")})`)
  lines.push(`- metrics_hash: \`${doc.hash}\``)
  lines.push(`- tokenizer: ${String(doc.meta.tokenizer ?? TOKENIZER_ID)} (proxy)`)
  lines.push(`- prices: ${String(doc.meta.prices_name ?? "unknown")} (offline proxy, not billed)`)
  lines.push("- source labels: `measured` = actual local binary/run observation; `offline-proxy` = simulated/tokenizer/price estimate; `unavailable` = not measured, never faked.")
  lines.push("")
  lines.push("## Delta table (folder vs bili vs control)")
  lines.push("")
  lines.push("| task | angle | metric | folder | bili | control | bili-folder | folder-control | sources (f/b/c) |")
  lines.push("|---|---|---|---:|---:|---:|---:|---:|---|")
  const fmt = (v: number | null): string => (v === null ? "n/a" : String(v))
  for (const row of doc.delta) {
    lines.push(`| ${row.task} | ${row.angle} | ${row.metric} (${row.unit}) | ${fmt(row.values.folder)} | ${fmt(row.values.bili)} | ${fmt(row.values.control)} | ${fmt(row.deltas.bili_minus_folder)} | ${fmt(row.deltas.folder_minus_control)} | ${row.sources.folder}/${row.sources.bili}/${row.sources.control} |`)
  }
  lines.push("")
  lines.push("## Run status")
  lines.push("")
  lines.push("| task | arm | status | source | reason |")
  lines.push("|---|---|---|---|---|")
  for (const run of doc.runs) {
    lines.push(`| ${run.task} | ${run.arm} | ${run.status} | ${run.source} | ${run.reason ?? "ok"} |`)
  }
  lines.push("")
  lines.push("## Context growth peak and token totals")
  lines.push("")
  lines.push("| task | arm | peak_tokens | window | over_budget_count | total_tokens | cached_input | summariser_tokens | source |")
  lines.push("|---|---|---:|---:|---:|---:|---:|---:|---|")
  for (const run of doc.runs) {
    const cg = run.angles["context-growth"]
    const tk = run.angles.tokens
    const peak = cg.applicable ? fmt(cg.value) : "n/a"
    const window = cg.details.window_tokens ?? "n/a"
    const over = cg.details.over_budget_count ?? "n/a"
    const total = tk.applicable ? fmt(tk.value) : "n/a"
    const cached = tk.details.cached_input_tokens ?? "n/a"
    const sum = tk.applicable ? `${tk.details.summariser_input_tokens ?? 0}+${tk.details.summariser_output_tokens ?? 0}` : "n/a"
    lines.push(`| ${run.task} | ${run.arm} | ${peak} | ${window} | ${over} | ${total} | ${cached} | ${sum} | ${cg.source} |`)
  }
  lines.push("")
  lines.push("## Fold accounting")
  lines.push("")
  lines.push("| task | arm | attempted | delivered | discarded | backlog | exactly_once | hard_stops | source |")
  lines.push("|---|---|---:|---:|---:|---:|---|---:|---|")
  for (const run of doc.runs) {
    const f = run.angles["fold-reliability"]
    const d = f.details
    lines.push(`| ${run.task} | ${run.arm} | ${d.attempted ?? "n/a"} | ${d.delivered ?? "n/a"} | ${d.discarded ?? "n/a"} | ${d.backlog ?? "n/a"} | ${String(d.exactly_once ?? "n/a")} | ${d.hard_stops ?? "n/a"} | ${f.source} |`)
  }
  lines.push("")
  lines.push("## Diagnostics / source availability")
  lines.push("")
  lines.push("| task | arm | estimator | plan/refusal | notices | delayed_summary | floor | blocked_buckets |")
  lines.push("|---|---|---|---|---|---|---|---|")
  for (const run of doc.runs) {
    const diag = run.details.diagnostics as Record<string, unknown> | undefined
    const sources = (diag?.sources ?? {}) as Record<string, string>
    lines.push(`| ${run.task} | ${run.arm} | ${sources.estimator ?? "n/a"} | ${sources.plan_refusals ?? "n/a"} | ${sources.notice_rows ?? "n/a"} | ${sources.delayed_summary ?? "n/a"} | ${sources.floor_composition ?? "n/a"} | ${sources.fold_blocked_buckets ?? "n/a"} |`)
  }
  lines.push("")
  lines.push("Raw per-request/per-fold/per-tool-call/per-manager-event data lives under `raw/<task>/<arm>/raw.json`.")
  lines.push("")
  return lines.join("\n")
}
