// Arm planning, binary discovery, clean-environment configuration and
// deterministic interleaving order. No manager source is modified.
// Safety: discovery/read-only config generation; writes only when called by
// the scripted runner into its own run directory.

import { existsSync, statSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import type { SuiteConfig } from "./manifest"
import type { Arm } from "./types"

export const DENIED_TOOLS = [
  "bash", "shell", "execute", "edit", "write", "read", "glob", "grep", "list",
  "webfetch", "websearch", "question", "skill", "subagent", "task", "todowrite",
  "automation_create", "automation_delete", "automation_list", "automation_pause",
  "automation_resume", "classify", "generate_image", "generate_video",
]

export interface BinaryOverrides {
  opencode?: string | null
  folderDaemon?: string | null
  folderPlugin?: string | null
  biliPlugin?: string | null
  biliDist?: string | null
}

export interface DiscoveryResult {
  opencode: string | null
  opencode_candidates: string[]
  folder_daemon: string | null
  folder_plugin: string | null
  bili_plugin: string | null
}

export const RUNTIME_BIN_DIR = "/tmp/work/angle-runtime/bin"

/** Resolve a path relative to the workspace if not absolute/existing already. */
function resolvePath(workspaceDir: string, p: string | null | undefined): string | null {
  if (!p) return null
  if (resolve(p) === p) return p
  const fromWorkspace = resolve(workspaceDir, p)
  if (existsSync(fromWorkspace)) return fromWorkspace
  const cwd = resolve(p)
  if (existsSync(cwd)) return cwd
  return fromWorkspace
}

function resolveBiliEntry(workspaceDir: string, p: string | null | undefined): string | null {
  const r = resolvePath(workspaceDir, p)
  if (!r) return null
  if (existsSync(r) && !(existsSync(r) && !r.endsWith(".js") && !r.endsWith(".ts")) && !r.endsWith("/")) return r
  if (existsSync(r)) {
    for (const rel of ["dist/agent/opencode-native.js", "agent/opencode-native.js", "opencode-native.js", "index.js"]) {
      const candidate = resolve(r, rel)
      if (existsSync(candidate)) return candidate
    }
  }
  return r
}

/** Discovery order: explicit flag (no fallback when supplied and missing), env,
 * pinned local runtime dir, /app OpenCode binary, harness fallback, config.
 * Unavailable binaries stay null and are reported honestly. */
export function discoverArms(config: SuiteConfig, overrides: BinaryOverrides = {}): DiscoveryResult {
  const candidates: string[] = []
  const push = (v: string | null | undefined) => {
    if (!v) return
    const r = resolve(v)
    if (!candidates.includes(r)) candidates.push(r)
  }
  if (overrides.opencode) {
    // An explicit path is authoritative; never silently substitute another binary.
    push(overrides.opencode)
  } else {
    push(process.env.ANGLE_OPENCODE_BIN)
    push("/app/dist/opencode-linux-x64/bin/opencode")
    push(join(RUNTIME_BIN_DIR, "opencode"))
    push(process.env.HARNESS_OPENCODE_BIN)
    push(config.opencode_bin || null)
  }
  const opencode = candidates.find((p) => existsSync(p)) ?? null

  const daemonCandidates: string[] = []
  if (overrides.folderDaemon) daemonCandidates.push(overrides.folderDaemon)
  else {
    if (process.env.ANGLE_FOLDER_DAEMON) daemonCandidates.push(process.env.ANGLE_FOLDER_DAEMON)
    daemonCandidates.push(join(RUNTIME_BIN_DIR, "folder-oc2d"))
    if (config.arms.folder.daemon_path) daemonCandidates.push(config.arms.folder.daemon_path)
  }
  const daemon = daemonCandidates
    .map((p) => resolvePath(config.workspaceDir, p))
    .find((p): p is string => !!p && existsSync(p)) ?? null

  let folderPlugin: string | null = null
  const folderDir = (p: string | null): string | null => {
    if (!p || !existsSync(p)) return null
    if (statSync(p).isFile()) return dirname(p)
    return p
  }
  if (overrides.folderPlugin || process.env.ANGLE_FOLDER_PLUGIN) {
    folderPlugin = folderDir(resolvePath(config.workspaceDir, overrides.folderPlugin ?? process.env.ANGLE_FOLDER_PLUGIN))
  } else {
    const folderCandidates = [
      join(RUNTIME_BIN_DIR, "folder-plugin"),
      resolvePath(config.workspaceDir, config.arms.folder.plugin_path),
      resolve(config.workspaceDir, "plugin"),
    ]
    for (const c of folderCandidates) {
      if (!c) continue
      const d = folderDir(resolvePath(config.workspaceDir, c))
      if (d) { folderPlugin = d; break }
    }
  }
  const biliExplicit = overrides.biliDist || overrides.biliPlugin || process.env.ANGLE_BILI_PLUGIN || process.env.ANGLE_BILI_DIST
  let biliPlugin: string | null = null
  if (biliExplicit) {
    const r = resolveBiliEntry(config.workspaceDir, biliExplicit)
    biliPlugin = r && existsSync(r) ? r : null
  } else {
    const biliCandidates = [
      join(RUNTIME_BIN_DIR, "bili-plugin"),
      join(RUNTIME_BIN_DIR, "opencode-native.js"),
      join(RUNTIME_BIN_DIR, "bili", "dist", "agent", "opencode-native.js"),
      resolvePath(config.workspaceDir, config.arms.bili.plugin_path),
    ]
    for (const c of biliCandidates) {
      if (!c) continue
      const r = resolveBiliEntry(config.workspaceDir, c)
      if (r && existsSync(r)) { biliPlugin = r; break }
    }
  }
  return {
    opencode,
    opencode_candidates: candidates,
    folder_daemon: daemon,
    folder_plugin: folderPlugin,
    bili_plugin: biliPlugin,
  }
}

/** Why an arm cannot run in scripted mode, or null when its binaries exist. */
export function armBlockedReason(arm: Arm, found: DiscoveryResult): string | null {
  if (arm === "control") {
    return found.opencode ? null : "opencode binary not found (set --opencode or ANGLE_OPENCODE_BIN)"
  }
  if (!found.opencode) return "opencode binary not found (set --opencode or ANGLE_OPENCODE_BIN)"
  if (arm === "folder") {
    const missing: string[] = []
    if (!found.folder_daemon) missing.push("folder-oc2d daemon (--folder-daemon)")
    if (!found.folder_plugin) missing.push("folder plugin (--folder-plugin)")
    return missing.length ? `missing ${missing.join(" and ")}` : null
  }
  return found.bili_plugin ? null : "missing bili plugin (--bili-plugin)"
}

/** Latin-square interleaving: rotate arm order per task so no arm is always first. */
export function interleavingOrder(tasks: string[], arms: Arm[]): Array<{ task: string; order: Arm[] }> {
  const base = [...arms]
  return tasks.map((task, i) => {
    if (base.length === 0) return { task, order: [] }
    const shift = i % base.length
    const order = [...base.slice(shift), ...base.slice(0, shift)]
    return { task, order }
  })
}

export function cleanEnvLayout(root: string) {
  const home = join(root, "home")
  return {
    root,
    home,
    config: join(home, ".config"),
    data: join(home, ".local", "share"),
    state: join(home, ".local", "state"),
    cache: join(home, ".cache"),
    tmp: join(root, "tmp"),
    work: join(root, "work"),
    stateDir: join(root, "manager-state"),
    requests: join(root, "requests"),
    log: join(root, "server.log"),
  }
}

export function cleanEnvVars(layout: ReturnType<typeof cleanEnvLayout>, password: string): Record<string, string> {
  // Clean env: no inherited OPENCODE* / provider keys / XDG paths.
  return {
    PATH: "/usr/bin:/bin",
    HOME: layout.home,
    TMPDIR: layout.tmp,
    XDG_CONFIG_HOME: layout.config,
    XDG_DATA_HOME: layout.data,
    XDG_STATE_HOME: layout.state,
    XDG_CACHE_HOME: layout.cache,
    OPENCODE_SERVER_PASSWORD: password,
  }
}

export interface ConfigPlanInput {
  arm: Arm
  layout: ReturnType<typeof cleanEnvLayout>
  found: DiscoveryResult
  model: { provider: string; id: string; context_window: number; output_limit: number }
  windowTokens?: number
  baseURL: string
  toolPluginDir: string
  folderSettingsFile?: string | null
  biliSettings?: Record<string, unknown> | null
  biliWrapperDir?: string | null
}

/** Generate the OpenCode config plus manager settings file contents (pure). */
/** Pinned baseline fold constants. Folder matches shipped `profile: "bili"`
 * (project/profiles/bili.json) so a settings file cannot widen the baseline
 * range to 60K silently. Bili foldStartTokens is window-proportional (50% of
 * the task window) and is resolved per task in effectiveConstantsForTask; the
 * remaining bili constants stay pinned. */
export const BILI_WINDOW_FOLD_START_RATIO = 0.5
export const BILI_PROTECTED_CONSTANTS = {
  foldRangeTokens: 20000,
  foldKeepTailTokens: 8000,
  foldSummaryTokens: 2000,
  foldOutputFloorTokens: 12000,
  tierMassShare: { t2: 0.35 },
  detachedFolds: 1,
  foldExecution: "async",
} as const

export const PINNED_BASELINE_CONSTANTS = {
  folder: {
    fold_range_tokens: 45000,
    fold_keep_tail_tokens: 8000,
    fold_target_tokens: 4000,
    fold_output_floor_tokens: 12000,
    tier_mass_share: 0.35,
    detached_folds: 1,
    auto_compression: 0,
    max_folds_per_turn: 8,
    estimator_prior_tokens_per_char: 0.3125,
    estimator_safety_factor: 1.05,
    protected_recent_tokens: 20000,
  },
  bili: {
    foldStartTokensRatio: BILI_WINDOW_FOLD_START_RATIO,
    ...BILI_PROTECTED_CONSTANTS,
  },
} as const

export interface EffectiveTaskConstants {
  task: string
  window_tokens: number
  model: { provider: string; id: string; context_limit: number; output_limit: number }
  folder: Record<string, unknown>
  bili: Record<string, unknown>
}

/** Resolve and validate per-task baseline constants. Fail-closed when the task
 * window or manifest output limit is missing/invalid, so a run can never
 * silently fall back to an absolute foldStartTokens above the window. */
export function effectiveConstantsForTask(
  task: { id: string; window_tokens: number },
  model: { provider: string; id: string; context_window: number; output_limit: number },
): EffectiveTaskConstants {
  const windowTokens = task.window_tokens
  if (!Number.isFinite(windowTokens) || windowTokens <= 0) {
    throw new Error(`task ${task.id}: window_tokens missing or invalid (${String(windowTokens)}); refusing to guess baseline constants`)
  }
  if (!Number.isFinite(model.output_limit) || model.output_limit <= 0) {
    throw new Error(`task ${task.id}: manifest output_limit missing or invalid (${String(model.output_limit)}); refusing to guess`)
  }
  if (model.output_limit >= windowTokens) {
    throw new Error(`task ${task.id}: output_limit ${model.output_limit} is not below window_tokens ${windowTokens}`)
  }
  const foldStartTokens = Math.floor(windowTokens * BILI_WINDOW_FOLD_START_RATIO)
  if (foldStartTokens <= 0 || foldStartTokens >= windowTokens) {
    throw new Error(`task ${task.id}: invalid window-proportional bili foldStartTokens ${foldStartTokens} for window ${windowTokens}`)
  }
  return {
    task: task.id,
    window_tokens: windowTokens,
    model: { provider: model.provider, id: model.id, context_limit: windowTokens, output_limit: model.output_limit },
    folder: { ...PINNED_BASELINE_CONSTANTS.folder },
    bili: {
      ...BILI_PROTECTED_CONSTANTS,
      foldStartTokens,
      modelContextLimit: windowTokens,
    },
  }
}

/** Full strict version-3 folder profile, matching shipped project/profiles/bili.json.
 * A folder settings file must carry every key; a partial file is refused by the
 * plugin ("version 3 has no defaults"). */
export const FOLDER_PROFILE_BASELINE: Record<string, unknown> = {
  version: 3,
  leaf_bound_divisor: 4,
  rollup_bound_divisor: 3,
  frontier_cap: 8,
  nudge_growth_tokens: 8000,
  min_growth_floor: 8000,
  min_growth_ratio: 0.45,
  tier_nudge_tokens: { t1: 8000, t2: 8000, t3: 20000 },
  max_context_pressure: 0.9,
  min_pressure_benefit_tokens: 5000,
  min_pressure_benefit_ratio: 0.01,
  selection: { keep_recent: 3, min_covered: 2, min_release: 0 },
  protected_recent_tokens: 20000,
  protected_min_rows: 4,
  summary_prompt_chars: 300000,
  summary_row_chars: 40000,
  span_target_tokens: 0,
  wide_merge_width: 4,
  summary_max_tokens: 4000,
  summary_input_share: 0.75,
  summariser_input_tokens: 200000,
  digest_max_tokens: 2000,
  digest_text_chars: 4000,
  digest_reasoning_chars: 2000,
  digest_tool_input_chars: 2000,
  digest_tool_head_chars: 1200,
  digest_tool_tail_chars: 600,
  max_folds_per_turn: 8,
  turn_work_budget_ms: 90000,
  summariser_timeout_ms: 120000,
  daemon_request_timeout_ms: 120000,
  output_reserve_floor: 8192,
  output_floor_tokens: 1024,
  admission_margin: 2048,
  estimator_prior_tokens_per_char: 0.3125,
  estimator_safety_factor: 1.05,
  overflow_step: 1.1,
  max_consecutive_overflows: 3,
  shared_guidance: 0,
  size_gate: "estimate",
  expand_max_tokens: 8000,
  auto_compression: 0,
  detached_folds: 1,
  fold_range_tokens: 45000,
  fold_keep_tail_tokens: 8000,
  fold_target_tokens: 4000,
  fold_output_floor_tokens: 12000,
  tier_mass_share: 0.35,
  models: {
    "openai/gpt-5.1": {
      kind: "unbounded",
      framing_bytes: 0,
      derivation: "provider docs: context 400000; no count endpoint",
    },
    "anthropic/claude-opus-4-6": {
      kind: "validated",
      framing_bytes: 16,
      derivation: "capture-only; admits the estimated tier",
    },
  },
}

export function generateArmConfig(input: ConfigPlanInput): {
  opencodeConfig: Record<string, unknown>
  biliConfig: Record<string, unknown> | null
  folderSettings: Record<string, unknown> | null
} {
  const { arm, layout, found, model, baseURL, toolPluginDir } = input
  const windowTokens = input.windowTokens ?? model.context_window
  if (!Number.isFinite(windowTokens) || windowTokens <= 0) {
    throw new Error("invalid task window_tokens; refusing to generate arm config")
  }
  if (!Number.isFinite(model.output_limit) || model.output_limit <= 0) {
    throw new Error("invalid manifest output_limit; refusing to generate arm config")
  }
  const biliOverride = input.biliSettings ?? {}
  const protectedOverride = Object.keys(biliOverride).filter((k) =>
    ["foldStartTokens", "foldRangeTokens", "foldKeepTailTokens", "foldSummaryTokens", "tierMassShare", "modelContextLimit", "foldExecution"].includes(k))
  if (arm === "bili" && protectedOverride.length > 0) {
    throw new Error(`biliSettings may not override protected baseline constants: ${protectedOverride.join(", ")}`)
  }
  const provider = {
    [model.provider]: {
      npm: "@ai-sdk/anthropic",
      name: model.provider,
      options: { baseURL: `${baseURL}/v1`, apiKey: "angle-suite-stub-key" },
      models: { [model.id]: { name: model.id, limit: { context: windowTokens, output: model.output_limit } } },
    },
  }
  const opencodeConfig: Record<string, unknown> = {
    $schema: "https://opencode.ai/config.json",
    provider,
    model: `${model.provider}/${model.id}`,
    compaction: { auto: false },
    permission: Object.fromEntries(DENIED_TOOLS.map((t) => [t, "deny"])),
    mcp: {},
  }
  if (arm === "folder") {
    const options: Record<string, unknown> = {
      backend: found.folder_daemon,
      stateDir: layout.stateDir,
      contextLimit: windowTokens,
      nativeCompaction: "off",
      handoff: "view",
      ...(input.folderSettingsFile ? { settingsFile: input.folderSettingsFile } : { profile: "bili" }),
    }
    opencodeConfig.plugins = [{ package: found.folder_plugin, options }, { package: toolPluginDir }]
  } else if (arm === "bili") {
    opencodeConfig.plugin = [input.biliWrapperDir, toolPluginDir]
  } else {
    opencodeConfig.plugin = [toolPluginDir]
  }
  const folderSettings = input.folderSettingsFile && input.folderSettingsFile.length > 0
    ? JSON.parse(JSON.stringify(FOLDER_PROFILE_BASELINE)) as Record<string, unknown>
    : null
  const foldStartTokens = Math.floor(windowTokens * BILI_WINDOW_FOLD_START_RATIO)
  if (foldStartTokens <= 0 || foldStartTokens >= windowTokens) {
    throw new Error(`invalid window-proportional bili foldStartTokens ${foldStartTokens} for window ${windowTokens}`)
  }
  const biliConfig = arm === "bili"
    ? {
        compress: {
          modelContextLimit: windowTokens,
          foldStartTokens,
          foldRangeTokens: BILI_PROTECTED_CONSTANTS.foldRangeTokens,
          foldKeepTailTokens: BILI_PROTECTED_CONSTANTS.foldKeepTailTokens,
          foldSummaryTokens: BILI_PROTECTED_CONSTANTS.foldSummaryTokens,
          tierMassShare: { ...BILI_PROTECTED_CONSTANTS.tierMassShare },
          foldExecution: BILI_PROTECTED_CONSTANTS.foldExecution,
        },
      }
    : null
  return { opencodeConfig, biliConfig, folderSettings }
}

export function pluginWorkspacePath(absolutePath: string | null): string | null {
  if (!absolutePath) return null
  return dirname(absolutePath)
}
