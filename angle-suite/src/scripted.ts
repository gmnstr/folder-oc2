// Scripted-mode driver: clean HOME/XDG, local stub provider, actual pinned
// OpenCode binary and (when supplied) actual pinned arm plugin/daemon.
// No provider network or paid calls. Missing binaries produce explicit
// unavailable/blocked RawRun evidence with a reason.
// Safety: writes only into the caller-supplied run directory; spawns local
// processes with a clean environment; never prints secrets or auth headers.

import { appendFileSync, chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync, readFileSync } from "node:fs"
import { createServer } from "node:http"
import { dirname, join } from "node:path"
import { spawn, spawnSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import {
  armBlockedReason,
  cleanEnvLayout,
  cleanEnvVars,
  effectiveConstantsForTask,
  generateArmConfig,
  type DiscoveryResult,
} from "./arms"
import { diffNormalizedBodies, normalizeRequestBodyJson } from "./cache"
import { buildDeterministicAnswer } from "./grader"
import type { SuiteConfig, TaskDef } from "./manifest"
import { startStubProvider, toolPluginSource, type StubResponseRecord } from "./stub"
import { assertInsideScratchRoot, DEFAULT_SCRATCH_ROOT, isStrictlyInside, validateScratchRoot } from "./scratch"
import { canonicalJson, countTokens, seededTextForTokens, sha256Hex } from "./tokenizer"
import type { Arm, EstimatorSample, FoldRec, ManagerEventRec, RawRun, RequestRec, ToolCallRec } from "./types"

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

/** Ports the pinned bili plugin binds for its detached proxy. */
export const BILI_PORTS = [18787, 18431, 18432] as const

/** Listening pids on the bili proxy ports, or null when no probe tool exists. */
export function proxyPortPids(): number[] | null {
  const ss = spawnSync("ss", ["-ltnpH"], { timeout: 3000 })
  if (!ss.error && ss.status === 0) {
    const text = String(ss.stdout ?? "")
    const pids: number[] = []
    for (const line of text.split("\n")) {
      if (!BILI_PORTS.some((p) => line.includes(`:${p} `) || line.includes(`:${p}\t`))) continue
      for (const m of line.matchAll(/pid=(\d+)/g)) {
        const pid = Number(m[1])
        if (pid > 0 && !pids.includes(pid)) pids.push(pid)
      }
    }
    return pids
  }
  const lsof = spawnSync("lsof", ["-ti", "-sTCP:LISTEN", ...BILI_PORTS.flatMap((p) => ["-iTCP:" + p])], { timeout: 3000 })
  if (!lsof.error && lsof.status === 0) {
    const pids: number[] = []
    for (const tok of String(lsof.stdout ?? "").split(/\s+/)) {
      const pid = Number(tok)
      if (pid > 0 && !pids.includes(pid)) pids.push(pid)
    }
    return pids
  }
  return null
}

/** PIDs of running bili detached proxies matching the pinned command line. */
export function biliProxyProcessPids(): number[] {
  const ps = spawnSync("ps", ["-eo", "pid=,args="], { timeout: 3000 })
  if (ps.error || ps.status !== 0) return []
  const pids: number[] = []
  for (const line of String(ps.stdout ?? "").split("\n")) {
    const m = /^\s*(\d+)\s+(.*)$/.exec(line)
    if (!m) continue
    const cmd = m[2]
    if (/(?:^|\/)bili\/dist\/index\.js\s+start/.test(cmd) || /opencode-native\.js/.test(cmd) && /start/.test(cmd)) {
      const pid = Number(m[1])
      if (pid > 0 && pid !== process.pid) pids.push(pid)
    }
  }
  return pids
}

function killPids(pids: number[]): void {
  for (const pid of pids) {
    try { process.kill(pid, "SIGTERM") } catch { /* already gone */ }
  }
  // Give detached proxies a moment, then force any survivors.
  spawnSync("sh", ["-c", pids.length ? `sleep 0.3; kill -9 ${pids.join(" ")} 2>/dev/null || true` : "true"], { timeout: 3000 })
}

export interface ScriptedOptions {
  arm: Arm
  task: TaskDef
  config: SuiteConfig
  mode: "scripted" | "replay"
  seed: string
  runDir: string
  scratchRoot?: string
  found: DiscoveryResult
  timeoutMs?: number
  summaryMs?: number
  stepMs?: number
}

function randomPort(): Promise<number> {
  return new Promise((resolvePort) => {
    const server = createServer()
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address()
      const port = typeof addr === "object" && addr !== null ? addr.port : 0
      server.close(() => resolvePort(port))
    })
  })
}

function basicAuth(password: string): string {
  return "Basic " + Buffer.from(`opencode:${password}`, "utf8").toString("base64")
}

function makeUnavailable(o: ScriptedOptions, reason: string): RawRun {
  return {
    schema_version: "angle-suite.raw.v1",
    arm: o.arm,
    task: o.task.id,
    mode: "scripted",
    source: "unavailable",
    status: "unavailable",
    reason,
    seed: o.seed,
    requests: [],
    folds: [],
    toolCalls: [],
    managerEvents: [],
    estimatorSamples: [],
    finalOutput: "",
    errors: [reason],
    env: { tokenizer: "offline-char4-v1", discovery: o.found },
  }
}

function toRequestRecs(records: StubResponseRecord[], requestsDir: string): RequestRec[] {
  const out: RequestRec[] = []
  let prevNormalized: string | null = null
  for (const rec of records) {
    const diff = diffNormalizedBodies(prevNormalized, rec.normalizedBody)
    const bodySha = sha256Hex(rec.rawBody)
    const tags = [...new Set(rec.rows.map((r) => r.summaryTag).filter((x): x is string => x !== null))]
    const toolUse = lastToolUse(rec.body)
    const body = rec.body as Record<string, any>
    const messages = Array.isArray(body?.messages) ? body.messages : []
    const lastMsg = messages.at(-1)
    let toolResult: RequestRec["toolResult"] = null
    if (lastMsg?.role === "user" && Array.isArray(lastMsg.content)) {
      const tr = lastMsg.content.find((p: any) => p?.type === "tool_result")
      if (tr) {
        const text = typeof tr.content === "string"
          ? tr.content
          : Array.isArray(tr.content) ? tr.content.map((p: any) => String(p?.text ?? "")).join("") : ""
        toolResult = {
          tokens: countTokens(text),
          sha: sha256Hex(text),
          error: tr.is_error === true,
          replacedByFoldReceipt: text.startsWith("[Compressed "),
        }
      }
    }
    out.push({
      seq: rec.seq,
      kind: rec.kind,
      prompt: rec.prompt,
      durationMs: rec.finishedAt === null ? null : rec.finishedAt - rec.startedAt,
      systemTokens: rec.systemTokens,
      toolsTokens: rec.toolsTokens,
      messagesTokens: rec.messagesTokens,
      totalTokens: rec.totalTokens,
      bodyBytes: Buffer.byteLength(rec.rawBody, "utf8"),
      bodySha256: bodySha,
      normalizedBodyBytes: rec.bodyBytes,
      rows: rec.rows,
      tags,
      summaryTag: rec.tag,
      toolNames: rec.toolNames,
      toolCallId: toolUse ? String(toolUse.id ?? "") : null,
      toolResult,
      usage: {
        inputTokens: rec.totalTokens,
        outputTokens: rec.outputTokens,
        cacheReadTokens: null,
        cacheCreationTokens: null,
        summariser: rec.kind === "summary",
      },
      managerEstimateTokens: null,
      cacheChanged: prevNormalized === null ? null : {
        changedBytes: diff.changedBytes,
        stablePrefixBytes: diff.stablePrefixBytes,
        prevBytes: diff.prevBytes,
        stableRatio: diff.stableRatio,
      },
      rawBodyPath: join(requestsDir, `${rec.seq}.json`),
    })
    prevNormalized = rec.normalizedBody
  }
  return out
}

function lastToolUse(body: any): { id?: string; name?: string } | null {
  const messages = Array.isArray(body?.messages) ? body.messages : []
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i]
    if (m?.role === "assistant" && Array.isArray(m.content)) {
      const tu = m.content.find((p: any) => p?.type === "tool_use")
      if (tu) return tu
    }
  }
  return null
}

function readManagerEvents(arm: Arm, stateDir: string): { events: ManagerEventRec[]; estimates: EstimatorSample[] } {
  const events: ManagerEventRec[] = []
  const estimates: EstimatorSample[] = []
  if (arm === "folder") {
    const path = join(stateDir, "plugin-events.jsonl")
    if (!existsSync(path)) return { events, estimates }
    const lines = readFileSync(path, "utf8").split("\n").filter(Boolean)
    let seq = 0
    for (const line of lines) {
      try {
        const obj = JSON.parse(line) as Record<string, any>
        const detail = obj.detail !== null && typeof obj.detail === "object" ? obj.detail as Record<string, unknown> : {}
        events.push({
          seq: ++seq,
          tMs: null,
          kind: String(obj.kind ?? "event"),
          arm,
          detail,
          tokens: typeof detail.answerTokens === "number" ? detail.answerTokens : null,
          raw: line,
        })
        if (obj.kind === "notice" && detail.kind === "fold" && typeof detail.before === "number" && typeof detail.after === "number") {
          estimates.push({
            kind: "fold_notice",
            estimateTokens: detail.before - detail.after,
            tokenizerTokens: detail.before - detail.after,
            requestSeq: null,
            foldSeq: null,
          })
        }
      } catch {
        // skip malformed log line
      }
    }
    return { events, estimates }
  }
  if (arm === "bili") {
    const path = join(stateDir, "billion-context", "bili.log")
    if (!existsSync(path)) return { events, estimates }
    const lines = readFileSync(path, "utf8").split("\n").filter(Boolean)
    let seq = 0
    for (const line of lines) {
      const detail: Record<string, unknown> = {}
      const trigger = /\[fold-hook\].* trigger=(\S+) (?:.*?)range=(\S+) submit=started/.exec(line)
      if (trigger) {
        detail.trigger = trigger[1]
        detail.range = trigger[2]
      }
      const saved = /Saved tokens .*?: (\d+) tok of folded message text → (\d+) tok of stored summary/.exec(line)
      if (saved) {
        detail.folded_tokens = Number(saved[1])
        detail.summary_tokens = Number(saved[2])
        estimates.push({
          kind: "saved",
          estimateTokens: Number(saved[1]),
          tokenizerTokens: Number(saved[1]),
          requestSeq: null,
          foldSeq: null,
        })
      }
      events.push({ seq: ++seq, tMs: null, kind: trigger ? "fold_hook" : saved ? "saved" : "log", arm, detail, tokens: saved ? Number(saved[2]) : null, raw: line })
    }
  }
  return { events, estimates }
}

interface CanonicalFixture {
  repoDir: string
  payloadPath: string
  payloadTokens: number
  payloadBytes: number
  payloadSha256: string
  commit: string
  expectedCommit: string | null
  commitMatch: boolean | null
  files: number
  builder: string
}

function fixtureFileList(root: string, prefix = ""): string[] {
  const out: string[] = []
  const entries = readdirSync(root, { withFileTypes: true })
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  for (const entry of entries) {
    if (entry.name === ".git") continue
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.isDirectory()) out.push(...fixtureFileList(join(root, entry.name), rel))
    else if (entry.isFile()) out.push(rel)
  }
  return out
}

interface FixtureSourceConfig {
  task: string
  commitMessage: string
  authorName: string
  authorEmail: string
  authorDate: string
  staged?: boolean
  stagedDescription?: string
}

export interface MaterializedFixture {
  commit: string
  repo_files: number
  staged_files: number
  staged_description: string | null
  materializer: string
}

function toText(value: string | Uint8Array): string {
  return typeof value === "string" ? value : Buffer.from(value).toString("utf8")
}

function fullProcessEnv(): Record<string, string> {
  const env: Record<string, string> = {}
  for (const [key, value] of Object.entries(process.env)) {
    if (typeof value === "string") env[key] = value
  }
  return env
}

function fixtureSourceFileList(root: string, rel = ""): string[] {
  const dir = rel ? join(root, rel) : root
  const out: string[] = []
  const entries = readdirSync(dir, { withFileTypes: true })
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  for (const entry of entries) {
    if (entry.name === ".git") throw new Error(`fixture source must not contain nested .git: ${join(dir, entry.name)}`)
    const childRel = rel ? `${rel}/${entry.name}` : entry.name
    if (entry.isDirectory()) out.push(...fixtureSourceFileList(root, childRel))
    else if (entry.isFile()) out.push(childRel)
    else throw new Error(`unsupported fixture entry (not a regular file or directory): ${join(dir, entry.name)}`)
  }
  return out
}

function copyFixtureFile(sourceRoot: string, destRoot: string, rel: string): void {
  const src = join(sourceRoot, rel)
  const dest = join(destRoot, rel)
  mkdirSync(dirname(dest), { recursive: true })
  copyFileSync(src, dest)
  const mode = statSync(src).mode & 0o111 ? 0o755 : 0o644
  chmodSync(dest, mode)
}

function runFixtureGit(cwd: string | null, args: string[], env: Record<string, string>, label: string): string {
  const result = spawnSync("git", args, { ...(cwd ? { cwd } : {}), env, timeout: 120000 })
  if (result.error) throw new Error(`git ${label} error: ${result.error.message}`)
  if (result.status !== 0) {
    const detail = (toText(result.stderr) || toText(result.stdout)).slice(-500)
    throw new Error(`git ${label} failed (exit ${result.status}): ${detail}`)
  }
  return toText(result.stdout).trim()
}

/**
 * Materialize a canonical fixture directly from the fixture source directories
 * when the configured scratch root is outside the out-of-scope builder's fixed
 * /tmp/work guard. Uses exactly the builder's repo/staged copy and deterministic
 * git commit semantics; the caller verifies the resulting commit against the
 * manifest pin (fail-closed).
 */
export function materializeFixtureFromSource(fixturesRoot: string, taskId: string, repoDir: string): MaterializedFixture {
  if (!taskId || taskId.includes("/") || taskId.includes("\\") || taskId.includes("..")) {
    throw new Error("invalid fixture task id")
  }
  const configPath = join(fixturesRoot, taskId, "fixture.json")
  if (!existsSync(configPath)) throw new Error(`missing fixture config: ${configPath}`)
  let raw: Partial<FixtureSourceConfig>
  try {
    raw = JSON.parse(readFileSync(configPath, "utf8")) as Partial<FixtureSourceConfig>
  } catch {
    throw new Error(`fixture config is not valid JSON: ${configPath}`)
  }
  if (!raw.task || raw.task !== taskId) throw new Error(`fixture.json task mismatch for ${taskId}`)
  if (!raw.commitMessage || !raw.authorName || !raw.authorEmail || !raw.authorDate) {
    throw new Error(`fixture.json missing commit metadata for ${taskId}`)
  }
  const config = raw as FixtureSourceConfig
  const sourceRoot = join(fixturesRoot, config.task, "repo")
  if (!existsSync(sourceRoot)) throw new Error(`missing fixture repo source: ${sourceRoot}`)
  const repoFiles = fixtureSourceFileList(sourceRoot)
  if (repoFiles.length === 0) throw new Error(`fixture repo source is empty: ${sourceRoot}`)
  const stagedRoot = join(fixturesRoot, config.task, "staged")
  const hasStagedDir = existsSync(stagedRoot)
  const stagedFiles = hasStagedDir ? fixtureSourceFileList(stagedRoot) : []
  if (config.staged && stagedFiles.length === 0) {
    throw new Error(`fixture ${config.task} declares staged change but staged/ is empty`)
  }
  if (existsSync(repoDir)) throw new Error(`refusing to reuse existing path; start a fresh directory: ${repoDir}`)
  mkdirSync(repoDir, { recursive: true })
  for (const rel of repoFiles) copyFixtureFile(sourceRoot, repoDir, rel)
  const gitEnv: Record<string, string> = {
    ...fullProcessEnv(),
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_AUTHOR_NAME: config.authorName,
    GIT_AUTHOR_EMAIL: config.authorEmail,
    GIT_AUTHOR_DATE: config.authorDate,
    GIT_COMMITTER_NAME: config.authorName,
    GIT_COMMITTER_EMAIL: config.authorEmail,
    GIT_COMMITTER_DATE: config.authorDate,
    GIT_TERMINAL_PROMPT: "0",
    LC_ALL: "C",
    TZ: "UTC",
  }
  const common = [
    "-c", "core.hooksPath=/dev/null",
    "-c", "core.autocrlf=false",
    "-c", "core.filemode=false",
    "-c", "commit.gpgsign=false",
    "-c", "tag.gpgsign=false",
    "-c", "init.defaultBranch=main",
  ]
  runFixtureGit(null, [...common, "init", "-q", "--template=", "-b", "main", repoDir], gitEnv, "init")
  // Explicit paths only: no directory adds and no `git add -A`.
  runFixtureGit(repoDir, [...common, "add", "--", ...repoFiles], gitEnv, "add")
  runFixtureGit(repoDir, [...common, "commit", "-q", "--no-gpg-sign", "-m", config.commitMessage], gitEnv, "commit")
  const commit = runFixtureGit(repoDir, ["rev-parse", "HEAD"], gitEnv, "rev-parse")
  let stagedCount = 0
  if (stagedFiles.length > 0) {
    for (const rel of stagedFiles) copyFixtureFile(stagedRoot, repoDir, rel)
    runFixtureGit(repoDir, [...common, "add", "--", ...stagedFiles], gitEnv, "add -- staged")
    stagedCount = runFixtureGit(repoDir, ["diff", "--cached", "--name-only"], gitEnv, "diff --cached").split("\n").filter(Boolean).length
  }
  return {
    commit,
    repo_files: repoFiles.length,
    staged_files: stagedCount,
    staged_description: config.stagedDescription ?? null,
    materializer: "local-materializer",
  }
}

function prepareCanonicalFixture(o: ScriptedOptions, layout: ReturnType<typeof cleanEnvLayout>, scratchRoot: string): CanonicalFixture {
  const builder = join(o.config.suiteDir, "fixtures", "build.ts")
  if (!existsSync(builder)) throw new Error(`fixture builder not found: ${builder}`)
  const repoDir = join(layout.work, "repo")
  assertInsideScratchRoot(scratchRoot, repoDir, "fixture temp dir")
  let commit = ""
  const usedBuilder: string = isStrictlyInside("/tmp/work", repoDir) ? builder : "local-materializer (builder scratch guard is /tmp/work)"
  if (isStrictlyInside("/tmp/work", repoDir)) {
    const res = spawnSync("bun", [builder, "--task", o.task.id, "--out", repoDir, "--apply"], { timeout: 120000 })
    if (res.error) throw new Error(`fixture builder error: ${res.error.message}`)
    if (res.status !== 0) {
      throw new Error(`fixture builder exited ${res.status}: ${(toText(res.stderr) || toText(res.stdout)).slice(-500)}`)
    }
    const outText = toText(res.stdout)
    let parsed: { commit?: string } = {}
    try {
      parsed = JSON.parse(outText) as { commit?: string }
    } catch {
      throw new Error("fixture builder produced non-JSON output")
    }
    commit = typeof parsed.commit === "string" ? parsed.commit : ""
    if (!commit) throw new Error("fixture builder output lacks commit")
  } else {
    const materialized = materializeFixtureFromSource(join(o.config.suiteDir, "fixtures"), o.task.id, repoDir)
    commit = materialized.commit
  }
  const expectedCommit = o.task.expected_commit ?? o.config.fixture_expected_commits[o.task.id] ?? null
  const commitMatch = expectedCommit ? commit === expectedCommit : null
  if (expectedCommit && !commitMatch) {
    throw new Error(`fixture commit mismatch for ${o.task.id}: expected ${expectedCommit}, got ${commit}`)
  }
  const rels = fixtureFileList(repoDir)
  const parts: string[] = []
  for (const rel of rels) {
    const content = readFileSync(join(repoDir, rel), "utf8")
    parts.push(`=== FILE: ${rel} ===\n${content}\n`)
  }
  const payload = parts.join("")
  const payloadPath = join(layout.root, "fixture-payload.txt")
  writeFileSync(payloadPath, payload)
  return {
    repoDir,
    payloadPath,
    payloadTokens: countTokens(payload),
    payloadBytes: Buffer.byteLength(payload, "utf8"),
    payloadSha256: sha256Hex(payload),
    commit,
    expectedCommit,
    commitMatch,
    files: rels.length,
    builder: usedBuilder,
  }
}

export async function runScriptedArm(o: ScriptedOptions): Promise<RawRun> {
  const scratchRoot = validateScratchRoot(o.scratchRoot ?? DEFAULT_SCRATCH_ROOT)
  const runDir = assertInsideScratchRoot(scratchRoot, o.runDir, "run directory")
  const blocked = armBlockedReason(o.arm, o.found)
  if (blocked) return makeUnavailable(o, blocked)
  if (!o.found.opencode) return makeUnavailable(o, "opencode binary not found")
  let proxyPreexisting: number[] = []
  const biliPidsBefore = o.arm === "bili" ? biliProxyProcessPids() : []
  if (o.arm === "bili") {
    const busy = proxyPortPids()
    if (busy === null) {
      return { ...makeUnavailable(o, "cannot verify bili proxy ports are free: no ss/lsof probe available"), status: "blocked" }
    }
    if (busy.length > 0) {
      return { ...makeUnavailable(o, `bili proxy ports ${BILI_PORTS.join("/")} already in use by pid(s) ${busy.join(",")}; refusing collision`), status: "blocked" }
    }
    proxyPreexisting = busy
  }

  const layout = cleanEnvLayout(runDir)
  for (const dir of [layout.home, layout.config, layout.data, layout.state, layout.cache, layout.tmp, layout.work, layout.stateDir, layout.requests, join(layout.config, "opencode")]) {
    mkdirSync(dir, { recursive: true })
  }
  let canonical: CanonicalFixture | null = null
  if (o.task.fixture_path && existsSync(join(o.task.fixture_path, "repo"))) {
    try {
      canonical = prepareCanonicalFixture(o, layout, scratchRoot)
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error)
      return { ...makeUnavailable(o, `canonical fixture preparation failed: ${msg}`), status: "failed" }
    }
  }
  const toolPluginDir = join(layout.root, "tool-plugin")
  mkdirSync(toolPluginDir, { recursive: true })
  writeFileSync(join(toolPluginDir, "index.ts"), toolPluginSource(canonical ? canonical.payloadPath : null))
  const totalToolCalls = Math.max(1, o.task.prompts * o.task.steps_per_prompt)
  const tokensPerStep = canonical
    ? Math.max(o.task.tokens_per_step, Math.ceil(canonical.payloadTokens / totalToolCalls))
    : o.task.tokens_per_step
  const workspaceDir = canonical ? canonical.repoDir : layout.work

  let biliWrapperDir: string | null = null
  if (o.arm === "bili" && o.found.bili_plugin) {
    biliWrapperDir = join(layout.root, "oc-plugin")
    mkdirSync(biliWrapperDir, { recursive: true })
    const distDir = o.found.bili_plugin
    // If the supplied path is a directory containing index.js, the wrapper can
    // re-export its directory; otherwise point directly at the file.
    const isDir = existsSync(distDir) && !distDir.endsWith(".js") && !distDir.endsWith(".ts")
    const target = isDir ? join(distDir, "index.js") : distDir
    writeFileSync(join(biliWrapperDir, "index.js"), `export { default } from ${JSON.stringify(target)};\n`)
  }

  const factsText = o.task.facts.map((f) => f.answer).join("\n")
  const probesText = o.config.needles.unanswerable.map((p) => `${p.token}: unknown`).join("\n")
  const stub = await startStubProvider({
    runTag: `${o.arm}-${o.task.id}-${o.seed.slice(0, 8)}`,
    task: o.task.id,
    prompts: o.task.prompts,
    stepsPerPrompt: o.task.steps_per_prompt,
    tokensPerStep,
    payloadTokens: canonical ? canonical.payloadTokens : 0,
    summaryMs: o.summaryMs ?? 400,
    summaryTokens: 1100,
    factsText,
    probesText,
    model: o.config.model.id,
    requestsDir: layout.requests,
    stepMs: o.stepMs ?? 10,
    seed: o.seed,
  })

  const folderSettingsFile = o.arm === "folder" ? join(layout.root, "folder-settings.json") : null
  let effective: ReturnType<typeof effectiveConstantsForTask>
  try {
    effective = effectiveConstantsForTask(o.task, o.config.model)
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    stub.stop()
    return { ...makeUnavailable(o, `baseline constants fail-closed: ${msg}`), status: "blocked" }
  }
  const generated = generateArmConfig({
    arm: o.arm,
    layout,
    found: o.found,
    model: o.config.model,
    windowTokens: effective.window_tokens,
    baseURL: stub.url,
    toolPluginDir,
    folderSettingsFile,
    biliWrapperDir,
  })
  if (folderSettingsFile && generated.folderSettings) {
    writeFileSync(folderSettingsFile, JSON.stringify(generated.folderSettings, null, 2))
  }
  if (generated.biliConfig) {
    mkdirSync(join(layout.config, "billion-context"), { recursive: true })
    writeFileSync(join(layout.config, "billion-context", "config.json"), JSON.stringify(generated.biliConfig, null, 2))
  }
  writeFileSync(join(layout.config, "opencode", "opencode.json"), JSON.stringify(generated.opencodeConfig, null, 2))

  const password = randomBytes(16).toString("hex")
  const env = cleanEnvVars(layout, password)
  if (o.arm === "bili") {
    // Pinned bili plugin needs real Node >=20 for its detached proxy.
    const nodeBin = process.env.ANGLE_NODE_BIN || "/mnt/vault/workspaces/.toolchains/node-v22.23.1-linux-x64/bin/node"
    if (existsSync(nodeBin)) {
      env.BILLION_CONTEXT_NODE = nodeBin
      const nodeDir = nodeBin.slice(0, nodeBin.lastIndexOf("/"))
      env.PATH = `${nodeDir}:${env.PATH}`
    }
  }
  const port = await randomPort()
  const base = `http://127.0.0.1:${port}`
  const auth = basicAuth(password)
  const timeoutMs = o.timeoutMs ?? 180000
  const deadline = Date.now() + timeoutMs

  let child: ReturnType<typeof spawn> | null = null
  const logLine = (line: string) => {
    // Never write environment/auth values; server output only.
    try {
      appendFileSync(layout.log, line.slice(0, 2000) + "\n")
    } catch {
      // ignore log write failure
    }
  }
  let failure: string | null = null
  let proxyCleanup: Record<string, unknown> | null = null
  try {
    child = spawn(o.found.opencode, ["serve", "--hostname", "127.0.0.1", "--port", String(port)], {
      cwd: workspaceDir,
      env,
      stdio: ["ignore", "pipe", "pipe"],
      detached: true,
    })
    child.stdout?.on("data", (chunk) => logLine(String(chunk)))
    child.stderr?.on("data", (chunk) => logLine(String(chunk)))
    let ready = false
    while (Date.now() < deadline) {
      try {
        const r = await fetch(`${base}/api/session`, { headers: { authorization: auth } })
        if (r.ok) {
          ready = true
          break
        }
      } catch {
        // not up yet
      }
      await sleep(250)
    }
    if (!ready) throw new Error("opencode server did not answer within timeout")
    const createdRes = await fetch(`${base}/api/session`, {
      method: "POST",
      headers: { authorization: auth, "content-type": "application/json" },
      body: JSON.stringify({ location: { directory: workspaceDir }, model: { providerID: o.config.model.provider, id: o.config.model.id } }),
    })
    const created = await createdRes.text()
    if (!createdRes.ok) throw new Error(`create session answered ${createdRes.status}`)
    const sessionID = /"id":"(ses_[A-Za-z0-9]+)"/.exec(created)?.[1] ?? ""
    if (!sessionID) throw new Error("no session id returned")
    const frozenPrompt = o.task.prompt_text && o.task.prompt_text.trim().length > 0 ? o.task.prompt_text.trim() : null
    for (let p = 1; p <= o.task.prompts; p++) {
      const promptBody = frozenPrompt ?? seededTextForTokens(`${o.seed}:prompt:${p}`, 120)
      const text = `ANGLEP${p} ${promptBody}`
      const r = await fetch(`${base}/api/session/${sessionID}/prompt`, {
        method: "POST",
        headers: { authorization: auth, "content-type": "application/json" },
        body: JSON.stringify({ text, prompt: { text } }),
      })
      if (!r.ok) throw new Error(`prompt ${p} answered ${r.status}`)
      while (!stub.finals.has(p)) {
        if (Date.now() > deadline) throw new Error(`timed out waiting for prompt ${p}`)
        await sleep(100)
      }
    }
    const sumDeadline = Date.now() + 10000
    while (stub.inflightSummaries() > 0 && Date.now() < sumDeadline) await sleep(100)
    await sleep(600)
  } catch (error) {
    failure = error instanceof Error ? error.message : String(error)
  } finally {
    if (child !== null) {
      const c = child
      child = null
      try {
        c.kill("SIGTERM")
      } catch {
        // already exited
      }
      if (c.pid) {
        try { process.kill(-c.pid, "SIGTERM") } catch { /* process group gone */ }
      }
      const exited = await Promise.race([
        new Promise<boolean>((resolveExit) => c.on("exit", () => resolveExit(true))),
        sleep(3000).then(() => false),
      ])
      if (!exited) {
        try {
          c.kill("SIGKILL")
        } catch {
          // ignore
        }
      }
    }
    // Clean detached bili proxy processes left after opencode exits: exact
    // command-line matches plus listeners on the fixed ports.
    if (o.arm === "bili") {
      const cmdLeftovers = biliProxyProcessPids().filter((pid) => !biliPidsBefore.includes(pid))
      const portLeftovers = (proxyPortPids() ?? []).filter((pid) => !proxyPreexisting.includes(pid))
      const leftovers = [...new Set([...cmdLeftovers, ...portLeftovers])]
      if (leftovers.length > 0) killPids(leftovers)
      proxyCleanup = {
        pids_before: biliPidsBefore,
        killed: leftovers,
        remaining_cmd: biliProxyProcessPids(),
        remaining_ports: proxyPortPids(),
      }
    }
    stub.stop()
  }

  if (failure !== null) {
    return {
      ...makeUnavailable(o, `scripted run failed: ${failure}`),
      status: "failed",
    }
  }

  const requests = toRequestRecs(stub.requests, layout.requests)
  const summaries = stub.requests.filter((r) => r.kind === "summary")
  const mains = stub.requests.filter((r) => r.kind === "main")
  const folds: FoldRec[] = summaries.map((s, index) => {
    const nextMain = mains.find((m) => m.seq > s.seq)
    return {
      seq: index + 1,
      attempt: index + 1,
      reason: "scripted_summary_request",
      triggeredAtRequestSeq: index > 0 ? summaries[index - 1]?.seq ?? null : null,
      requested: true,
      delivered: true,
      discarded: false,
      pending: false,
      summaryTokensWritten: s.outputTokens > 0 ? s.outputTokens : null,
      summaryTokensAccepted: s.outputTokens > 0 ? s.outputTokens : null,
      coveredTokens: null,
      proxyTokensRemoved: null,
      firstMainRequestSeq: nextMain ? nextMain.seq : null,
      latencyMs: s.finishedAt === null ? null : s.finishedAt - s.startedAt,
      managerEstimateTokens: null,
      fault: null,
      hardStop: false,
      error: null,
      detail: { request_seq: s.seq, summary_tag: s.tag, source: "stub_summary_request" },
    }
  })
  const toolCalls: ToolCallRec[] = stub.requests.flatMap((r) => r.toolCalls)
  const manager = readManagerEvents(o.arm, layout.stateDir)
  const lastFinal = [...mains].reverse().find((r) => r.outputText.length > 0)
  const finalOutput = lastFinal ? lastFinal.outputText : buildDeterministicAnswer(o.task.id, factsText, o.task.facts, o.config.needles.unanswerable)

  return {
    schema_version: "angle-suite.raw.v1",
    arm: o.arm,
    task: o.task.id,
    mode: "scripted",
    source: "measured",
    status: "ok",
    reason: null,
    seed: o.seed,
    requests,
    folds,
    toolCalls,
    managerEvents: manager.events,
    estimatorSamples: manager.estimates,
    finalOutput,
    errors: [],
    env: {
      tokenizer: "offline-char4-v1",
      opencode_bin: o.found.opencode,
      folder_daemon: o.found.folder_daemon,
      folder_plugin: o.found.folder_plugin,
      bili_plugin: o.found.bili_plugin,
      bili_proxy_ports: o.arm === "bili" ? [...BILI_PORTS] : [],
      bili_proxy_cleanup: proxyCleanup,
      clean_env: Object.keys(env).sort(),
      config_sha256: sha256Hex(canonicalJson(generated.opencodeConfig)),
      bili_config_sha256: generated.biliConfig ? sha256Hex(canonicalJson(generated.biliConfig)) : null,
      model_limits: effective.model,
      effective_constants: effective,
      workspace_dir: workspaceDir,
      prompt_source: o.task.prompt_text ? "frozen" : "generated",
      prompt_path: o.task.prompt_path,
      prompt_sha256: o.task.prompt_text ? sha256Hex(o.task.prompt_text) : null,
      tokens_per_step: tokensPerStep,
      fixture: canonical
        ? {
            repo_dir: canonical.repoDir,
            commit: canonical.commit,
            expected_commit: canonical.expectedCommit,
            commit_match: canonical.commitMatch,
            files: canonical.files,
            payload_bytes: canonical.payloadBytes,
            payload_tokens: canonical.payloadTokens,
            payload_sha256: canonical.payloadSha256,
            builder: canonical.builder,
          }
        : null,
    },
  }
}

export function scriptedPlanSummary(o: ScriptedOptions): Record<string, unknown> {
  return {
    arm: o.arm,
    task: o.task.id,
    run_dir: o.runDir,
    clean_env_dirs: Object.keys(cleanEnvLayout(o.runDir)),
    blocked: armBlockedReason(o.arm, o.found),
    opencode: o.found.opencode,
  }
}
