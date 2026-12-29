// Safety: builds clean per-run OpenCode environments and configs. No network.
// Secrets are read at runtime only into process env, never written to config or evidence.

import { Database } from "bun:sqlite"
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs"
import { dirname, join, resolve } from "node:path"
import type { Arm, ManifestDoc, PriceSheet, TaskDef } from "./types"
import { asRecord, asString, ensureDir, redactEnv, writeJsonSync, writeTextSync } from "./util"

export const MANAGER_TOOL_NAMES = [
  "fold_expand",
  "fold_search",
  "fold_ledger",
  "fold_list",
  "fold_get",
  "compress",
  "compress_search",
  "compress_expand",
  "compress_ledger",
  "compress_status",
  "bili_search",
  "bili_expand",
  "bili_ledger",
  "context_search",
  "context_expand",
  "context_status",
]

export interface EnvDirs {
  root: string
  home: string
  config: string
  data: string
  state: string
  cache: string
  tmp: string
  work: string
  stateDir: string
  pluginDir: string
  evidence: string
}

export interface CleanEnvPlan {
  dirs: EnvDirs
  configPath: string
  config: Record<string, unknown>
  env: Record<string, string>
  secretEnv: Record<string, string>
  providerEnvKeys: string[]
  armConfig: Record<string, unknown>
  plugins: unknown[]
  credential: { source: string; used: boolean; note: string }
  route: { route: string; provider: string; model: string; context_limit: number; output_limit: number }
}

export interface CredentialOptions {
  source: "db" | "env" | "none"
  dbPath: string
  parentEnv?: Record<string, string | undefined>
  provider?: string
  authPath?: string
}

const PROVIDER_CREDENTIALS: Record<string, { provider: string; envName: string; integrationId: string; authKey: string }> = {
  commandcode: { provider: "commandcode", envName: "CMD_API_KEY", integrationId: "commandcode", authKey: "commandcode" },
  // Its own variable name: OPENCODE_API_KEY may hold the key of OpenCode's other service, Zen.
  "opencode-go": { provider: "opencode-go", envName: "OPENCODE_GO_API_KEY", integrationId: "opencode-go", authKey: "opencode-go" },
  minimax: { provider: "minimax", envName: "MINIMAX_API_KEY", integrationId: "minimax", authKey: "minimax" },
}

function providerCredentialSpec(provider: string | undefined): { provider: string; envName: string; integrationId: string; authKey: string } {
  const id = (provider ?? "minimax").split("/")[0] || "minimax"
  return PROVIDER_CREDENTIALS[id] ?? { provider: id, envName: id === "commandcode" ? "CMD_API_KEY" : "MINIMAX_API_KEY", integrationId: id, authKey: id }
}

function readAuthFileKey(authPath: string, authKey: string): string | null {
  if (!existsSync(authPath)) return null
  try {
    const parsed = JSON.parse(readFileSync(authPath, "utf8")) as unknown
    const root = asRecord(parsed)
    const entry = asRecord(root[authKey] ?? root[authKey.replace(/-/g, "_")])
    const key = asString(entry.key) ?? asString(entry.api_key) ?? asString(entry.apiKey) ?? asString(entry.token)
    return key && key.length > 0 ? key : null
  } catch {
    return null
  }
}

function resolveAuthPath(options: CredentialOptions): string | null {
  if (options.authPath) return options.authPath
  if (!options.dbPath) return null
  const candidates = [
    join(dirname(dirname(resolve(options.dbPath))), "auth.json"),
    join(dirname(resolve(options.dbPath)), "auth.json"),
  ]
  return candidates.find((p) => existsSync(p)) ?? candidates[0]!
}

function readDbCredential(dbPath: string, integrationId: string): { key: string | null; note: string } {
  if (!existsSync(dbPath)) return { key: null, note: `credential DB not found at ${dbPath}` }
  try {
    const db = new Database(dbPath, { readonly: true })
    try {
      const row = db.query("select value from credential where integration_id = ? and active = 1 limit 1").get(integrationId) as { value?: string } | null
      if (!row || typeof row.value !== "string") return { key: null, note: `no active ${integrationId} credential row` }
      let key: string | null = null
      try {
        const parsed = JSON.parse(row.value) as unknown
        const rec = asRecord(parsed)
        key = asString(rec.key) ?? asString(rec.api_key) ?? asString(rec.access_token)
      } catch {
        key = row.value
      }
      if (!key) return { key: null, note: `${integrationId} credential value had no recognized key field` }
      return { key, note: `injected at runtime from local opencode credential store for integration_id=${integrationId}; value never written to artifacts` }
    } finally {
      db.close()
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    // Never include row values; message only reports path/operation failure.
    return { key: null, note: `credential DB read failed: ${msg.slice(0, 200)}` }
  }
}

export function resolveProviderCredential(options: CredentialOptions): { env: Record<string, string>; source: string; used: boolean; note: string } {
  const parent = options.parentEnv ?? process.env
  if (options.source === "none") return { env: {}, source: "none", used: false, note: "credential source disabled" }
  const spec = providerCredentialSpec(options.provider)
  const fromEnv = parent[spec.envName]
  const envResult = (): { env: Record<string, string>; source: string; used: boolean; note: string } => ({
    env: { [spec.envName]: fromEnv! }, source: "env", used: true,
    note: `${spec.envName} injected from parent environment for provider ${spec.provider}; value never written to artifacts`,
  })
  if (options.source === "env") {
    if (!fromEnv) return { env: {}, source: "env", used: false, note: `${spec.envName} not present in parent environment for provider ${spec.provider}` }
    return envResult()
  }
  // db source for minimax keeps its original order. commandcode uses the steered chain:
  // env CMD_API_KEY -> DB integration_id=commandcode -> auth.json commandcode, never printing values.
  if (spec.provider === "commandcode") {
    if (fromEnv) return envResult()
    const dbResult = readDbCredential(options.dbPath, spec.integrationId)
    if (dbResult.key) {
      return { env: { [spec.envName]: dbResult.key }, source: "db", used: true, note: dbResult.note }
    }
    const authPath = resolveAuthPath(options)
    const authKey = authPath ? readAuthFileKey(authPath, spec.authKey) : null
    if (authKey) {
      return {
        env: { [spec.envName]: authKey }, source: "auth", used: true,
        note: `injected at runtime from auth.json provider ${spec.authKey}; value never written to artifacts`,
      }
    }
    return {
      env: {}, source: "db", used: false,
      note: `${spec.envName} absent, ${dbResult.note}, and no ${spec.authKey} key in auth.json; provider ${spec.provider} credential unavailable`,
    }
  }
  // OpenCode signs in to Go with its stored key, and the environment may hold an old one, so "db" means the
  // store alone here. An old key in the environment would fail the run at its first request.
  if (fromEnv && spec.provider !== "opencode-go") {
    return { env: { [spec.envName]: fromEnv }, source: "env", used: true, note: "injected from parent environment; DB not read" }
  }
  const dbResult = readDbCredential(options.dbPath, spec.integrationId)
  if (dbResult.key) return { env: { [spec.envName]: dbResult.key }, source: "db", used: true, note: dbResult.note }
  return { env: {}, source: "db", used: false, note: dbResult.note }
}

export function makeEnvDirs(workRoot: string, runId: string): EnvDirs {
  const root = join(resolve(workRoot), "env", runId)
  const dirs: EnvDirs = {
    root,
    home: join(root, "home"),
    config: join(root, "config"),
    data: join(root, "data"),
    state: join(root, "state"),
    cache: join(root, "cache"),
    tmp: join(root, "tmp"),
    work: join(root, "work"),
    stateDir: join(root, "manager-state"),
    pluginDir: join(root, "plugin"),
    evidence: join(root, "evidence"),
  }
  for (const d of Object.values(dirs)) ensureDir(d)
  ensureDir(join(dirs.config, "opencode"))
  ensureDir(join(dirs.config, "billion-context"))
  ensureDir(join(dirs.data, "opencode"))
  ensureDir(join(dirs.state, "opencode"))
  return { ...dirs }
}

export function permissionRules(_arm: Arm, task: Pick<TaskDef, "tool_profile">): Array<Record<string, string>> {
  // OpenCode v2 permission actions are tool/permission action names (not `tool.use`):
  // defaults are last-match-wins; deny everything, then allow only what the task needs.
  const rules: Array<Record<string, string>> = [
    { action: "*", resource: "*", effect: "deny" },
    // Both arm plugins register their tools with `options.permission: "allow"`; OpenCode filters
    // tools on that action name, so a wildcard deny without this rule hides every plugin tool.
    { action: "allow", resource: "*", effect: "allow" },
    { action: "read", resource: "*", effect: "allow" },
    { action: "glob", resource: "*", effect: "allow" },
    { action: "grep", resource: "*", effect: "allow" },
    { action: "todowrite", resource: "*", effect: "allow" },
  ]
  if (task.tool_profile === "coding") {
    // `edit` covers edit/write/patch in OpenCode 2.5.1.
    for (const tool of ["edit", "shell"]) rules.push({ action: tool, resource: "*", effect: "allow" })
  }
  for (const tool of MANAGER_TOOL_NAMES) {
    rules.push({ action: tool, resource: "*", effect: "allow" })
  }
  // Only the configured arm plugin is present; never grant MCP or test-setup tools.
  return rules
}

export function providerConfig(route: string, prices: PriceSheet, contextLimit: number, outputLimit: number): { providerId: string; modelId: string; provider: Record<string, unknown> } {
  const slash = route.indexOf("/")
  const providerId = slash > 0 ? route.slice(0, slash) : prices.provider
  const modelId = slash > 0 ? route.slice(slash + 1) : prices.model
  if (!Number.isFinite(contextLimit) || contextLimit <= 0) throw new Error(`invalid model context limit: ${String(contextLimit)}`)
  if (!Number.isFinite(outputLimit) || outputLimit <= 0) throw new Error(`invalid model output limit: ${String(outputLimit)}`)
  const modelEntry: Record<string, unknown> = {
    name: modelId,
    limit: { context: contextLimit, output: outputLimit },
    // OpenCode 2.5.1 legacy `provider` definitions use the V1 flat cache cost keys.
    cost: {
      input: prices.per_million.input_uncached,
      output: prices.per_million.output,
      cache_read: prices.per_million.input_cached,
      ...(prices.per_million.cache_write !== null ? { cache_write: prices.per_million.cache_write } : {}),
    },
  }
  const providerEntry: Record<string, unknown> = {
    name: providerId,
    models: {
      [modelId]: modelEntry,
    },
  }
  if (providerId === "commandcode") {
    // Commandcode provider facts: package @ai-sdk/openai-compatible and base URL
    // https://api.commandcode.ai/provider/v1 (Vault REP-20260811-muse-spark-commandcode-provider.json).
    // Effort vocabulary and variant settings.reasoningEffort match Vault opencode.oc2.json commandcode model.
    const efforts = ["off", "low", "medium", "high", "xhigh"]
    // Legacy provider config expects variants as a map keyed by variant id; an array makes the provider block invalid.
    modelEntry.variants = Object.fromEntries(efforts.map((effort) => [effort, { reasoningEffort: effort }]))
    providerEntry.npm = "@ai-sdk/openai-compatible"
    providerEntry.options = {
      baseURL: "https://api.commandcode.ai/provider/v1",
      // Environment placeholder only; the runtime secret is injected into the child env as CMD_API_KEY.
      apiKey: "{env:CMD_API_KEY}",
    }
  }
  if (providerId === "opencode-go") {
    // OpenCode Go serves muse-ember-1.1 over the OpenAI Responses format. The base URL and the variant
    // settings are the ones OpenCode's own catalogue lists for it.
    const efforts = ["minimal", "low", "medium", "high", "xhigh", "max"]
    modelEntry.variants = Object.fromEntries(efforts.map((effort) => [effort, { reasoningEffort: effort, reasoningSummary: "auto", include: ["reasoning.encrypted_content"] }]))
    providerEntry.npm = "@ai-sdk/openai"
    providerEntry.options = {
      baseURL: "https://opencode.ai/inference/go/openai/v1",
      apiKey: "{env:OPENCODE_GO_API_KEY}",
    }
  }
  return {
    providerId,
    modelId,
    provider: {
      [providerId]: providerEntry,
    },
  }
}

export interface BuildEnvOptions {
  arm: Arm
  task: TaskDef
  manifest: ManifestDoc
  runId: string
  workRoot: string
  modelRoute: string
  credential: CredentialOptions
  opencodeBin?: string | null
  folderPlugin?: string | null
  folderDaemon?: string | null
  folderFrozenPlugin?: string | null
  folderFrozenDaemon?: string | null
  biliPlugin?: string | null
  biliSettingsPath?: string | null
  folderSettingsPath?: string | null
  contextLimit?: number | null
  serverPassword: string
  baselineAssert?: boolean
}

export function buildCleanEnv(options: BuildEnvOptions): CleanEnvPlan {
  const contextLimit = options.task.window_tokens
  if (options.contextLimit !== undefined && options.contextLimit !== null && options.contextLimit !== contextLimit) {
    throw new Error(`route assertion failed: context limit override ${options.contextLimit} differs from task window ${contextLimit}`)
  }
  const outputLimit = options.manifest.model.output_limit
  if (!Number.isFinite(outputLimit) || outputLimit <= 0) throw new Error(`route assertion failed: manifest model.output_limit invalid (${String(outputLimit)})`)
  const dirs = makeEnvDirs(options.workRoot, options.runId)
  const provider = providerConfig(options.modelRoute, options.manifest.prices, contextLimit, outputLimit)
  const cred = resolveProviderCredential({ ...options.credential, provider: provider.providerId })
  const plugins: unknown[] = []
  const armConfig: Record<string, unknown> = {}

  const baseline = loadBaselineConstants()
  if (options.arm === "folder" || options.arm === "folder-frozen") {
    const frozen = options.arm === "folder-frozen"
    const folderPlugin = frozen
      ? (options.folderFrozenPlugin ?? resolveArmPath(options.manifest, "folder-frozen", "plugin_path") ?? join(dirname(options.manifest.path ?? ""), "pinned-arm/plugin"))
      : (options.folderPlugin ?? resolveArmPath(options.manifest, "folder", "plugin_path") ?? join(dirname(options.manifest.path ?? ""), "plugin"))
    const daemon = frozen
      ? (options.folderFrozenDaemon ?? resolveArmPath(options.manifest, "folder-frozen", "daemon_path"))
      : (options.folderDaemon ?? resolveArmPath(options.manifest, "folder", "daemon_path"))
    // Phase 1 baseline guard: never pass a settingsFile override. The shipped profile
    // ("default" live, "bili" for the pinned frozen copy) is the single authority for
    // fold range/tail/target constants.
    const profileName = frozen ? "bili" : "default"
    if (options.folderSettingsPath) {
      throw new Error(`baseline assertion failed: folder settingsFile override is forbidden in Phase 1 (${options.folderSettingsPath}); use shipped profile "${profileName}"`)
    }
    const folderOptions: Record<string, unknown> = {
      ...(daemon ? { backend: daemon } : {}),
      stateDir: dirs.stateDir,
      contextLimit,
      nativeCompaction: "off",
      // The pinned plugin of the frozen arm knows only "on" and "off".
      handoff: frozen ? "off" : "view",
      profile: profileName,
    }
    const folderBaseline = options.arm === "folder-frozen" ? baseline.folder_frozen : baseline.folder
    const shippedProfile = readShippedFolderProfile(folderPlugin, folderBaseline.expected, frozen ? "bili.json" : "default.json")
    plugins.push({ package: folderPlugin, options: folderOptions })
    armConfig[options.arm] = {
      plugin: folderPlugin,
      options: folderOptions,
      profile: profileName,
      settingsFile: null,
      effectiveConstants: shippedProfile.constants,
      effectiveConstantsSource: shippedProfile.source,
    }
  } else if (options.arm === "bili") {
    const biliSource = options.biliPlugin ?? resolveArmPath(options.manifest, "bili", "plugin_path")
    let biliPluginPath: string | null = biliSource
    if (biliSource && existsSync(biliSource) && statSync(biliSource).isFile()) {
      // OpenCode 2.x requires a plugin directory; write a tiny re-export wrapper inside clean plugin dir.
      const wrapperDir = join(dirs.pluginDir, "bili")
      ensureDir(wrapperDir)
      writeTextSync(join(wrapperDir, "index.js"), `export { default } from ${JSON.stringify(biliSource)};\n`)
      biliPluginPath = wrapperDir
    }
    if (biliPluginPath) plugins.push(biliPluginPath)
    const settingsPath = options.biliSettingsPath ?? options.manifest.arms.bili.settings_path
    const effective = effectiveBiliCompress(options.task)
    let compress: Record<string, unknown> = { ...effective }
    let constantsSource = "pinned-baseline-per-task"
    let settingsAdjusted = false
    if (settingsPath && existsSync(resolve(settingsPath))) {
      const raw = asRecord(JSON.parse(readFileSync(resolve(settingsPath), "utf8")))
      const fromFile = asRecord(raw.compress ?? raw)
      const fileWithoutFoldStart: Record<string, unknown> = { ...fromFile }
      delete fileWithoutFoldStart.foldStartTokens
      const expectedWithoutFoldStart: Record<string, unknown> = { ...effective }
      delete expectedWithoutFoldStart.foldStartTokens
      if (canonical(fileWithoutFoldStart) !== canonical(expectedWithoutFoldStart)) {
        throw new Error(`baseline assertion failed: bili settings file ${resolve(settingsPath)} differs from pinned Phase 1 baseline constants`)
      }
      settingsAdjusted = fromFile.foldStartTokens !== effective.foldStartTokens
      constantsSource = settingsAdjusted ? `${resolve(settingsPath)} (foldStartTokens adjusted to window-proportional baseline)` : resolve(settingsPath)
    }
    // bili installs newer releases by itself while it runs; the comparison must stay on the pinned build.
    const biliConfig = { compress, autoUpdate: false, advisoryCheck: false }
    writeJsonSync(join(dirs.config, "billion-context", "billion-context.json"), biliConfig)
    armConfig.bili = {
      plugin: biliPluginPath,
      configPath: join(dirs.config, "billion-context", "billion-context.json"),
      settingsPath: settingsPath ?? null,
      settingsFoldStartAdjusted: settingsAdjusted,
      effectiveConstants: compress,
      effectiveConstantsSource: constantsSource,
    }
  } else {
    armConfig.control = { plugins: [], effectiveConstants: {} }
  }

  const config: Record<string, unknown> = {
    $schema: "https://opencode.ai/config.json",
    model: options.modelRoute,
    small_model: options.modelRoute,
    compaction: { auto: false },
    mcp: {},
    permissions: permissionRules(options.arm, options.task),
    provider: provider.provider,
    plugins,
  }
  if (provider.providerId === "commandcode" || provider.providerId === "opencode-go") {
    // Explicit, identical medium effort for foreground agents and summariser/compaction agents.
    config.agent = {
      build: { model: options.modelRoute, variant: "medium" },
      general: { model: options.modelRoute, variant: "medium" },
      summary: { model: options.modelRoute, variant: "medium" },
      title: { model: options.modelRoute, variant: "medium" },
      compaction: { model: options.modelRoute, variant: "medium" },
    }
  }
  writeJsonSync(join(dirs.config, "opencode", "opencode.json"), config)
  writeJsonSync(join(dirs.evidence, "config.redacted.json"), config)

  const env: Record<string, string> = {
    PATH: "/mnt/vault/workspaces/.toolchains/node-v22.23.1-linux-x64/bin:/usr/local/bin:/usr/bin:/bin",
    HOME: dirs.home,
    TMPDIR: dirs.tmp,
    XDG_CONFIG_HOME: dirs.config,
    XDG_DATA_HOME: dirs.data,
    XDG_STATE_HOME: dirs.state,
    XDG_CACHE_HOME: dirs.cache,
    OPENCODE_SERVER_PASSWORD: options.serverPassword,
    OPENCODE_EXPERIMENTAL_OUTPUT_TOKEN_MAX: String(outputLimit),
  }
  const secretEnv = { ...cred.env }
  const merged = { ...env, ...secretEnv };
  // Persist only redacted environment evidence, never secret values.
  writeJsonSync(join(dirs.evidence, "env.redacted.json"), redactEnv(merged))

  const planForCheck: CleanEnvPlan = {
    dirs,
    configPath: join(dirs.config, "opencode", "opencode.json"),
    config,
    env,
    secretEnv,
    providerEnvKeys: Object.keys(secretEnv),
    armConfig,
    plugins,
    credential: { source: cred.source, used: cred.used, note: cred.note },
    route: { route: options.modelRoute, provider: provider.providerId, model: provider.modelId, context_limit: contextLimit, output_limit: outputLimit },
  }
  const routeErrors = assertRouteConfig(planForCheck, options)
  if (routeErrors.length > 0) throw new Error(`route assertion failed: ${routeErrors.join("; ")}`)
  if (options.baselineAssert !== false) {
    const errors = assertBaselineConfig(planForCheck, options.arm, options.task)
    if (errors.length > 0) throw new Error(`baseline assertion failed: ${errors.join("; ")}`)
  }
  return planForCheck
}

export interface BaselineConstants {
  schema_version: string
  phase: string
  folder: { profile: string; settingsFile: null; expected: Record<string, unknown> }
  folder_frozen: { profile: string; settingsFile: null; expected: Record<string, unknown> }
  bili: {
    foldStartRatio: number | null
    compress: Record<string, unknown>
    per_task: Record<string, { window_tokens: number; compress: Record<string, unknown> }>
  }
  control: Record<string, never>
}

let baselineCache: BaselineConstants | null = null

export function loadBaselineConstants(): BaselineConstants {
  if (baselineCache) return baselineCache
  const path = resolve(dirname(new URL(import.meta.url).pathname), "../baseline.json")
  baselineCache = JSON.parse(readFileSync(path, "utf8")) as BaselineConstants
  return baselineCache
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`
  if (value !== null && typeof value === "object") {
    const rec = value as Record<string, unknown>
    return `{${Object.keys(rec).sort().map((k) => `${JSON.stringify(k)}:${canonical(rec[k])}`).join(",")}}`
  }
  return JSON.stringify(value)
}

function readShippedFolderProfile(pluginPath: string, expected: Record<string, unknown>, profileFileName: string): { constants: Record<string, unknown>; source: string } {
  const pluginRoot = dirname(resolve(pluginPath))
  const candidates = [
    join(pluginRoot, "project/profiles", profileFileName),
    join(pluginRoot, "../project/profiles", profileFileName),
    join(process.cwd(), "project/profiles", profileFileName),
  ]
  for (const candidate of candidates) {
    if (!existsSync(candidate)) continue
    try {
      const parsed = asRecord(JSON.parse(readFileSync(candidate, "utf8")))
      const constants: Record<string, unknown> = {}
      for (const key of Object.keys(expected)) constants[key] = parsed[key]
      return { constants, source: candidate }
    } catch {
      // try next candidate
    }
  }
  return { constants: { ...expected }, source: "baseline-expected (shipped profile file not located)" }
}

export function effectiveBiliCompress(task: Pick<TaskDef, "id" | "window_tokens">): Record<string, unknown> {
  const baseline = loadBaselineConstants()
  const entry = baseline.bili.per_task?.[task.id]
  if (!entry) throw new Error(`baseline assertion failed: bili per_task baseline missing task ${task.id}`)
  if (entry.window_tokens !== task.window_tokens) {
    throw new Error(`baseline assertion failed: task ${task.id} window_tokens ${task.window_tokens} differs from baseline entry ${entry.window_tokens}`)
  }
  if (baseline.bili.foldStartRatio !== null) {
    const expectedStart = Math.round(task.window_tokens * baseline.bili.foldStartRatio)
    const actualStart = entry.compress.foldStartTokens
    if (actualStart !== expectedStart) {
      throw new Error(`baseline assertion failed: bili foldStartTokens ${String(actualStart)} for ${task.id} differs from window-proportional ${expectedStart}`)
    }
  }
  return { ...entry.compress }
}

// Phase 4 item 12 (f28-p4-config): the bili comparison is pinned. The recipe
// recorded beside the folder recipe in meta `arm_constants.bili` and in the
// comparison manifest is this pin + the model variant used for every agent +
// the per-task compress entry (incl. promptPack). Two different caps ride
// along and must not be conflated: `outputLimit` is the OpenCode foreground
// model's output cap (8000), while the bili summariser cap is
// `foldSummaryTokens` — null here, meaning the bili code default (2000)
// applies; this layer sets no bili summary cap of its own.
export const BILI_PIN = "9c4e7d4b4e6df7272387fee4f18ad6fac55d2c8b"
export const BILI_VERSION = "0.1.219"
export const BILI_VARIANT = "medium"

export function biliRecipe(task: Pick<TaskDef, "id" | "window_tokens">, outputLimit: number): Record<string, unknown> {
  const compress = effectiveBiliCompress(task)
  return {
    ...compress,
    pin: BILI_PIN,
    version: BILI_VERSION,
    compressMode: Object.keys(compress).length === 0 ? "upstream-defaults" : "custom",
    variant: BILI_VARIANT,
    foldSummaryTokens: null,
    outputLimit,
  }
}

function assertRouteConfig(plan: CleanEnvPlan, options: BuildEnvOptions): string[] {
  const errors: string[] = []
  const cfg = asRecord(plan.config)
  if (cfg.model !== options.modelRoute) errors.push(`config.model ${String(cfg.model)} != route ${options.modelRoute}`)
  if (cfg.providers !== undefined) errors.push("config must use singular legacy provider definitions for OC 2.5.1, not providers")
  const providerMap = asRecord(cfg.provider)
  const entry = asRecord(providerMap[plan.route.provider])
  const modelEntry = asRecord(asRecord(entry.models)[plan.route.model])
  if (Object.keys(modelEntry).length === 0) errors.push(`provider.${plan.route.provider}.models.${plan.route.model} missing`)
  const limit = asRecord(modelEntry.limit)
  if (limit.context !== options.task.window_tokens) errors.push(`provider model context limit ${String(limit.context)} != task window_tokens ${options.task.window_tokens}`)
  if (limit.output !== options.manifest.model.output_limit) errors.push(`provider model output limit ${String(limit.output)} != manifest model.output_limit ${options.manifest.model.output_limit}`)
  if (plan.env.OPENCODE_EXPERIMENTAL_OUTPUT_TOKEN_MAX !== String(options.manifest.model.output_limit)) errors.push(`OPENCODE_EXPERIMENTAL_OUTPUT_TOKEN_MAX ${String(plan.env.OPENCODE_EXPERIMENTAL_OUTPUT_TOKEN_MAX)} != manifest output_limit ${options.manifest.model.output_limit}`)
  if (plan.route.context_limit !== options.task.window_tokens) errors.push(`route context_limit ${plan.route.context_limit} != ${options.task.window_tokens}`)
  if (plan.route.output_limit !== options.manifest.model.output_limit) errors.push(`route output_limit ${plan.route.output_limit} != ${options.manifest.model.output_limit}`)
  return errors
}

export function assertBaselineConfig(plan: CleanEnvPlan, arm: Arm, task?: Pick<TaskDef, "id" | "window_tokens">): string[] {
  const baseline = loadBaselineConstants()
  const errors: string[] = []
  if (arm === "folder" || arm === "folder-frozen") {
    const cfg = asRecord(plan.armConfig[arm])
    const folderBaseline = arm === "folder-frozen" ? baseline.folder_frozen : baseline.folder
    if (cfg.profile !== folderBaseline.profile) errors.push(`${arm} profile is ${String(cfg.profile)}, expected ${folderBaseline.profile}`)
    if (cfg.settingsFile !== null) errors.push(`folder settingsFile must be null in Phase 1 baseline, got ${String(cfg.settingsFile)}`)
    const actual = canonical(asRecord(cfg.effectiveConstants))
    const expected = canonical(folderBaseline.expected)
    if (actual !== expected) errors.push(`folder effective constants differ from pinned Phase 1 baseline: expected ${expected}, got ${actual}`)
  } else if (arm === "bili") {
    const cfg = asRecord(plan.armConfig.bili)
    const actual = canonical(asRecord(cfg.effectiveConstants))
    if (!task) {
      errors.push("bili baseline assertion requires task to select per-task effective constants")
    } else {
      let expectedObj: Record<string, unknown> | null = null
      try { expectedObj = effectiveBiliCompress(task) } catch (e) { errors.push(e instanceof Error ? e.message : String(e)) }
      if (expectedObj) {
        const expected = canonical(expectedObj)
        if (actual !== expected) errors.push(`bili compress settings differ from pinned Phase 1 per-task baseline: expected ${expected}, got ${actual}`)
      }
    }
  }
  return errors
}

function resolveArmPath(manifest: ManifestDoc, arm: Arm, field: "plugin_path" | "daemon_path"): string | null {
  const raw = manifest.arms[arm][field]
  if (!raw) return null
  const bases = [
    dirname(manifest.path ?? ""),
    resolve(dirname(manifest.path ?? ""), ".."),
    resolve(dirname(manifest.path ?? ""), "../.."),
  ]
  for (const b of bases) {
    const p = resolve(b, raw)
    if (existsSync(p)) return p
  }
  return resolve(bases[2]!, raw)
}

export function assertLivePreconditions(plan: CleanEnvPlan, options: {
  arm: Arm
  opencodeBin: string | null
  biliPlugin: string | null
  folderPlugin: string | null
  folderDaemon: string | null
  folderFrozenPlugin?: string | null
  folderFrozenDaemon?: string | null
}): string[] {
  const errors: string[] = []
  if (!options.opencodeBin || !existsSync(options.opencodeBin)) errors.push(`opencode binary not found: ${options.opencodeBin ?? "(unset)"}`)
  if (plan.credential.source !== "none" && !plan.credential.used) {
    errors.push(`live ${plan.route.provider} provider credential unavailable (${plan.credential.note}); refusing to start paid live run`)
  }
  if (options.arm === "folder") {
    if (!options.folderPlugin || !existsSync(options.folderPlugin)) errors.push(`folder plugin not found: ${options.folderPlugin ?? "(unset)"}`)
    if (!options.folderDaemon || !existsSync(options.folderDaemon)) errors.push(`folder daemon not found: ${options.folderDaemon ?? "(unset)"}`)
  }
  if (options.arm === "folder-frozen") {
    if (!options.folderFrozenPlugin || !existsSync(options.folderFrozenPlugin)) errors.push(`folder-frozen plugin not found: ${options.folderFrozenPlugin ?? "(unset)"}`)
    if (!options.folderFrozenDaemon || !existsSync(options.folderFrozenDaemon)) errors.push(`folder-frozen daemon not found: ${options.folderFrozenDaemon ?? "(unset)"}`)
  }
  if (options.arm === "bili") {
    if (!options.biliPlugin || !existsSync(options.biliPlugin)) errors.push(`bili plugin not found: ${options.biliPlugin ?? "(unset)"}`)
  }
  return errors
}
