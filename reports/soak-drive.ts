/**
 * WP16 paired soak driver (review engine).
 *
 * Replays one frozen corpus session per pair, twice — `baseline` then
 * `candidate`, in the order frozen in `pairs.json` — against the loopback stub
 * provider, and writes one JSONL file per (pair, arm) plus a run manifest with
 * sha256 pins.
 *
 * What is real here: the corpus bytes, the admission decision (the shipped
 * `plugin/admission.ts` — `countRequest`, `inputBudget`, `decide`,
 * `classifyFailure`, `observeUsage`), the HTTP request/response including SSE
 * parsing and truncation detection, wall time, and the recorded order/seed.
 *
 * What is *not* real, and must be read as such: the adapter's own bookkeeping.
 * No daemon is driven — `project/target/debug/acp-oc2d` is stale relative to
 * `project/src`, and `/var/opencode-db` is off limits — so `folds`, `commits`,
 * `commit_unresolved` and `authoritative_loss` are 0/false in the replay engine
 * unless a negative control plants them. The run manifest records
 * `engine: "replay"`, and the analyser prints the engine on every report so a
 * replay run can never be mistaken for candidate-build evidence.
 *
 * Run: imported by checks/soak.ts. CLI: bun reports/soak-drive.ts <out-dir>
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import {
  calibrationOf,
  classifyFailure,
  countRequest,
  decide,
  inputBudget,
  observeUsage,
  type Calibration,
} from "../plugin/admission"
import type { ModelKind } from "../plugin/settings"
import {
  RUN_SCHEMA,
  sha256,
  type Arm,
  type CorpusPin,
  type PairPlanFile,
  type RequestRow,
  type RunManifest,
  type SoakRow,
  type TerminalState,
  type TurnRow,
  writeJsonl,
} from "./soak-rows"
import { startStub, type StubMode, type StubPlanEntry } from "./soak-stub-provider"

export const ENGINE = "replay" as const

export interface CorpusRow {
  readonly seq: number
  readonly id: string
  readonly type: string
  readonly raw: HookMessage
}

export interface HookPart {
  readonly type: string
  readonly [key: string]: unknown
}

export interface HookMessage {
  readonly id?: string
  readonly role: string
  readonly content: ReadonlyArray<HookPart>
}

export interface PlantEntry {
  readonly turn: number
  readonly arm?: Arm
  readonly commit_unresolved?: boolean
  readonly authoritative_loss?: string
  readonly folds?: number
}

export interface SoakConfig {
  readonly runId: string
  readonly corpusDir: string
  readonly manifestPath: string
  readonly pairsPath: string
  readonly outDir: string
  readonly stubRoot: string
  readonly plan?: ReadonlyArray<StubPlanEntry>
  /** Per-arm plan override, so a negative control can plant a defect in one arm only. */
  readonly planFor?: (arm: Arm) => ReadonlyArray<StubPlanEntry>
  readonly defaultMode?: StubMode
  readonly usageRatio?: number
  readonly contextLimit?: number
  readonly budgetOverride?: number
  /** Per-arm budget override — lab-only control for the over-budget negative case. */
  readonly budgetFor?: (arm: Arm) => number | undefined
  readonly gate?: "estimate" | "upper_bound"
  readonly kind?: ModelKind
  readonly plant?: ReadonlyArray<PlantEntry>
  readonly arms?: ReadonlyArray<Arm>
  readonly sessions?: ReadonlyArray<string>
}

/** The run file written for one arm; an arm the run was restricted away from has none. */
type PairRuns = Partial<Record<Arm, string>>
/** A manifest pair entry as written: `runs` holds one file per arm that actually ran. */
type WrittenPair = Omit<RunManifest["pairs"][number], "runs"> & { readonly runs: PairRuns }
/**
 * The manifest as written. `RunManifest` types `pairs[].runs` as complete, but
 * `config.arms` can restrict a run to one arm, so the map actually written is
 * partial — the declaration, not the write, is the pessimistic side here.
 */
type WrittenManifest = Omit<RunManifest, "pairs"> & { readonly pairs: ReadonlyArray<WrittenPair> }

export interface RunResult {
  readonly dir: string
  readonly manifest: WrittenManifest
  readonly rows: ReadonlyArray<SoakRow>
}

interface CorpusManifest {
  readonly schema: string
  readonly sessions: ReadonlyArray<{
    readonly session: string
    readonly file: string
    readonly sha256: string
    readonly rows: number
    readonly turns: number
    readonly stratum: string
    readonly chars: number
  }>
}

const ADMISSION_LIMITS = {
  contextLimit: 128_000,
  outputLimit: 8_192,
  outputReserveFloor: 8_192,
  admissionMargin: 2_048,
  overheadTokens: 512,
}

/**
 * OC2 hook array → OpenAI chat body. The hook array is what admission measures;
 * the wire body is what the provider is billed for, so the two are deliberately
 * not identical and the row records both (`est_chars` vs `wire.bytes`).
 */
export function toWire(messages: ReadonlyArray<HookMessage>): unknown[] {
  const wire: unknown[] = []
  for (const message of messages) {
    const parts = Array.isArray(message.content) ? message.content : []
    const texts = parts.filter((part) => part.type === "text").map((part) => String(part.text ?? ""))
    if (message.role === "assistant") {
      const calls = parts
        .filter((part) => part.type === "tool-call")
        .map((part) => ({
          id: String(part.id ?? ""),
          type: "function",
          function: { name: String(part.name ?? ""), arguments: JSON.stringify(part.input ?? {}) },
        }))
      wire.push({
        role: "assistant",
        content: texts.join("") === "" ? null : texts.join(""),
        ...(calls.length > 0 ? { tool_calls: calls } : {}),
      })
      continue
    }
    if (message.role === "tool") {
      for (const part of parts.filter((item) => item.type === "tool-result")) {
        wire.push({
          role: "tool",
          tool_call_id: String(part.id ?? ""),
          content: JSON.stringify(part.result ?? {}),
        })
      }
      continue
    }
    wire.push({ role: message.role, content: texts.join("") })
  }
  return wire
}

interface ParsedStream {
  readonly done: boolean
  readonly finished: boolean
  readonly usage: { input_tokens: number; cached_tokens: number; output_tokens: number } | null
  readonly text: string
}

export function parseSse(text: string): ParsedStream {
  let done = false
  let finished = false
  let usage: ParsedStream["usage"] = null
  let content = ""
  for (const line of text.split("\n")) {
    const trimmed = line.trim()
    if (!trimmed.startsWith("data:")) continue
    const payload = trimmed.slice(5).trim()
    if (payload === "[DONE]") {
      done = true
      continue
    }
    let event: Record<string, unknown>
    try {
      event = JSON.parse(payload) as Record<string, unknown>
    } catch {
      continue
    }
    const choices = Array.isArray(event.choices) ? (event.choices as Array<Record<string, unknown>>) : []
    for (const choice of choices) {
      if (choice.finish_reason !== null && choice.finish_reason !== undefined) finished = true
      const delta = choice.delta as Record<string, unknown> | undefined
      if (delta && typeof delta.content === "string") content += delta.content
    }
    const reported = event.usage as Record<string, unknown> | undefined
    if (reported) {
      const prompt = Number(reported.prompt_tokens ?? 0)
      const promptDetails = reported.prompt_tokens_details as Record<string, unknown> | undefined
      const cached = Number(promptDetails?.cached_tokens ?? 0)
      usage = {
        input_tokens: prompt,
        cached_tokens: Number.isFinite(cached) ? cached : 0,
        output_tokens: Number(reported.completion_tokens ?? 0),
      }
    }
  }
  return { done, finished, usage, text: content }
}

function turnsOf(rows: ReadonlyArray<CorpusRow>): number[] {
  const turns: number[] = []
  rows.forEach((row, index) => {
    if (row.raw?.role === "user") turns.push(index)
  })
  return turns
}

export async function runSoak(config: SoakConfig): Promise<RunResult> {
  const corpusDir = resolve(config.corpusDir)
  const outDir = resolve(config.outDir)
  mkdirSync(outDir, { recursive: true })
  mkdirSync(join(outDir, "runs"), { recursive: true })

  const corpusManifest = JSON.parse(readFileSync(config.manifestPath, "utf8")) as CorpusManifest
  if (corpusManifest.schema !== "acp-oc2-quality-corpus/v1") {
    throw new Error(`unexpected corpus manifest schema: ${corpusManifest.schema}`)
  }
  const pairPlan = JSON.parse(readFileSync(config.pairsPath, "utf8")) as PairPlanFile

  // Pins are checked before anything runs: a fixture that drifted makes every
  // downstream verdict meaningless.
  const pins: CorpusPin["sessions"][number][] = []
  const corpus = new Map<string, CorpusRow[]>()
  for (const entry of corpusManifest.sessions) {
    if (config.sessions && !config.sessions.includes(entry.session)) continue
    // Manifest `file` entries are relative to the manifest itself (the export
    // layout), not to the corpus dir the caller passes.
    const path = join(dirname(resolve(config.manifestPath)), entry.file)
    const bytes = readFileSync(path, "utf8")
    const actual = sha256(bytes)
    if (actual !== entry.sha256) {
      throw new Error(`corpus pin mismatch for ${entry.session}: expected ${entry.sha256}, got ${actual}`)
    }
    const rows = bytes
      .split("\n")
      .filter((line) => line.trim() !== "")
      .map((line) => JSON.parse(line) as CorpusRow)
    corpus.set(entry.session, rows)
    pins.push({
      session: entry.session,
      file: entry.file,
      sha256: entry.sha256,
      rows: entry.rows,
      turns: entry.turns,
      stratum: entry.stratum,
    })
  }

  const stub = startStub({
    root: resolve(config.stubRoot),
    plan: config.plan ?? [],
    defaultMode: config.defaultMode ?? "normal",
    usageRatio: config.usageRatio ?? 3.6,
    contextLimit: config.contextLimit ?? ADMISSION_LIMITS.contextLimit,
  })

  const defaultBudget = config.budgetOverride ?? pairPlan.budget ?? inputBudget(ADMISSION_LIMITS)
  const gate = config.gate ?? pairPlan.gate
  const kind: ModelKind = config.kind ?? ((pairPlan.model.kind as ModelKind) ?? "bounded")

  const allRows: SoakRow[] = []
  const fileEntries: { file: string; sha256: string; rows: number }[] = []
  const manifestPairs: WrittenPair[] = []

  try {
    for (const pair of pairPlan.pairs) {
      const rows = corpus.get(pair.session)
      if (!rows) continue
      const turns = turnsOf(rows)
      const order: ReadonlyArray<Arm> = pair.order
      const runs: PairRuns = {}

      for (const arm of order) {
        if (config.arms && !config.arms.includes(arm)) continue
        stub.setPlan(config.planFor ? config.planFor(arm) : (config.plan ?? []))
        // Per-arm budget: identical for both arms in a real soak; the override
        // exists only so a negative control can make one arm over-budget.
        const budget = config.budgetOverride ?? config.budgetFor?.(arm) ?? defaultBudget
        const calibration: Calibration = calibrationOf({
          kind,
          prior: 0.275,
          safetyFactor: 1.05,
          overflowStep: 0.05,
          maxOverflows: 2,
        })
        let ratio = calibration.ratio
        let requestIndex = 0
        let peak = 0
        const rowsOut: SoakRow[] = []
        const plant = (turn: number, field: keyof PlantEntry): PlantEntry | undefined =>
          config.plant?.find((entry) => entry.turn === turn && (entry.arm ?? arm) === arm)?.[field] !== undefined
            ? config.plant!.find((entry) => entry.turn === turn && (entry.arm ?? arm) === arm)
            : undefined

        for (let turn = 1; turn <= turns.length; turn++) {
          const upto = turns[turn - 1]!
          const messages = rows.slice(0, upto + 1).map((row) => row.raw)
          const estChars = JSON.stringify(messages).length
          const counter = countRequest(messages, { kind, ratio })
          const verdict = decide(messages, budget, counter, gate)
          const admissionBase = {
            budget,
            gate,
            calibration_ratio: ratio,
          } as const
          const planted = plant(turn, "commit_unresolved")

          if (!verdict.ok) {
            rowsOut.push({
              schema: "acp-oc2-soak/v1",
              type: "turn",
              run: config.runId,
              pair: pair.pair,
              arm,
              seed: pair.seed,
              session: pair.session,
              stratum: pins.find((pin) => pin.session === pair.session)?.stratum ?? "unknown",
              turn,
              request_index: null,
              est: verdict.evidence.est,
              budget,
              input_tokens: 0,
              output_tokens: 0,
              peak_input_tokens: peak,
              folds: 0,
              commits: 0,
              commit_unresolved: false,
              terminal_state: "refused",
              refused_reason: verdict.reason,
              authoritative_loss: { detected: false, evidence: "" },
              wall_ms: 0,
              at: new Date().toISOString(),
            })
            continue
          }

          requestIndex += 1
          const started = performance.now()
          const wire = toWire(messages)
          const body = JSON.stringify({ model: stub.model, messages: wire, stream: true })
          let httpStatus: number | null = null
          let terminal: TerminalState = "completed"
          let failure: RequestRow["failure"] = null
          let usage: RequestRow["usage"] = null
          let parsed: ParsedStream = { done: false, finished: false, usage: null, text: "" }

          try {
            const response = await fetch(`${stub.url}/v1/chat/completions`, {
              method: "POST",
              headers: {
                "content-type": "application/json",
                "x-soak-turn": String(turn),
                "x-soak-purpose": "turn",
              },
              body,
            })
            httpStatus = response.status
            const text = await response.text()
            if (response.status !== 200) {
              const record = ((): Record<string, unknown> => {
                try {
                  return JSON.parse(text) as Record<string, unknown>
                } catch {
                  return { message: text }
                }
              })()
              const envelope = (record.error ?? record) as { message?: string }
              const classified = classifyFailure({ message: envelope.message ?? text })
              failure = classified
              if (classified.provider_overflow) terminal = "provider_overflow"
              else if (response.status === 429) terminal = "rate_limited"
              else if (classified.class === "provider.invalid-request") terminal = "structural_error"
              else terminal = "provider_error"
            } else {
              parsed = parseSse(text)
              usage = parsed.usage
              if (!parsed.done || !parsed.finished) {
                terminal = "stream_truncated"
                failure = {
                  class: "invalid-output",
                  provider_overflow: false,
                  detail: `stream ended without ${parsed.done ? "finish_reason" : "[DONE]"}`,
                }
              }
            }
          } catch (error) {
            terminal = "transport_error"
            const classified = classifyFailure(error)
            failure = classified
          }

          const wall = Math.round(performance.now() - started)
          if (usage !== null) {
            peak = Math.max(peak, usage.input_tokens)
            const next = observeUsage(calibration, estChars, {
              uncached: Math.max(0, usage.input_tokens - usage.cached_tokens),
              cache_read: usage.cached_tokens,
              cache_write: 0,
            })
            ratio = next.ratio
          }

          const requestRow: RequestRow = {
            schema: "acp-oc2-soak/v1",
            type: "request",
            run: config.runId,
            pair: pair.pair,
            arm,
            seed: pair.seed,
            session: pair.session,
            stratum: pins.find((pin) => pin.session === pair.session)?.stratum ?? "unknown",
            turn,
            index: requestIndex,
            purpose: "turn",
            kind,
            wire: { sha256: sha256(body), bytes: Buffer.byteLength(body) },
            est: verdict.est,
            est_chars: estChars,
            admission: {
              decision: "admitted",
              tier: verdict.tier,
              reason: null,
              ...admissionBase,
            },
            usage,
            http_status: httpStatus,
            terminal_state: terminal,
            failure,
            folds: 0,
            commits: 0,
            commit_unresolved: planted?.commit_unresolved === true,
            wall_ms: wall,
            at: new Date().toISOString(),
          }
          rowsOut.push(requestRow)

          const lossEvidence = plant(turn, "authoritative_loss")?.authoritative_loss ?? ""
          rowsOut.push({
            schema: "acp-oc2-soak/v1",
            type: "turn",
            run: config.runId,
            pair: pair.pair,
            arm,
            seed: pair.seed,
            session: pair.session,
            stratum: requestRow.stratum,
            turn,
            request_index: requestIndex,
            est: verdict.est,
            budget,
            input_tokens: usage?.input_tokens ?? 0,
            output_tokens: usage?.output_tokens ?? 0,
            peak_input_tokens: peak,
            folds: 0,
            commits: 0,
            commit_unresolved: requestRow.commit_unresolved,
            terminal_state: terminal === "completed" && lossEvidence !== "" ? "completed" : terminal,
            refused_reason: null,
            authoritative_loss: { detected: lossEvidence !== "", evidence: lossEvidence },
            wall_ms: wall,
            at: new Date().toISOString(),
          })

          if (terminal !== "completed") break
        }

        const rel = `runs/${pair.pair}--${arm}.jsonl`
        const digest = writeJsonl(join(outDir, rel), rowsOut)
        runs[arm] = rel
        fileEntries.push({ file: rel, sha256: digest, rows: rowsOut.length })
        allRows.push(...rowsOut)
      }

      manifestPairs.push({
        pair: pair.pair,
        session: pair.session,
        seed: pair.seed,
        order,
        runs,
      })
    }
  } finally {
    stub.close()
  }

  const manifest: WrittenManifest = {
    schema: RUN_SCHEMA,
    run_id: config.runId,
    created_at: new Date().toISOString(),
    provider: {
      kind: "stub",
      url: stub.url,
      model: stub.model,
      usage_ratio: config.usageRatio ?? 3.6,
    },
    admission: {
      kind,
      gate,
      budget: defaultBudget,
      calibration: { prior: 0.275, safetyFactor: 1.05, overflowStep: 0.05, maxOverflows: 2 },
    },
    corpus: {
      manifest: config.manifestPath,
      manifest_sha256: sha256(readFileSync(config.manifestPath, "utf8")),
      sessions: pins,
    },
    pairs: manifestPairs,
    files: fileEntries,
  }
  writeFileSync(join(outDir, "run.json"), JSON.stringify(manifest, null, 2) + "\n")
  writeFileSync(join(outDir, "engine.json"), JSON.stringify({ engine: ENGINE }, null, 2) + "\n")

  return { dir: outDir, manifest, rows: allRows }
}

if (import.meta.main) {
  const outArg = process.argv[2] ?? "/tmp/work/soak/run"
  const here = import.meta.dir
  const fixtures = join(here, "../checks/fixtures/soak")
  const pairsPath = join(fixtures, "pairs.json")
  // Deterministic id: the same seed and pair set always name the same run, so a
  // report can be matched to its inputs without trusting a wall clock.
  const pairs = JSON.parse(readFileSync(pairsPath, "utf8")) as PairPlanFile
  const pairKey = sha256(pairs.pairs.map((pair) => pair.pair).join(",")).slice(0, 8)
  const result = await runSoak({
    runId: `soak-${pairs.seed}-${pairKey}`,
    corpusDir: join(fixtures, "corpus"),
    manifestPath: join(fixtures, "corpus-manifest.json"),
    pairsPath,
    outDir: outArg,
    stubRoot: join(outArg, "stub"),
  })
  console.log(`${result.rows.length} rows → ${result.dir}`)
}
