/**
 * The policy file, read strictly, on the shim side.
 *
 * The daemon loads the same file (`project/src/config.rs`) and refuses to start
 * on anything it does not understand. The shim needs a subset of those numbers to
 * run the convergence loop and the admission gate, so it reads the same file with
 * the same rules: flat, `version: 3`, every key required, unknown keys refused,
 * no defaults in code.
 *
 * "The same rules" is a contract, not a coincidence: `checks/settings.ts` asserts
 * that both loaders accept the shipped file and reject the same invalid fixtures.
 * A shim that quietly filled in a missing key would run a policy the daemon never
 * agreed to and nothing would ever say so.
 *
 * The one field the shim validates but does not use is `summariser_input_tokens`:
 * the daemon bounds the prompt it builds with it. It is required here so that a
 * file missing it is refused on both sides rather than accepted by one.
 */
import { readFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"

export const SETTINGS_VERSION = 3

/** The named policy profiles this package ships, each name to its file relative to
 * the package root. `pressure` is the policy the daemon shipped before the fold
 * triggers existed; `default` is the default and carries the fold baseline. */
export const PROFILES: Readonly<Record<string, string>> = {
  pressure: "project/settings-v3.json",
  default: "project/profiles/default.json",
}

export const DEFAULT_PROFILE = "default"

const PACKAGE_ROOT = new URL("../", import.meta.url)

/** The absolute path of a named profile's settings file. An unknown name is refused
 * with the names that do exist, because a typo must not silently fall back to a
 * different policy than the one the operator named. */
export function profileFile(name: string = DEFAULT_PROFILE): string {
  if (!Object.prototype.hasOwnProperty.call(PROFILES, name)) {
    throw new Error(
      `unknown settings profile \`${name}\`; known profiles: ${Object.keys(PROFILES).join(", ")}`,
    )
  }
  return fileURLToPath(new URL(PROFILES[name], PACKAGE_ROOT))
}

export type ModelKind = "bounded" | "validated" | "unbounded"

/** One model's boundedness record. `framing_bytes` is what the byte bound adds
 * for the non-payload bytes of one request (message and tool JSON envelopes). */
export interface ModelPolicy {
  readonly kind: ModelKind
  readonly framing_bytes: number
  readonly derivation: string
}

export interface Settings {
  readonly version: 3
  readonly leaf_bound_divisor: number
  readonly rollup_bound_divisor: number
  readonly frontier_cap: number
  readonly nudge_growth_tokens: number
  readonly min_growth_floor: number
  readonly min_growth_ratio: number
  readonly tier_nudge_tokens: { readonly t1: number; readonly t2: number; readonly t3: number }
  readonly max_context_pressure: number
  readonly min_pressure_benefit_tokens: number
  readonly min_pressure_benefit_ratio: number
  readonly selection: { readonly keep_recent: number; readonly min_covered: number; readonly min_release: number }
  readonly protected_recent_tokens: number
  readonly protected_min_rows: number
  readonly summary_prompt_chars: number
  readonly summary_row_chars: number
  /** Tokens of history one checkpoint in a batched fold stands for; 0 proposes the
   * selected span as a single unit, which is the unbatched behaviour. */
  readonly span_target_tokens: number
  /** The most neighbouring blocks one merge proposal may consume; 1 is the frozen
   * pair rule, run as its own search (oldest adjacent equal-tier pair in row order).
   * Above 1 a merge takes a run of equally-tiered neighbours inside the rollup bound,
   * lowest tier and oldest run first, and a refused width retries one narrower before
   * standing down; above 1 also reinstates the eager merge under a positive
   * `span_target_tokens`, so it changes fold scheduling and not only merge width. */
  readonly wide_merge_width: number
  readonly summary_max_tokens: number
  readonly summary_input_share: number
  /** Validated only. The daemon bounds the summariser prompt with it. */
  readonly summariser_input_tokens: number
  readonly digest_max_tokens: number
  readonly digest_text_chars: number
  readonly digest_reasoning_chars: number
  readonly digest_tool_input_chars: number
  readonly digest_tool_head_chars: number
  readonly digest_tool_tail_chars: number
  readonly max_folds_per_turn: number
  readonly turn_work_budget_ms: number
  readonly summariser_timeout_ms: number
  readonly daemon_request_timeout_ms: number
  readonly output_reserve_floor: number
  /** C6.5 / F12: the smallest answer the adapter will accept; the host's own floor is 1,024. */
  readonly output_floor_tokens: number
  readonly admission_margin: number
  readonly estimator_prior_tokens_per_char: number
  readonly estimator_safety_factor: number
  readonly overflow_step: number
  readonly max_consecutive_overflows: number
  /** 0 is the per-block envelope this build shipped with, guidance and all. 1 hoists
   * the retrieval guidance out of every envelope and into one element per projection.
   * A presentation choice: it changes rendered bytes, not what a fold may cover. */
  readonly shared_guidance: number
  readonly size_gate: "estimate" | "upper_bound"
  readonly expand_max_tokens: number
  /** 0 keeps every fold proposal on the summariser path; 1 lets the planner prefer
   * a fold whose replacement the daemon can resolve from the canonical ledger.
   * A switch, not a measurement: it selects who writes the replacement text, never
   * how much of it is allowed. The shipped value is 0. */
  readonly auto_compression: number
  /** 1 lets a turn that already fits proceed without waiting for a summary. */
  readonly detached_folds: number
  /** Token mass of eligible history that makes a fold due without pressure; 0 is off. */
  readonly fold_range_tokens: number
  /** Newest token mass the range trigger never folds. */
  readonly fold_keep_tail_tokens: number
  /** 1 rounds the kept tail down to whole steps: the newest step always kept, older
   * steps only while the kept mass stays within `fold_keep_tail_tokens`. 0 keeps the
   * message that first reaches that mass. A zero keep keeps nothing either way. */
  readonly fold_tail_down: number
  /** The writing target stated in the summary prompt; 0 keeps the share rule. */
  readonly fold_target_tokens: number
  /** Smallest output allowance a summary call may carry. */
  readonly fold_output_floor_tokens: number
  /** 1 lets a fitting turn wait briefly for an already-running background summary to
   * settle when the arriving step is large; the wait stays within the turn's wait
   * limit. 0 proceeds without the wait. */
  readonly settle_wait: number
  /** Estimated tokens of arriving step at or above which `settle_wait` waits. */
  readonly settle_wait_step_tokens: number
  /** Least share of the view a tier's summaries must hold before the economic trigger merges them. */
  readonly tier_mass_share: number
  readonly models: Readonly<Record<string, ModelPolicy>>
}

const TOP_KEYS = [
  "admission_margin",
  "auto_compression",
  "daemon_request_timeout_ms",
  "detached_folds",
  "digest_max_tokens",
  "digest_reasoning_chars",
  "digest_text_chars",
  "digest_tool_head_chars",
  "digest_tool_input_chars",
  "digest_tool_tail_chars",
  "estimator_prior_tokens_per_char",
  "estimator_safety_factor",
  "expand_max_tokens",
  "fold_keep_tail_tokens",
  "fold_output_floor_tokens",
  "fold_range_tokens",
  "fold_tail_down",
  "fold_target_tokens",
  "frontier_cap",
  "leaf_bound_divisor",
  "max_consecutive_overflows",
  "max_context_pressure",
  "max_folds_per_turn",
  "min_growth_floor",
  "min_growth_ratio",
  "min_pressure_benefit_ratio",
  "min_pressure_benefit_tokens",
  "models",
  "nudge_growth_tokens",
  "output_floor_tokens",
  "output_reserve_floor",
  "overflow_step",
  "protected_min_rows",
  "protected_recent_tokens",
  "rollup_bound_divisor",
  "selection",
  "settle_wait",
  "settle_wait_step_tokens",
  "shared_guidance",
  "size_gate",
  "span_target_tokens",
  "summariser_input_tokens",
  "summariser_timeout_ms",
  "summary_input_share",
  "summary_max_tokens",
  "summary_prompt_chars",
  "summary_row_chars",
  "tier_mass_share",
  "tier_nudge_tokens",
  "turn_work_budget_ms",
  "version",
  "wide_merge_width",
] as const

function fail(at: string, what: string): never {
  throw new Error(`\`${at}\` ${what}`)
}

function object(value: unknown, at: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) fail(at, "must be an object")
  return value as Record<string, unknown>
}

/** Unknown keys are refused rather than ignored: a key the daemon does not read
 * is a policy the operator believes is in force and is not. */
function only(value: Record<string, unknown>, keys: ReadonlyArray<string>, at: string): void {
  for (const name of Object.keys(value)) {
    if (!keys.includes(name)) fail(at, `has unknown field \`${name}\`; version ${SETTINGS_VERSION} reads ${JSON.stringify(keys)}`)
  }
}

function field(value: Record<string, unknown>, name: string, at: string): unknown {
  if (!(name in value)) fail(`${at}.${name}`, "is required; version 3 has no defaults")
  return value[name]
}

function count(value: Record<string, unknown>, name: string, at: string, minimum = 0): number {
  const raw = field(value, name, at)
  if (typeof raw !== "number" || !Number.isFinite(raw) || !Number.isInteger(raw)) {
    fail(`${at}.${name}`, "must be a whole number")
  }
  if ((raw as number) < minimum) fail(`${at}.${name}`, minimum === 0 ? "must not be negative" : `must be at least ${minimum}`)
  // The daemon carries these as u64 (project/src/config.rs:431-446) and refuses
  // anything that does not fit with "does not fit this machine". JavaScript has no
  // u64, so the safe-integer ceiling is the same refusal at the largest value this
  // side can still compare and multiply exactly (1e20 is integral but not safe).
  if ((raw as number) > Number.MAX_SAFE_INTEGER) {
    fail(`${at}.${name}`, `does not fit this machine: ${raw}`)
  }
  return raw as number
}

function number(value: Record<string, unknown>, name: string, at: string, check: (n: number) => string | null): number {
  const raw = field(value, name, at)
  if (typeof raw !== "number" || !Number.isFinite(raw)) fail(`${at}.${name}`, "must be a finite number")
  const complaint = check(raw as number)
  if (complaint !== null) fail(`${at}.${name}`, complaint)
  return raw as number
}

const positive = (n: number): string | null => (n > 0 ? null : "must be greater than zero")
const share = (n: number): string | null => (n > 0 && n <= 1 ? null : "is a share of a whole: greater than zero and at most one")
const shareOrZero = (n: number): string | null => (n >= 0 && n < 1 ? null : "is a share: at least zero and below one")
const ratio = (n: number): string | null => (n > 0 && n < 1 ? null : "is a ratio between two parts: greater than zero and below one")
const unit = (n: number): string | null => (n >= 0 && n <= 1 ? null : "is a share: at least zero and at most one")
const atLeast = (minimum: number) => (n: number): string | null =>
  n >= minimum ? null : `must be at least ${minimum}`

const MODEL_KEYS = ["derivation", "framing_bytes", "kind"] as const
const KINDS: ReadonlyArray<ModelKind> = ["bounded", "validated", "unbounded"]

function model(value: unknown, at: string): ModelPolicy {
  const entry = object(value, at)
  only(entry, MODEL_KEYS, at)
  const kind = field(entry, "kind", at)
  if (typeof kind !== "string" || !KINDS.includes(kind as ModelKind)) {
    fail(`${at}.kind`, `must be one of ${KINDS.join(", ")}`)
  }
  const framing = count(entry, "framing_bytes", at)
  const derivation = field(entry, "derivation", at)
  if (typeof derivation !== "string" || derivation.trim().length === 0) {
    // `bounded` needs a written derivation by definition, and the other two need
    // one to say why they are not: an empty string is the absence of the record.
    fail(`${at}.derivation`, "must be a non-empty string")
  }
  return { kind: kind as ModelKind, framing_bytes: framing, derivation }
}

function models(value: unknown, at: string): Readonly<Record<string, ModelPolicy>> {
  const table = object(value, at)
  const names = Object.keys(table)
  if (names.length === 0) fail(at, "must name at least one model")
  const out: Record<string, ModelPolicy> = {}
  for (const name of names) {
    const slash = name.indexOf("/")
    if (slash <= 0 || slash === name.length - 1) fail(`${at}[${JSON.stringify(name)}]`, 'must be keyed `<provider>/<model>`')
    out[name] = model(table[name], `${at}[${JSON.stringify(name)}]`)
  }
  return out
}

/** Parse and check a settings document. Throws on anything the daemon would
 * refuse to start with; there is no partial or defaulted result. */
export function parseSettings(value: unknown): Settings {
  const root = object(value, "settings")
  // The version is decided first, exactly as the daemon does (project/src/config.rs:308-319):
  // a document of any other version is refused whole, never key by key. — not a list of keys it was never written to carry.
  const version = field(root, "version", "settings")
  if (version !== SETTINGS_VERSION) {
    throw new Error(
      `version ${JSON.stringify(version)} is not supported; this build reads version ${SETTINGS_VERSION}`,
    )
  }
  only(root, TOP_KEYS, "settings")

  const divisors = (name: string) => count(root, name, "settings", 1)
  const tokens = (name: string, minimum = 0) => count(root, name, "settings", minimum)
  const rate = (name: string, check: (n: number) => string | null) => number(root, name, "settings", check)

  const tierNudge = object(field(root, "tier_nudge_tokens", "settings"), "settings.tier_nudge_tokens")
  only(tierNudge, ["t1", "t2", "t3"], "settings.tier_nudge_tokens")
  const selection = object(field(root, "selection", "settings"), "settings.selection")
  only(selection, ["keep_recent", "min_covered", "min_release"], "settings.selection")
  // Each floor is two: the last rows are what the request is
  // about, and a one-row span releases nothing.
  const keepRecent = count(selection, "keep_recent", "settings.selection", 2)
  const minCovered = count(selection, "min_covered", "settings.selection", 2)

  const sizeGate = field(root, "size_gate", "settings")
  if (sizeGate !== "estimate" && sizeGate !== "upper_bound") {
    fail("settings.size_gate", 'must be "estimate" or "upper_bound"')
  }
  // A switch between two fixed presentations, not a measurement: anything else is a
  // value nobody defined, and guessing which one was meant would change bytes.
  const sharedGuidance = field(root, "shared_guidance", "settings")
  if (sharedGuidance !== 0 && sharedGuidance !== 1) {
    fail("settings.shared_guidance", 'must be 0 or 1: it selects a presentation, not a quantity')
  }
  // The same shape for the same reason: 0 is the summariser path every build has
  // taken, 1 opts into a fold the daemon resolves itself. A third value is a mode
  // nobody defined, and coercing it would silently pick one of the two.
  const autoCompression = field(root, "auto_compression", "settings")
  if (autoCompression !== 0 && autoCompression !== 1) {
    fail("settings.auto_compression", 'must be 0 or 1: it selects who writes a fold replacement, not a quantity')
  }
  // The same two-value shape: 1 lets a fitting turn proceed while its fold runs
  // detached. Anything else is a mode nobody defined.
  const detachedFolds = field(root, "detached_folds", "settings")
  if (detachedFolds !== 0 && detachedFolds !== 1) {
    fail("settings.detached_folds", "must be 0 or 1")
  }
  // The same two-value shape for the tail rounding: 1 rounds the kept tail down to
  // whole steps, 0 keeps the message that first reaches the kept mass.
  const foldTailDown = field(root, "fold_tail_down", "settings")
  if (foldTailDown !== 0 && foldTailDown !== 1) {
    fail("settings.fold_tail_down", "must be 0 or 1")
  }
  // And for the settle wait: 1 may wait for a running background summary to settle,
  // 0 never does. How long the wait may run is the turn's wait limit, not this switch.
  const settleWait = field(root, "settle_wait", "settings")
  if (settleWait !== 0 && settleWait !== 1) {
    fail("settings.settle_wait", "must be 0 or 1")
  }
  // A range trigger sizes its summary by the writing target. Refused as a pair, the
  // same refusal the daemon gives, so neither loader guesses a length.
  const foldRangeTokens = tokens("fold_range_tokens")
  const foldTargetTokens = tokens("fold_target_tokens")
  if (foldRangeTokens > 0 && foldTargetTokens === 0) {
    throw new Error(
      "`settings.fold_range_tokens` is above 0 but `settings.fold_target_tokens` is 0: a fold due by range needs a writing target",
    )
  }

  return {
    version: 3,
    leaf_bound_divisor: divisors("leaf_bound_divisor"),
    rollup_bound_divisor: divisors("rollup_bound_divisor"),
    frontier_cap: tokens("frontier_cap"),
    nudge_growth_tokens: tokens("nudge_growth_tokens"),
    min_growth_floor: tokens("min_growth_floor"),
    min_growth_ratio: rate("min_growth_ratio", ratio),
    tier_nudge_tokens: {
      t1: count(tierNudge, "t1", "settings.tier_nudge_tokens"),
      t2: count(tierNudge, "t2", "settings.tier_nudge_tokens"),
      t3: count(tierNudge, "t3", "settings.tier_nudge_tokens"),
    },
    max_context_pressure: rate("max_context_pressure", share),
    min_pressure_benefit_tokens: tokens("min_pressure_benefit_tokens"),
    min_pressure_benefit_ratio: rate("min_pressure_benefit_ratio", shareOrZero),
    selection: {
      keep_recent: keepRecent,
      min_covered: minCovered,
      min_release: count(selection, "min_release", "settings.selection"),
    },
    protected_recent_tokens: tokens("protected_recent_tokens"),
    protected_min_rows: tokens("protected_min_rows", 1),
    summary_prompt_chars: tokens("summary_prompt_chars"),
    summary_row_chars: tokens("summary_row_chars"),
    span_target_tokens: tokens("span_target_tokens"),
    wide_merge_width: tokens("wide_merge_width", 1),
    summary_max_tokens: tokens("summary_max_tokens", 1),
    summary_input_share: rate("summary_input_share", share),
    summariser_input_tokens: tokens("summariser_input_tokens", 1),
    digest_max_tokens: tokens("digest_max_tokens", 1),
    digest_text_chars: tokens("digest_text_chars"),
    digest_reasoning_chars: tokens("digest_reasoning_chars"),
    digest_tool_input_chars: tokens("digest_tool_input_chars"),
    digest_tool_head_chars: tokens("digest_tool_head_chars"),
    digest_tool_tail_chars: tokens("digest_tool_tail_chars"),
    max_folds_per_turn: tokens("max_folds_per_turn"),
    turn_work_budget_ms: tokens("turn_work_budget_ms", 1),
    summariser_timeout_ms: tokens("summariser_timeout_ms", 1),
    daemon_request_timeout_ms: tokens("daemon_request_timeout_ms", 1),
    output_reserve_floor: tokens("output_reserve_floor"),
    output_floor_tokens: tokens("output_floor_tokens", 1),
    admission_margin: tokens("admission_margin"),
    estimator_prior_tokens_per_char: rate("estimator_prior_tokens_per_char", positive),
    estimator_safety_factor: rate("estimator_safety_factor", (n) => atLeast(1)(n)),
    overflow_step: rate("overflow_step", (n) => (n > 1 ? null : "must be greater than one: a step that does not escalate cannot")),
    max_consecutive_overflows: tokens("max_consecutive_overflows", 1),
    shared_guidance: sharedGuidance,
    size_gate: sizeGate,
    expand_max_tokens: tokens("expand_max_tokens", 1),
    auto_compression: autoCompression,
    detached_folds: detachedFolds,
    fold_range_tokens: foldRangeTokens,
    fold_keep_tail_tokens: tokens("fold_keep_tail_tokens"),
    fold_tail_down: foldTailDown,
    fold_target_tokens: foldTargetTokens,
    fold_output_floor_tokens: tokens("fold_output_floor_tokens", 1),
    settle_wait: settleWait,
    settle_wait_step_tokens: tokens("settle_wait_step_tokens"),
    tier_mass_share: rate("tier_mass_share", unit),
    models: models(field(root, "models", "settings"), "settings.models"),
  }
}

/** Read and check the file the daemon was pointed at.
 *
 * Both failure modes name the file: a settings fault is an operator fault, and the
 * message has to say which file and which key, or the next hour is spent guessing. */
export async function readSettings(path: string): Promise<Settings> {
  let text: string
  try {
    text = await readFile(path, "utf8")
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    throw new Error(`settings file ${path} cannot be read: ${detail}`)
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    throw new Error(`settings file ${path} is not usable: not JSON: ${detail}`)
  }
  try {
    return parseSettings(parsed)
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error)
    throw new Error(`settings file ${path} is not usable: ${detail}`)
  }
}
