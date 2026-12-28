// Safety: type declarations only; no I/O, no secrets.
// Permanent live (paid, milestone) tier types for the Folder Angle Suite.

export type Arm = "folder-frozen" | "folder" | "bili" | "control"
export const ARMS: readonly Arm[] = ["folder-frozen", "folder", "bili", "control"]

export const TASK_IDS = ["long-coding", "long-synthesis", "needle"] as const
export type TaskId = string

export const ANGLE_IDS = [
  "latency",
  "tokens",
  "steps",
  "cost",
  "context-growth",
  "cache-preservation",
  "task-quality",
  "remembrance",
  "false-recall",
  "fold-reliability",
  "recall-retrieval",
  "wasted-work",
] as const
export type AngleId = typeof ANGLE_IDS[number]

export type Source = "measured" | "formula" | "unavailable"
export type RunStatus = "ok" | "failed" | "capped" | "blocked" | "skipped" | "invalid"

export interface CleanEnvPlanLike {
  dirs: { work: string; evidence?: string; config?: string; stateDir?: string }
  armConfig: Record<string, unknown>
  config: Record<string, unknown>
  env?: Record<string, string>
  secretEnv?: Record<string, string>
  configPath?: string
  providerEnvKeys?: string[]
  credential?: { source: string; used: boolean; note: string }
}

export interface PriceSheet {
  schema_version: string
  name: string
  currency: string
  snapshot?: string
  source?: string
  route: string
  canonical_route?: string
  provider: string
  model: string
  limits?: { context?: number; output?: number }
  per_million: {
    input_uncached: number
    input_cached: number
    cache_write: number | null
    output: number
    reasoning?: number
    summariser_input: number
    summariser_output: number
  }
  cache_write_price_status?: string
  notes?: string[]
}

export interface FactDef {
  id: string
  token: string
  answer: string
  partial: string[]
  wrong: string[]
}

export interface ProbeDef {
  id: string
  token: string
  probe: string
  assert_patterns: string[]
}

export interface TaskDef {
  id: string
  title: string
  prompts: number
  steps_per_prompt: number
  tokens_per_step: number
  window_tokens: number
  keep_tail_tokens: number
  retrieval: boolean
  facts: FactDef[]
  duplicate_fetch_every: number
  prompt_path: string | null
  prompt_text: string | null
  scoring_path: string | null
  fixture_path: string | null
  needles_path: string | null
  expected_commit: string | null
  probes?: ProbeDef[]
  tool_profile: "coding" | "readonly"
  prompt_sha256: string | null
  scoring_sha256: string | null
}

export interface QualityItem {
  id: string
  weight: number
  patterns: string[]
  forbidden: string[]
}

export interface ScoringSheet {
  id: string | null
  title: string | null
  rubric: string | null
  quality: QualityItem[]
  remember: Array<{ id: string; patterns: string[] }>
  false_recall: Array<{ id: string; patterns: string[] }>
}

export interface ManifestDoc {
  path: string | null
  source: "manifest" | "fallback"
  schema_version: string | null
  warnings: string[]
  errors: string[]
  arms: Record<Arm, { pin: Record<string, string>; plugin_path: string | null; daemon_path: string | null; settings_path: string | null; commit: string | null }>
  opencode_version: string | null
  opencode_bin: string | null
  model: { route: string; provider: string; id: string; canonical_route: string | null; context_window: number; output_limit: number }
  tasks: TaskDef[]
  needles: { facts: FactDef[]; unanswerable: ProbeDef[] }
  prices: PriceSheet
  prices_source: string
  fixture_expected_commit: string | null
  raw: Record<string, unknown>
}

export interface ToolCallRec {
  seq: number
  requestSeq: number | null
  id: string
  name: string
  category: "read" | "search" | "expand" | "fetch" | "other"
  input: Record<string, unknown>
  inputSignature: string
  resultTokens: number | null
  resultSha: string | null
  success: boolean | null
  latencyMs: number | null
  replacedByFoldReceipt: boolean
  error: string | null
}

export interface UsageRec {
  inputTokens: number
  outputTokens: number
  /** null means the provider/telemetry did not report reasoning usage; a numeric 0 is a real measured zero. */
  reasoningTokens: number | null
  cacheReadTokens: number
  cacheWriteTokens: number
}

export interface RequestRec {
  seq: number
  kind: "main" | "summary" | "other"
  startedAtMs: number
  durationMs: number | null
  providerWaitMs: number | null
  blockedMs: number
  blockBucket: string | null
  promptChars: number
  promptTokens: number
  usage: UsageRec
  contentClass: string
  overflow: boolean
  managerEstimateTokens: number | null
  chars4Estimate: number | null
  calibration: { input: number; chars: number; ratio: number[] } | null
  costRecordedUsd: number | null
  costFormulaUsd: number | null
  costLowerBoundUsd?: number | null
  costUsd: number | null
  costComplete: boolean
  modelRoute: string | null
  responseId: string | null
  error: string | null
}

export interface FoldDetailRec {
  seq: number
  attempt: number
  trigger: string
  triggeredAtRequestSeq: number | null
  requested: boolean
  delivered: boolean
  deliveredCount: number
  discarded: boolean
  pending: boolean
  refusal: boolean
  fault: string | null
  error: string | null
  hardStop: boolean
  coveredRaw: number | null
  coveredTokens: number | null
  promptChars: number | null
  promptTokens: number | null
  targetTokens: number | null
  boundTokens: number | null
  outputTokens: number | null
  summaryTokens: number | null
  addedTokens: number | null
  beforeContext: number | null
  afterContext: number | null
  grossRemovedTokens: number | null
  netReleaseTokens: number | null
  floorSlope: number | null
  generateMs: number | null
  commitMs: number | null
  latencyMs: number | null
  commitResult: string | null
  firstMainRequestSeq: number | null
  managerEstimateTokens: number | null
  detail: Record<string, unknown>
}

export interface ManagerEventRec {
  seq: number
  tMs: number | null
  kind: string
  arm: Arm
  tokens: number | null
  raw: string | null
  detail: Record<string, unknown>
}

export interface EffectiveConfigRec {
  configuredLimitTokens: number | null
  effectiveLimitTokens: number | null
  targetTokens: number | null
  rangeTokens: number | null
  tailTokens: number | null
  promptTokens: number | null
  floorTokens: number | null
  source: string | null
  configured: Record<string, unknown>
  effective: Record<string, unknown>
}

export interface NoticeWallRec {
  wallMs: number
  notices: number
  folds: number
}

export interface DelayedSummaryRec {
  inFlight: boolean
  backlogTokens: number | null
  pendingFolds: number
  foldInFlightMs: number | null
  foldsToRecover: number | null
  postDelaySlope: number | null
}

export interface FloorCompositionRec {
  floorTokens: number | null
  floorChars: number | null
  composition: Record<string, number>
  source: string | null
}

export interface Extension5Rec {
  provider_input_tokens: {
    total: number
    uncached: number
    cached: number
    cache_write: number
    foreground_input: number
    foreground_cached: number
    summariser_input: number
    summariser_cached: number
  }
  plugin_estimate_tokens: number
  daemon_chars4_tokens: number
  ratio_by_content_class: Record<string, { provider: number; estimate: number | null; ratio: number | null; overflowCount: number }>
  overflow_count: number
  calibration_learned: Array<{ input: number; chars: number; ratio: number[] }>
  config: EffectiveConfigRec
  folds: Array<Record<string, unknown>>
  notices: Array<{ kind: string; tMs: number | null; tokens: number | null }>
  walls: NoticeWallRec[]
  folds_per_stretch: number[]
  delayed_summary: DelayedSummaryRec[]
  floor: FloorCompositionRec
  fold_blocked_buckets: Record<string, number>
  diagnostics?: {
    plugin_estimate_populated: boolean
    daemon_chars4_populated: boolean
    notice_walls_populated: boolean
    floor_populated: boolean
    peak_context_source: string
    notes: string[]
  }
}

export interface ShorteningUseRec {
  source_event_seq: number | null
  source_event_kind: string | null
  evidence_field: string | null
  kind: string | null
  route: string | null
  row: number | null
  seq: number | null
  charsRemoved: number | null
  charsRemovedState: "exact" | "unavailable"
  tokensRemoved: number | null
  tokensRemovedState: "exact" | "unavailable"
  tokensRemovedSource: string | null
  estimatedTokensRemoved?: number | null
  count?: number
  countSource?: string | null
  occurrence_id?: string
  markerPresent: boolean | null
  markerText: string | null
  retrievalPresent: boolean | null
  retrievalRoute: string | null
}

export interface ShorteningEvidenceRec {
  schema_version: "angle-suite.live.shortening.v1"
  applicable: boolean
  state: "measured" | "unavailable"
  source: string | null
  reason: string | null
  count: number | null
  uses: ShorteningUseRec[]
  charsRemoved: number | null
  charsRemovedState: "exact" | "partial" | "unavailable"
  tokensRemoved: number | null
  tokensRemovedState: "exact" | "partial" | "unavailable"
  knownCharsSum: number | null
  knownTokensSum: number | null
  estimatedTokensRemoved?: number | null
  exactCharUses: number
  unknownCharUses: number
  exactTokenUses: number
  unknownTokenUses: number
  fieldsAvailable: string[]
  fieldsUnavailable: string[]
  note: string | null
}

/** Waiting evidence per run, from the folder plugin's own events. Counts are null when
 * `state` is "unavailable" (never zero). `turns` counts admission events, one per request
 * the turn sent. `limitReached` counts wait_limit events; `limitNotSent` those with sent false.
 * `lowestAnswerTokens` is the smallest numeric `answer_tokens` of the wait_limit events (the answer room of
 * a request sent at the limit); null when none carries one, including records written before the field.
 * The waiting totals include the waits of refused turns, whose refusal events carry blocked_ms too. */
export interface WaitingEvidenceRec {
  schema_version: "angle-suite.live.waiting.v1"
  applicable: boolean
  state: "measured" | "unavailable"
  reason: string | null
  turns: number | null
  waitedTurns: number | null
  waitedMs: number | null
  longestWaitMs: number | null
  over8sTurns: number | null
  limitReached: number | null
  limitNotSent: number | null
  lowestAnswerTokens: number | null
  shortenedTurns: number | null
  shortenedResults: number | null
  shortenedTurnsAtLimit: number | null
  summaryCalls: number | null
  duplicateCalls: number | null
  duplicateAnswered: number | null
  duplicateCostUsd: number | null
}

export interface RawLiveRun {
  schema_version: "angle-suite.live.raw.v1"
  run_id: string
  schedule_id: string
  arm: Arm
  task: string
  repeat: number
  order_index: number
  mode: "live" | "fake"
  status: RunStatus
  reason: string | null
  startedAt: string
  endedAt: string
  wallMs: number
  providerMs: number
  localMs: number
  foldBlockedMs: number
  foldBlockedBuckets: Record<string, number>
  requests: RequestRec[]
  folds: FoldDetailRec[]
  toolCalls: ToolCallRec[]
  managerEvents: ManagerEventRec[]
  transcript: Array<{ role: string; tMs: number; kind: string; text?: string; toolName?: string; toolInput?: unknown; toolResultPreview?: string }>
  rawEventsPath: string | null
  finalOutput: string
  errors: string[]
  env: Record<string, string>
  fixture: { commit: string | null; expectedCommit: string | null; path: string; verified: boolean }
  caps: ResolvedCaps
  model: { route: string; provider: string; id: string; canonicalRoute: string | null; recordedRoute: string | null }
  configSummary: Record<string, unknown>
  status_final: RunStatus
  extension5: Extension5Rec
  shortening: ShorteningEvidenceRec
  waiting: WaitingEvidenceRec
  seed: string
}

// Phase 4 item 9: token + dollar caps only. There is deliberately no
// request cap; requestsUsed stays in BudgetState as recorded evidence.
export interface ResolvedCaps {
  maxTokens: number
  maxCostUsd: number
}

export interface BudgetState {
  requestsUsed: number
  tokensUsed: number
  costUsedUsd: number
  capHit: "tokens" | "cost" | null
  capped: boolean
}

export interface MetricValue {
  value: number | null
  unit?: string
  source: Source
  applicable: boolean
  reason: string | null
  details: Record<string, unknown>
}

export type AngleMetrics = Record<AngleId, MetricValue>

export interface NeedleFactResult {
  id: string
  status: "exact" | "partial" | "wrong" | "absent"
  matched: string[]
}

export interface NeedleProbeResult {
  id: string
  status: "correct-absent" | "false-recall" | "partial-assert"
  matched: string[]
}

export interface RunMetrics {
  schema_version: "angle-suite.live.metrics.v1"
  run_id: string
  schedule_id: string
  arm: Arm
  task: string
  repeat: number
  order_index: number
  mode: "live" | "fake"
  status: RunStatus
  reason: string | null
  raw_dir: string
  angles: AngleMetrics
  quality: { score: number; passed_weight: number; total_weight: number; items: Array<{ id: string; matched: boolean; weight: number; missing: string[] }>; grader: Record<string, unknown> } | null
  needle: { facts: NeedleFactResult[]; probes: NeedleProbeResult[]; counts: { exact: number; partial: number; wrong: number; absent: number }; false_recall_count: number } | null
  extension5: Extension5Rec
  shortening: ShorteningEvidenceRec
  waiting: WaitingEvidenceRec
  details: Record<string, unknown>
}

export interface ScheduleEntry {
  order_index: number
  repeat: number
  task: string
  arm: Arm
  sequence_key: string
}

export interface ScheduleDoc {
  schema_version: "angle-suite.live.schedule.v1"
  schedule_id: string
  seed: string
  created_at: string
  tasks: string[]
  arms: Arm[]
  repeats: number
  rotation: string
  rule: string
  order: ScheduleEntry[]
  order_digest: string
}

export interface MetaDoc {
  schema_version: "angle-suite.live.meta.v1"
  suite: string
  mode: "live" | "fake"
  created_at: string
  completed_at: string | null
  suite_dir: string
  out_dir: string
  schedule_id: string
  seed: string
  manifest: { path: string | null; source: string; schema_version: string | null; arms: ManifestDoc["arms"]; fixture_expected_commit: string | null }
  model: { route: string; provider: string; id: string; canonical_route: string | null; context_window: number; output_limit: number; price_sheet: string; prices: PriceSheet }
  opencode: { binary: string | null; version: string | null; output_token_max: number; expected_version: string | null }
  runtime_hashes: Record<string, string | null>
  arms_used: Arm[]
  tasks_used: string[]
  repeats: number
  caps: ResolvedCaps
  budget_final: BudgetState
  stop_report: { capped: boolean; cap_hit: string | null; reason: string | null; invalid_run?: string | null; skipped: Array<{ order_index: number; task: string; arm: Arm }>; completed: number; total: number }
  arm_constants: Array<{ task: string; window_tokens: number; "folder-frozen"?: Record<string, unknown>; folder: Record<string, unknown>; bili: Record<string, unknown>; control: Record<string, never> }>
  schedule: ScheduleDoc
  grader: Record<string, unknown>
  warnings: string[]
  evidence_notes: string[]
  redaction: string
}
