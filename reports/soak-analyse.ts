/**
 * WP16 soak analyser — read-only.
 *
 * Reads a run directory produced by `reports/soak-drive.ts` (manifest + one
 * JSONL per pair/arm) and decides pass/fail under ACCEPTANCE.md §3D: any
 * provider-bound structural error or unrecoverable loss of authoritative
 * material in a *candidate* turn fails the run outright. Averages — completion,
 * token totals, latency, fold counts — are printed for the operator but never
 * override a hard failure; the report says so explicitly when they look fine.
 *
 * Averages therefore cannot launder a defect: every hard-failure predicate is
 * evaluated on individual rows first, and `verdict.pass` is `failures.length === 0`.
 *
 * Run: bun reports/soak-analyse.ts <run-dir> [--json <path>] [--md <path>]
 * Imported by checks/soak.ts via `analyseRun(dir)`.
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import {
  STRUCTURAL_STATES,
  TERMINAL_STATES,
  isRequestRow,
  isTurnRow,
  readJsonl,
  sha256,
  type Arm,
  type RequestRow,
  type RunManifest,
  type SoakRow,
  type TerminalState,
  type TurnRow,
} from "./soak-rows"

export interface Finding {
  readonly kind: "failure" | "note"
  readonly code: string
  readonly pair: string
  readonly arm: Arm | null
  readonly turn: number | null
  readonly detail: string
}

export interface ArmMetrics {
  readonly arm: Arm
  readonly turns: number
  readonly completed: number
  readonly refused: number
  readonly request_rows: number
  readonly peak_input_tokens: number
  readonly mean_input_tokens: number
  readonly p50_input_tokens: number
  readonly p95_input_tokens: number
  readonly total_input_tokens: number
  readonly total_cached_tokens: number
  readonly total_output_tokens: number
  readonly total_wire_bytes: number
  readonly folds: number
  readonly commits: number
  readonly wall_ms_p50: number
  readonly wall_ms_p95: number
}

export interface EstimateBucket {
  readonly bucket: string
  readonly count: number
}

export interface Analysis {
  readonly run_id: string
  readonly engine: string
  readonly pairs: number
  readonly rows: number
  readonly verdict: { readonly pass: boolean; readonly summary: string }
  readonly failures: ReadonlyArray<Finding>
  readonly notes: ReadonlyArray<Finding>
  readonly terminal_census: Readonly<Record<string, number>>
  readonly estimate_error: {
    readonly admitted_with_usage: number
    readonly p50_ratio: number
    readonly p95_ratio: number
    readonly max_ratio: number
    readonly buckets: ReadonlyArray<EstimateBucket>
  }
  readonly arms: Readonly<Record<Arm, ArmMetrics | null>>
  readonly markdown: string
}

interface ArmRows {
  turns: Map<number, TurnRow>
  requests: RequestRow[]
  stopped_at: number | null
}

const ALL_ARMS: Arm[] = ["baseline", "candidate"]

function percentile(values: ReadonlyArray<number>, q: number): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1))
  return sorted[index]!
}

function mean(values: ReadonlyArray<number>): number {
  if (values.length === 0) return 0
  return Math.round(values.reduce((sum, value) => sum + value, 0) / values.length)
}

function census(rows: ReadonlyArray<SoakRow>): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const state of TERMINAL_STATES) counts[state] = 0
  for (const row of rows) if (isTurnRow(row)) counts[row.terminal_state] = (counts[row.terminal_state] ?? 0) + 1
  return counts
}

const BUCKETS: ReadonlyArray<{ label: string; test: (ratio: number) => boolean }> = [
  { label: "<=0.90 (over-estimated)", test: (ratio) => ratio <= 0.9 },
  { label: "0.90-1.00", test: (ratio) => ratio > 0.9 && ratio <= 1 },
  { label: "1.00-1.10", test: (ratio) => ratio > 1 && ratio <= 1.1 },
  { label: "1.10-1.25", test: (ratio) => ratio > 1.1 && ratio <= 1.25 },
  { label: ">1.25 (under-estimated)", test: (ratio) => ratio > 1.25 },
]

function metricsOf(arm: Arm, rows: ArmRows): ArmMetrics {
  const turnRows = [...rows.turns.values()]
  const requests = rows.requests
  const inputTokens = turnRows.map((row) => row.input_tokens).filter((value) => value > 0)
  const walls = turnRows.map((row) => row.wall_ms).filter((value) => value > 0)
  return {
    arm,
    turns: turnRows.length,
    completed: turnRows.filter((row) => row.terminal_state === "completed").length,
    refused: turnRows.filter((row) => row.terminal_state === "refused").length,
    request_rows: requests.length,
    peak_input_tokens: inputTokens.length > 0 ? Math.max(...inputTokens) : 0,
    mean_input_tokens: mean(inputTokens),
    p50_input_tokens: percentile(inputTokens, 0.5),
    p95_input_tokens: percentile(inputTokens, 0.95),
    total_input_tokens: inputTokens.reduce((sum, value) => sum + value, 0),
    total_cached_tokens: requests.reduce((sum, row) => sum + (row.usage?.cached_tokens ?? 0), 0),
    total_output_tokens: requests.reduce((sum, row) => sum + (row.usage?.output_tokens ?? 0), 0),
    total_wire_bytes: requests.reduce((sum, row) => sum + row.wire.bytes, 0),
    folds: turnRows.reduce((sum, row) => sum + row.folds, 0),
    commits: turnRows.reduce((sum, row) => sum + row.commits, 0),
    wall_ms_p50: percentile(walls, 0.5),
    wall_ms_p95: percentile(walls, 0.95),
  }
}

export function analyseRun(dir: string): Analysis {
  const manifestPath = join(dir, "run.json")
  if (!existsSync(manifestPath)) throw new Error(`no run manifest at ${manifestPath}`)
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as RunManifest
  const enginePath = join(dir, "engine.json")
  const engine = existsSync(enginePath)
    ? (JSON.parse(readFileSync(enginePath, "utf8")) as { engine?: string }).engine ?? "unknown"
    : "unknown"

  const findings: Finding[] = []
  const byPair = new Map<string, Map<Arm, ArmRows>>()
  let rowCount = 0

  for (const entry of manifest.files) {
    const path = join(dir, entry.file)
    if (!existsSync(path)) {
      findings.push({ kind: "failure", code: "evidence.file_missing", pair: entry.file, arm: null, turn: null, detail: path })
      continue
    }
    const bytes = readFileSync(path, "utf8")
    if (sha256(bytes) !== entry.sha256) {
      findings.push({
        kind: "failure",
        code: "evidence.sha_mismatch",
        pair: entry.file,
        arm: null,
        turn: null,
        detail: `expected ${entry.sha256}`,
      })
    }
    const rows = readJsonl<SoakRow>(path)
    rowCount += rows.length
    for (const row of rows) {
      const bucket = byPair.get(row.pair) ?? new Map<Arm, ArmRows>()
      const armRows = bucket.get(row.arm) ?? { turns: new Map<number, TurnRow>(), requests: [], stopped_at: null }
      if (isRequestRow(row)) armRows.requests.push(row)
      else if (isTurnRow(row)) armRows.turns.set(row.turn, row)
      bucket.set(row.arm, armRows)
      byPair.set(row.pair, bucket)
    }
  }

  for (const pair of manifest.pairs) {
    const bucket = byPair.get(pair.pair)
    if (!bucket) {
      findings.push({ kind: "failure", code: "incomplete.no_rows", pair: pair.pair, arm: null, turn: null, detail: "no rows for pair" })
      continue
    }
    for (const arm of ALL_ARMS) {
      const armRows = bucket.get(arm)
      if (!armRows) {
        findings.push({ kind: "failure", code: "incomplete.missing_arm", pair: pair.pair, arm, turn: null, detail: "arm absent from run" })
        continue
      }
      // Contiguity: turn numbers recorded for an arm must be 1..n with no gaps;
      // the arm may stop early after a failure, but it may not skip a turn.
      const turns = [...armRows.turns.keys()].sort((a, b) => a - b)
      const last = turns.length > 0 ? turns[turns.length - 1]! : 0
      for (let expected = 1; expected <= last; expected++) {
        if (!armRows.turns.has(expected)) {
          findings.push({
            kind: "failure",
            code: "incomplete.gap",
            pair: pair.pair,
            arm,
            turn: expected,
            detail: `turn ${expected} absent between recorded turns`,
          })
        }
      }
      // Every turn row that claims a dispatch must have its request row, and
      // every request row must belong to a recorded turn. A dropped request row
      // is exactly the "incomplete pair" the brief requires us to reject.
      const byIndex = new Set(armRows.requests.map((row) => row.index))
      for (const turnRow of armRows.turns.values()) {
        if (turnRow.request_index !== null && !byIndex.has(turnRow.request_index)) {
          findings.push({
            kind: "failure",
            code: "incomplete.missing_request",
            pair: pair.pair,
            arm,
            turn: turnRow.turn,
            detail: `turn claims request #${turnRow.request_index} but no request row exists`,
          })
        }
      }
      for (const requestRow of armRows.requests) {
        if (!armRows.turns.has(requestRow.turn)) {
          findings.push({
            kind: "failure",
            code: "incomplete.orphan_request",
            pair: pair.pair,
            arm: requestRow.arm,
            turn: requestRow.turn,
            detail: `request #${requestRow.index} has no turn row`,
          })
        }
      }
    }

    // A candidate arm that stops before the baseline finished has lost turns
    // that the baseline served. That is not a performance delta to average: the
    // pair is incomplete and the run fails, naming the state it stopped in.
    const baselineRows = bucket.get("baseline")
    const candidateRows = bucket.get("candidate")
    if (baselineRows && candidateRows) {
      const lastTurn = (rows: ArmRows) => Math.max(0, ...[...rows.turns.keys()])
      const baselineLast = lastTurn(baselineRows)
      const candidateLast = lastTurn(candidateRows)
      if (candidateLast < baselineLast) {
        const lastState = candidateRows.turns.get(candidateLast)?.terminal_state ?? "unknown"
        findings.push({
          kind: "failure",
          code: "incomplete.candidate_stopped",
          pair: pair.pair,
          arm: "candidate",
          turn: candidateLast,
          detail: `candidate stopped at turn ${candidateLast} of ${baselineLast} (last terminal_state=${lastState})`,
        })
      }
    }
  }

  // §3D hard failures, evaluated per row.
  for (const [pairName, bucket] of byPair) {
    const baseline = bucket.get("baseline")
    const candidate = bucket.get("candidate")
    for (const arm of ALL_ARMS) {
      const armRows = bucket.get(arm)
      if (!armRows) continue
      for (const turnRow of [...armRows.turns.values()].sort((a, b) => a.turn - b.turn)) {
        const fatal = arm === "candidate"
        const push = (code: string, detail: string) =>
          findings.push({ kind: fatal ? "failure" : "note", code, pair: pairName, arm, turn: turnRow.turn, detail })
        if (STRUCTURAL_STATES.includes(turnRow.terminal_state)) {
          const request = armRows.requests.find((row) => row.turn === turnRow.turn)
          push(
            fatal ? `structural.${turnRow.terminal_state}` : `baseline.${turnRow.terminal_state}`,
            `${turnRow.terminal_state} class=${request?.failure?.class ?? "?"} detail=${request?.failure?.detail ?? ""}`,
          )
        }
        if (turnRow.commit_unresolved) push("commit_unresolved", "fold commit left unresolved")
        if (turnRow.authoritative_loss.detected) {
          push("authoritative_loss", turnRow.authoritative_loss.evidence || "authoritative material lost")
        }
        // A candidate refusal or overflow on a turn the baseline completed is
        // adapter-introduced loss by construction: both arms replay identical rows.
        const baselineTurn = baseline?.turns.get(turnRow.turn)
        const baselineCompleted = baselineTurn?.terminal_state === "completed"
        if (baselineCompleted && arm === "candidate") {
          if (turnRow.terminal_state === "refused") {
            push("refused.where_baseline_completed", `refused: ${turnRow.refused_reason ?? "?"}`)
          }
          if (turnRow.terminal_state === "provider_overflow") {
            push("overflow.where_baseline_completed", "provider rejected a request the baseline had accepted")
          }
        }
      }
    }
    void candidate
  }

  const arms: Record<Arm, ArmMetrics | null> = { baseline: null, candidate: null }
  const aggregate: ArmRows = { turns: new Map(), requests: [], stopped_at: null }
  let turnSeq = 0
  for (const bucket of byPair.values()) {
    for (const arm of ALL_ARMS) {
      const armRows = bucket.get(arm)
      if (!armRows) continue
      const existing = arms[arm]
      const current = metricsOf(arm, armRows)
      arms[arm] = existing
        ? {
            ...current,
            turns: existing.turns + current.turns,
            completed: existing.completed + current.completed,
            refused: existing.refused + current.refused,
            request_rows: existing.request_rows + current.request_rows,
            peak_input_tokens: Math.max(existing.peak_input_tokens, current.peak_input_tokens),
            total_input_tokens: existing.total_input_tokens + current.total_input_tokens,
            total_cached_tokens: existing.total_cached_tokens + current.total_cached_tokens,
            total_output_tokens: existing.total_output_tokens + current.total_output_tokens,
            total_wire_bytes: existing.total_wire_bytes + current.total_wire_bytes,
            folds: existing.folds + current.folds,
            commits: existing.commits + current.commits,
          }
        : current
      if (arm === "candidate") {
        for (const turnRow of armRows.turns.values()) {
          aggregate.turns.set(++turnSeq, turnRow)
        }
        aggregate.requests.push(...armRows.requests)
      }
    }
  }

  const ratios: number[] = []
  for (const bucket of byPair.values()) {
    for (const armRows of bucket.values()) {
      for (const row of armRows.requests) {
        if (!row.usage || row.est <= 0 || row.terminal_state !== "completed") continue
        ratios.push(row.usage.input_tokens / row.est)
      }
    }
  }
  const buckets = BUCKETS.map((bucket) => ({
    bucket: bucket.label,
    count: ratios.filter((ratio) => bucket.test(ratio)).length,
  }))

  const terminalCensus = census([...byPair.values()].flatMap((bucket) => [...(bucket.get("candidate")?.turns.values() ?? [])]))

  const failures = findings.filter((finding) => finding.kind === "failure")
  const notes = findings.filter((finding) => finding.kind === "note")
  const pass = failures.length === 0
  const summary = pass
    ? `no §3D failure row across ${byPair.size} pair(s)`
    : `${failures.length} §3D failure row(s): ${[...new Set(failures.map((finding) => finding.code))].join(", ")}`

  const markdown = renderMarkdown({
    manifest,
    engine,
    pass,
    summary,
    failures,
    notes,
    arms,
    terminalCensus,
    ratios,
    buckets,
  })

  return {
    run_id: manifest.run_id,
    engine,
    pairs: byPair.size,
    rows: rowCount,
    verdict: { pass, summary },
    failures,
    notes,
    terminal_census: terminalCensus,
    estimate_error: {
      admitted_with_usage: ratios.length,
      p50_ratio: Number(percentile(ratios, 0.5).toFixed(3)),
      p95_ratio: Number(percentile(ratios, 0.95).toFixed(3)),
      max_ratio: Number((ratios.length > 0 ? Math.max(...ratios) : 0).toFixed(3)),
      buckets,
    },
    arms,
    markdown,
  }
}

function renderMarkdown(input: {
  manifest: RunManifest
  engine: string
  pass: boolean
  summary: string
  failures: ReadonlyArray<Finding>
  notes: ReadonlyArray<Finding>
  arms: Record<Arm, ArmMetrics | null>
  terminalCensus: Record<string, number>
  ratios: ReadonlyArray<number>
  buckets: ReadonlyArray<EstimateBucket>
}): string {
  const lines: string[] = []
  lines.push(`# Soak analysis — ${input.manifest.run_id}`)
  lines.push("")
  lines.push(`**Verdict: ${input.pass ? "PASS" : "FAIL"}** — ${input.summary}`)
  lines.push("")
  lines.push(`- engine: \`${input.engine}\`${input.engine === "replay" ? " (stub replay; adapter fold bookkeeping absent — not candidate-build evidence)" : ""}`)
  lines.push(`- provider: ${input.manifest.provider.kind} \`${input.manifest.provider.model}\` @ ${input.manifest.provider.url}`)
  lines.push(`- admission: kind=${input.manifest.admission.kind} gate=${input.manifest.admission.gate} budget=${input.manifest.admission.budget}`)
  lines.push(`- pairs: ${input.manifest.pairs.length}; corpus manifest sha256 \`${input.manifest.corpus.manifest_sha256}\``)
  lines.push("")
  lines.push("| arm | turns | completed | refused | peak ctx | mean ctx | p95 ctx | folds | wire bytes | p95 wall ms |")
  lines.push("|---|---|---|---|---|---|---|---|---|---|")
  for (const arm of ALL_ARMS) {
    const metrics = input.arms[arm]
    if (!metrics) {
      lines.push(`| ${arm} | — | — | — | — | — | — | — | — | — |`)
      continue
    }
    lines.push(
      `| ${arm} | ${metrics.turns} | ${metrics.completed} | ${metrics.refused} | ${metrics.peak_input_tokens} | ${metrics.mean_input_tokens} | ${metrics.p95_input_tokens} | ${metrics.folds} | ${metrics.total_wire_bytes} | ${metrics.wall_ms_p95} |`,
    )
  }
  lines.push("")
  lines.push("## Candidate terminal-state census")
  lines.push("")
  lines.push("| state | count |")
  lines.push("|---|---|")
  for (const [state, count] of Object.entries(input.terminalCensus)) lines.push(`| ${state} | ${count} |`)
  lines.push("")
  lines.push("## Estimated-vs-measured input tokens (admitted, completed)")
  lines.push("")
  lines.push(`p50 ratio ${percentile(input.ratios, 0.5).toFixed(3)}, p95 ${percentile(input.ratios, 0.95).toFixed(3)}, max ${(input.ratios.length > 0 ? Math.max(...input.ratios) : 0).toFixed(3)} over ${input.ratios.length} request(s).`)
  lines.push("")
  lines.push("| bucket (measured/estimate) | count |")
  lines.push("|---|---|")
  for (const bucket of input.buckets) lines.push(`| ${bucket.bucket} | ${bucket.count} |`)
  lines.push("")
  lines.push("Averages above are reported for context only and do not soften the verdict.")
  lines.push("")
  if (input.failures.length > 0) {
    lines.push("## §3D failures")
    lines.push("")
    lines.push("| code | pair | arm | turn | detail |")
    lines.push("|---|---|---|---|---|")
    for (const finding of input.failures) {
      lines.push(`| \`${finding.code}\` | ${finding.pair} | ${finding.arm ?? "—"} | ${finding.turn ?? "—"} | ${finding.detail.replace(/\|/g, "\\|")} |`)
    }
    lines.push("")
  }
  if (input.notes.length > 0) {
    lines.push("## Notes (non-fatal)")
    lines.push("")
    lines.push("| code | pair | arm | turn | detail |")
    lines.push("|---|---|---|---|---|")
    for (const finding of input.notes) {
      lines.push(`| \`${finding.code}\` | ${finding.pair} | ${finding.arm ?? "—"} | ${finding.turn ?? "—"} | ${finding.detail.replace(/\|/g, "\\|")} |`)
    }
    lines.push("")
  }
  return lines.join("\n")
}

if (import.meta.main) {
  const args = process.argv.slice(2)
  const dir = args[0]
  if (!dir) {
    console.error("usage: bun reports/soak-analyse.ts <run-dir> [--json <path>] [--md <path>]")
    process.exit(2)
  }
  const analysis = analyseRun(dir)
  const flag = (name: string): string | undefined => {
    const index = args.indexOf(name)
    return index === -1 ? undefined : args[index + 1]
  }
  const jsonPath = flag("--json")
  const mdPath = flag("--md")
  if (jsonPath) writeFileSync(jsonPath, JSON.stringify(analysis, null, 2) + "\n")
  if (mdPath) writeFileSync(mdPath, analysis.markdown + "\n")
  console.log(analysis.markdown)
  process.exit(analysis.verdict.pass ? 0 : 1)
}
