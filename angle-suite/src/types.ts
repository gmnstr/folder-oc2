// Shared types for the offline Folder Angle Suite.
// Safety: type declarations only; no I/O.

export type Arm = "folder" | "bili" | "control"
export const ARMS: readonly Arm[] = ["folder", "bili", "control"]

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

export const TASK_IDS = ["long-coding", "long-synthesis", "needle"] as const

export type Source = "measured" | "offline-proxy" | "unavailable"
export type RunStatus = "ok" | "unavailable" | "failed" | "blocked"
export type Mode = "scripted" | "replay"

export interface ToolCallRec {
  seq: number
  requestSeq: number | null
  id: string
  name: string
  category: "fetch" | "read" | "search" | "expand" | "other"
  input: Record<string, unknown>
  inputSignature: string
  resultTokens: number | null
  resultSha: string | null
  success: boolean | null
  latencyMs: number | null
  replacedByFoldReceipt: boolean
  error?: string | null
}

export interface RowRec {
  hash: string
  role: string
  tokens: number
  isSummary: boolean
  summaryTag: string | null
  chars?: number
}

export interface RequestRec {
  seq: number
  kind: "main" | "summary" | "other"
  prompt: number | null
  durationMs: number | null
  systemTokens: number
  toolsTokens: number
  messagesTokens: number
  totalTokens: number
  bodyBytes: number
  bodySha256: string
  normalizedBodyBytes: number
  rows: RowRec[]
  tags: string[]
  summaryTag: string | null
  toolNames: string[]
  toolCallId: string | null
  toolResult: { tokens: number; sha: string | null; error: boolean; replacedByFoldReceipt: boolean } | null
  usage: {
    inputTokens: number
    outputTokens: number
    cacheReadTokens: number | null
    cacheCreationTokens: number | null
    summariser: boolean
  }
  managerEstimateTokens: number | null
  cacheChanged: { changedBytes: number; stablePrefixBytes: number; prevBytes: number; stableRatio: number | null } | null
  rawBodyPath: string | null
}

export interface FoldRec {
  seq: number
  attempt: number
  reason: string
  triggeredAtRequestSeq: number | null
  requested: boolean
  delivered: boolean
  discarded: boolean
  pending: boolean
  summaryTokensWritten: number | null
  summaryTokensAccepted: number | null
  coveredTokens: number | null
  proxyTokensRemoved: number | null
  firstMainRequestSeq: number | null
  latencyMs: number | null
  managerEstimateTokens: number | null
  fault: string | null
  hardStop: boolean
  error: string | null
  detail?: Record<string, unknown> | null
}

export interface ManagerEventRec {
  seq: number
  tMs: number | null
  kind: string
  arm: Arm
  detail: Record<string, unknown>
  tokens: number | null
  raw: string | null
}

export interface EstimatorSample {
  kind: string
  estimateTokens: number
  tokenizerTokens: number
  requestSeq: number | null
  foldSeq: number | null
}

export interface RawRun {
  schema_version: "angle-suite.raw.v1"
  arm: Arm
  task: string
  mode: Mode
  source: Source
  status: RunStatus
  reason: string | null
  seed: string
  requests: RequestRec[]
  folds: FoldRec[]
  toolCalls: ToolCallRec[]
  managerEvents: ManagerEventRec[]
  estimatorSamples: EstimatorSample[]
  finalOutput: string
  errors: string[]
  env: Record<string, unknown>
  diagnostics?: Record<string, unknown>
}

export interface MetricValue {
  value: number | null
  unit?: string
  source: Source
  applicable: boolean
  reason: string | null
  details: Record<string, unknown>
  detail_sources?: Record<string, Source>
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
  arm: Arm
  task: string
  mode: Mode
  status: RunStatus
  reason: string | null
  source: Source
  raw_dir: string
  angles: AngleMetrics
  needle: {
    facts: NeedleFactResult[]
    probes: NeedleProbeResult[]
    counts: { exact: number; partial: number; wrong: number; absent: number }
    false_recall_count: number
  } | null
  quality: {
    score: number
    passed_weight: number
    total_weight: number
    items: Array<{ id: string; matched: boolean; weight: number; missing: string[] }>
  } | null
  details: Record<string, unknown>
}

export interface DeltaRow {
  task: string
  angle: AngleId
  metric: string
  unit: string
  values: Record<Arm, number | null>
  sources: Record<Arm, Source>
  deltas: { bili_minus_folder: number | null; folder_minus_control: number | null; bili_minus_control: number | null }
}

export interface AggregateRow {
  arm: Arm
  angle: AngleId
  metric: string
  unit: string
  mean: number | null
  values: Record<string, number | null>
  source: Source
}

export interface MetricsDoc {
  schema_version: "angle-suite.metrics.v1"
  suite: string
  meta: Record<string, unknown>
  angles: string[]
  tasks: string[]
  arms: Arm[]
  runs: RunMetrics[]
  delta: DeltaRow[]
  aggregate: AggregateRow[]
  hash: string
}
