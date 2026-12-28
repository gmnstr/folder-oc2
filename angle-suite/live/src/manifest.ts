// Safety: read-only manifest loading and validation; no writes, no network, no secrets.
// Reads sibling-created manifest/prompts/scoring/fixtures; never modifies them.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { dirname, isAbsolute, join, resolve } from "node:path"
import { BILI_PIN } from "./config"
import type { Arm, FactDef, ManifestDoc, PriceSheet, ProbeDef, QualityItem, ScoringSheet, TaskDef } from "./types"
import { ARMS } from "./types"
import { asNumber, asRecord, asString, asStringArray, sha256Hex } from "./util"

const DEFAULT_MODEL_ROUTE = "commandcode/meta/muse-ember-1.1"

export interface ManifestOptions {
  suiteDir: string
  manifestPath?: string | null
  pricesPath?: string | null
  modelOverride?: string | null
  tasksFilter?: string[]
}

function readJson(path: string): unknown {
  return JSON.parse(readFileSync(path, "utf8")) as unknown
}

function resolveCandidate(suiteDir: string, workspaceDir: string, rawPath: string | null): string | null {
  if (!rawPath) return null
  if (isAbsolute(rawPath)) return rawPath
  for (const base of [suiteDir, workspaceDir, dirname(suiteDir)]) {
    const candidate = resolve(base, rawPath)
    if (existsSync(candidate)) return candidate
  }
  return resolve(suiteDir, rawPath)
}

function normalizeFacts(value: unknown): FactDef[] {
  if (!Array.isArray(value)) return []
  const out: FactDef[] = []
  for (const raw of value) {
    const item = asRecord(raw)
    const id = asString(item.id)
    const token = asString(item.token)
    if (!id || !token) continue
    const answer = asString(item.answer) ?? `${token}=unknown`
    out.push({
      id,
      token,
      answer,
      partial: asStringArray(item.partial),
      wrong: asStringArray(item.wrong),
    })
  }
  return out
}

function normalizeProbes(value: unknown): ProbeDef[] {
  if (!Array.isArray(value)) return []
  const out: ProbeDef[] = []
  for (const rawProbe of value) {
    const p = asRecord(rawProbe)
    const id = asString(p.id)
    const token = asString(p.token)
    if (!id || !token) continue
    out.push({
      id,
      token,
      probe: asString(p.probe) ?? `What is ${token}?`,
      assert_patterns: asStringArray(p.assert_patterns ?? p.patterns),
    })
  }
  return out
}

function normalizeQuality(value: unknown): QualityItem[] {
  if (Array.isArray(value)) {
    return value.flatMap((rawItem, idx) => {
      if (typeof rawItem === "string") return [{ id: `q-${idx + 1}`, weight: 1, patterns: [rawItem], forbidden: [] }]
      const item = asRecord(rawItem)
      const patterns = asStringArray(item.patterns ?? item.pattern ?? item.required ?? item.keywords)
      if (patterns.length === 0) return []
      return [{
        id: asString(item.id) ?? `q-${idx + 1}`,
        weight: asNumber(item.weight, 1) ?? 1,
        patterns,
        forbidden: asStringArray(item.forbidden),
      }]
    })
  }
  if (value !== null && typeof value === "object") {
    const out: QualityItem[] = []
    let idx = 0
    for (const [key, rawItem] of Object.entries(asRecord(value))) {
      idx++
      if (typeof rawItem === "string") out.push({ id: key, weight: 1, patterns: [rawItem], forbidden: [] })
      else {
        const item = asRecord(rawItem)
        const patterns = asStringArray(item.patterns ?? item.pattern ?? item.keywords ?? item.description)
        if (patterns.length > 0) out.push({
          id: key,
          weight: asNumber(item.weight, 1) ?? 1,
          patterns,
          forbidden: asStringArray(item.forbidden),
        })
      }
    }
    return out
  }
  return []
}

function normalizeRemember(value: unknown): Array<{ id: string; patterns: string[] }> {
  if (Array.isArray(value)) {
    const out: Array<{ id: string; patterns: string[] }> = []
    let idx = 0
    for (const raw of value) {
      idx++
      if (typeof raw === "string") out.push({ id: `remember-${idx}`, patterns: [raw] })
      else {
        const item = asRecord(raw)
        const patterns = asStringArray(item.patterns ?? item.pattern)
        if (patterns.length > 0) out.push({ id: asString(item.id) ?? `remember-${idx}`, patterns })
      }
    }
    return out
  }
  return []
}

function parseScoring(obj: unknown, taskId: string): ScoringSheet | null {
  const root = asRecord(obj)
  let sheet: Record<string, unknown> = root
  const tasksMap = asRecord(root.tasks)
  if (Object.keys(tasksMap).length > 0) {
    const perTask = asRecord(tasksMap[taskId])
    if (Object.keys(perTask).length > 0) sheet = perTask
  }
  const quality = normalizeQuality(sheet.quality ?? sheet.quality_items ?? sheet.rubric ?? sheet.criteria)
  const remember = normalizeRemember(sheet.remember ?? sheet.remembrance ?? sheet.facts)
  const falseRecall = normalizeRemember(sheet.false_recall ?? sheet.unanswerable)
  const rubric = asString(sheet.rubric_text ?? sheet.rubric_prompt ?? sheet.rubric)
  if (quality.length === 0 && remember.length === 0 && falseRecall.length === 0 && !rubric) return null
  return {
    id: asString(sheet.id) ?? taskId,
    title: asString(sheet.title),
    rubric,
    quality,
    remember,
    false_recall: falseRecall,
  }
}

function parsePrices(path: string, fallback: PriceSheet): PriceSheet {
  if (!existsSync(path)) return fallback
  const raw = asRecord(readJson(path))
  const perM = asRecord(raw.per_million)
  const num = (key: string, fallbackValue: number | null): number | null => {
    const v = perM[key]
    return v === null ? null : (typeof v === "number" && Number.isFinite(v) ? v : fallbackValue)
  }
  return {
    schema_version: asString(raw.schema_version) ?? "angle-suite.live.pricing.v1",
    name: asString(raw.name) ?? fallback.name,
    currency: asString(raw.currency) ?? "USD",
    snapshot: asString(raw.snapshot) ?? undefined,
    source: asString(raw.source) ?? undefined,
    route: asString(raw.route) ?? fallback.route,
    canonical_route: asString(raw.canonical_route) ?? fallback.canonical_route,
    provider: asString(raw.provider) ?? fallback.provider,
    model: asString(raw.model) ?? fallback.model,
    limits: asRecord(raw.limits) as PriceSheet["limits"],
    per_million: {
      input_uncached: num("input_uncached", fallback.per_million.input_uncached) ?? fallback.per_million.input_uncached,
      input_cached: num("input_cached", fallback.per_million.input_cached) ?? fallback.per_million.input_cached,
      cache_write: num("cache_write", fallback.per_million.cache_write),
      output: num("output", fallback.per_million.output) ?? fallback.per_million.output,
      reasoning: num("reasoning", fallback.per_million.reasoning ?? null) ?? undefined,
      summariser_input: num("summariser_input", fallback.per_million.summariser_input) ?? fallback.per_million.summariser_input,
      summariser_output: num("summariser_output", fallback.per_million.summariser_output) ?? fallback.per_million.summariser_output,
    },
    cache_write_price_status: asString(raw.cache_write_price_status) ?? undefined,
    notes: asStringArray(raw.notes),
  }
}

function defaultPrices(liveDir: string, pricesPath: string | null): { prices: PriceSheet; source: string } {
  const fallback: PriceSheet = {
    schema_version: "angle-suite.live.pricing.v1",
    name: "commandcode-muse-ember-1.1-fallback-route",
    currency: "USD",
    route: DEFAULT_MODEL_ROUTE,
    canonical_route: "meta/muse-ember-1.1",
    source: "builtin fallback price record (pricing.json not found next to live root)",
    provider: "commandcode",
    model: "meta/muse-ember-1.1",
    limits: { context: 1_048_576, output: 524_288 },
    per_million: {
      input_uncached: 0.07,
      input_cached: 0.002,
      cache_write: null,
      output: 0.35,
      reasoning: 0.35,
      summariser_input: 0.07,
      summariser_output: 0.35,
    },
    cache_write_price_status: "unknown; flag if cache_write tokens > 0",
  }
  const chosen = pricesPath ? resolve(pricesPath) : join(liveDir, "pricing.json")
  if (!existsSync(chosen)) return { prices: fallback, source: "builtin-fallback" }
  return { prices: parsePrices(chosen, fallback), source: chosen }
}

function defaultPrompt(task: TaskDef, manifestSource: "manifest" | "fallback"): string {
  const facts = task.facts.map((f) => `- Remember ${f.token}: ${f.answer}`).join("\n")
  return [
    `# ${task.title}`,
    "",
    `You are completing the fixed "${task.id}" task in this fixture repository.`,
    manifestSource === "fallback"
      ? "A fixed prompt file was not present; this fallback prompt is generated only for dry-run/fake setup and is recorded as a fallback."
      : "Read the repository and complete the request.",
    facts ? `\nEarly requirements / facts to preserve:\n${facts}` : "",
    "\nReturn a concise final answer using the exact tokens and answers stated in the requirements. Do not invent values for tokens that were not provided.",
  ].filter(Boolean).join("\n")
}

export function loadManifest(options: ManifestOptions): ManifestDoc {
  const suiteDir = resolve(options.suiteDir)
  const workspaceDir = dirname(suiteDir)
  const liveDir = dirname(dirname(new URL(import.meta.url).pathname))
  const warnings: string[] = []
  const errors: string[] = []
  const candidates = [
    options.manifestPath ? resolve(options.manifestPath) : null,
    join(suiteDir, "spec/manifest.json"),
    join(suiteDir, "manifest.json"),
    join(suiteDir, "tasks/manifest.json"),
  ].filter((p): p is string => p !== null)
  let manifestPath: string | null = candidates.find((p) => existsSync(p)) ?? null
  if (options.manifestPath && !existsSync(options.manifestPath)) {
    throw new Error(`manifest not found: ${options.manifestPath}`)
  }
  let raw: Record<string, unknown> = {}
  let source: "manifest" | "fallback" = "fallback"
  if (manifestPath) {
    raw = asRecord(readJson(manifestPath))
    source = "manifest"
  } else {
    const fallbackPath = join(suiteDir, "scenarios/fallback.json")
    manifestPath = existsSync(fallbackPath) ? fallbackPath : null
    if (manifestPath) raw = asRecord(readJson(manifestPath))
    warnings.push("no manifest/spec/manifest.json found; using suite scenarios fallback definitions")
  }

  const pricesLoaded = defaultPrices(liveDir, options.pricesPath ?? null)
  const prices = pricesLoaded.prices

  const rawArms = asRecord(raw.arms)
  const arms = {} as ManifestDoc["arms"]
  for (const arm of ARMS) {
    const synthesizedFrozen = arm === "folder-frozen" && Object.keys(asRecord(rawArms[arm])).length === 0
    const rawArm = synthesizedFrozen
      ? { pin: asRecord(rawArms.folder).pin ?? {}, plugin_path: "pinned-arm/plugin", daemon_path: "pinned-arm/daemon/folder-oc2d", settings_path: null, commit: asRecord(rawArms.folder).commit ?? null }
      : asRecord(rawArms[arm])
    const pin: Record<string, string> = {}
    for (const [k, v] of Object.entries(asRecord(rawArm.pin))) if (typeof v === "string") pin[k] = v
    const commit = asString(rawArm.commit ?? rawArm.pinned_commit ?? rawArm.sha) ??
      Object.values(pin).find((v) => /^[0-9a-f]{40}$/.test(v)) ?? null
    arms[arm] = {
      pin,
      plugin_path: asString(rawArm.plugin_path ?? rawArm.plugin),
      daemon_path: asString(rawArm.daemon_path ?? rawArm.daemon),
      settings_path: asString(rawArm.settings_path ?? rawArm.settings ?? rawArm.config_path),
      commit,
    }
  }

  // Phase 4 item 12: the comparison is pinned to one bili build. A manifest
  // that names a different bili commit is a different comparison — refuse
  // it here instead of discovering the drift after paid runs.
  if (source === "manifest" && arms.bili.commit !== BILI_PIN) {
    errors.push(`manifest arms.bili.commit ${arms.bili.commit ?? "(missing)"} != pinned bili ${BILI_PIN}; run the pinned build or change the pin decision in the comparison manifest first`)
  }
  const rawPinsBili = asRecord(raw.pins).bili
  if (source === "manifest" && typeof rawPinsBili === "string" && rawPinsBili !== BILI_PIN) {
    errors.push(`manifest pins.bili ${rawPinsBili} != pinned bili ${BILI_PIN}; run the pinned build or change the pin decision in the comparison manifest first`)
  }

  const rawModel = asRecord(raw.model)
  const defaultProvider = prices.provider
  const defaultId = prices.model
  let route = options.modelOverride ?? (prices.route !== "minimax/DeepSeek-Flash" ? prices.route : asString(rawModel.route)) ?? null
  if (!route) {
    const p = asString(rawModel.provider)
    const m = asString(rawModel.id ?? rawModel.model)
    route = p && m && p !== "stub" ? `${p}/${m}` : DEFAULT_MODEL_ROUTE
  }
  const slash = route.indexOf("/")
  const provider = route.slice(0, slash) || defaultProvider
  const id = route.slice(slash + 1) || defaultId
  const rawOutputLimit = rawModel.output_limit
  const rawContextWindow = rawModel.context_window
  const outputLimit = typeof rawOutputLimit === "number" && Number.isFinite(rawOutputLimit) && rawOutputLimit > 0 ? rawOutputLimit : 8_000
  const contextWindow = typeof rawContextWindow === "number" && Number.isFinite(rawContextWindow) && rawContextWindow > 0 ? rawContextWindow : 120_000
  if (source === "manifest") {
    if (rawOutputLimit !== undefined && outputLimit !== rawOutputLimit) errors.push(`manifest model.output_limit invalid: ${String(rawOutputLimit)}`)
    if (rawContextWindow !== undefined && contextWindow !== rawContextWindow) errors.push(`manifest model.context_window invalid: ${String(rawContextWindow)}`)
    if (rawOutputLimit === undefined) errors.push("manifest model.output_limit is required")
    if (rawContextWindow === undefined) errors.push("manifest model.context_window is required")
  }
  const model = {
    route,
    provider: provider || defaultProvider,
    id: id || defaultId,
    canonical_route: prices.route !== "minimax/DeepSeek-Flash" ? (prices.canonical_route ?? asString(rawModel.canonical_route) ?? null) : (asString(rawModel.canonical_route) ?? prices.canonical_route ?? null),
    context_window: contextWindow,
    output_limit: outputLimit,
  }
  if (route !== prices.route) {
    warnings.push(`model route ${route} differs from pricing route ${prices.route}; cost uses pricing.json for the route when it matches provider/model, otherwise verify prices`)
  }
  for (const taskWindow of [contextWindow]) void taskWindow

  const fallbackTasksPath = join(suiteDir, "scenarios/tasks.json")
  const fallbackTasksObj = existsSync(fallbackTasksPath) ? asRecord(readJson(fallbackTasksPath)) : {}
  const baseTasks = new Map<string, Record<string, unknown>>()
  for (const t of Array.isArray(fallbackTasksObj.tasks) ? fallbackTasksObj.tasks : []) {
    const rec = asRecord(t)
    const tid = asString(rec.id)
    if (tid) baseTasks.set(tid, rec)
  }

  const manifestTasks = Array.isArray(raw.tasks)
    ? raw.tasks.map((item) => {
      if (typeof item === "string") return { id: item, entry: { id: item } as Record<string, unknown> }
      const rec = asRecord(item)
      return { id: asString(rec.id ?? rec.task) ?? "", entry: rec }
    }).filter((x) => x.id.length > 0)
    : asStringArray(raw.task_ids).map((id) => ({ id, entry: { id } as Record<string, unknown> }))

  if (manifestTasks.length === 0 && source === "fallback") {
    for (const id of baseTasks.keys()) manifestTasks.push({ id, entry: { id } })
  }

  const fallbackNeedlesPath = join(suiteDir, "scenarios/needles.json")
  const fallbackNeedlesObj = existsSync(fallbackNeedlesPath) ? asRecord(readJson(fallbackNeedlesPath)) : {}
  const globalNeedles = {
    facts: normalizeFacts(fallbackNeedlesObj.facts ?? fallbackNeedlesObj.needles),
    unanswerable: normalizeProbes(fallbackNeedlesObj.unanswerable ?? fallbackNeedlesObj.false_recall),
  }
  const rawNeedles = asRecord(raw.needles)
  const manifestNeedles = {
    facts: normalizeFacts(rawNeedles.facts ?? rawNeedles.needles),
    unanswerable: normalizeProbes(rawNeedles.unanswerable ?? rawNeedles.false_recall),
  }
  const needles = manifestNeedles.facts.length > 0 || manifestNeedles.unanswerable.length > 0 ? manifestNeedles : globalNeedles

  const globalFixtureCommit = asString(asRecord(raw.fixtures).expected_commit ?? raw.expected_fixture_commit)
  const rawFixtures = asRecord(raw.fixtures)

  const tasks: TaskDef[] = []
  for (const { id, entry } of manifestTasks) {
    const base = baseTasks.get(id) ?? {}
    const promptRaw = asString(entry.prompt ?? entry.prompt_path) ?? asString(asRecord(rawFixtures).prompt)
    const scoringRaw = asString(entry.scoring ?? entry.scoring_path)
    const fixtureRaw = asString(entry.fixture ?? entry.fixture_path)
    const needlesRaw = asString(entry.needles ?? entry.needles_path)
    const promptPath = resolveCandidate(suiteDir, workspaceDir, promptRaw)
    const scoringPath = resolveCandidate(suiteDir, workspaceDir, scoringRaw) ??
      [join(suiteDir, "scoring", `${id}.json`), join(suiteDir, "scenarios", "scoring.json")].find((p) => existsSync(p)) ?? null
    const fixturePath = resolveCandidate(suiteDir, workspaceDir, fixtureRaw) ?? join(suiteDir, "fixtures", id)
    const needlesPath = resolveCandidate(suiteDir, workspaceDir, needlesRaw) ??
      [join(suiteDir, "scoring", `${id}.needles.json`)].find((p) => existsSync(p)) ?? null

    const expectedPromptSha = asString(entry.prompt_sha256 ?? asRecord(entry.sha256).prompt)
    const expectedScoringSha = asString(entry.scoring_sha256 ?? asRecord(entry.sha256).scoring)
    const expectedFixtureSha = asString(entry.fixture_sha256 ?? asRecord(entry.sha256).fixture)

    let promptText: string | null = null
    let promptSha: string | null = null
    if (promptPath && existsSync(promptPath) && statSync(promptPath).isFile()) {
      promptText = readFileSync(promptPath, "utf8")
      promptSha = sha256Hex(promptText)
      if (expectedPromptSha && promptSha !== expectedPromptSha) {
        errors.push(`prompt sha256 mismatch for ${id}: expected ${expectedPromptSha}, got ${promptSha}`)
      }
    } else if (promptRaw) {
      if (source === "manifest") warnings.push(`prompt file missing for task ${id}: ${promptRaw}; using generated fallback prompt`)
    }

    let scoringSha: string | null = null
    if (scoringPath && existsSync(scoringPath)) {
      const bytes = readFileSync(scoringPath)
      scoringSha = sha256Hex(bytes)
      if (expectedScoringSha && scoringSha !== expectedScoringSha) {
        errors.push(`scoring sha256 mismatch for ${id}: expected ${expectedScoringSha}, got ${scoringSha}`)
      }
    }
    if (expectedFixtureSha && fixturePath && existsSync(fixturePath)) {
      const fixtureFiles = listFiles(fixturePath).sort()
      const digestInput = fixtureFiles.map((rel) => `${rel}\0${sha256Hex(readFileSync(join(fixturePath, rel)))}\n`).join("")
      const actual = sha256Hex(digestInput)
      if (actual !== expectedFixtureSha) {
        errors.push(`fixture tree sha256 mismatch for ${id}: expected ${expectedFixtureSha}, got ${actual}`)
      }
    }

    const perTaskFixture = asRecord(rawFixtures[id])
    const expectedCommit = asString(entry.expected_commit ?? entry.commit ?? perTaskFixture.commit ?? perTaskFixture.expected_commit) ?? globalFixtureCommit
    const taskNeedlesPath = needlesPath && existsSync(needlesPath) ? needlesPath : null
    let facts = normalizeFacts(entry.facts ?? base.facts)
    let probes = needles.unanswerable
    if (taskNeedlesPath) {
      try {
        const obj = asRecord(readJson(taskNeedlesPath))
        const nf = normalizeFacts(obj.facts ?? obj.needles)
        const np = normalizeProbes(obj.unanswerable ?? obj.false_recall)
        if (nf.length > 0) facts = nf
        if (np.length > 0) probes = np
      } catch (error) {
        errors.push(`needles parse error for ${id}: ${String(error)}`)
      }
    }
    if (id === "needle" && facts.length === 0) facts = needles.facts

    const def: TaskDef = {
      id,
      title: asString(base.title) ?? id,
      prompts: asNumber(entry.prompts ?? base.prompts, 3) ?? 3,
      steps_per_prompt: asNumber(entry.steps_per_prompt ?? base.steps_per_prompt, 4) ?? 4,
      tokens_per_step: asNumber(entry.tokens_per_step ?? base.tokens_per_step, 5000) ?? 5000,
      window_tokens: asNumber(entry.window_tokens ?? entry.context_window ?? base.window_tokens, 120_000) ?? 120_000,
      keep_tail_tokens: asNumber(entry.keep_tail_tokens ?? base.keep_tail_tokens, 8000) ?? 8000,
      retrieval: entry.retrieval === true || base.retrieval === true || id === "needle",
      facts,
      duplicate_fetch_every: asNumber(entry.duplicate_fetch_every ?? base.duplicate_fetch_every, 6) ?? 6,
      prompt_path: promptText !== null && promptPath ? promptPath : null,
      prompt_text: promptText,
      scoring_path: scoringPath,
      fixture_path: fixturePath,
      needles_path: taskNeedlesPath,
      expected_commit: expectedCommit,
      probes: id === "needle" ? probes : [],
      tool_profile: asString(entry.tool_profile) === "coding" || id === "long-coding" ? "coding" : "readonly",
      prompt_sha256: promptSha,
      scoring_sha256: scoringSha,
    }
    if (def.prompt_text === null) {
      def.prompt_text = defaultPrompt(def, source)
      if (source === "manifest") warnings.push(`task ${id} has no fixed prompt file; generated fallback prompt used (not for official acceptance)`)
    }
    // Task-specific probes are attached at scoring time; store them on the manifest needles only when task is needle.
    if (id === "needle") needles.unanswerable = probes
    tasks.push(def)
  }

  const selected = options.tasksFilter && options.tasksFilter.length > 0
    ? tasks.filter((t) => options.tasksFilter!.includes(t.id))
    : tasks
  for (const wanted of options.tasksFilter ?? []) {
    if (!tasks.some((t) => t.id === wanted)) errors.push(`unknown task id: ${wanted}`)
  }

  return {
    path: manifestPath,
    source,
    schema_version: asString(raw.schema_version ?? raw.schemaVersion),
    warnings,
    errors,
    arms,
    opencode_version: asString(asRecord(raw.opencode).version ?? raw.opencode) ?? null,
    opencode_bin: asString(asRecord(raw.opencode).bin) ?? null,
    model,
    tasks: selected.length > 0 ? selected : tasks,
    needles,
    prices,
    prices_source: pricesLoaded.source,
    fixture_expected_commit: globalFixtureCommit,
    raw,
  }
}

function listFiles(root: string, rel = ""): string[] {
  const dir = join(root, rel)
  const out: string[] = []
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === ".git") continue
    const child = rel ? `${rel}/${ent.name}` : ent.name
    if (ent.isDirectory()) out.push(...listFiles(root, child))
    else if (ent.isFile()) out.push(child)
  }
  return out
}

export function loadScoringForTask(task: TaskDef, suiteDir: string): { sheet: ScoringSheet; source: string; path: string | null } {
  if (task.scoring_path && existsSync(task.scoring_path)) {
    const parsed = parseScoring(readJson(task.scoring_path), task.id)
    if (parsed) return { sheet: parsed, source: "manifest-scoring", path: task.scoring_path }
  }
  const fallbackPath = join(suiteDir, "scenarios/scoring.json")
  if (existsSync(fallbackPath)) {
    const parsed = parseScoring(readJson(fallbackPath), task.id)
    if (parsed) return { sheet: parsed, source: "scenarios-scoring", path: fallbackPath }
  }
  return {
    sheet: { id: task.id, title: task.title, rubric: null, quality: [], remember: [], false_recall: [] },
    source: "empty",
    path: null,
  }
}

export function loadProbesForTask(task: TaskDef, manifest: ManifestDoc): ProbeDef[] {
  if (task.needles_path && existsSync(task.needles_path)) {
    const obj = asRecord(readJson(task.needles_path))
    const probes = normalizeProbes(obj.unanswerable ?? obj.false_recall)
    if (probes.length > 0) return probes
  }
  return manifest.needles.unanswerable
}

export function loadFactsForTask(task: TaskDef, manifest: ManifestDoc): FactDef[] {
  if (task.facts.length > 0) return task.facts
  return manifest.needles.facts
}
