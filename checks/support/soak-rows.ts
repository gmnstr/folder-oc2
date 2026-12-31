/**
 * Soak row schema — the contract between the paired driver
 * (`reports/soak-drive.ts`), the analyser (`reports/soak-analyse.ts`) and the
 * negative controls (`checks/soak.ts`).
 *
 * One JSONL file per (pair, arm). Two row kinds:
 *   - `request` — one row per provider-bound request actually dispatched.
 *   - `turn`    — one row per replayed turn, including turns the admission gate
 *                 refused locally (those dispatch nothing, so they have no
 *                 `request` row and carry their estimate on the turn row).
 *
 * Everything here is additive to the corpus export: the corpus rows are
 * `{ seq, id, type, raw }`; the driver adds nothing to them, it only reads them.
 *
 * Run: imported by the driver, the analyser and checks/soak.ts.
 */

import { createHash } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"

export const ROW_SCHEMA = "folder-oc2-soak/v1"
export const RUN_SCHEMA = "folder-oc2-soak-run/v1"
export const ANALYSIS_SCHEMA = "folder-oc2-soak-analysis/v1"

export type Arm = "baseline" | "candidate"

export type Purpose = "turn" | "summary"

/**
 * How a request or turn ended. The names are the ones the analyser verdicts
 * speak, so a failure row and its report line cannot drift apart.
 */
export type TerminalState =
  | "completed"
  | "refused"
  | "structural_error"
  | "provider_overflow"
  | "stream_truncated"
  | "rate_limited"
  | "provider_error"
  | "transport_error"

export const TERMINAL_STATES: ReadonlyArray<TerminalState> = [
  "completed",
  "refused",
  "structural_error",
  "provider_overflow",
  "stream_truncated",
  "rate_limited",
  "provider_error",
  "transport_error",
]

/** Terminal states that are, by themselves, a §3D failure on the candidate arm. */
export const STRUCTURAL_STATES: ReadonlyArray<TerminalState> = [
  "structural_error",
  "stream_truncated",
  "provider_error",
  "transport_error",
]

/**
 * The analyser's failure codes, fixed here so the emitter, the analysis and the
 * protocol table name the same thing. `pass = failures.length === 0`; none of
 * these is ever averaged away.
 *
 * - `structural.<state>` — candidate terminal state from STRUCTURAL_STATES,
 *   read from the turn row or its linked request row.
 * - `baseline.<state>` — the same condition on the baseline arm; a note, not a
 *   candidate failure (it names the control arm's own instability).
 * - `rate_limited.where_baseline_completed` — candidate was rate-limited on a
 *   turn the baseline completed. Fatal even on the final turn, where
 *   `incomplete.candidate_stopped` cannot fire.
 * - `refused.where_baseline_completed` / `overflow.where_baseline_completed` —
 *   same shape for admission refusal and provider overflow.
 * - `commit_unresolved`, `authoritative_loss` — §3D material-loss conditions.
 * - `divergence.terminal_state` — the request row and the turn row disagree;
 *   the evidence is corrupt, so the run fails rather than trusting either.
 * - `incomplete.duplicate_turn` — two turn rows for one turn/arm.
 * - `incomplete.empty_manifest` — no files or no declared pairs.
 * - `incomplete.empty_run` — no turn rows at all.
 * - `incomplete.no_rows`, `incomplete.missing_arm`, `incomplete.gap`,
 *   `incomplete.missing_request`, `incomplete.orphan_request`,
 *   `incomplete.candidate_stopped` — pair completeness and linkage.
 * - `evidence.file_missing`, `evidence.sha_mismatch` — the manifest does not
 *   match the bytes on disk.
 */

export interface WireInfo {
  /** sha256 of the exact bytes written to the socket. */
  readonly sha256: string
  readonly bytes: number
}

export interface AdmissionInfo {
  readonly decision: "admitted" | "refused"
  /** `certain` when the byte bound settled it, `estimated` otherwise. */
  readonly tier: "certain" | "estimated" | null
  /** Verdict reason for a refusal (`over_budget`, `host_invalid`, …). */
  readonly reason: string | null
  readonly calibration_ratio: number
  readonly budget: number
  readonly gate: "estimate" | "upper_bound"
}

export interface UsageInfo {
  readonly input_tokens: number
  readonly cached_tokens: number
  readonly output_tokens: number
}

export interface FailureInfo {
  readonly class: string
  readonly provider_overflow: boolean
  readonly detail: string
}

export interface RequestRow {
  readonly schema: typeof ROW_SCHEMA
  readonly type: "request"
  readonly run: string
  readonly pair: string
  readonly arm: Arm
  readonly seed: number
  readonly session: string
  readonly stratum: string
  readonly turn: number
  /** 1-based provider request index within the run. */
  readonly index: number
  readonly purpose: Purpose
  /** Model kind the estimate was computed under — a run-level constant, recorded per row. */
  readonly kind: "bounded" | "validated" | "unbounded"
  readonly wire: WireInfo
  readonly est: number
  /** Characters the estimate was taken over — the denominator of the ratio. */
  readonly est_chars: number
  readonly admission: AdmissionInfo
  readonly usage: UsageInfo | null
  readonly http_status: number | null
  readonly terminal_state: TerminalState
  readonly failure: FailureInfo | null
  readonly folds: number
  readonly commits: number
  readonly commit_unresolved: boolean
  readonly wall_ms: number
  readonly at: string
}

export interface TurnRow {
  readonly schema: typeof ROW_SCHEMA
  readonly type: "turn"
  readonly run: string
  readonly pair: string
  readonly arm: Arm
  readonly seed: number
  readonly session: string
  readonly stratum: string
  readonly turn: number
  /** Index of the turn's main request row, when one was dispatched. */
  readonly request_index: number | null
  readonly est: number
  readonly budget: number
  readonly input_tokens: number
  readonly output_tokens: number
  readonly peak_input_tokens: number
  readonly folds: number
  readonly commits: number
  readonly commit_unresolved: boolean
  readonly terminal_state: TerminalState
  readonly refused_reason: string | null
  readonly authoritative_loss: { readonly detected: boolean; readonly evidence: string }
  readonly wall_ms: number
  readonly at: string
}

export type SoakRow = RequestRow | TurnRow

export interface CorpusSessionPin {
  readonly session: string
  readonly file: string
  readonly sha256: string
  readonly rows: number
  readonly turns: number
  readonly stratum: string
}

export interface CorpusPin {
  readonly manifest: string
  readonly manifest_sha256: string
  readonly sessions: ReadonlyArray<CorpusSessionPin>
}

export interface PairPlan {
  readonly pair: string
  readonly session: string
  readonly seed: number
  /** Frozen, seeded order — recorded, never recomputed at run time. */
  readonly order: ReadonlyArray<Arm>
}

export interface PairPlanFile {
  readonly schema: string
  readonly seed: number
  readonly model: { readonly name: string; readonly kind: string }
  readonly gate: "estimate" | "upper_bound"
  readonly budget: number
  readonly pairs: ReadonlyArray<PairPlan>
}

export interface RunFileEntry {
  readonly file: string
  readonly sha256: string
  readonly rows: number
}

export interface RunManifest {
  readonly schema: typeof RUN_SCHEMA
  readonly run_id: string
  readonly created_at: string
  readonly provider: {
    readonly kind: "stub"
    readonly url: string
    readonly model: string
    readonly usage_ratio: number
  }
  readonly admission: {
    readonly kind: string
    readonly gate: "estimate" | "upper_bound"
    readonly budget: number
    readonly calibration: {
      readonly prior: number
      readonly safetyFactor: number
      readonly overflowStep: number
      readonly maxOverflows: number
    }
  }
  readonly corpus: CorpusPin
  readonly pairs: ReadonlyArray<{
    readonly pair: string
    readonly session: string
    readonly seed: number
    readonly order: ReadonlyArray<Arm>
    readonly runs: Readonly<Record<Arm, string>>
  }>
  readonly files: ReadonlyArray<RunFileEntry>
}

export function sha256(bytes: string | Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex")
}

export function readJsonl<T>(path: string): T[] {
  const text = readFileSync(path, "utf8")
  const rows: T[] = []
  for (const line of text.split("\n")) {
    if (line.trim() === "") continue
    rows.push(JSON.parse(line) as T)
  }
  return rows
}

export function jsonlText(rows: ReadonlyArray<unknown>): string {
  return rows.map((row) => JSON.stringify(row)).join("\n") + (rows.length > 0 ? "\n" : "")
}

export function writeJsonl(path: string, rows: ReadonlyArray<unknown>): string {
  const text = jsonlText(rows)
  writeFileSync(path, text)
  return sha256(text)
}

export function isRequestRow(row: SoakRow): row is RequestRow {
  return row.type === "request"
}

export function isTurnRow(row: SoakRow): row is TurnRow {
  return row.type === "turn"
}

export function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf8")) as T
}
